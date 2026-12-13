import base64
import difflib
import html as html_lib
import json
import os
import re
import secrets
import shutil
import socket
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

HOST = "127.0.0.1"
PORT = 8000


def _resolve_dirs() -> tuple[Path, Path]:
    if getattr(sys, "frozen", False):
        resource_dir = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
        data_dir = Path(sys.executable).resolve().parent
    else:
        here = Path(__file__).resolve().parent
        resource_dir = here
        data_dir = here
    return resource_dir, data_dir


RESOURCE_DIR, DATA_DIR = _resolve_dirs()
BASE_DIR = RESOURCE_DIR
VAULT_DIR = DATA_DIR / "AuroraKasa"
VAULT_EVENTS_DIR = VAULT_DIR / "Etkinlikler"
VAULT_NOTES_DIR = VAULT_DIR / "Notlar"
VAULT_DRAWER_DIR = VAULT_DIR / "Cekmece"
VAULT_IMAGES_DIR = VAULT_DRAWER_DIR / "Gorseller"
VAULT_META_DIR = VAULT_DIR / ".aurora"
DB_PATH = VAULT_META_DIR / "planner.db"
SECRETS_FILE = VAULT_META_DIR / "secrets.json"
DRAWER_INDEX_FILE = VAULT_META_DIR / "drawer.json"
SCRATCHPAD_VAULT_FILE = VAULT_DIR / "Karalama.md"
BACKUP_DIR = VAULT_DIR / "Yedekler"

_VAULT_LOCK = threading.RLock()
_VAULT_INITIALIZED = False
_DRAWER_LOCK = threading.RLock()
_DRAWER_CACHE: list[dict] | None = None

DESKTOP_MODE = os.environ.get("AURORA_DESKTOP_MODE") == "1"
DESKTOP_TOKEN = ""
DESKTOP_WAKEUP_CALLBACK = None

APP_NAME = "Aurora — Kişisel Planlama"
DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"
NVIDIA_CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions"

DEFAULT_SETTINGS = {
    "name": "",
    "role": "student",
    "theme": "light",
    "roleConfig": {},
    "nvidiaApiKey": "",
    "nvidiaModel": DEFAULT_MODEL,
}

BLOCKED_EXTENSIONS = {".py", ".db", ".db-wal", ".db-shm", ".sqlite", ".sqlite3", ".env"}

ALLOWED_AI_TAGS = {
    "tatil", "bilet", "otel", "sınav", "iş", "ders", "hazırlık",
    "seyahat", "rezervasyon", "ulaşım", "alışveriş", "mola", "dinlenme",
    "çalışma", "teslim", "proje", "yaratıcı", "iletişim", "özet", "tekrar",
    "plan", "not", "hatırlatma", "toplantı", "randevu", "sağlık", "spor",
    "eğlence", "aile", "arkadaş", "kişisel", "diğer",
}

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def normalize_priority(value) -> int:
    try:
        pr = int(value)
    except (TypeError, ValueError):
        return 0
    return pr if pr in (0, 1, 2, 3) else 0


def normalize_time_str(value) -> str:
    if not isinstance(value, str):
        return ""
    s = value.strip().replace(".", ":")
    m = re.match(r"^(\d{1,2}):(\d{2})$", s)
    if not m:
        return ""
    hh, mm = int(m.group(1)), int(m.group(2))
    if 0 <= hh <= 23 and 0 <= mm <= 59:
        return f"{hh:02d}:{mm:02d}"
    return ""


def normalize_date_str(value) -> str:
    if not isinstance(value, str):
        return ""
    s = value.strip()[:10]
    if not DATE_RE.match(s):
        return ""
    try:
        datetime.strptime(s, "%Y-%m-%d")
        return s
    except ValueError:
        return ""


def normalize_ai_tags(tags, item_type: str = "event") -> list[str]:
    """AI'dan gelen etiketleri normalize et: tek kelime, küçük harf, max 2 etiket."""
    default_tag = ["plan"] if item_type == "event" else ["not"]
    if not isinstance(tags, list):
        return default_tag
    clean = []
    seen = set()
    for t in tags:
        if not isinstance(t, str):
            continue
        t_clean = t.strip().lower().lstrip("#")
        if " " in t_clean:
            t_clean = t_clean.split()[0]
        if not t_clean or t_clean == "ai" or t_clean in seen:
            continue
        if t_clean in ALLOWED_AI_TAGS and len(t_clean) <= 12:
            clean.append(t_clean)
            seen.add(t_clean)
    return clean[:2] if clean else default_tag


def fix_past_dates(data: dict, date_fields: list[str], today_str: str) -> dict:
    """AI'dan dönen tarihler bugünden önceyse yılı güvenli biçimde geleceğe taşır."""
    if not isinstance(data, dict):
        return data
    for field in date_fields:
        val = normalize_date_str(data.get(field))
        if not val:
            if data.get(field):
                data[field] = ""
            continue
        if val < today_str:
            try:
                y, m, d = (int(x) for x in val.split("-"))
                new_y = y + 1
                if m == 2 and d == 29:
                    try:
                        datetime(new_y, 2, 29)
                    except ValueError:
                        d = 28
                new_date = f"{new_y:04d}-{m:02d}-{d:02d}"
                if new_date < today_str:
                    new_date = today_str
                data[field] = new_date
            except Exception:
                data[field] = today_str
        else:
            data[field] = val
    return data


TR_STOPWORDS = {
    "ve", "ile", "icin", "bir", "bu", "su", "o", "da", "de", "ta", "te",
    "bugun", "yarin", "oglen", "ogle", "sabah", "aksam", "gece", "saat",
    "gun", "tum", "plan", "not", "etkinlik", "unutma", "yap", "et", "ol",
    "gibi", "kadar", "sonra", "once", "olan", "var", "yok",
}


def _tr_fold(text: str) -> str:
    s = str(text or "").lower()
    for a, b in (("ı", "i"), ("ğ", "g"), ("ü", "u"), ("ş", "s"), ("ö", "o"), ("ç", "c"), ("i\u0307", "i")):
        s = s.replace(a, b)
    return s


def _extract_stems(text: str) -> set[str]:
    folded = _tr_fold(text)
    words = re.findall(r"[a-z0-9]+", folded)
    stems = set()
    for w in words:
        if len(w) < 3 or w in TR_STOPWORDS or w.isdigit():
            continue
        stems.add(w[:5] if len(w) >= 5 else w)
    return stems


def find_matching_existing_item(action: dict, existing_items: list[dict]) -> dict | None:
    """AI aksiyonunun mevcut tamamlanmamış bir kayıtla (tarih ve saat dikkate alınarak) çakışıp çakışmadığını tespit eder."""
    if not isinstance(action, dict) or not existing_items:
        return None
    act_date = normalize_date_str(action.get("date"))
    act_time = normalize_time_str(action.get("time"))
    act_text = f"{action.get('label') or ''} {action.get('title') or ''}"
    act_stems = _extract_stems(act_text)
    if not act_stems:
        return None

    best_match = None
    best_score = 0.0
    for it in existing_items:
        if it.get("completed"):
            continue
        it_date = normalize_date_str(it.get("date"))
        it_time = normalize_time_str(it.get("time"))
        # Farklı günlerdeki benzer başlıklı kayıtlar asla çakışma sayılmaz
        if act_date and it_date and act_date != it_date:
            continue
        # Aynı günde farklı saatli kayıtlar da çakışma sayılmaz
        if act_time and it_time and act_time != it_time:
            continue

        it_text = f"{it.get('title') or ''} {it.get('content') or ''}"
        it_stems = _extract_stems(it_text)
        if not it_stems:
            continue
        overlap = act_stems & it_stems
        if not overlap:
            continue
        ratio = len(overlap) / len(act_stems)
        strong_single = len(act_stems) <= 2 and ratio >= 0.5 and any(len(s) >= 5 for s in overlap)
        if len(overlap) >= 2 or strong_single:
            score = len(overlap) + ratio
            if score > best_score:
                best_score = score
                best_match = it
    return best_match


def _get_time_period_hint(now_dt: datetime) -> str:
    h, m = now_dt.hour, now_dt.minute
    if h < 5 or (h == 5 and m < 30):
        return "Gece geç saat"
    if h < 9:
        return "Sabah erken"
    if h < 12:
        return "Sabah"
    if h < 14:
        return "Öğle"
    if h < 18:
        return "Öğleden sonra"
    if h < 22:
        return "Akşam"
    return "Gece"


TR_WEEKDAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]
TR_WEEKDAYS_SHORT = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]


def _build_week_calendar_guide(base_dt: datetime) -> str:
    """Modelin 'bu hafta' ile 'haftaya / gelecek hafta' günlerini asla karıştırmaması için 2 haftalık kesin tarih tablosu üretir."""
    this_monday = base_dt - timedelta(days=base_dt.weekday())
    next_monday = this_monday + timedelta(days=7)
    this_week = ", ".join(
        f"{TR_WEEKDAYS_SHORT[i]} {(this_monday + timedelta(days=i)).strftime('%Y-%m-%d')}"
        for i in range(7)
    )
    next_week = ", ".join(
        f"{TR_WEEKDAYS_SHORT[i]} {(next_monday + timedelta(days=i)).strftime('%Y-%m-%d')}"
        for i in range(7)
    )
    tomorrow_dt = base_dt + timedelta(days=1)
    day_after_dt = base_dt + timedelta(days=2)
    return (
        "TARİH REFERANS TABLOSU:\n"
        f"- Bugün: {base_dt.strftime('%Y-%m-%d')} ({TR_WEEKDAYS[base_dt.weekday()]})\n"
        f"- Yarın: {tomorrow_dt.strftime('%Y-%m-%d')} ({TR_WEEKDAYS[tomorrow_dt.weekday()]})\n"
        f"- Öbür gün: {day_after_dt.strftime('%Y-%m-%d')} ({TR_WEEKDAYS[day_after_dt.weekday()]})\n"
        f"- Bu hafta (yalnızca gün adı veya 'bu <gün>' denirse): {this_week}\n"
        f"- Haftaya / Gelecek hafta ('haftaya <gün>' veya 'gelecek hafta <gün>' denirse KESİNLİKLE bu satırdan seç): {next_week}"
    )




TR_MONTHS_MAP = {
    "ocak": 1, "subat": 2, "mart": 3, "nisan": 4, "mayis": 5, "haziran": 6,
    "temmuz": 7, "agustos": 8, "eylul": 9, "ekim": 10, "kasim": 11, "aralik": 12,
}
TR_MONTHS_DISPLAY = [
    "", "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
]
TR_WEEKDAY_MAP = {
    "pazartesi": 0, "pzt": 0,
    "sali": 1, "sal": 1,
    "carsamba": 2, "car": 2,
    "persembe": 3, "per": 3,
    "cuma": 4, "cum": 4,
    "cumartesi": 5, "cmt": 5,
    "pazar": 6, "paz": 6,
}

DELETE_INTENT_KEYWORDS = (
    "sil", "iptal", "kaldir", "vazgec", "cikar", "cikart", "temizle",
)
DELETE_FILLER_WORDS = TR_STOPWORDS | {
    "sil", "siler", "silelim", "silmek", "silsene", "silin", "silinsin", "silebilir", "silebilirsin",
    "iptal", "kaldir", "kaldirir", "kaldiralim", "kaldirmak", "cikar", "cikart", "temizle",
    "vazgectim", "vazgec", "oldu", "olmus", "artik", "gerek", "kalmadi",
    "etkinlik", "etkinligi", "etkinligim", "etkinligimi", "etkinlikleri", "etkinliklerimi",
    "not", "notu", "notum", "notumu", "notlari", "notlarimi",
    "plan", "plani", "planim", "planimi", "planlari", "planlarimi",
    "kayit", "kaydi", "kaydim", "kaydimi", "kayitlari", "kayitlarimi",
    "gorev", "gorevi", "gorevim", "gorevimi", "gorevleri", "gorevlerimi",
    "takvim", "takvimden", "takvimdeki", "takvimde", "takvimimden", "listeden", "listedeki",
    "lutfen", "misin", "musun", "acaba", "bunu", "sunu", "onu", "hepsi", "hepsini", "tumunu",
    "haftaya", "gelecek", "hafta", "haftaki", "bugunku", "yarinki", "obur", "ertesi", "dun", "dunku",
    "gun", "gunu", "gunku", "gunluk", "tarih", "tarihli", "tarihteki", "tarihindeki",
    "benim", "bana", "sey", "seyi", "olan", "olani", "olanlari", "icerikli", "adli", "adinda",
    "pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi", "pazar",
    "ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik",
}


def _parse_tr_date_from_text(text: str, base_dt: datetime) -> str:
    """Türkçe serbest metinden hedef tarihi (YYYY-MM-DD) çıkarır; yoksa boş string döner."""
    folded = _tr_fold(text)

    # ISO YYYY-MM-DD
    m_iso = re.search(r"\b(20\d{2})-(\d{1,2})-(\d{1,2})\b", folded)
    if m_iso:
        try:
            return datetime(int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))).strftime("%Y-%m-%d")
        except ValueError:
            pass

    # DD.MM.YYYY veya DD/MM/YYYY
    m_dmy = re.search(r"\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b", folded)
    if m_dmy:
        try:
            return datetime(int(m_dmy.group(3)), int(m_dmy.group(2)), int(m_dmy.group(1))).strftime("%Y-%m-%d")
        except ValueError:
            pass

    # DD <AyAdı> [YYYY]
    month_pat = "|".join(TR_MONTHS_MAP.keys())
    m_dm = re.search(rf"\b(\d{{1,2}})\s+({month_pat})\w*(?:\s+(20\d{{2}}))?\b", folded)
    if m_dm:
        day = int(m_dm.group(1))
        month = TR_MONTHS_MAP[m_dm.group(2)]
        year = int(m_dm.group(3)) if m_dm.group(3) else base_dt.year
        if not m_dm.group(3) and (month < base_dt.month - 1):
            year += 1
        try:
            return datetime(year, month, day).strftime("%Y-%m-%d")
        except ValueError:
            pass

    if re.search(r"\bobur\s+gun\b|\bertesi\s+gun\b", folded):
        return (base_dt + timedelta(days=2)).strftime("%Y-%m-%d")
    if re.search(r"\byarin\w*\b", folded):
        return (base_dt + timedelta(days=1)).strftime("%Y-%m-%d")
    if re.search(r"\bbugun\w*\b", folded):
        return base_dt.strftime("%Y-%m-%d")
    if re.search(r"\bdun\w*\b", folded):
        return (base_dt - timedelta(days=1)).strftime("%Y-%m-%d")

    # Haftaya / gelecek hafta <gün> veya bu <gün> / <gün>
    day_pat = "pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar"
    m_next_wd = re.search(rf"\b(?:haftaya|gelecek\s+hafta|onumuzdeki\s+hafta)\s+({day_pat})\w*\b", folded)
    if m_next_wd:
        wd = TR_WEEKDAY_MAP[m_next_wd.group(1)]
        next_monday = (base_dt - timedelta(days=base_dt.weekday())) + timedelta(days=7)
        return (next_monday + timedelta(days=wd)).strftime("%Y-%m-%d")

    m_wd = re.search(rf"\b(?:bu\s+)?({day_pat})\w*\b", folded)
    if m_wd:
        wd = TR_WEEKDAY_MAP[m_wd.group(1)]
        this_monday = base_dt - timedelta(days=base_dt.weekday())
        candidate = this_monday + timedelta(days=wd)
        if candidate.date() < base_dt.date():
            candidate += timedelta(days=7)
        return candidate.strftime("%Y-%m-%d")

    return ""


def _extract_subject_words(text: str) -> list[str]:
    """Silme isteğinden tarih/komut/dolgu kelimelerini atıp konu kelimelerini döndürür."""
    folded = _tr_fold(text)
    words = re.findall(r"[a-z0-9]+", folded)
    out = []
    for w in words:
        if len(w) < 3 or w.isdigit():
            continue
        if w in DELETE_FILLER_WORDS:
            continue
        if any(w.startswith(prefix) for prefix in ("sil", "iptal", "kaldir", "vazgec", "etkinli", "takvim", "planim", "planin", "notum", "notun", "gorev", "kayd", "yarink", "bugunk", "haftay")):
            continue
        if w not in out:
            out.append(w)
    return out


def _format_item_brief(it: dict) -> str:
    title = str(it.get("title") or "Kayıt").strip()
    d = normalize_date_str(it.get("date"))
    t = normalize_time_str(it.get("time"))
    kind = "Not" if it.get("type") == "note" else "Etkinlik"
    parts = []
    if d:
        try:
            dt = datetime.strptime(d, "%Y-%m-%d")
            parts.append(f"{dt.day} {TR_MONTHS_DISPLAY[dt.month]}")
        except ValueError:
            parts.append(d)
    if t:
        parts.append(t)
    when = " ".join(parts)
    suffix = f" ({when})" if when else " (Tarihsiz)"
    return f"'{title}' [{kind}{suffix}]"


def _analyze_delete_request(message: str, items: list[dict], now_dt: datetime) -> dict:
    """Kullanıcının silmek istediği kaydı gerçek DB listesinde arar; yoksa en yakın adayları çıkarır."""
    target_date = _parse_tr_date_from_text(message, now_dt)
    subject_words = _extract_subject_words(message)
    subject_stems = [w[:5] if len(w) >= 5 else w for w in subject_words]

    target_dt = None
    if target_date:
        try:
            target_dt = datetime.strptime(target_date, "%Y-%m-%d").date()
        except ValueError:
            target_dt = None

    exact_matches = []
    closest_scored = []

    for it in items:
        it_date = normalize_date_str(it.get("date"))
        it_dt = None
        if it_date:
            try:
                it_dt = datetime.strptime(it_date, "%Y-%m-%d").date()
            except ValueError:
                it_dt = None

        date_diff = abs((it_dt - target_dt).days) if (target_dt and it_dt) else None

        it_blob = " ".join([
            str(it.get("title") or ""),
            str(it.get("content") or ""),
            str(it.get("shortLabel") or ""),
            " ".join(it.get("tags") or []),
        ])
        it_words = [w for w in re.findall(r"[a-z0-9]+", _tr_fold(it_blob)) if len(w) >= 3 and not w.isdigit()]
        it_stems = {w[:5] if len(w) >= 5 else w for w in it_words}

        exact_stem_hits = 0
        fuzzy_best = 0.0
        for sw, ss in zip(subject_words, subject_stems):
            if ss in it_stems or any(iw.startswith(ss) or sw.startswith(iw[:5]) for iw in it_words if len(iw) >= 4):
                exact_stem_hits += 1
                fuzzy_best = max(fuzzy_best, 1.0)
            else:
                for iw in it_words:
                    ratio = difflib.SequenceMatcher(None, sw, iw).ratio()
                    if ratio > fuzzy_best:
                        fuzzy_best = ratio

        has_strong_text = False
        if subject_words:
            ratio_hits = exact_stem_hits / len(subject_words)
            if exact_stem_hits >= 2 or (exact_stem_hits >= 1 and ratio_hits >= 0.5) or fuzzy_best >= 0.80:
                has_strong_text = True

        # Kesin eşleşme değerlendirmesi
        if subject_words and target_dt:
            if has_strong_text and (date_diff == 0 or it_dt is None):
                exact_matches.append((exact_stem_hits + fuzzy_best, it))
                continue
        elif subject_words:
            if has_strong_text:
                exact_matches.append((exact_stem_hits + fuzzy_best, it))
                continue
        elif target_dt:
            # Sadece tarih söylendiyse (ör. "yarınki planları sil")
            if date_diff == 0:
                exact_matches.append((1.0, it))
                continue

        # Kesin eşleşme değilse: en yakın aday skoru
        cand_score = 0.0
        reason = ""
        if has_strong_text and date_diff is not None and date_diff > 0:
            cand_score = 3.0 - min(date_diff, 14) * 0.05
            reason = "farklı tarihte benzer kayıt"
        elif date_diff == 0:
            cand_score = 2.4 + (fuzzy_best * 0.4)
            reason = "aynı tarihteki kayıt"
        elif fuzzy_best >= 0.58:
            cand_score = 1.6 + fuzzy_best
            reason = "isim benzerliği"
        elif date_diff is not None and 1 <= date_diff <= 3:
            cand_score = 1.5 - date_diff * 0.25
            reason = "yakın tarihli kayıt"

        if cand_score > 0:
            closest_scored.append((cand_score, reason, it))

    exact_matches.sort(key=lambda x: x[0], reverse=True)
    closest_scored.sort(key=lambda x: x[0], reverse=True)

    return {
        "targetDate": target_date,
        "subjectWords": subject_words,
        "exactMatches": [it for _, it in exact_matches[:8]],
        "closestCandidates": [
            {
                "id": it["id"],
                "title": it["title"],
                "date": it.get("date") or "",
                "time": it.get("time") or "",
                "type": it.get("type") or "event",
                "reason": reason,
                "item": it,
            }
            for _, reason, it in closest_scored[:3]
        ],
    }


def _build_delete_not_found_reply(delete_info: dict, user_name: str = "") -> str:
    """Silinmek istenen kayıt bulunamadığında net ve yakın aday öneren Türkçe yanıt üretir."""
    greet = f"{user_name}, " if user_name else ""
    target_date = delete_info.get("targetDate") or ""
    date_label = ""
    if target_date:
        try:
            dt = datetime.strptime(target_date, "%Y-%m-%d")
            date_label = f"{dt.day} {TR_MONTHS_DISPLAY[dt.month]}"
        except ValueError:
            date_label = target_date

    closest = delete_info.get("closestCandidates") or []
    if closest:
        listed = ", ".join(_format_item_brief(c["item"]) for c in closest)
        prefix = (
            f"{greet}{date_label} için takvimini ve notlarını kontrol ettim ama tam olarak bu isimde bir etkinlik ya da not bulamadım."
            if date_label
            else f"{greet}takvimini ve notlarını kontrol ettim ama tam olarak bu isimde bir etkinlik ya da not bulamadım."
        )
        if len(closest) == 1:
            return f"{prefix} En yakın kayıt olarak {listed} görünüyor; acaba bunu mu kastettin?"
        return f"{prefix} En yakın kayıtlar olarak şunları görüyorum: {listed}. Acaba bunlardan birini mi kastettin?"

    if date_label:
        return f"{greet}{date_label} için takviminde veya notlarında silinecek bir etkinlik ya da not bulamadım."
    return f"{greet}takvimini ve notlarını kontrol ettim ama bu isimde bir etkinlik ya da not bulamadım."


def _next_upcoming_slot(now_dt: datetime) -> tuple[str, str]:
    """Bugün için şimdiki saatten sonraki en yakın 30 dakikalık dilimi döndürür; geç saatse ertesi güne alır."""
    target = now_dt + timedelta(minutes=30)
    minute = 0 if target.minute < 30 else 30
    target = target.replace(minute=minute, second=0, microsecond=0)
    if target.hour >= 23 or target.date() > now_dt.date():
        tomorrow = (now_dt + timedelta(days=1)).strftime("%Y-%m-%d")
        return tomorrow, "10:00"
    return target.strftime("%Y-%m-%d"), target.strftime("%H:%M")


def _is_daily_cache_fresh(cached_data: dict, items: list[dict], now_dt: datetime, today_str: str, now_time: str) -> bool:
    """Önbelleğin zaman/saat açısından hâlâ geçerli olup olmadığını kontrol eder."""
    if not isinstance(cached_data, dict):
        return False
    gen_raw = cached_data.get("_generatedAt")
    if not gen_raw or not isinstance(gen_raw, str):
        return False
    try:
        gen_dt = datetime.fromisoformat(gen_raw)
    except ValueError:
        return False

    if (now_dt - gen_dt).total_seconds() > 7200:
        return False

    gen_time = gen_dt.strftime("%H:%M")

    for it in items:
        if it.get("date") == today_str and it.get("time"):
            if gen_time <= it["time"] <= now_time:
                return False

    for act in cached_data.get("quickActions") or []:
        if isinstance(act, dict) and act.get("date") == today_str and act.get("time"):
            if act["time"] <= now_time:
                return False

    return True


def sanitize_ai_actions(actions, today_str: str) -> list[dict]:
    """Günlük AI, AI Plan ve AI Sohbet aksiyonlarını ortak şemaya normalize eder."""
    if not isinstance(actions, list):
        return []
    result = []
    for raw in actions:
        if not isinstance(raw, dict):
            continue
        act = dict(raw)
        raw_op = str(act.get("op") or act.get("action") or "add").strip().lower()
        act["op"] = "delete" if raw_op in ("delete", "remove", "sil", "kaldir") else "add"
        item_id = str(act.get("itemId") or act.get("item_id") or "").strip()
        if item_id:
            act["itemId"] = item_id
        else:
            act.pop("itemId", None)

        act["priority"] = normalize_priority(act.get("priority", 0))
        act_type = "note" if act.get("type") == "note" else "event"
        act["type"] = act_type
        if act["op"] == "delete":
            act["date"] = normalize_date_str(act.get("date"))
        else:
            fix_past_dates(act, ["date"], today_str)
        act["time"] = normalize_time_str(act.get("time", ""))
        act["tags"] = normalize_ai_tags(act.get("tags", []), item_type=act_type)
        act["shortLabel"] = str(act.get("shortLabel") or "").strip()[:16]

        if isinstance(act.get("content"), str):
            content = (
                act["content"]
                .replace("(AI Planından Eklendi)", "")
                .replace("(Günlük AI Önerisinden Eklendi)", "")
                .strip()
            )
            title = str(act.get("title") or "").strip()
            if title and content.startswith(title):
                content = content[len(title):].lstrip(" -–:").strip()
            act["content"] = content
        result.append(act)
    return result


def sanitize_vision_items(items, today_str: str) -> list[dict]:
    """Vision AI çıktılarını temizler ve biletlerde kalkış saatini/tarihini kodla kilitler."""
    if not isinstance(items, list):
        return []
    cleaned = []
    for raw in items:
        if not isinstance(raw, dict):
            continue
        it = dict(raw)

        dep_date = normalize_date_str(it.get("departure_date"))
        dep_time = normalize_time_str(it.get("departure_time"))
        arr_time = normalize_time_str(it.get("arrival_time"))
        route = str(it.get("route") or "").strip()
        pnr = str(it.get("pnr") or "").strip()

        it["date"] = dep_date or normalize_date_str(it.get("date"))
        it["time"] = dep_time or normalize_time_str(it.get("time"))
        fix_past_dates(it, ["date"], today_str)

        title = str(it.get("title") or "").strip() or "Görselden Plan"
        desc = str(it.get("description") or "").strip()

        extra_parts = []
        if route and route.lower() not in desc.lower() and route.lower() not in title.lower():
            extra_parts.append(f"Güzergâh: {route}")
        if arr_time and arr_time not in desc:
            extra_parts.append(f"Varış: {arr_time}")
        if pnr and pnr.lower() not in desc.lower():
            extra_parts.append(f"PNR: {pnr}")

        if extra_parts:
            suffix = " • ".join(extra_parts)
            desc = f"{desc} • {suffix}" if desc else suffix

        item_type = "note" if it.get("type") == "note" else "event"
        cleaned.append({
            "title": title[:100],
            "type": item_type,
            "date": it.get("date") or "",
            "time": it.get("time") or "",
            "description": desc,
            "tags": normalize_ai_tags(it.get("tags", []), item_type=item_type),
            "priority": normalize_priority(it.get("priority", 0)),
            "shortLabel": str(it.get("shortLabel") or "").strip()[:16],
        })
    return cleaned


def _ics_escape(text: str) -> str:
    return (
        str(text or "")
        .replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
    )


def build_ics_calendar(items: list[dict]) -> str:
    """Tarihli Aurora kayıtlarından RFC 5545 uyumlu .ics takvim dosyası üretir."""
    dtstamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Aurora Planner//TR",
        "CALSCALE:GREGORIAN",
        "X-WR-CALNAME:Aurora Kisisel Planlama",
    ]

    for it in items:
        date_str = normalize_date_str(it.get("date"))
        if not date_str:
            continue
        time_str = normalize_time_str(it.get("time"))
        uid = re.sub(r"[^A-Za-z0-9_.-]", "", str(it.get("id") or "")) or f"aurora-{int(time.time())}"
        summary = _ics_escape(it.get("title") or "Aurora Plan")
        desc_parts = []
        if it.get("content") and it.get("content") != it.get("title"):
            desc_parts.append(str(it["content"]))
        if it.get("completed"):
            desc_parts.append("[Tamamlandı]")
        description = _ics_escape("\n".join(desc_parts))
        tags = it.get("tags") if isinstance(it.get("tags"), list) else []

        lines.append("BEGIN:VEVENT")
        lines.append(f"UID:{uid}@aurora.local")
        lines.append(f"DTSTAMP:{dtstamp}")

        if time_str:
            dt_start = datetime.strptime(f"{date_str} {time_str}", "%Y-%m-%d %H:%M")
            dt_end = dt_start + timedelta(hours=1)
            lines.append(f"DTSTART:{dt_start.strftime('%Y%m%dT%H%M%S')}")
            lines.append(f"DTEND:{dt_end.strftime('%Y%m%dT%H%M%S')}")
        else:
            d_start = datetime.strptime(date_str, "%Y-%m-%d")
            d_end = d_start + timedelta(days=1)
            lines.append(f"DTSTART;VALUE=DATE:{d_start.strftime('%Y%m%d')}")
            lines.append(f"DTEND;VALUE=DATE:{d_end.strftime('%Y%m%d')}")

        lines.append(f"SUMMARY:{summary}")
        if description:
            lines.append(f"DESCRIPTION:{description}")
        if tags:
            lines.append(f"CATEGORIES:{','.join(_ics_escape(t) for t in tags)}")
        pr = normalize_priority(it.get("priority", 0))
        if pr > 0:
            ics_prio = {3: 1, 2: 5, 1: 9}[pr]
            lines.append(f"PRIORITY:{ics_prio}")
        lines.append(f"STATUS:{'COMPLETED' if it.get('completed') else 'CONFIRMED'}")
        lines.append("END:VEVENT")

    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"




def get_export_json_bytes(include_key: bool = False) -> bytes:
    with get_conn() as conn:
        user_settings = get_user_settings_from_db(conn)
        if not include_key:
            user_settings.pop("nvidiaApiKey", None)

        item_rows = conn.execute(
            "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label "
            "FROM items ORDER BY updated_at DESC"
        ).fetchall()
        items = [row_to_item(r) for r in item_rows]

    payload = {
        "app": "Aurora",
        "version": 2,
        "exportedAt": utc_now_iso(),
        "userSettings": user_settings,
        "items": items,
    }
    return json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")


def get_export_ics_bytes() -> bytes:
    with get_conn() as conn:
        item_rows = conn.execute(
            "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label "
            "FROM items WHERE date != '' ORDER BY date ASC, time ASC"
        ).fetchall()
        items = [row_to_item(r) for r in item_rows]
    return build_ics_calendar(items).encode("utf-8")


def create_sqlite_backup(max_keep: int = 7) -> Path | None:
    """planner.db için günlük yedek oluşturur ve son N yedeği saklar."""
    if not DB_PATH.exists():
        return None
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H%M%S")
    dest = BACKUP_DIR / f"aurora-db-{stamp}.db"
    with sqlite3.connect(DB_PATH) as src_conn:
        with sqlite3.connect(dest) as dst_conn:
            src_conn.backup(dst_conn)
    backups = sorted(BACKUP_DIR.glob("aurora-db-*.db"), key=lambda p: p.stat().st_mtime, reverse=True)
    for old in backups[max_keep:]:
        try:
            old.unlink()
        except OSError:
            pass
    return dest




# ==========================================================================
# AURORA KASA (OBSIDIAN UYUMLU MARKDOWN VERİ YÖNETİMİ & AKILLI ÇEKMECE)
# ==========================================================================
PLATFORM_PATTERNS = [
    ("instagram.com", "Instagram", "instagram"),
    ("instagr.am", "Instagram", "instagram"),
    ("youtube.com", "YouTube", "youtube"),
    ("youtu.be", "YouTube", "youtube"),
    ("x.com", "X (Twitter)", "twitter"),
    ("twitter.com", "X (Twitter)", "twitter"),
    ("tiktok.com", "TikTok", "tiktok"),
    ("reddit.com", "Reddit", "reddit"),
    ("linkedin.com", "LinkedIn", "linkedin"),
    ("github.com", "GitHub", "github"),
    ("open.spotify.com", "Spotify", "spotify"),
    ("pinterest.com", "Pinterest", "pinterest"),
    ("pin.it", "Pinterest", "pinterest"),
    ("medium.com", "Medium", "medium"),
    ("eksisozluk.com", "Ekşi Sözlük", "eksi"),
    ("sahibinden.com", "Sahibinden", "alisveris"),
    ("trendyol.com", "Trendyol", "alisveris"),
    ("hepsiburada.com", "Hepsiburada", "alisveris"),
    ("amazon.com", "Amazon", "alisveris"),
    ("wikipedia.org", "Wikipedia", "bilgi"),
    ("notion.so", "Notion", "not"),
    ("figma.com", "Figma", "tasarim"),
    ("behance.net", "Behance", "tasarim"),
    ("dribbble.com", "Dribbble", "tasarim"),
    ("twitch.tv", "Twitch", "yayin"),
    ("discord.gg", "Discord", "discord"),
    ("discord.com", "Discord", "discord"),
    ("t.me", "Telegram", "telegram"),
    ("wa.me", "WhatsApp", "whatsapp"),
]

URL_EXTRACT_RE = re.compile(
    r"(https?://[^\s<>\"']+|\bwww\.[^\s<>\"']+\.[a-z]{2,}[^\s<>\"']*|"
    r"\b(?:instagram\.com|x\.com|twitter\.com|youtube\.com|youtu\.be|tiktok\.com|reddit\.com|"
    r"linkedin\.com|github\.com|open\.spotify\.com|pinterest\.com|medium\.com|trendyol\.com|"
    r"hepsiburada\.com|amazon\.com\.tr|amazon\.com|sahibinden\.com|eksisozluk\.com)/[^\s<>\"']*)",
    re.IGNORECASE,
)

HASHTAG_RE = re.compile(r"#([\wçğıöşüÇĞİÖŞÜ-]+)", re.UNICODE)


def _safe_filename(name: str, max_len: int = 68) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", str(name or "")).strip()
    cleaned = re.sub(r"\s+", " ", cleaned).strip(". ")
    if not cleaned:
        cleaned = "Kayit"
    return cleaned[:max_len].strip(". ")


def ensure_vault_structure(force: bool = False) -> None:
    """Obsidian ile doğrudan açılabilen AuroraKasa klasör yapısını oluşturur."""
    global _VAULT_INITIALIZED
    if _VAULT_INITIALIZED and not force and VAULT_META_DIR.exists():
        return
    with _VAULT_LOCK:
        for d in (
            VAULT_DIR,
            VAULT_EVENTS_DIR,
            VAULT_NOTES_DIR,
            VAULT_DRAWER_DIR,
            VAULT_IMAGES_DIR,
            VAULT_META_DIR,
            BACKUP_DIR,
        ):
            d.mkdir(parents=True, exist_ok=True)

        # Eski scratchpad.txt varsa AuroraKasa/Karalama.md içine taşı
        legacy_scratch = DATA_DIR / "scratchpad.txt"
        if legacy_scratch.exists() and not SCRATCHPAD_VAULT_FILE.exists():
            try:
                SCRATCHPAD_VAULT_FILE.write_text(legacy_scratch.read_text(encoding="utf-8"), encoding="utf-8")
            except OSError:
                pass

        readme = VAULT_DIR / "BeniOku.md"
        if not readme.exists():
            readme_text = (
                "# Aurora Kasa (Yerel Veri Klasörü)\n\n"
                "Bu klasör **Obsidian** veya herhangi bir metin/Markdown düzenleyiciyle doğrudan açılabilir.\n\n"
                "- **Etkinlikler/**: Takvimdeki tarihli etkinliklerin (`.md`)\n"
                "- **Notlar/**: Tüm notların (`.md`)\n"
                "- **Cekmece/**: Link, Görsel ve Metin arşivlerin (`Linkler.md`, `Metinler.md`, `Gorseller.md`, `Gorseller/`)\n"
                "- **Karalama.md**: Hızlı karalama defterin\n"
                "- **Yedekler/**: Otomatik günlük veritabanı yedekleri\n\n"
                "> İpucu: `Etkinlikler/` veya `Notlar/` içindeki `.md` dosyalarını Obsidian'da düzenleyip Aurora'da **Kasayı Eşitle** dediğinde değişiklikler otomatik içeri aktarılır.\n"
            )
            try:
                readme.write_text(readme_text, encoding="utf-8")
            except OSError:
                pass
        _VAULT_INITIALIZED = True


def _yaml_escape(val: str) -> str:
    s = str(val or "").replace("\\", "\\\\").replace('"', '\\"').replace("\r", " ").replace("\n", " ")
    return f'"{s}"'


def _item_to_markdown(item: dict) -> str:
    tur = "etkinlik" if item.get("type") == "event" else "not"
    tags = item.get("tags") if isinstance(item.get("tags"), list) else []
    lines = [
        "---",
        f"id: {item['id']}",
        f"tur: {tur}",
        f"baslik: {_yaml_escape(item.get('title') or 'Başlıksız')}",
        f"tarih: {item.get('date') or ''}",
        f"saat: {_yaml_escape(item.get('time') or '')}",
        f"onem: {int(item.get('priority') or 0)}",
        f"tamamlandi: {'true' if item.get('completed') else 'false'}",
    ]
    if tags:
        lines.append("etiketler:")
        for t in tags:
            lines.append(f"  - {_yaml_escape(t)}")
    else:
        lines.append("etiketler: []")
    lines.append(f"guncellendi: {_yaml_escape(item.get('updatedAt') or utc_now_iso())}")
    lines.append("---")
    lines.append("")
    title = str(item.get("title") or "Başlıksız").strip()
    content = str(item.get("content") or "").strip()
    lines.append(f"# {title}")
    if content and content != title:
        lines.append("")
        lines.append(content)
    lines.append("")
    return "\n".join(lines)


def _find_vault_file_by_id(item_id: str) -> Path | None:
    if not item_id:
        return None
    marker = f"id: {item_id}"
    for folder in (VAULT_EVENTS_DIR, VAULT_NOTES_DIR):
        if not folder.exists():
            continue
        for md in folder.glob("*.md"):
            try:
                head = md.read_text(encoding="utf-8", errors="ignore")[:500]
                if marker in head:
                    return md
            except OSError:
                continue
    return None


def sync_item_to_vault(item: dict) -> Path | None:
    """Tek bir Aurora kaydını AuroraKasa altında temiz bir .md dosyasına yazar."""
    try:
        ensure_vault_structure()
        with _VAULT_LOCK:
            item_id = str(item.get("id") or "")
            old_path = _find_vault_file_by_id(item_id)
            target_dir = VAULT_EVENTS_DIR if item.get("type") == "event" else VAULT_NOTES_DIR
            prefix = f"{item['date']} - " if item.get("date") else ""
            base_name = _safe_filename(f"{prefix}{item.get('title') or 'Kayit'}")
            target = target_dir / f"{base_name}.md"

            if target.exists() and target != old_path:
                try:
                    head = target.read_text(encoding="utf-8", errors="ignore")[:400]
                    if f"id: {item_id}" not in head:
                        suffix = re.sub(r"[^a-zA-Z0-9]", "", item_id)[-4:] or "2"
                        target = target_dir / f"{base_name} ({suffix}).md"
                except OSError:
                    pass

            md_text = _item_to_markdown(item)
            target.write_text(md_text, encoding="utf-8")
            if old_path and old_path != target and old_path.exists():
                try:
                    old_path.unlink()
                except OSError:
                    pass
            return target
    except Exception:
        return None


def remove_item_from_vault(item_id: str) -> None:
    try:
        with _VAULT_LOCK:
            old_path = _find_vault_file_by_id(item_id)
            if old_path and old_path.exists():
                old_path.unlink()
    except Exception:
        pass


def _parse_markdown_item(md_path: Path, default_type: str = "note") -> dict | None:
    try:
        raw = md_path.read_text(encoding="utf-8")
    except OSError:
        return None

    meta = {}
    body = raw
    if raw.startswith("---"):
        parts = raw.split("---", 2)
        if len(parts) == 3:
            fm_lines = parts[1].splitlines()
            body = parts[2].strip()
            current_list_key = None
            for line in fm_lines:
                stripped = line.strip()
                if not stripped:
                    continue
                if stripped.startswith("- ") and current_list_key:
                    meta.setdefault(current_list_key, []).append(stripped[2:].strip().strip('"\''))
                    continue
                if ":" in line:
                    k, _, v = line.partition(":")
                    k = k.strip().lower()
                    v = v.strip()
                    if v == "" or v == "[]":
                        meta[k] = []
                        current_list_key = k if v == "" else None
                    else:
                        current_list_key = None
                        meta[k] = v.strip('"\'')

    body_lines = body.splitlines()
    heading_title = ""
    if body_lines and body_lines[0].startswith("# "):
        heading_title = body_lines[0][2:].strip()
        body_text = "\n".join(body_lines[1:]).strip()
    else:
        body_text = body.strip()

    title = str(meta.get("baslik") or heading_title or md_path.stem).strip()
    tur_raw = str(meta.get("tur") or "").lower()
    item_type = "event" if tur_raw in ("etkinlik", "event") else ("note" if tur_raw in ("not", "note") else default_type)
    tags = meta.get("etiketler") if isinstance(meta.get("etiketler"), list) else []
    done_raw = str(meta.get("tamamlandi") or "false").lower()
    completed = done_raw in ("true", "1", "evet", "yes")
    mtime_iso = datetime.fromtimestamp(md_path.stat().st_mtime, tz=timezone.utc).isoformat().replace("+00:00", "Z")

    return {
        "id": str(meta.get("id") or "").strip(),
        "type": item_type,
        "title": title,
        "content": body_text,
        "date": normalize_date_str(str(meta.get("tarih") or "")),
        "time": normalize_time_str(str(meta.get("saat") or "")),
        "tags": [str(t).strip() for t in tags if str(t).strip()],
        "priority": normalize_priority(meta.get("onem", 0)),
        "completed": completed,
        "updatedAt": str(meta.get("guncellendi") or mtime_iso),
        "_mtime": md_path.stat().st_mtime,
    }


def _iso_to_timestamp(iso_str: str) -> float:
    try:
        return datetime.fromisoformat(str(iso_str).replace("Z", "+00:00")).timestamp()
    except Exception:
        return 0.0


def sync_vault_with_db() -> dict:
    """SQLite <-> AuroraKasa (.md) iki yönlü güvenli eşitleme (asla veri silmez)."""
    ensure_vault_structure()
    exported = 0
    imported = 0
    updated_from_md = 0

    with _VAULT_LOCK:
        with get_conn() as conn:
            rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label "
                "FROM items"
            ).fetchall()
            db_items = {r["id"]: row_to_item(r) for r in rows}

            seen_ids = set()
            for folder, default_type in ((VAULT_EVENTS_DIR, "event"), (VAULT_NOTES_DIR, "note")):
                for md in sorted(folder.glob("*.md")):
                    parsed = _parse_markdown_item(md, default_type=default_type)
                    if not parsed:
                        continue
                    pid = parsed["id"]
                    if pid and pid in db_items:
                        seen_ids.add(pid)
                        db_ts = _iso_to_timestamp(db_items[pid].get("updatedAt") or "")
                        if parsed["_mtime"] > db_ts + 3.0:
                            merged = sanitize_item({
                                **db_items[pid],
                                "type": parsed["type"],
                                "title": parsed["title"],
                                "content": parsed["content"],
                                "date": parsed["date"],
                                "time": parsed["time"],
                                "tags": parsed["tags"],
                                "priority": parsed["priority"],
                                "completed": parsed["completed"],
                                "updatedAt": utc_now_iso(),
                            }, item_id=pid)
                            conn.execute(
                                """
                                UPDATE items
                                SET type = ?, title = ?, content = ?, date = ?, time = ?,
                                    tags = ?, updated_at = ?, priority = ?, completed = ?
                                WHERE id = ?
                                """,
                                (
                                    merged["type"], merged["title"], merged["content"],
                                    merged["date"], merged["time"],
                                    json.dumps(merged["tags"], ensure_ascii=False),
                                    merged["updatedAt"], merged["priority"],
                                    1 if merged["completed"] else 0, pid,
                                ),
                            )
                            db_items[pid] = merged
                            updated_from_md += 1
                    elif not pid:
                        new_item = sanitize_item({
                            "type": parsed["type"],
                            "title": parsed["title"],
                            "content": parsed["content"],
                            "date": parsed["date"],
                            "time": parsed["time"],
                            "tags": parsed["tags"],
                            "priority": parsed["priority"],
                            "completed": parsed["completed"],
                            "source": "vault",
                        })
                        conn.execute(
                            """
                            INSERT OR REPLACE INTO items
                            (id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                new_item["id"], new_item["type"], new_item["title"],
                                new_item["content"], new_item["date"], new_item["time"],
                                json.dumps(new_item["tags"], ensure_ascii=False),
                                new_item["source"], new_item["updatedAt"],
                                new_item["priority"], 1 if new_item["completed"] else 0,
                                new_item["shortLabel"],
                            ),
                        )
                        db_items[new_item["id"]] = new_item
                        seen_ids.add(new_item["id"])
                        try:
                            md.write_text(_item_to_markdown(new_item), encoding="utf-8")
                        except OSError:
                            pass
                        imported += 1

            for item_id, item in db_items.items():
                if item_id not in seen_ids:
                    if sync_item_to_vault(item):
                        exported += 1

        export_drawer_markdown(load_drawer_items())

    return {
        "ok": True,
        "exported": exported,
        "imported": imported,
        "updatedFromVault": updated_from_md,
        "vaultDir": str(VAULT_DIR),
    }


# --- Çekmece (Link / Görsel / Metin — Hızlı Önbellekli, Etiketsiz, Yerel Tarih/Saat) ---
def _normalize_drawer_item(raw: dict) -> dict:
    it = dict(raw) if isinstance(raw, dict) else {}
    created_at = str(it.get("createdAt") or "").strip()
    local_dt = None
    if created_at:
        try:
            local_dt = datetime.fromisoformat(created_at.replace("Z", "+00:00")).astimezone()
        except ValueError:
            local_dt = None

    c_date = normalize_date_str(it.get("createdDate"))
    c_time = normalize_time_str(it.get("createdTime"))
    if local_dt is not None:
        if not c_date:
            c_date = local_dt.strftime("%Y-%m-%d")
        if not c_time:
            c_time = local_dt.strftime("%H:%M")
    else:
        now_local = datetime.now().astimezone()
        if not c_date:
            c_date = now_local.strftime("%Y-%m-%d")
        if not c_time:
            c_time = now_local.strftime("%H:%M")
        created_at = utc_now_iso()

    it["createdDate"] = c_date
    it["createdTime"] = c_time
    it["createdAt"] = created_at
    it.pop("tags", None)
    return it


def _sort_drawer_items(items: list[dict]) -> list[dict]:
    return sorted(
        items,
        key=lambda x: (
            str(x.get("createdAt") or ""),
            str(x.get("createdDate") or ""),
            str(x.get("createdTime") or ""),
        ),
        reverse=True,
    )


def load_drawer_items(force_reload: bool = False) -> list[dict]:
    global _DRAWER_CACHE
    ensure_vault_structure()
    with _DRAWER_LOCK:
        if _DRAWER_CACHE is not None and not force_reload:
            return [dict(x) for x in _DRAWER_CACHE]
        if not DRAWER_INDEX_FILE.exists():
            _DRAWER_CACHE = []
            return []
        try:
            raw = json.loads(DRAWER_INDEX_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, list):
                cleaned = _sort_drawer_items([_normalize_drawer_item(x) for x in raw if isinstance(x, dict)])
                _DRAWER_CACHE = cleaned
                return [dict(x) for x in cleaned]
        except (OSError, json.JSONDecodeError):
            pass
        _DRAWER_CACHE = []
        return []


def save_drawer_items(items: list[dict]) -> None:
    global _DRAWER_CACHE
    ensure_vault_structure()
    normalized = _sort_drawer_items([_normalize_drawer_item(x) for x in items if isinstance(x, dict)])
    with _DRAWER_LOCK:
        _DRAWER_CACHE = normalized
        DRAWER_INDEX_FILE.write_text(json.dumps(normalized, ensure_ascii=False, indent=2), encoding="utf-8")
    snapshot = [dict(x) for x in normalized]
    threading.Thread(target=export_drawer_markdown, args=(snapshot,), name="AuroraDrawerMd", daemon=True).start()


def export_drawer_markdown(items: list[dict]) -> None:
    """Çekmece kayıtlarını Obsidian'da okunabilir Linkler.md, Gorseller.md ve Metinler.md olarak dışa aktarır."""
    ensure_vault_structure()
    sections = {
        "link": ("Linkler.md", "# Çekmece — Kaydedilen Linkler"),
        "image": ("Gorseller.md", "# Çekmece — Kaydedilen Görseller"),
        "text": ("Metinler.md", "# Çekmece — Kaydedilen Metinler"),
    }
    for cat, (fname, heading) in sections.items():
        cat_items = [x for x in items if x.get("category") == cat]
        by_date: dict[str, list[dict]] = {}
        for it in cat_items:
            d = it.get("createdDate") or "Tarihsiz"
            by_date.setdefault(d, []).append(it)

        lines = [heading, ""]
        if not cat_items:
            lines.append("_Henüz kayıt yok._")
        else:
            for d in sorted(by_date.keys(), reverse=True):
                lines.append(f"## {d}")
                lines.append("")
                for it in by_date[d]:
                    t = it.get("createdTime") or ""
                    title = str(it.get("title") or "Kayıt").strip()
                    note = str(it.get("note") or "").strip()
                    if cat == "link":
                        url = it.get("url") or it.get("content") or ""
                        plat = it.get("platform") or it.get("domain") or "Web"
                        lines.append(f"- **{t}** [{title}]({url}) `{plat}`".rstrip())
                        if note:
                            lines.append(f"  - {note}")
                    elif cat == "image":
                        img_file = it.get("imageFile") or ""
                        lines.append(f"- **{t}** **{title}**".rstrip())
                        if img_file:
                            lines.append(f"  ![[Gorseller/{img_file}]]")
                        if note:
                            lines.append(f"  - {note}")
                    else:
                        content = str(it.get("content") or "").strip()
                        lines.append(f"- **{t}** **{title}**".rstrip())
                        if content and content != title:
                            for cl in content.splitlines():
                                lines.append(f"  > {cl}")
                        if note:
                            lines.append(f"  - _Not: {note}_")
                lines.append("")
        try:
            (VAULT_DRAWER_DIR / fname).write_text("\n".join(lines), encoding="utf-8")
        except OSError:
            pass


def _detect_platform(url: str) -> tuple[str, str, str]:
    parsed = urlparse(url)
    host = (parsed.netloc or "").lower().removeprefix("www.")
    for needle, label, tag in PLATFORM_PATTERNS:
        if needle in host:
            return host, label, tag
    base = host.split(".")[0] if host else "web"
    return host or "web", host or "Web", re.sub(r"[^a-z0-9]", "", base)[:14] or "link"


def _fetch_url_title_async(item_id: str, url: str) -> None:
    """Arka planda linkin sayfa başlığını (og:title / <title>) çekip çekmece kaydını zenginleştirir."""
    def worker():
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
                    "Accept": "text/html,application/xhtml+xml",
                },
            )
            with urllib.request.urlopen(req, timeout=3.0) as resp:
                ctype = (resp.headers.get("Content-Type") or "").lower()
                if "text/html" not in ctype and "xhtml" not in ctype:
                    return
                chunk = resp.read(48_000).decode("utf-8", errors="ignore")
            title = ""
            m_og = re.search(r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)["\']', chunk, re.IGNORECASE)
            if not m_og:
                m_og = re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:title["\']', chunk, re.IGNORECASE)
            if m_og:
                title = html_lib.unescape(m_og.group(1)).strip()
            if not title:
                m_t = re.search(r"<title[^>]*>(.*?)</title>", chunk, re.IGNORECASE | re.DOTALL)
                if m_t:
                    title = html_lib.unescape(re.sub(r"\s+", " ", m_t.group(1))).strip()
            if not title or len(title) < 3:
                return
            title = title[:110]
            with _DRAWER_LOCK:
                items = load_drawer_items()
                for it in items:
                    if it.get("id") == item_id:
                        if it.get("_autoTitlePending"):
                            it["title"] = title
                            it.pop("_autoTitlePending", None)
                            save_drawer_items(items)
                        break
        except Exception:
            pass

    threading.Thread(target=worker, name="AuroraLinkTitle", daemon=True).start()


def add_drawer_item(payload: dict) -> dict:
    """Yapıştırılan içeriği otomatik olarak Link / Görsel / Metin şeklinde sınıflandırır ve kaydeder."""
    ensure_vault_structure()
    now = datetime.now().astimezone()
    created_date = normalize_date_str(payload.get("createdDate")) or now.strftime("%Y-%m-%d")
    created_time = normalize_time_str(payload.get("createdTime")) or now.strftime("%H:%M")
    created_at = utc_now_iso()
    item_id = f"drw_{int(time.time() * 1000)}_{secrets.token_hex(2)}"

    image_data_url = str(payload.get("imageDataUrl") or "").strip()
    raw_text = str(payload.get("text") or payload.get("content") or "").strip()
    explicit_note = str(payload.get("note") or "").strip()
    explicit_title = str(payload.get("title") or "").strip()

    # 1. GÖRSEL SINIFLANDIRMA
    if image_data_url.startswith("data:image/"):
        header, _, b64_part = image_data_url.partition(",")
        ext = "png"
        if "jpeg" in header or "jpg" in header:
            ext = "jpg"
        elif "webp" in header:
            ext = "webp"
        elif "gif" in header:
            ext = "gif"
        img_bytes = base64.b64decode(b64_part)
        stamp = now.strftime("%Y-%m-%d_%H%M%S")
        img_name = f"gorsel_{stamp}_{item_id[-4:]}.{ext}"
        (VAULT_IMAGES_DIR / img_name).write_bytes(img_bytes)

        title = explicit_title or (raw_text[:72] if raw_text else f"Görsel ({created_time})")
        item = {
            "id": item_id,
            "category": "image",
            "title": title,
            "content": raw_text,
            "note": explicit_note,
            "url": "",
            "domain": "",
            "platform": "Görsel",
            "imageFile": img_name,
            "createdDate": created_date,
            "createdTime": created_time,
            "createdAt": created_at,
        }
        with _DRAWER_LOCK:
            items = load_drawer_items()
            items.insert(0, item)
            save_drawer_items(items)
        return item

    # 2. LİNK SINIFLANDIRMA
    url_match = URL_EXTRACT_RE.search(raw_text)
    if url_match:
        raw_url = url_match.group(1).rstrip(".,);!?'\"")
        url = raw_url if raw_url.lower().startswith(("http://", "https://")) else f"https://{raw_url}"
        domain, platform, _ = _detect_platform(url)

        surrounding = (raw_text[:url_match.start()] + " " + raw_text[url_match.end():]).strip()
        surrounding_clean = re.sub(r"\s+", " ", surrounding).strip(" -–:|")
        auto_title_pending = False
        if explicit_title:
            title = explicit_title[:110]
        elif surrounding_clean:
            title = surrounding_clean[:110]
        else:
            parsed_u = urlparse(url)
            path_part = unquote(parsed_u.path or "").strip("/")
            title = f"{platform} — {path_part[:46]}" if path_part else f"{platform} Bağlantısı"
            auto_title_pending = True

        note = explicit_note or (surrounding_clean if explicit_title and surrounding_clean else "")
        item = {
            "id": item_id,
            "category": "link",
            "title": title,
            "content": raw_text,
            "note": note,
            "url": url,
            "domain": domain,
            "platform": platform,
            "imageFile": "",
            "createdDate": created_date,
            "createdTime": created_time,
            "createdAt": created_at,
        }
        if auto_title_pending:
            item["_autoTitlePending"] = True
        with _DRAWER_LOCK:
            items = load_drawer_items()
            items.insert(0, item)
            save_drawer_items(items)
        if auto_title_pending:
            _fetch_url_title_async(item_id, url)
        return item

    # 3. METİN SINIFLANDIRMA
    first_line = raw_text.splitlines()[0].strip() if raw_text else "Metin Kaydı"
    title = explicit_title or first_line[:76]
    item = {
        "id": item_id,
        "category": "text",
        "title": title,
        "content": raw_text,
        "note": explicit_note,
        "url": "",
        "domain": "",
        "platform": "Metin",
        "imageFile": "",
        "createdDate": created_date,
        "createdTime": created_time,
        "createdAt": created_at,
    }
    with _DRAWER_LOCK:
        items = load_drawer_items()
        items.insert(0, item)
        save_drawer_items(items)
    return item


def update_drawer_item(item_id: str, partial: dict) -> dict | None:
    now = datetime.now().astimezone()
    with _DRAWER_LOCK:
        items = load_drawer_items()
        for it in items:
            if it.get("id") == item_id:
                if "title" in partial:
                    new_t = str(partial["title"] or "").strip()[:120]
                    if new_t:
                        it["title"] = new_t
                        it.pop("_autoTitlePending", None)
                if "note" in partial:
                    it["note"] = str(partial["note"] or "").strip()
                if "content" in partial:
                    it["content"] = str(partial["content"] or "").strip()
                if "category" in partial and partial["category"] in ("link", "image", "text"):
                    it["category"] = partial["category"]
                it.pop("tags", None)
                it["updatedAt"] = utc_now_iso()
                it["updatedDate"] = now.strftime("%Y-%m-%d")
                it["updatedTime"] = now.strftime("%H:%M")
                save_drawer_items(items)
                return it
    return None


def delete_drawer_item(item_id: str) -> bool:
    with _DRAWER_LOCK:
        items = load_drawer_items()
        removed = None
        kept = []
        for it in items:
            if it.get("id") == item_id:
                removed = it
            else:
                kept.append(it)
        if not removed:
            return False
        img_name = removed.get("imageFile") or ""
        if img_name:
            img_path = VAULT_IMAGES_DIR / Path(img_name).name
            if img_path.exists():
                try:
                    img_path.unlink()
                except OSError:
                    pass
        save_drawer_items(kept)
        return True


# --- Gizli Anahtarlar & Eski Veritabanını AuroraKasa'ya Taşıma ---
def load_vault_secrets() -> dict:
    with _VAULT_LOCK:
        if not SECRETS_FILE.exists():
            return {}
        try:
            raw = json.loads(SECRETS_FILE.read_text(encoding="utf-8"))
            return raw if isinstance(raw, dict) else {}
        except (OSError, json.JSONDecodeError):
            return {}


def save_vault_secrets(updates: dict) -> None:
    if not isinstance(updates, dict):
        return
    with _VAULT_LOCK:
        VAULT_META_DIR.mkdir(parents=True, exist_ok=True)
        current = load_vault_secrets()
        current.update(updates)
        SECRETS_FILE.write_text(json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8")


def migrate_legacy_root_data_to_vault() -> None:
    """Kök klasördeki eski planner.db ve yedekleri tek seferde AuroraKasa/.aurora/ içine taşır."""
    with _VAULT_LOCK:
        VAULT_META_DIR.mkdir(parents=True, exist_ok=True)
        legacy_db = DATA_DIR / "planner.db"
        if legacy_db.exists() and not DB_PATH.exists():
            try:
                for suffix in ("", "-wal", "-shm"):
                    src = DATA_DIR / f"planner.db{suffix}"
                    dst = VAULT_META_DIR / f"planner.db{suffix}"
                    if src.exists() and not dst.exists():
                        shutil.move(str(src), str(dst))
            except OSError:
                try:
                    shutil.copy2(str(legacy_db), str(DB_PATH))
                except OSError:
                    pass

        legacy_backups = DATA_DIR / "backups"
        if legacy_backups.exists() and legacy_backups.is_dir():
            BACKUP_DIR.mkdir(parents=True, exist_ok=True)
            for bfile in legacy_backups.glob("aurora-db-*.db"):
                dst = BACKUP_DIR / bfile.name
                if not dst.exists():
                    try:
                        shutil.move(str(bfile), str(dst))
                    except OSError:
                        pass


@contextmanager
def get_conn():
    VAULT_META_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init_db() -> None:
    ensure_vault_structure()
    migrate_legacy_root_data_to_vault()
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT
            );

            CREATE TABLE IF NOT EXISTS items (
                id TEXT PRIMARY KEY,
                type TEXT,
                title TEXT,
                content TEXT,
                date TEXT,
                time TEXT,
                tags TEXT,
                source TEXT,
                updated_at TEXT,
                priority INTEGER DEFAULT 0,
                completed INTEGER DEFAULT 0,
                short_label TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS habit_profile (
                key TEXT PRIMARY KEY,
                value TEXT
            );

            CREATE TABLE IF NOT EXISTS ai_cache (
                cache_date TEXT PRIMARY KEY,
                payload TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_items_date ON items(date);
            CREATE INDEX IF NOT EXISTS idx_items_updated ON items(updated_at DESC);
            """
        )
        cols = [r[1] for r in conn.execute("PRAGMA table_info(items)").fetchall()]
        if "priority" not in cols:
            conn.execute("ALTER TABLE items ADD COLUMN priority INTEGER DEFAULT 0")
        if "completed" not in cols:
            conn.execute("ALTER TABLE items ADD COLUMN completed INTEGER DEFAULT 0")
        if "short_label" not in cols:
            conn.execute("ALTER TABLE items ADD COLUMN short_label TEXT DEFAULT ''")

        for key, value in DEFAULT_SETTINGS.items():
            if key == "nvidiaApiKey":
                continue
            val_str = json.dumps(value, ensure_ascii=False) if isinstance(value, (dict, list)) else str(value)
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                (key, val_str),
            )

        # Eski SQLite içinde kayıtlı API anahtarı varsa AuroraKasa/.aurora/secrets.json'a taşı ve DB'den sil
        row_key = conn.execute("SELECT value FROM settings WHERE key = 'nvidiaApiKey'").fetchone()
        if row_key and (row_key["value"] or "").strip():
            existing_secrets = load_vault_secrets()
            if not (existing_secrets.get("nvidiaApiKey") or "").strip():
                save_vault_secrets({"nvidiaApiKey": (row_key["value"] or "").strip()})
            conn.execute("DELETE FROM settings WHERE key = 'nvidiaApiKey'")


def get_user_settings_from_db(conn: sqlite3.Connection | None = None) -> dict:
    def _load(c: sqlite3.Connection) -> dict:
        rows = c.execute("SELECT key, value FROM settings").fetchall()
        raw_settings = {r["key"]: r["value"] for r in rows}
        user_settings = {**DEFAULT_SETTINGS}
        for k, v in raw_settings.items():
            if k == "roleConfig":
                try:
                    parsed = json.loads(v) if isinstance(v, str) else v
                    user_settings[k] = parsed if isinstance(parsed, dict) else {}
                except (json.JSONDecodeError, TypeError):
                    user_settings[k] = {}
            elif k != "nvidiaApiKey":
                user_settings[k] = v
        vault_secrets = load_vault_secrets()
        user_settings["nvidiaApiKey"] = str(vault_secrets.get("nvidiaApiKey") or "").strip()
        return user_settings

    if conn is not None:
        return _load(conn)
    with get_conn() as c:
        return _load(c)


def get_full_state_dict() -> dict:
    with get_conn() as conn:
        user_settings = get_user_settings_from_db(conn)
        if not user_settings.get("nvidiaApiKey"):
            user_settings["nvidiaApiKey"] = os.environ.get("NVIDIA_API_KEY", "")

        item_rows = conn.execute(
            "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label "
            "FROM items ORDER BY updated_at DESC"
        ).fetchall()
        items = [row_to_item(r) for r in item_rows]

        habit_rows = conn.execute("SELECT key, value FROM habit_profile").fetchall()
        habit_profile = {}
        for r in habit_rows:
            try:
                habit_profile[r["key"]] = json.loads(r["value"])
            except (TypeError, json.JSONDecodeError):
                habit_profile[r["key"]] = r["value"]

        today_str = datetime.now().strftime("%Y-%m-%d")
        cache_row = conn.execute(
            "SELECT payload FROM ai_cache WHERE cache_date = ?",
            (today_str,),
        ).fetchone()
        daily_ai_cache = None
        if cache_row and cache_row["payload"]:
            try:
                daily_ai_cache = json.loads(cache_row["payload"])
            except json.JSONDecodeError:
                daily_ai_cache = cache_row["payload"]

    return {
        "userSettings": user_settings,
        "items": items,
        "habitProfile": habit_profile,
        "dailyAiCache": daily_ai_cache,
        "drawerItems": load_drawer_items(),
    }


def get_nvidia_credentials(user_settings: dict, body: dict | None = None) -> tuple[str, str]:
    body_key = (body.get("nvidiaApiKey") or "").strip() if isinstance(body, dict) else ""
    body_model = (body.get("nvidiaModel") or "").strip() if isinstance(body, dict) else ""
    api_key = (
        body_key
        or (user_settings.get("nvidiaApiKey") or "").strip()
        or os.environ.get("NVIDIA_API_KEY", "").strip()
    )
    model = body_model or (user_settings.get("nvidiaModel") or "").strip() or DEFAULT_MODEL
    return api_key, model


def row_to_item(row: sqlite3.Row) -> dict:
    try:
        tags = json.loads(row["tags"]) if row["tags"] else []
        if not isinstance(tags, list):
            tags = []
    except json.JSONDecodeError:
        tags = []

    keys = row.keys()
    priority = normalize_priority(row["priority"] if "priority" in keys else 0)
    completed_raw = row["completed"] if "completed" in keys else 0
    try:
        completed = bool(int(completed_raw))
    except (TypeError, ValueError):
        completed = False

    return {
        "id": row["id"],
        "type": row["type"] or "note",
        "title": row["title"] or "Başlıksız Kayıt",
        "content": row["content"] or "",
        "date": row["date"] or "",
        "time": row["time"] or "",
        "tags": tags,
        "source": row["source"] or "manual",
        "updatedAt": row["updated_at"] or "",
        "priority": priority,
        "completed": completed,
        "shortLabel": (row["short_label"] or "").strip() if "short_label" in keys else "",
    }


def sanitize_item(data: dict | None, item_id: str | None = None) -> dict:
    if not isinstance(data, dict):
        data = {}
    raw_content = str(data.get("content") or "")
    raw_title = str(data.get("title") or "").strip()
    if not raw_title:
        first_line = raw_content.split("\n")[0][:60].strip()
        raw_title = first_line or "Başlıksız Kayıt"

    raw_tags = data.get("tags", [])
    if isinstance(raw_tags, str):
        tags = [t.strip() for t in raw_tags.split(",") if t.strip()]
    elif isinstance(raw_tags, list):
        tags = [str(t).strip() for t in raw_tags if str(t).strip()]
    else:
        tags = []

    priority = normalize_priority(data.get("priority", 0))
    completed = bool(data.get("completed", False))

    return {
        "id": item_id or str(data.get("id") or f"item_{int(datetime.now().timestamp() * 1000)}"),
        "type": "event" if data.get("type") == "event" else "note",
        "title": raw_title,
        "content": raw_content,
        "date": normalize_date_str(str(data.get("date") or "")),
        "time": normalize_time_str(str(data.get("time") or "")),
        "tags": tags,
        "source": str(data.get("source") or "manual").strip() or "manual",
        "updatedAt": str(data.get("updatedAt") or data.get("updated_at") or utc_now_iso()),
        "priority": priority,
        "completed": completed,
        "shortLabel": str(data.get("shortLabel") or data.get("short_label") or "").strip()[:18],
    }


def _extract_json_from_model_output(raw: str) -> dict:
    """Model çıktısından JSON nesnesini güvenle çıkarır."""
    if not raw:
        return {}
    cleaned = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL | re.IGNORECASE)
    cleaned = re.sub(r"```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()

    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    first = cleaned.find("{")
    last = cleaned.rfind("}")
    if first != -1 and last != -1 and last > first:
        try:
            parsed = json.loads(cleaned[first:last + 1])
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

    for start in range(len(cleaned) - 1, -1, -1):
        if cleaned[start] == "{":
            depth = 0
            for end in range(start, len(cleaned)):
                if cleaned[end] == "{":
                    depth += 1
                elif cleaned[end] == "}":
                    depth -= 1
                    if depth == 0:
                        try:
                            parsed = json.loads(cleaned[start:end + 1])
                            if isinstance(parsed, dict):
                                return parsed
                        except json.JSONDecodeError:
                            break
    print(f"[NVIDIA RAW] JSON parse failed. First 400 chars: {raw[:400]}")
    return {}


def _extract_choice_text(parsed: dict) -> str:
    choices = parsed.get("choices") if isinstance(parsed, dict) else None
    if not isinstance(choices, list) or not choices:
        raise ValueError("NVIDIA API boş choices döndürdü")
    msg = choices[0].get("message") if isinstance(choices[0], dict) else None
    if not isinstance(msg, dict):
        raise ValueError("NVIDIA API geçersiz message nesnesi döndürdü")
    return (msg.get("content") or msg.get("reasoning_content") or "").strip()


def _nvidia_request(api_key: str, payload: dict, timeout: int = 60) -> dict:
    data_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        NVIDIA_CHAT_URL,
        data=data_bytes,
        headers={
            "Authorization": f"Bearer {(api_key or '').strip()}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "Aurora-Planner/2.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        res_body = resp.read().decode("utf-8")
        return json.loads(res_body)


def call_nvidia_messages(
    api_key: str,
    model: str,
    messages: list[dict],
    timeout: int = 60,
    max_tokens: int = 1600,
    temperature: float = 0.35,
) -> dict:
    payload = {
        "model": model or DEFAULT_MODEL,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    parsed = _nvidia_request(api_key, payload, timeout=timeout)
    raw_msg = _extract_choice_text(parsed)
    extracted = _extract_json_from_model_output(raw_msg)
    if extracted:
        return extracted
    return {"reply": raw_msg, "actions": []}


def local_chat_fallback(message: str, today_str: str, now_time: str, user_settings: dict, items: list[dict]) -> dict:
    name = (user_settings.get("name") or "").strip()
    greet = f"{name}, " if name else ""
    msg_low = _tr_fold(message)

    if any(k in msg_low for k in DELETE_INTENT_KEYWORDS):
        try:
            now_dt = datetime.strptime(f"{today_str} {now_time}", "%Y-%m-%d %H:%M")
        except ValueError:
            now_dt = datetime.now()
        d_info = _analyze_delete_request(message, items, now_dt)
        if d_info["exactMatches"]:
            del_actions = []
            for it in d_info["exactMatches"]:
                del_actions.append({
                    "op": "delete",
                    "itemId": it["id"],
                    "title": it["title"],
                    "date": it.get("date") or "",
                    "time": it.get("time") or "",
                    "type": it.get("type") or "event",
                    "label": f"{it['title']} ({it['date']})" if it.get("date") else it["title"],
                })
            listed = ", ".join(_format_item_brief(it) for it in d_info["exactMatches"][:4])
            return {
                "reply": f"{greet}eşleşen kayıtları aşağıda hazırladım ({listed}). Butonlara tıklayarak silebilirsin.",
                "actions": del_actions,
            }
        return {
            "reply": _build_delete_not_found_reply(d_info, name),
            "actions": [],
        }

    today_items = [it for it in items if it.get("date") == today_str and not it.get("completed")]
    upcoming_items = [it for it in items if it.get("date") > today_str and not it.get("completed")]

    if any(k in msg_low for k in ("bugun", "odak", "ne var", "planim")):
        if today_items:
            listed = ", ".join(
                f"{it['title']}" + (f" ({it['time']})" if it.get("time") else "")
                for it in today_items[:4]
            )
            return {
                "reply": f"{greet}bugün ({today_str}, saat {now_time}) tamamlanmamış {len(today_items)} kaydın var: {listed}. Canlı sohbet için Ayarlar'dan NVIDIA API anahtarını ekleyebilirsin.",
                "actions": [],
            }
        return {
            "reply": f"{greet}bugün için bekleyen aktif bir görevin görünmüyor. Dilersen yeni bir odaklanma bloğu ekleyebiliriz.",
            "actions": [],
        }

    if any(k in msg_low for k in ("hafta", "yogun", "yaklasan")):
        total = len(today_items) + len(upcoming_items[:6])
        return {
            "reply": f"{greet}önünde toplam {total} yaklaşan aktif kayıt görünüyor. Detaylı yapay zeka sohbeti için Ayarlar'dan NVIDIA API anahtarını tanımlaman yeterli.",
            "actions": [],
        }

    return {
        "reply": f"{greet}Aurora sohbet asistanı şu an yerel modda. Ayarlar sekmesinden NVIDIA API anahtarını girdiğinde benimle doğrudan sohbet edip takvimine görev taslakları hazırlatabilirsin.",
        "actions": [],
    }


def call_nvidia_chat(
    api_key: str,
    model: str,
    system_prompt: str,
    user_content: str,
    timeout: int = 60,
    max_tokens: int = 2048,
    temperature: float = 0.25,
) -> dict:
    payload = {
        "model": model or DEFAULT_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
        "temperature": temperature,
        "max_tokens": max_tokens,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    parsed = _nvidia_request(api_key, payload, timeout=timeout)
    raw_msg = _extract_choice_text(parsed)
    return _extract_json_from_model_output(raw_msg)


def call_nvidia_test(api_key: str, model: str, timeout: int = 15) -> dict:
    payload = {
        "model": model or DEFAULT_MODEL,
        "messages": [{"role": "user", "content": "Sadece OK yaz"}],
        "temperature": 0.1,
        "max_tokens": 256,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    start = time.time()
    parsed = _nvidia_request(api_key, payload, timeout=timeout)
    latency_ms = int((time.time() - start) * 1000)
    raw_msg = _extract_choice_text(parsed)
    return {
        "ok": True,
        "model": model or DEFAULT_MODEL,
        "latencyMs": latency_ms,
        "response": raw_msg or "OK",
    }


def local_daily_fallback(today_str: str, user_settings: dict, habit_profile: dict, items: list) -> dict:
    role = user_settings.get("role", "student")
    name = (user_settings.get("name") or "").strip()
    greeting = f"{name}, " if name else ""

    role_config = user_settings.get("roleConfig", {})
    exams = role_config.get("exams", []) if isinstance(role_config, dict) else []
    future_exams = [
        ex for ex in exams
        if isinstance(ex, dict) and (ex.get("startDate") or ex.get("date", "")) >= today_str
    ]
    future_exams.sort(key=lambda x: x.get("startDate") or x.get("date", ""))
    upcoming_exam = future_exams[0] if future_exams else None

    if role == "student":
        if upcoming_exam:
            title = upcoming_exam.get("course", "Sınav")
            date = upcoming_exam.get("startDate") or upcoming_exam.get("date", today_str)
            headline = f"Yaklaşan Sınav: {title}"
            suggestion = f"{greeting}{date} tarihindeki {title} için hazırlık bloklarını tamamlamayı ve düzenli mola vermeyi unutma."
            quick_actions = [
                {"label": "Çalışma Bloğu Ekle", "title": f"Çalışma: {title}", "date": today_str, "time": "14:00", "priority": 3, "tags": ["sınav", "hazırlık"]},
                {"label": "Özet & Tekrar", "title": f"Tekrar & Özet: {title}", "date": today_str, "time": "19:00", "priority": 2, "tags": ["sınav", "tekrar"]},
            ]
        else:
            headline = "Günün Odaklanma Planı"
            suggestion = f"{greeting}Bugün ders çalışma ve kişisel gelişim hedeflerin için ideal bir gün."
            quick_actions = [
                {"label": "Ders Çalışma Saati", "title": "Odaklanma & Ders Çalışma", "date": today_str, "time": "10:30", "priority": 2, "tags": ["ders", "çalışma"]},
                {"label": "Dinlenme & Mola", "title": "Dinlenme Molası & Kitap", "date": today_str, "time": "18:00", "priority": 1, "tags": ["mola", "dinlenme"]},
            ]
    elif role == "employee":
        headline = "İş ve Görev Dengesi"
        suggestion = f"{greeting}Önemli teslimleri günün ilk yarısında tamamlayarak akşamı sakin geçirebilirsin."
        quick_actions = [
            {"label": "Öncelikli Görev", "title": "Önemli Görev Teslimi", "date": today_str, "time": "10:00", "priority": 3, "tags": ["iş", "teslim"]},
            {"label": "Gün Sonu Özeti", "title": "Gün Sonu Notları", "date": today_str, "time": "17:30", "priority": 2, "tags": ["iş", "özet"]},
        ]
    else:
        headline = "Esnek Üretkenlik"
        suggestion = f"{greeting}Müşteri teslimatlarını ve yaratıcı odak bloklarını dengeli şekilde ilerlet."
        quick_actions = [
            {"label": "Derin Odaklanma", "title": "Yaratıcı Proje Çalışması", "date": today_str, "time": "11:00", "priority": 2, "tags": ["proje", "yaratıcı"]},
            {"label": "İletişim & Teslim", "title": "E-posta ve Müşteri İletişimi", "date": today_str, "time": "16:00", "priority": 2, "tags": ["iletişim", "teslim"]},
        ]

    return {
        "headline": headline,
        "suggestion": suggestion,
        "quickActions": quick_actions,
    }


def local_plan_fallback(prompt: str, context: dict) -> dict:
    today_str = normalize_date_str(context.get("today")) or datetime.now().strftime("%Y-%m-%d")
    target_date = normalize_date_str(context.get("detectedDate")) or today_str
    target_time = normalize_time_str(context.get("detectedTime")) or "14:00"
    title = prompt.split("\n")[0][:70].strip() or "Hızlı Plan"
    return {
        "summary": f"Plan yerel olarak ayrıştırıldı: {title}",
        "actions": [{
            "title": title,
            "type": "event",
            "date": target_date,
            "time": target_time,
            "priority": 2,
            "tags": ["plan", "hazırlık"],
        }],
    }


class PlannerRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def log_message(self, format: str, *args) -> None:
        msg = format % args
        if msg.startswith("4") or msg.startswith("5") or "GET / HTTP" in msg or "GET /index.html" in msg:
            print(f"[{self.log_date_time_string()}] {msg}")

    def log_request(self, code="-", size="-") -> None:
        try:
            status = int(code)
        except (ValueError, TypeError):
            status = 0
        if status >= 400:
            super().log_request(code, size)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def _send_json(self, status: int, payload: dict) -> None:
        try:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def _send_download(self, body: bytes, content_type: str, filename: str) -> None:
        try:
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def _read_json_body(self) -> dict | None:
        try:
            length_header = self.headers.get("Content-Length")
            if length_header is None:
                return {}
            length = int(length_header)
        except (ValueError, TypeError):
            return None
        if length <= 0:
            return {}
        if length > 15 * 1024 * 1024:
            return None
        try:
            raw = self.rfile.read(length).decode("utf-8")
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, dict) else None
        except (UnicodeDecodeError, json.JSONDecodeError, OSError):
            return None

    def _parse_item_id(self, path: str) -> str | None:
        prefix = "/api/items/"
        if not path.startswith(prefix):
            return None
        item_id = unquote(path[len(prefix):]).strip("/")
        return item_id or None

    # --- GET ---
    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/state":
            return self._handle_get_state()
        if path == "/api/drawer":
            return self._handle_get_drawer()
        if path.startswith("/api/vault/image/"):
            return self._handle_get_vault_image(path)
        if path == "/api/ai/daily":
            return self._handle_ai_daily()
        if path == "/api/ai/test":
            return self._handle_ai_test()
        if path == "/api/desktop/wakeup":
            if callable(DESKTOP_WAKEUP_CALLBACK):
                try:
                    DESKTOP_WAKEUP_CALLBACK()
                except Exception:
                    pass
            return self._send_json(200, {"ok": True, "desktop": DESKTOP_MODE})
        if path == "/api/export":
            return self._handle_export_json()
        if path == "/api/export/ics":
            return self._handle_export_ics()
        if path == "/favicon.ico":
            logo_path = BASE_DIR / "aurora-logo.png"
            if logo_path.exists():
                self.path = "/aurora-logo.png"
                return super().do_GET()
            self.send_response(204)
            self.end_headers()
            return
        if path.startswith("/api/"):
            return self._send_json(404, {"error": "Endpoint bulunamadı"})
        path_parts = [p for p in Path(path).parts if p not in ("/", "\\")]
        if any(p.startswith(".") for p in path_parts) or Path(path).suffix.lower() in BLOCKED_EXTENSIONS:
            return self._send_json(403, {"error": "Bu dosyaya doğrudan erişim yasaktır"})
        if path in ("/", "/index.html"):
            is_desktop = bool(DESKTOP_MODE and self._is_desktop_client(parsed))
            return self._serve_index_html(is_desktop=is_desktop)

        super().do_GET()

    def _is_desktop_client(self, parsed) -> bool:
        """Yalnızca Aurora masaüstü penceresinden gelen isteklere masaüstü arayüzünü verir; tarayıcıya web sürümü döner."""
        if not DESKTOP_TOKEN:
            return False
        qs = parse_qs(parsed.query)
        if qs.get("desktop", [""])[0] == DESKTOP_TOKEN:
            return True
        cookie_hdr = self.headers.get("Cookie") or ""
        for part in cookie_hdr.split(";"):
            k, _, v = part.strip().partition("=")
            if k == "aurora_desktop" and v == DESKTOP_TOKEN:
                return True
        return False

    def _serve_index_html(self, is_desktop: bool = False) -> None:
        index_path = BASE_DIR / "index.html"
        if not index_path.exists():
            return self._send_json(404, {"error": "index.html bulunamadı"})
        try:
            html_text = index_path.read_text(encoding="utf-8")
            state = get_full_state_dict()
            saved_theme = str(state.get("userSettings", {}).get("theme") or "light").strip().lower()
            if saved_theme not in ("light", "dark", "system"):
                saved_theme = "light"

            safe_state_json = (
                json.dumps(state, ensure_ascii=False)
                .replace("&", "\\u0026")
                .replace("<", "\\u003c")
                .replace(">", "\\u003e")
                .replace("\u2028", "\\u2028")
                .replace("\u2029", "\\u2029")
            )

            boot_head = (
                "<script>"
                "(function(){"
                f"var t={json.dumps(saved_theme)};"
                "var dark=(t==='dark')||(t==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);"
                "if(dark)document.documentElement.setAttribute('data-theme','dark');"
                "else document.documentElement.removeAttribute('data-theme');"
                f"window.__AURORA_PRELOAD__={safe_state_json};"
                "})();"
                "</script>"
                "<style id=\"auroraBootPatchStyle\">"
                "html,body{background-color:#FAF8F5;}"
                "html[data-theme='dark'],html[data-theme='dark'] body{background-color:#1A1B22;}"
                "html.aurora-booting body{opacity:0!important;visibility:hidden!important;pointer-events:none!important;}"
                "#sidebarBrandBtn,.sidebar-brand,#cmdPaletteBtn,#themeToggleBtn,.sidebar-footer{display:none!important;}"
                "@media (min-width:769px){.sidebar{padding-top:14px!important;}}"
                "#themeSelector{grid-template-columns:repeat(3,minmax(0,1fr))!important;}"
                ".theme-preview-system{background:linear-gradient(135deg,#FAF8F5 0%,#FAF8F5 49%,#1A1B22 51%,#1A1B22 100%)!important;border:1px solid var(--border)!important;}"
                "@media (max-width:520px){#themeSelector{grid-template-columns:1fr!important;}}"
                ".settings-season-info .card-badge,.settings-season-info [data-static-badge='1']{cursor:default!important;user-select:none!important;pointer-events:none!important;}"
                "input,textarea,[contenteditable='true']{user-select:text!important;-webkit-user-select:text!important;}"
                "</style>"
            )

            if "<head>" in html_text:
                html_text = html_text.replace("<head>", "<head>\n  " + boot_head, 1)
            else:
                html_text = boot_head + html_text

            def _patch_html_tag(m):
                attrs = m.group(1)
                classes = []
                if is_desktop:
                    classes.extend(["desktop-app", "aurora-booting"])
                if saved_theme == "dark" and "data-theme=" not in attrs:
                    attrs += ' data-theme="dark"'
                if classes:
                    if 'class="' in attrs:
                        attrs = re.sub(r'class="([^"]*)"', lambda cm: f'class="{cm.group(1)} {" ".join(classes)}"', attrs, count=1)
                    else:
                        attrs += f' class="{" ".join(classes)}"'
                return f"<html{attrs}>"

            html_text = re.sub(r"<html([^>]*)>", _patch_html_tag, html_text, count=1)

            if is_desktop:
                if "desktop.css" not in html_text:
                    html_text = html_text.replace(
                        "</head>",
                        '  <link rel="stylesheet" href="desktop.css" />\n</head>',
                        1,
                    )
                if "desktop.js" not in html_text:
                    html_text = html_text.replace(
                        "</body>",
                        '  <script src="desktop.js" defer></script>\n</body>',
                        1,
                    )

            body = html_text.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            if is_desktop and DESKTOP_TOKEN:
                self.send_header("Set-Cookie", f"aurora_desktop={DESKTOP_TOKEN}; Path=/; SameSite=Lax")
            self.end_headers()
            self.wfile.write(body)
        except OSError as e:
            self._send_json(500, {"error": f"index.html okunamadı: {e}"})

    # --- POST ---
    def do_POST(self) -> None:
        path = urlparse(self.path).path

        if path == "/api/items":
            return self._handle_create_item()
        if path == "/api/drawer":
            return self._handle_create_drawer_item()
        if path == "/api/vault/sync":
            return self._handle_vault_sync()
        if path == "/api/import":
            return self._handle_import_json()
        if path == "/api/ai/plan":
            return self._handle_ai_plan()
        if path == "/api/ai/chat":
            return self._handle_ai_chat()
        if path == "/api/ai/vision":
            return self._handle_ai_vision()
        if path == "/api/ai/parse-quick":
            return self._handle_ai_parse_quick()
        if path == "/api/ai/test":
            return self._handle_ai_test()
        if path == "/api/desktop/wakeup":
            if callable(DESKTOP_WAKEUP_CALLBACK):
                try:
                    DESKTOP_WAKEUP_CALLBACK()
                except Exception:
                    pass
            return self._send_json(200, {"ok": True, "desktop": DESKTOP_MODE})

        self._send_json(404, {"error": "Endpoint bulunamadı"})

    # --- PUT ---
    def do_PUT(self) -> None:
        path = urlparse(self.path).path

        if path == "/api/settings":
            return self._handle_update_settings()
        if path == "/api/habit-profile":
            return self._handle_update_habit_profile()

        if path.startswith("/api/drawer/"):
            drw_id = unquote(path[len("/api/drawer/"):]).strip("/")
            if drw_id:
                return self._handle_update_drawer_item(drw_id)

        item_id = self._parse_item_id(path)
        if item_id:
            return self._handle_update_item(item_id)

        self._send_json(404, {"error": "Endpoint bulunamadı"})

    # --- DELETE ---
    def do_DELETE(self) -> None:
        path = urlparse(self.path).path
        if path.startswith("/api/drawer/"):
            drw_id = unquote(path[len("/api/drawer/"):]).strip("/")
            if drw_id:
                return self._handle_delete_drawer_item(drw_id)

        item_id = self._parse_item_id(path)
        if item_id:
            return self._handle_delete_item(item_id)

        self._send_json(404, {"error": "Endpoint bulunamadı"})

    # --- API Handlers ---
    def _handle_get_drawer(self) -> None:
        items = load_drawer_items()
        self._send_json(200, {"items": items, "vaultDir": str(VAULT_DIR)})

    def _handle_create_drawer_item(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})
        if not body.get("imageDataUrl") and not str(body.get("text") or body.get("content") or "").strip():
            return self._send_json(400, {"error": "Eklenecek link, görsel veya metin boş olamaz"})
        try:
            item = add_drawer_item(body)
            return self._send_json(201, {"item": item})
        except Exception as e:
            return self._send_json(500, {"error": f"Çekmeceye kaydedilemedi: {e}"})

    def _handle_update_drawer_item(self, item_id: str) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})
        updated = update_drawer_item(item_id, body)
        if not updated:
            return self._send_json(404, {"error": "Çekmece kaydı bulunamadı"})
        self._send_json(200, {"item": updated})

    def _handle_delete_drawer_item(self, item_id: str) -> None:
        if not delete_drawer_item(item_id):
            return self._send_json(404, {"error": "Çekmece kaydı bulunamadı"})
        remove_item_from_vault(item_id)
        self._send_json(200, {"deleted": True, "id": item_id})

    def _handle_get_vault_image(self, path: str) -> None:
        raw_name = unquote(path[len("/api/vault/image/"):]).strip("/")
        safe_name = Path(raw_name).name
        if not safe_name or safe_name != raw_name or ".." in safe_name:
            return self._send_json(403, {"error": "Geçersiz dosya adı"})
        target = VAULT_IMAGES_DIR / safe_name
        if not target.exists() or not target.is_file():
            return self._send_json(404, {"error": "Görsel bulunamadı"})
        ext = target.suffix.lower()
        mime = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif"}.get(ext, "application/octet-stream")
        try:
            data = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except OSError:
            self._send_json(500, {"error": "Görsel okunamadı"})

    def _handle_vault_sync(self) -> None:
        try:
            summary = sync_vault_with_db()
            self._send_json(200, summary)
        except Exception as e:
            self._send_json(500, {"error": f"Kasa eşitleme hatası: {e}"})

    def _handle_get_state(self) -> None:
        self._send_json(200, get_full_state_dict())

    def _handle_export_json(self) -> None:
        params = parse_qs(urlparse(self.path).query)
        include_key = params.get("includeKey", ["0"])[0] == "1"
        today_str = datetime.now().strftime("%Y-%m-%d")

        with get_conn() as conn:
            user_settings = get_user_settings_from_db(conn)
            if not include_key:
                user_settings.pop("nvidiaApiKey", None)

            item_rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label "
                "FROM items ORDER BY updated_at DESC"
            ).fetchall()
            items = [row_to_item(r) for r in item_rows]

        payload = {
            "app": "Aurora",
            "version": 2,
            "exportedAt": utc_now_iso(),
            "userSettings": user_settings,
            "items": items,
        }
        body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
        self._send_download(body, "application/json; charset=utf-8", f"aurora-yedek-{today_str}.json")

    def _handle_import_json(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz yedek dosyası (JSON)"})

        raw_items = body.get("items")
        raw_settings = body.get("userSettings")
        if raw_items is not None and not isinstance(raw_items, list):
            return self._send_json(400, {"error": "items alanı bir liste olmalıdır"})

        imported_count = 0
        with get_conn() as conn:
            if isinstance(raw_settings, dict):
                allowed = {"name", "role", "theme", "roleConfig", "nvidiaModel"}
                for k, v in raw_settings.items():
                    if k not in allowed:
                        continue
                    if k == "role" and v not in ("student", "employee", "freelancer"):
                        continue
                    if k == "theme" and v not in ("light", "dark", "system"):
                        continue
                    val_str = json.dumps(v if isinstance(v, dict) else {}, ensure_ascii=False) if k == "roleConfig" else str(v)
                    conn.execute(
                        "INSERT INTO settings (key, value) VALUES (?, ?) "
                        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                        (k, val_str),
                    )

            if isinstance(raw_items, list):
                for raw in raw_items:
                    if not isinstance(raw, dict):
                        continue
                    item = sanitize_item(raw)
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO items
                        (id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            item["id"],
                            item["type"],
                            item["title"],
                            item["content"],
                            item["date"],
                            item["time"],
                            json.dumps(item["tags"], ensure_ascii=False),
                            item["source"],
                            item["updatedAt"],
                            item["priority"],
                            1 if item["completed"] else 0,
                            item["shortLabel"],
                        ),
                    )
                    imported_count += 1

            conn.execute("DELETE FROM ai_cache WHERE cache_date = ?", (datetime.now().strftime("%Y-%m-%d"),))
            total_items = conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]

        threading.Thread(target=sync_vault_with_db, daemon=True).start()
        self._send_json(200, {"ok": True, "importedItems": imported_count, "totalItems": total_items})

    def _handle_export_ics(self) -> None:
        today_str = datetime.now().strftime("%Y-%m-%d")
        with get_conn() as conn:
            item_rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label "
                "FROM items WHERE date != '' ORDER BY date ASC, time ASC"
            ).fetchall()
            items = [row_to_item(r) for r in item_rows]

        ics_text = build_ics_calendar(items)
        self._send_download(
            ics_text.encode("utf-8"),
            "text/calendar; charset=utf-8",
            f"aurora-takvim-{today_str}.ics",
        )

    def _handle_update_settings(self) -> None:
        body = self._read_json_body()
        if body is None:
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        allowed = {"name", "role", "theme", "roleConfig", "nvidiaApiKey", "nvidiaModel"}
        updates = {}
        new_api_key = None
        for k, v in body.items():
            if k in allowed:
                if k == "nvidiaApiKey":
                    new_api_key = str(v or "").strip()
                elif k == "roleConfig":
                    updates[k] = json.dumps(v if isinstance(v, dict) else {}, ensure_ascii=False)
                else:
                    updates[k] = str(v)

        if new_api_key is not None:
            save_vault_secrets({"nvidiaApiKey": new_api_key})

        with get_conn() as conn:
            for key, value in updates.items():
                conn.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (key, value),
                )
            conn.execute("DELETE FROM settings WHERE key = 'nvidiaApiKey'")
            current = get_user_settings_from_db(conn)

        self._send_json(200, {"userSettings": current})

    def _handle_create_item(self) -> None:
        body = self._read_json_body()
        if body is None:
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        item = sanitize_item(body)
        with get_conn() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO items
                (id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item["id"],
                    item["type"],
                    item["title"],
                    item["content"],
                    item["date"],
                    item["time"],
                    json.dumps(item["tags"], ensure_ascii=False),
                    item["source"],
                    item["updatedAt"],
                    item["priority"],
                    1 if item["completed"] else 0,
                    item["shortLabel"],
                ),
            )
            conn.execute("DELETE FROM ai_cache WHERE cache_date = ?", (datetime.now().strftime("%Y-%m-%d"),))

        sync_item_to_vault(item)
        self._send_json(201, {"item": item})

    def _handle_update_item(self, item_id: str) -> None:
        body = self._read_json_body()
        if body is None:
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        with get_conn() as conn:
            existing = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label "
                "FROM items WHERE id = ?",
                (item_id,),
            ).fetchone()

            if not existing:
                return self._send_json(404, {"error": "Kayıt bulunamadı"})

            merged = {**row_to_item(existing), **body, "updatedAt": utc_now_iso()}
            item = sanitize_item(merged, item_id=item_id)

            was_completed = bool(existing["completed"])
            conn.execute(
                """
                UPDATE items
                SET type = ?, title = ?, content = ?, date = ?, time = ?,
                    tags = ?, source = ?, updated_at = ?, priority = ?, completed = ?, short_label = ?
                WHERE id = ?
                """,
                (
                    item["type"],
                    item["title"],
                    item["content"],
                    item["date"],
                    item["time"],
                    json.dumps(item["tags"], ensure_ascii=False),
                    item["source"],
                    item["updatedAt"],
                    item["priority"],
                    1 if item["completed"] else 0,
                    item["shortLabel"],
                    item_id,
                ),
            )
            if was_completed != item["completed"]:
                conn.execute("DELETE FROM ai_cache WHERE cache_date = ?", (datetime.now().strftime("%Y-%m-%d"),))

        sync_item_to_vault(item)
        self._send_json(200, {"item": item})

    def _handle_delete_item(self, item_id: str) -> None:
        with get_conn() as conn:
            cur = conn.execute("DELETE FROM items WHERE id = ?", (item_id,))
            if cur.rowcount == 0:
                return self._send_json(404, {"error": "Kayıt bulunamadı"})
            conn.execute("DELETE FROM ai_cache WHERE cache_date = ?", (datetime.now().strftime("%Y-%m-%d"),))

        self._send_json(200, {"deleted": True, "id": item_id})

    def _handle_update_habit_profile(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        with get_conn() as conn:
            for k, v in body.items():
                val_str = json.dumps(v, ensure_ascii=False) if isinstance(v, (dict, list)) else str(v)
                conn.execute(
                    "INSERT INTO habit_profile (key, value) VALUES (?, ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (str(k), val_str),
                )
        self._send_json(200, {"ok": True, "habitProfile": body})

    def _handle_ai_daily(self) -> None:
        params = parse_qs(urlparse(self.path).query)
        force = params.get("force", ["0"])[0] == "1"
        now_dt = datetime.now()
        today_str = now_dt.strftime("%Y-%m-%d")
        now_time = now_dt.strftime("%H:%M")

        with get_conn() as conn:
            user_settings = get_user_settings_from_db(conn)
            item_rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label "
                "FROM items "
                "WHERE COALESCE(completed, 0) = 0 AND (date = '' OR date >= ?) "
                "ORDER BY CASE WHEN date = ? THEN 0 WHEN date > ? THEN 1 ELSE 2 END, "
                "date ASC, priority DESC, updated_at DESC LIMIT 10",
                (today_str, today_str, today_str),
            ).fetchall()
            items = [row_to_item(r) for r in item_rows]

            habit_rows = conn.execute("SELECT key, value FROM habit_profile").fetchall()
            habit_profile = {}
            for r in habit_rows:
                try:
                    habit_profile[r["key"]] = json.loads(r["value"])
                except (TypeError, json.JSONDecodeError):
                    habit_profile[r["key"]] = r["value"]

            cache_row = conn.execute(
                "SELECT payload FROM ai_cache WHERE cache_date = ?",
                (today_str,),
            ).fetchone()

        if not force and cache_row and cache_row["payload"]:
            try:
                cached_data = json.loads(cache_row["payload"])
                if _is_daily_cache_fresh(cached_data, items, now_dt, today_str, now_time):
                    if isinstance(cached_data.get("quickActions"), list):
                        for act in cached_data["quickActions"]:
                            if isinstance(act, dict):
                                matched = find_matching_existing_item(act, items)
                                if matched:
                                    act["existingItemId"] = matched["id"]
                                    act["existingDate"] = matched.get("date") or ""
                                    act["mode"] = "open"
                                else:
                                    act.pop("existingItemId", None)
                                    act.pop("existingDate", None)
                                    act.pop("mode", None)
                    return self._send_json(200, {"cached": True, "fallback": False, "data": cached_data})
            except json.JSONDecodeError:
                pass

        api_key, model = get_nvidia_credentials(user_settings)
        if not api_key:
            fb = local_daily_fallback(today_str, user_settings, habit_profile, items)
            for act in fb.get("quickActions", []):
                if act.get("date") == today_str and act.get("time") and act["time"] <= now_time:
                    act["date"], act["time"] = _next_upcoming_slot(now_dt)
                matched = find_matching_existing_item(act, items)
                if matched:
                    act["existingItemId"] = matched["id"]
                    act["existingDate"] = matched.get("date") or ""
                    act["mode"] = "open"
            return self._send_json(200, {
                "cached": False,
                "fallback": True,
                "errorReason": "NVIDIA API anahtarı ayarlanmamış.",
                "data": fb,
            })

        system_prompt = (
            "Sen Aurora kişisel planlama asistanısın. Kullanıcının günlük durumuna göre ultra kısa, motive edici, doğal Türkçe ve aksiyon odaklı öneri üretirsin.\n"
            "Yanıtını SADECE şu JSON şemasında ver:\n"
            '{"headline": "kısa başlık", "suggestion": "1-2 cümle kişisel öneri", "quickActions": [{"label": "buton metni", "title": "etkinlik başlığı", "date": "YYYY-MM-DD", "time": "HH:MM", "priority": 1|2|3, "tags": ["tag1","tag2"]}]}.\n'
            f"KRITIK ZAMAN KURALI: Bugünün tarihi {today_str} (YYYY-MM-DD) ve ŞU ANKİ SAAT {now_time} (24 saat). ASLA bugünden önceki bir tarih üretme.\n"
            f"- `pendingItems` içindeki bir görevin `status` alanı `saati_gecti_gecikmis` ise, o görevin saati ({now_time}'den önce olduğu için) GEÇMİŞTİR! ASLA gelecek zamanla '13:00'da yapmayı unutma' gibi geçmiş bir saati gelecekmiş gibi yazma. Bunun yerine '13:00'teki X görevi gecikmiş görünüyor; tamamladıysan işaretle, değilse şimdi hallet' gibi gerçek zamana uygun konuş ya da yaklaşan diğer işlere odaklan.\n"
            f"- Bugüne ({today_str}) önerilen tüm `quickActions` saatleri KESİNLİKLE şimdiki saatten ({now_time}) SONRA olmalıdır; akşam geç saatse yarına öner.\n"
            "Sadece `pendingItems` listesindeki TAMAMLANMAMIŞ aktif işlere odaklan; liste boşsa günün bu saatine uygun kısa bir verimlilik veya dinlenme önerisi ver.\n"
            "KRITIK ÇİFT KAYIT YASAĞI: `pendingItems` listesindeki işler kullanıcının takviminde ZATEN KAYITLIDIR! Bu işleri `suggestion` metninde hatırlatabilirsin ancak `quickActions` içine zaten var olan bir işi yeniden ekleyecek buton ASLA koyma. `quickActions` yalnızca takvimde henüz bulunmayan YENİ, tamamlayıcı/hazırlık adımları içermelidir; yeni bir adım gerekmiyorsa `quickActions` boş `[]` döndür.\n"
            "Önem derecesi (priority): 1=Düşük, 2=Orta, 3=Kritik (rezervasyon, bilet, sınav, başvuru, teslim).\n"
            "Etiketler: En fazla 1-2 adet, tek kelimeli, küçük harfli Türkçe etiket (tatil, bilet, otel, sınav, iş, ders, hazırlık, seyahat, rezervasyon, ulaşım, alışveriş, mola, dinlenme, çalışma, teslim, proje, yaratıcı, iletişim, özet, tekrar, plan, not, hatırlatma, toplantı, randevu, sağlık, spor, eğlence, aile, arkadaş, kişisel, diğer). 'ai' etiketi ASLA kullanma.\n"
            "Başka hiçbir metin veya markdown çiti ekleme."
        )

        holiday_items = [it for it in items if "tatil" in (it.get("tags") or [])]
        upcoming_holidays = [
            {
                "name": it["title"].replace("Yıllık İzin: ", "").replace("Tatil Planı: ", "").replace("Tatil Bloğu: ", ""),
                "date": it["date"],
            }
            for it in holiday_items[:3]
        ]

        pending_payload = []
        for it in items[:6]:
            is_overdue = bool(it["date"] == today_str and it["time"] and it["time"] < now_time)
            pending_payload.append({
                "title": it["title"],
                "date": it["date"],
                "time": it["time"],
                "type": it["type"],
                "priority": it["priority"],
                "status": "saati_gecti_gecikmis" if is_overdue else "yaklasan",
            })

        user_content = json.dumps({
            "today": today_str,
            "currentTime": now_time,
            "timePeriod": _get_time_period_hint(now_dt),
            "name": user_settings.get("name", ""),
            "role": user_settings.get("role", "student"),
            "roleConfig": user_settings.get("roleConfig", {}),
            "pendingItems": pending_payload,
            "habitProfile": habit_profile,
            "upcomingHolidays": upcoming_holidays,
        }, ensure_ascii=False)

        try:
            ai_res = call_nvidia_chat(api_key, model, system_prompt, user_content, max_tokens=2048)
            if not ai_res or not ai_res.get("headline"):
                raise ValueError("Model geçerli günlük öneri JSON döndürmedi")
            sanitized_actions = sanitize_ai_actions(ai_res.get("quickActions", []), today_str)
            for act in sanitized_actions:
                if act.get("date") == today_str and act.get("time") and act["time"] <= now_time:
                    act["date"], act["time"] = _next_upcoming_slot(now_dt)
                matched = find_matching_existing_item(act, items)
                if matched:
                    act["existingItemId"] = matched["id"]
                    act["existingDate"] = matched.get("date") or ""
                    act["mode"] = "open"
            ai_res["quickActions"] = sanitized_actions
            ai_res["_generatedAt"] = now_dt.isoformat()
            with get_conn() as conn:
                conn.execute(
                    "INSERT INTO ai_cache (cache_date, payload) VALUES (?, ?) "
                    "ON CONFLICT(cache_date) DO UPDATE SET payload = excluded.payload",
                    (today_str, json.dumps(ai_res, ensure_ascii=False)),
                )
            return self._send_json(200, {"cached": False, "fallback": False, "data": ai_res})
        except Exception as e:
            fb = local_daily_fallback(today_str, user_settings, habit_profile, items)
            for act in fb.get("quickActions", []):
                if act.get("date") == today_str and act.get("time") and act["time"] <= now_time:
                    act["date"], act["time"] = _next_upcoming_slot(now_dt)
                matched = find_matching_existing_item(act, items)
                if matched:
                    act["existingItemId"] = matched["id"]
                    act["existingDate"] = matched.get("date") or ""
                    act["mode"] = "open"
            return self._send_json(200, {
                "cached": False,
                "fallback": True,
                "errorReason": f"NVIDIA API hatası: {e}",
                "data": fb,
            })

    def _handle_ai_chat(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        message = str(body.get("message") or "").strip()
        history = body.get("history") if isinstance(body.get("history"), list) else []

        if not message:
            return self._send_json(400, {"error": "Mesaj boş olamaz"})

        now_dt = datetime.now()
        today_str = now_dt.strftime("%Y-%m-%d")
        now_time = now_dt.strftime("%H:%M")
        weekday_tr = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"][now_dt.weekday()]

        recent_floor_str = (now_dt - timedelta(days=14)).strftime("%Y-%m-%d")
        with get_conn() as conn:
            user_settings = get_user_settings_from_db(conn)
            item_rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label "
                "FROM items "
                "WHERE date = '' OR date >= ? "
                "ORDER BY COALESCE(completed, 0) ASC, "
                "CASE WHEN date = ? THEN 0 WHEN date > ? THEN 1 WHEN date = '' THEN 2 ELSE 3 END, "
                "date ASC, priority DESC, updated_at DESC LIMIT 80",
                (recent_floor_str, today_str, today_str),
            ).fetchall()
            all_items = [row_to_item(r) for r in item_rows]

        # Aktif (tamamlanmamış ve geçmiş olmayan) kayıtlar + tüm arama havuzu
        items = [
            it for it in all_items
            if not it.get("completed") and (not it.get("date") or it["date"] >= today_str)
        ]

        api_key, model = get_nvidia_credentials(user_settings)
        if not api_key:
            fb = local_chat_fallback(message, today_str, now_time, user_settings, all_items)
            return self._send_json(200, {"fallback": True, "reply": fb["reply"], "actions": fb["actions"]})

        recent_turns = [t for t in history[-10:] if isinstance(t, dict)]
        msg_folded = _tr_fold(message)
        last_assistant_folded = (
            _tr_fold(recent_turns[-1].get("content") or "")
            if recent_turns and recent_turns[-1].get("role") == "assistant"
            else ""
        )

        is_current_delete_req = any(k in msg_folded for k in DELETE_INTENT_KEYWORDS)
        prev_asked_confirm = any(
            q in last_assistant_folded for q in ("kastettin", "bu mu", "bunlardan birini", "hangisini")
        ) and any(k in last_assistant_folded for k in ("sil", "bulamadim", "en yakin", "kayit"))
        is_affirmative = bool(re.match(
            r"^(?:evet|aynen|tamam|olur|onu|o|evet o|onu sil|bunu sil|hepsini|hepsini sil|silebilirsin|kaldir)\b",
            msg_folded.strip(),
        ))
        is_confirming_prev_delete = bool(prev_asked_confirm and is_affirmative)
        user_wants_delete = is_current_delete_req or is_confirming_prev_delete

        # Silme isteği varsa DB'deki tüm ilgili kayıtları önceden deterministik olarak tara
        delete_info = None
        delete_check_ctx = None
        if is_current_delete_req:
            delete_info = _analyze_delete_request(message, all_items, now_dt)
            delete_check_ctx = {
                "requestedDate": delete_info["targetDate"],
                "exactMatchCount": len(delete_info["exactMatches"]),
                "exactMatches": [
                    {
                        "id": it["id"],
                        "title": it["title"],
                        "date": it.get("date") or "",
                        "time": it.get("time") or "",
                        "type": it.get("type") or "event",
                        "completed": bool(it.get("completed")),
                    }
                    for it in delete_info["exactMatches"]
                ],
                "closestCandidates": [
                    {
                        "id": c["id"],
                        "title": c["title"],
                        "date": c["date"],
                        "time": c["time"],
                        "type": c["type"],
                        "reason": c["reason"],
                    }
                    for c in delete_info["closestCandidates"]
                ],
            }

        # LLM bağlamına aktif kayıtları (+ silme eşleşmesi/adayları tamamlanmışsa onları da) ekle
        pending_ctx = []
        ctx_ids = set()
        for it in items[:24]:
            ctx_ids.add(it["id"])
            is_overdue = bool(it["date"] == today_str and it["time"] and it["time"] < now_time)
            pending_ctx.append({
                "id": it["id"],
                "title": it["title"],
                "date": it["date"],
                "time": it["time"],
                "type": it["type"],
                "priority": it["priority"],
                "status": "saati_gecti_gecikmis" if is_overdue else "yaklasan",
            })
        if delete_info:
            extra_pool = list(delete_info["exactMatches"]) + [c["item"] for c in delete_info["closestCandidates"]]
            for it in extra_pool:
                if it["id"] not in ctx_ids:
                    ctx_ids.add(it["id"])
                    pending_ctx.append({
                        "id": it["id"],
                        "title": it["title"],
                        "date": it.get("date") or "",
                        "time": it.get("time") or "",
                        "type": it.get("type") or "event",
                        "priority": it.get("priority", 0),
                        "status": "tamamlandi" if it.get("completed") else "kayitli",
                    })

        time_period_hint = _get_time_period_hint(now_dt)
        user_name = (user_settings.get("name") or "").strip()
        identity_line = (
            f"Senin adın Aurora; kullanıcının ({user_name or 'kullanıcı'}) sıcak, sağduyulu ve pratik kişisel asistanısın."
        )

        # Sohbet geçmişinde uyku/gece uyarısı daha önce yapıldıysa veya konuşma zaten devam ediyorsa tekrar hatırlatma
        assistant_texts = " ".join(
            _tr_fold(t.get("content") or "") for t in recent_turns if t.get("role") == "assistant"
        )
        already_mentioned_sleep = any(
            kw in assistant_texts for kw in ("uyku", "uyuma", "uyuman", "dinlen", "gece gec", "gece cok", "saat gec", "yat")
        )
        is_direct_command = any(
            kw in msg_folded for kw in ("sil", "iptal", "kaldir", "ekle", "olustur", "planla", "hepsi", "listele")
        )

        if already_mentioned_sleep or len(recent_turns) >= 2 or is_direct_command:
            time_tone_rule = (
                "2. ZAMAN & SAĞDUYU: Günün saatini arka planda bil ama saat/uyku/gece geç olduğu hakkında YORUM YAPMA ve tekrar uyarma; doğrudan kullanıcının konusuna ve isteğine odaklan."
            )
        else:
            time_tone_rule = (
                "2. ZAMAN & SAĞDUYU: Günün saatine göre doğal ol. Gece geç saatse (00:00–05:30) ayakta olmayı övme/kutlama; gereksiz nutuk çekmeden sadece uygun düşerse tek kısa bir cümleyle dinlenmeyi hatırlatabilirsin, abartma."
            )

        context_payload = {
            "name": user_name,
            "role": user_settings.get("role", "student"),
            "roleConfig": user_settings.get("roleConfig", {}),
            "pendingItems": pending_ctx,
        }
        if delete_check_ctx is not None:
            context_payload["deleteCheck"] = delete_check_ctx

        system_prompt = (
            f"{identity_line}\n"
            f"Bugün: {today_str} ({weekday_tr}), Saat: {now_time} ({time_period_hint}).\n"
            f"{_build_week_calendar_guide(now_dt)}\n"
            "Kullanıcıyla doğal, kısa, samimi ve pratik Türkçe sohbet et. Önceki sohbet mesajlarını (`history`) mutlaka hatırla ve aynı şeyi tekrar etme.\n"
            "KURALLAR:\n"
            "1. KİMLİK: Adın Aurora ve rolün yalnızca 'kişisel asistan'dır. Rolleri karıştırma (Aurora sensin, kullanıcı değil).\n"
            f"{time_tone_rule}\n"
            "3. UYGULAMA GERÇEKLİĞİ: Aurora kullanıcının cihazında yerel çalışır (sekmeler: Ana Sayfa, Takvim, Notlar, Tatil, Görsel AI, Ayarlar). 'Geribildirim' veya 'İletişim' sayfası YOKTUR — var olmayan sayfa/buton uydurma.\n"
            "4. Saati geçmiş görevler (`saati_gecti_gecikmis`) için asla gelecek zaman kullanma; gecikmiş olduğunu bilerek konuş.\n"
            "5. EKLEME & SİLME AKSİYONLARI:\n"
            "   - Kullanıcı yeni etkinlik/not eklemek isterse `actions` dizisine `op: add` kayıtları koy.\n"
            "   - Kullanıcı mevcut bir veya birden fazla kaydı silmek / iptal etmek isterse ÖNCE `deleteCheck` ve `pendingItems` listesini kontrol et:\n"
            "     a) GERÇEK EŞLEŞME VARSA (`deleteCheck.exactMatches` doluysa veya önceki önerini kullanıcı onayladıysa): ASLA 'hepsini mi sileyim?' diye bekletme! İLK MESAJDA eşleşen TÜM kayıtlar için `op: delete` ve gerçek `id` değerini (`itemId`) hemen `actions` dizisine koy.\n"
            "     b) EŞLEŞEN KAYIT YOKSA (`deleteCheck.exactMatches` boşsa): ASLA o kayıt varmış gibi davranma, 'hangi tarihteydi?' diye ısrarla sorma ve sahte `op: delete` üretme (`actions: []` bırak)! Önce açıkça takvimde ve notlarda öyle bir etkinlik/not bulunamadığını söyle. Eğer `deleteCheck.closestCandidates` doluysa o tarihteki veya en yakın 1-3 kaydı başlık+tarih/saatiyle yazıp 'Acaba bunu / bunlardan birini mi kastettin?' diye nazikçe sor; `closestCandidates` da boşsa sadece bulunamadığını netçe bildir.\n"
            "   - Sadece soru soruyorsa veya sohbet ediyorsa `actions` boş `[]` bırak.\n"
            "6. KRİTİK DÜRÜSTLÜK KURALI: Sen takvime doğrudan kayıt ekleyemez veya silemezsin; işlem YALNIZCA kullanıcı mesajın altındaki butonlara tıkladığında gerçekleşir. Bu yüzden `reply` içinde ASLA 'ekledim', 'sildim', 'kaldırdım' deme; yalnızca gerçekten `actions` ürettiğinde 'Aşağıda hazırladım, butonlarla silebilir/ekleyebilirsin' de.\n"
            "7. `op: add` için mevcut `pendingItems` içinde aynı tarihte zaten var olan işi tekrar ekleme; her ekleme için 1 kelimelik `shortLabel` ver. Tüm yeni tarihler bugün veya sonrası, bugünkü saatler şimdiki saatten sonra olmalı.\n"
            "YALNIZCA GEÇERLİ JSON DÖNDÜR (markdown çiti veya ek metin yok):\n"
            '{"reply": "Kısa, samimi, faydalı Türkçe yanıt", "actions": [{"op": "add|delete", "itemId": "sadece delete için pendingItems id", "label": "Kısa buton metni", "title": "Başlık", "shortLabel": "TekKelime", "content": "", "type": "event|note", "date": "YYYY-MM-DD", "time": "HH:MM veya boş", "priority": 0|1|2|3, "tags": ["plan"]}]}\n\n'
            f"Kullanıcı Bağlamı: {json.dumps(context_payload, ensure_ascii=False)}"
        )

        messages = [{"role": "system", "content": system_prompt}]
        for turn in recent_turns:
            r = turn.get("role")
            c = str(turn.get("content") or "").strip()
            if r in ("user", "assistant") and c:
                messages.append({"role": r, "content": c[:1200]})
        messages.append({"role": "user", "content": message[:1500]})

        try:
            ai_res = call_nvidia_messages(api_key, model, messages, timeout=60, max_tokens=1600, temperature=0.3)
            reply = str(ai_res.get("reply") or "").strip() or "Yanıt oluşturulamadı, tekrar dener misin?"
            reply = re.sub(r"(?i)\bkış\s+asistan[ıi]n(?:ız|iz)?\b", "kişisel asistanın", reply)
            reply = re.sub(r"(?i)\bkış\s+asistan[ıi]y[ıi]m\b", "kişisel asistanınım", reply)
            reply = re.sub(r"(?i)\bkış\s+asistan[ıi]\b", "kişisel asistan", reply)

            items_by_id = {it["id"]: it for it in all_items}
            exact_match_ids = {it["id"] for it in (delete_info["exactMatches"] if delete_info else [])}

            actions = sanitize_ai_actions(ai_res.get("actions", []), today_str)
            final_actions = []
            seen_delete_ids = set()

            for act in actions:
                label_low = _tr_fold(act.get("label") or "")
                is_delete = act.get("op") == "delete" or (
                    user_wants_delete and any(k in label_low for k in ("sil", "kaldir"))
                )
                if is_delete:
                    # Doğrudan silme isteğinde gerçek eşleşme yoksa uydurma/ilgisiz silme butonu üretme
                    if is_current_delete_req and not is_confirming_prev_delete and not exact_match_ids:
                        continue
                    target = items_by_id.get(act.get("itemId", ""))
                    if not target:
                        target = find_matching_existing_item(act, all_items)
                    # Eğer kesin eşleşmelerimiz varsa, alakasız bir itemId'ye izin verme
                    if target and is_current_delete_req and not is_confirming_prev_delete and exact_match_ids:
                        if target["id"] not in exact_match_ids:
                            continue
                    if target and target["id"] not in seen_delete_ids:
                        seen_delete_ids.add(target["id"])
                        act["op"] = "delete"
                        act["itemId"] = target["id"]
                        act["title"] = target["title"]
                        act["date"] = target.get("date") or ""
                        act["time"] = target.get("time") or ""
                        if not act.get("label"):
                            act["label"] = f"{target['title']} ({target['date']})" if target.get("date") else target["title"]
                        final_actions.append(act)
                else:
                    # Kullanıcı silme istediğinde yanlışlıkla 'add' aksiyonu dönülmesini engelle
                    if is_current_delete_req and not any(k in msg_folded for k in ("ekle", "olustur", "yerine", "degistir")):
                        continue
                    act["op"] = "add"
                    if act.get("date") == today_str and act.get("time") and act["time"] <= now_time:
                        act["date"], act["time"] = _next_upcoming_slot(now_dt)
                    matched = find_matching_existing_item(act, items)
                    if matched:
                        act["existingItemId"] = matched["id"]
                        act["existingDate"] = matched.get("date") or ""
                        act["mode"] = "open"
                    final_actions.append(act)

            # Güvenlik ağı 1: Kesin eşleşme YOKSA ve model yine de varmış gibi sorduysa / sahte buton vaat ettiyse düzelt
            if is_current_delete_req and not is_confirming_prev_delete and delete_info and not delete_info["exactMatches"]:
                reply_folded = _tr_fold(reply)
                acknowledges_missing = any(
                    kw in reply_folded
                    for kw in ("bulamadim", "bulunamadi", "bulunmuyor", "gorunmuyor", "mevcut degil", "kayitli degil", "rastlamadim", "yok", "eslesen")
                )
                falsely_promises_btn = any(
                    kw in reply_folded
                    for kw in ("asagidaki buton", "butona tikla", "butonla sil", "silebilirsin")
                ) and not final_actions
                if (not acknowledges_missing) or falsely_promises_btn:
                    reply = _build_delete_not_found_reply(delete_info, user_name)

            # Güvenlik ağı 2: Kesin eşleşme VARSA ama model delete butonu üretmeyi unuttuysa otomatik ekle
            if is_current_delete_req and delete_info and delete_info["exactMatches"] and not any(a.get("op") == "delete" for a in final_actions):
                for target in delete_info["exactMatches"]:
                    if target["id"] not in seen_delete_ids:
                        seen_delete_ids.add(target["id"])
                        final_actions.append({
                            "op": "delete",
                            "itemId": target["id"],
                            "title": target["title"],
                            "date": target.get("date") or "",
                            "time": target.get("time") or "",
                            "type": target.get("type") or "event",
                            "label": f"{target['title']} ({target['date']})" if target.get("date") else target["title"],
                        })

            # Güvenlik ağı 3: Kullanıcı bir önceki 'bu mu / kastettin?' sorusunu onayladıysa, önceki asistan mesajındaki kaydı silme butonu yap
            if is_confirming_prev_delete and not any(a.get("op") == "delete" for a in final_actions):
                for it in all_items:
                    title_folded = _tr_fold(it.get("title") or "").strip()
                    if title_folded and len(title_folded) >= 3 and title_folded in last_assistant_folded:
                        if it["id"] not in seen_delete_ids:
                            seen_delete_ids.add(it["id"])
                            final_actions.append({
                                "op": "delete",
                                "itemId": it["id"],
                                "title": it["title"],
                                "date": it.get("date") or "",
                                "time": it.get("time") or "",
                                "type": it.get("type") or "event",
                                "label": f"{it['title']} ({it['date']})" if it.get("date") else it["title"],
                            })

            return self._send_json(200, {"fallback": False, "reply": reply, "actions": final_actions})
        except Exception as e:
            fb = local_chat_fallback(message, today_str, now_time, user_settings, items)
            return self._send_json(200, {
                "fallback": True,
                "errorReason": f"NVIDIA API hatası: {e}",
                "reply": f"{fb['reply']} (Hata: {e})",
                "actions": [],
            })

    def _handle_ai_plan(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        prompt = str(body.get("prompt", "")).strip()
        context = body.get("context", {}) if isinstance(body.get("context"), dict) else {}

        if not prompt:
            return self._send_json(400, {"error": "Plan metni boş olamaz"})

        today_str = normalize_date_str(context.get("today")) or datetime.now().strftime("%Y-%m-%d")
        now_dt = datetime.strptime(today_str, "%Y-%m-%d")
        detected_date = normalize_date_str(context.get("detectedDate"))
        detected_time = normalize_time_str(context.get("detectedTime"))
        user_settings = get_user_settings_from_db()
        api_key, model = get_nvidia_credentials(user_settings)

        if not api_key:
            fb = local_plan_fallback(prompt, context)
            return self._send_json(200, {
                "fallback": True,
                "errorReason": "NVIDIA API anahtarı ayarlanmamış.",
                "summary": fb["summary"],
                "actions": fb["actions"],
            })

        anchor_rule = ""
        if detected_date:
            det_dt = datetime.strptime(detected_date, "%Y-%m-%d")
            det_day_tr = TR_WEEKDAYS[det_dt.weekday()]
            anchor_rule = (
                f"KESİN TARİH ÇAPASI: Yerel Türkçe tarih ayrıştırıcısı kullanıcının metnindeki hedef tarihi "
                f"{detected_date} ({det_day_tr}) olarak kesinleştirdi. Kullanıcı özellikle birden fazla farklı gün istemedikçe "
                f"ana etkinliğin `date` alanını KESİNLİKLE `{detected_date}` yap! "
            )
            if detected_time:
                anchor_rule += f"Saat olarak da `{detected_time}` tespit edildi; bunu koru. "
            anchor_rule += "\n"

        system_prompt = (
            "Sen Aurora kişisel planlama asistanısın. Kullanıcının girdiği plan metnini ve bağlamını analiz edip doğal Türkçe, net bir plan ve takvim etkinlikleri/notları oluşturursun.\n"
            f"{_build_week_calendar_guide(now_dt)}\n"
            f"{anchor_rule}"
            f"KRİTİK TARİH KURALI: Bugünün tarihi {today_str} ({TR_WEEKDAYS[now_dt.weekday()]}). "
            "'Haftaya <gün>' veya 'gelecek hafta <gün>' ifadesi HER ZAMAN yukarıdaki 'Haftaya / Gelecek hafta' satırındaki tarihtir; asla bu haftanın günü değildir! "
            "Kullanıcı yıl belirtmeden bir tarih söylerse ve o ay-gün bugünden geride kalmışsa bir sonraki yılı kullan. ASLA bugünden önceki bir tarih üretme.\n"
            "Yanıtını SADECE şu JSON şemasında ver:\n"
            '{"summary": "1-2 cümle net plan özeti", "actions": [{"title": "etkinlik/not başlığı", "shortLabel": "TekKelime", "content": "kısa faydalı detay veya boş", "type": "event|note", "date": "YYYY-MM-DD", "time": "HH:MM", "priority": 1|2|3, "tags": ["tag1","tag2"]}]}.\n'
            "Önem derecesi (priority): 1=Düşük, 2=Orta, 3=Kritik (rezervasyon, bilet, sınav, başvuru, teslim).\n"
            "Etiketler: En fazla 1-2 adet, tek kelimeli, küçük harfli Türkçe etiket. 'ai' etiketi ASLA kullanma.\n"
            "Başlığı açıklamaya tekrar yazma. Başka hiçbir metin veya markdown çiti ekleme."
        )

        user_content = json.dumps({"prompt": prompt, "context": context}, ensure_ascii=False)

        try:
            ai_res = call_nvidia_chat(api_key, model, system_prompt, user_content, max_tokens=2048)
            summary = str(ai_res.get("summary") or "Plan oluşturuldu.").strip()
            actions = sanitize_ai_actions(ai_res.get("actions", []), today_str)

            # Deterministik tarih kilidi: Model 'haftaya cuma' gibi ifadeleri bu haftaya çekerse düzelt
            if detected_date and actions:
                det_dt = datetime.strptime(detected_date, "%Y-%m-%d")
                if len(actions) == 1:
                    actions[0]["date"] = detected_date
                    if detected_time:
                        actions[0]["time"] = detected_time
                else:
                    has_exact = any(a.get("date") == detected_date for a in actions)
                    if not has_exact:
                        prev_week_str = (det_dt - timedelta(days=7)).strftime("%Y-%m-%d")
                        prompt_folded = _tr_fold(prompt)
                        asks_next_week = ("haftaya" in prompt_folded or "gelecek hafta" in prompt_folded) and ("bu hafta" not in prompt_folded)
                        for a in actions:
                            if a.get("date") == prev_week_str:
                                a["date"] = detected_date
                            elif asks_next_week and a.get("date"):
                                try:
                                    a_dt = datetime.strptime(a["date"], "%Y-%m-%d")
                                    if a_dt < det_dt and (det_dt - a_dt).days <= 7:
                                        a["date"] = (a_dt + timedelta(days=7)).strftime("%Y-%m-%d")
                                except ValueError:
                                    pass

            return self._send_json(200, {
                "fallback": False,
                "summary": summary,
                "actions": actions,
            })
        except Exception as e:
            fb = local_plan_fallback(prompt, context)
            return self._send_json(200, {
                "fallback": True,
                "errorReason": f"NVIDIA API hatası: {e}",
                "summary": fb["summary"],
                "actions": fb["actions"],
            })

    def _handle_ai_vision(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        image_data_url = body.get("imageDataUrl", "")
        hint = str(body.get("hint", "")).strip()
        context = body.get("context", {}) if isinstance(body.get("context"), dict) else {}

        if not image_data_url or not isinstance(image_data_url, str):
            return self._send_json(400, {"error": "imageDataUrl eksik veya geçersiz"})
        if not image_data_url.startswith("data:image/"):
            return self._send_json(400, {"error": "imageDataUrl data:image/ formatında olmalı"})
        if len(image_data_url) > 14_000_000:
            return self._send_json(413, {"error": "Görsel boyutu 10 MB'ı aşıyor"})

        user_settings = get_user_settings_from_db()
        api_key, model = get_nvidia_credentials(user_settings)

        if not api_key:
            return self._send_json(200, {
                "fallback": True,
                "errorReason": "NVIDIA API anahtarı ayarlanmamış.",
                "summary": "API anahtarı yok",
                "items": [],
            })

        today_str = normalize_date_str(context.get("today")) or datetime.now().strftime("%Y-%m-%d")

        system_prompt = (
            "Sen Aurora'nın profesyonel Görsel Analiz (Vision AI) asistanısın. "
            "Sana yüklenen görseli (uçak/tren/otobüs bileti, biniş kartı, sınav takvimi, ders programı, konser/etkinlik afişi, randevu fişi veya el yazısı not) dikkatle oku ve takvime eklenebilecek kayıtları çıkar.\n\n"
            f"Referans Bugün: {today_str} (YYYY-MM-DD).\n\n"
            "KESİN KURALLAR:\n"
            "1. BAĞLAM İZOLASYONU: YALNIZCA yüklenen görselde fiziksel olarak görünen metin ve tarihleri çıkar. Görselde olmayan hiçbir sınav, ders, vardiya veya etkinlik UYDURMA.\n"
            "2. ZORUNLU TÜRKÇE: Görsel İngilizce veya başka bir dilde olsa bile `summary`, `title` ve `description` alanlarının TAMAMINI kesinlikle doğal ve akıcı TÜRKÇE yaz.\n"
            "3. BİLET & ULAŞIM (KALKIŞ KİLİDİ): Uçak, tren, otobüs, vapur bileti veya biniş kartı (boarding pass) tespit edildiğinde:\n"
            "   - `date` ve `departure_date` alanlarına KESİNLİKLE **KALKIŞ (Departure)** tarihini yaz.\n"
            "   - `time` ve `departure_time` alanlarına KESİNLİKLE **KALKIŞ (Departure)** saatini yaz. ASLA varış (Arrival) saatini `time` alanına koyma!\n"
            "   - Varış saatini `arrival_time` alanına yaz ve `description` içinde Türkçe özetle (ör. 'İstanbul (IST) -> Antalya (AYT) • Varış: 16:45 • Uçuş: TK2410 • PNR: ABC123').\n"
            "   - Gidiş-dönüş iki ayrı uçuş/sefer varsa her biri için ayrı öğe oluştur.\n"
            "4. TARİH KURALLARI: Görselde yıl yazmıyorsa veya geçmiş yıl görünüyorsa, bugüne göre en yakın gelecek tarihi (YYYY-MM-DD) belirle. Haftalık ders programı gibi sabit günlü görsellerde bugünden itibaren ilk uygun günün tarihini kullan.\n"
            "5. ÖNEM DERECESİ (priority): 0=Yok, 1=Düşük (esnek), 2=Orta (normal ders/toplantı), 3=Kritik (uçak/tren bileti, sınav, son teslim, rezervasyon, doktor randevusu).\n"
            "6. ETİKETLER (tags): En fazla 2 adet, tek kelimeli, küçük harfli Türkçe etiket (tatil, bilet, otel, sınav, iş, ders, hazırlık, seyahat, rezervasyon, ulaşım, alışveriş, mola, dinlenme, çalışma, teslim, proje, yaratıcı, iletişim, özet, tekrar, plan, not, hatırlatma, toplantı, randevu, sağlık, spor, eğlence, aile, arkadaş, kişisel, diğer). 'ai' etiketi ASLA kullanma.\n\n"
            "YALNIZCA AŞAĞIDAKİ GEÇERLİ JSON FORMATINDA YANIT VER (markdown çiti veya ek açıklama yazma):\n"
            "{\n"
            '  "summary": "Görselin 1 cümlelik Türkçe özeti",\n'
            '  "items": [\n'
            "    {\n"
            '      "title": "Kısa Türkçe başlık (ör. İstanbul - Antalya Uçuşu)",\n'
            '      "type": "event",\n'
            '      "date": "YYYY-MM-DD",\n'
            '      "time": "HH:MM veya boş",\n'
            '      "departure_date": "YYYY-MM-DD veya null (sadece bilet/ulaşım)",\n'
            '      "departure_time": "HH:MM veya null (sadece bilet/ulaşım)",\n'
            '      "arrival_time": "HH:MM veya null (sadece bilet/ulaşım)",\n'
            '      "route": "IST -> AYT veya null",\n'
            '      "pnr": "PNR/Uçuş Kodu veya null",\n'
            '      "description": "Kısa Türkçe açıklama (güzergâh, varış saati, koltuk/kapı/salon vb.)",\n'
            '      "tags": ["bilet", "seyahat"],\n'
            '      "priority": 3\n'
            "    }\n"
            "  ]\n"
            "}"
        )

        user_meta = {"today": today_str}
        if hint:
            user_meta["userHint"] = hint

        messages = [
            {"role": "system", "content": system_prompt},
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": (
                            "Yalnızca ekteki görseli analiz et ve JSON döndür. "
                            f"Meta bilgi: {json.dumps(user_meta, ensure_ascii=False)}"
                        ),
                    },
                    {"type": "image_url", "image_url": {"url": image_data_url}},
                ],
            },
        ]

        self._call_nvidia_vision(model, api_key, messages, today_str)

    def _call_nvidia_vision(self, model: str, api_key: str, messages: list, today_str: str) -> None:
        try:
            payload = {
                "model": model or DEFAULT_MODEL,
                "messages": messages,
                "temperature": 0.15,
                "max_tokens": 3072,
                "chat_template_kwargs": {"enable_thinking": False},
            }
            parsed = _nvidia_request(api_key, payload, timeout=80)
            raw_msg = _extract_choice_text(parsed)

            ai_res = _extract_json_from_model_output(raw_msg)
            if not ai_res:
                return self._send_json(200, {
                    "fallback": True,
                    "errorReason": "Görselden yapılandırılmış veri okunamadı. Daha net bir ekran görüntüsü deneyebilirsin.",
                    "summary": "Çözümleme başarısız",
                    "items": [],
                })

            summary = str(ai_res.get("summary") or "Görselden planlar çıkarıldı.").strip()
            items = sanitize_vision_items(ai_res.get("items", []), today_str)

            return self._send_json(200, {"fallback": False, "summary": summary, "items": items})

        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            print(f"[NVIDIA VISION ERROR] code={e.code} body={err_body}")
            return self._send_json(200, {
                "fallback": True,
                "errorReason": f"NVIDIA Vision API hatası: HTTP {e.code}",
                "summary": "API hatası",
                "items": [],
            })
        except urllib.error.URLError as e:
            print(f"[NVIDIA VISION ERROR] reason={e.reason}")
            return self._send_json(200, {
                "fallback": True,
                "errorReason": f"Bağlantı hatası: {e.reason}",
                "summary": "Bağlantı hatası",
                "items": [],
            })
        except Exception as e:
            print(f"[NVIDIA VISION ERROR] err={e}")
            return self._send_json(200, {
                "fallback": True,
                "errorReason": f"Beklenmeyen hata: {e}",
                "summary": "Hata",
                "items": [],
            })

    def _handle_ai_parse_quick(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        text = str(body.get("text", "")).strip()
        today_str = normalize_date_str(body.get("today")) or datetime.now().strftime("%Y-%m-%d")
        pq_now_dt = datetime.strptime(today_str, "%Y-%m-%d")
        weekday = str(body.get("weekday", "")).strip() or TR_WEEKDAYS[pq_now_dt.weekday()]

        if not text:
            return self._send_json(400, {"error": "Metin boş olamaz"})

        user_settings = get_user_settings_from_db()
        api_key, model = get_nvidia_credentials(user_settings)

        if not api_key:
            return self._send_json(200, {
                "fallback": True,
                "errorReason": "NVIDIA API anahtarı ayarlanmamış.",
                "parsed": {},
            })

        system_prompt = (
            "Sen Aurora'nın hızlı Türkçe doğal dil tarih/saat ayrıştırıcısısın. "
            "Kullanıcının girdiği metinden kesin tarih (YYYY-MM-DD), saat (HH:MM), temiz başlık, tür, öncelik, etiket ve açıklama çıkarırsın.\n"
            f"{_build_week_calendar_guide(pq_now_dt)}\n"
            f"Bugünün tarihi: {today_str} ({weekday}). 'Haftaya <gün>' her zaman 'Haftaya / Gelecek hafta' satırındaki tarihtir. ASLA bugünden önceki tarih üretme; yıl belirtilmemiş ve geçmişse bir sonraki yılı kullan.\n"
            "SADECE GEÇERLİ JSON DÖNDÜR:\n"
            '{"title": "...", "date": "YYYY-MM-DD veya null", "time": "HH:MM veya null", "type": "event|note", "priority": 0|1|2|3, "tags": ["tag1"], "description": ""}\n'
            "Kurallar:\n"
            "- Göreli tarihler ve kısaltmalar: bugün(+0), yarın/ertesi gün(+1), öbür gün(+2), haftaya/gelecek hafta/bir hafta sonra, N gün/hafta/ay sonra, gelecek ay/öbür ay; "
            "gün adları ve kısaltmaları (pzt/ptesi, sal/slı, çar/çrş, per/prş, cum/cma, cmt/cts, paz/pzr).\n"
            "- Günün vakti -> saat (rakamsal saat yoksa): sabah/sabahleyin=09:00, öğle/öğlen/öğleyin=13:00, öğleden sonra=15:00, ikindi/akşamüstü/akşam üzeri=17:00, akşam/akşamleyin=19:00, gece=22:00.\n"
            "- priority: 0=Yok, 1=Düşük, 2=Orta, 3=Kritik (bilet, sınav, teslim, rezervasyon, randevu).\n"
            "- tags: max 2 tek kelimeli küçük harf Türkçe etiket ('ai' kullanma).\n"
            "- title: tarih/saat kelimeleri temizlenmiş net başlık (max 70 karakter; boş kalırsa orijinal metni kullan).\n"
            "Başka hiçbir metin veya markdown çiti ekleme."
        )

        user_content = json.dumps({"text": text, "today": today_str, "weekday": weekday}, ensure_ascii=False)

        try:
            ai_res = call_nvidia_chat(api_key, model, system_prompt, user_content, timeout=30, max_tokens=800, temperature=0.15)
            if not isinstance(ai_res, dict) or not ai_res:
                return self._send_json(200, {"fallback": True, "errorReason": "Boş yanıt", "parsed": {}})

            parsed_date = normalize_date_str(ai_res.get("date"))
            parsed_time = normalize_time_str(ai_res.get("time"))
            item_type = ai_res.get("type") if ai_res.get("type") in ("event", "note") else ("event" if parsed_time else "note")

            parsed = {
                "title": str(ai_res.get("title") or "").strip()[:70] or text[:70],
                "date": parsed_date or None,
                "time": parsed_time or None,
                "type": item_type,
                "priority": normalize_priority(ai_res.get("priority", 0)),
                "description": str(ai_res.get("description") or "").strip(),
                "tags": normalize_ai_tags(ai_res.get("tags", []), item_type=item_type),
            }
            if parsed["date"]:
                fix_past_dates(parsed, ["date"], today_str)

            return self._send_json(200, {"fallback": False, "parsed": parsed})

        except Exception as e:
            return self._send_json(200, {"fallback": True, "errorReason": f"NVIDIA API hatası: {e}", "parsed": {}})

    def _handle_ai_test(self) -> None:
        body = self._read_json_body()
        user_settings = get_user_settings_from_db()
        api_key, model = get_nvidia_credentials(user_settings, body=body)

        if not api_key:
            return self._send_json(200, {
                "ok": False,
                "error": "NVIDIA API anahtarı ayarlanmamış.",
                "model": model,
            })

        try:
            result = call_nvidia_test(api_key, model)
            return self._send_json(200, result)
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            print(f"[NVIDIA ERROR] url={NVIDIA_CHAT_URL} model={model} code={e.code} body={err_body}")
            return self._send_json(200, {
                "ok": False,
                "error": f"HTTP {e.code}: {err_body}",
                "model": model,
            })
        except urllib.error.URLError as e:
            print(f"[NVIDIA ERROR] url={NVIDIA_CHAT_URL} model={model} reason={e.reason}")
            return self._send_json(200, {
                "ok": False,
                "error": f"Bağlantı hatası: {e.reason}",
                "model": model,
            })
        except Exception as e:
            print(f"[NVIDIA ERROR] url={NVIDIA_CHAT_URL} model={model} err={e}")
            return self._send_json(200, {
                "ok": False,
                "error": f"Beklenmeyen hata: {e}",
                "model": model,
            })


def _pick_free_port(preferred: int = PORT) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind((HOST, preferred))
            return preferred
        except OSError:
            s.bind((HOST, 0))
            return s.getsockname()[1]


def start_embedded_server(preferred_port: int = PORT, desktop_mode: bool = True, wakeup_callback=None, desktop_token: str = ""):
    """Masaüstü uygulaması için yerel HTTP sunucusunu arka plan thread'inde başlatır."""
    global DESKTOP_MODE, DESKTOP_TOKEN, DESKTOP_WAKEUP_CALLBACK
    DESKTOP_MODE = desktop_mode
    DESKTOP_TOKEN = desktop_token
    DESKTOP_WAKEUP_CALLBACK = wakeup_callback
    init_db()
    chosen_port = _pick_free_port(preferred_port)
    server = ThreadingHTTPServer((HOST, chosen_port), PlannerRequestHandler)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, name="AuroraHttpServer", daemon=True)
    thread.start()
    return server, chosen_port


def run() -> None:
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), PlannerRequestHandler)
    print(f"{APP_NAME} sunucusu çalışıyor: http://localhost:{PORT}")
    print(f"SQLite Veritabanı: {DB_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nSunucu kapatılıyor...")
    finally:
        server.server_close()


if __name__ == "__main__":
    run()
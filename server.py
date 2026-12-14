import base64
import ctypes
import difflib
import hashlib
import ipaddress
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
_VAULT_ID_INDEX: dict[str, Path] = {}
_DRAWER_LOCK = threading.RLock()
_DRAWER_CACHE: list[dict] | None = None
_REMINDER_CACHE_LOCK = threading.Lock()
_REMINDER_CACHE: dict = {"date": "", "items": None}

DESKTOP_MODE = os.environ.get("AURORA_DESKTOP_MODE") == "1"
DESKTOP_TOKEN = ""
DESKTOP_WAKEUP_TOKEN = ""
DESKTOP_WAKEUP_CALLBACK = None

APP_VERSION = "2.7.4"
APP_NAME = "Aurora — Kişisel Planlama"
DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"
NVIDIA_CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
MASK_SENTINEL = "••••"

MAX_VISION_IMAGES = 5

DEFAULT_SETTINGS = {
    "name": "",
    "role": "student",
    "theme": "light",
    "roleConfig": {},
    "nvidiaApiKey": "",
    "nvidiaModel": DEFAULT_MODEL,
    "aiPersonalInstructions": "",
    "aiTone": "balanced",
    "aiAutoOrganize": True,
    "aiAmbientEnabled": True,
    "aiKeyVerified": False,
    "lastView": "home",
}

BLOCKED_EXTENSIONS = {".py", ".db", ".db-wal", ".db-shm", ".sqlite", ".sqlite3", ".env", ".json", ".md", ".ps1", ".bak", ".exe"}
STATIC_ALLOWED_EXTENSIONS = {".html", ".css", ".js", ".png", ".ico", ".svg", ".webp", ".jpg", ".jpeg", ".woff", ".woff2", ".ttf", ".webmanifest"}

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


def normalize_duration_min(value, default: int = 60) -> int:
    try:
        d = int(value)
    except (TypeError, ValueError):
        return default
    if d < 15:
        return 15
    if d > 960:
        return 960
    return d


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
    """Normalize AI-generated tags to lowercase single-word values (max 2)."""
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
    """Shift AI-generated past dates forward to the next valid future year."""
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
    """Match an AI action against active items sharing date/time and stem overlap."""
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
        # Different dates are never considered duplicates
        if act_date and it_date and act_date != it_date:
            continue
        # Different times on the same date are distinct blocks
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
    """Build a 2-week reference table so the model distinguishes this week vs next week."""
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
    """Extract an ISO target date (YYYY-MM-DD) from Turkish natural-language text."""
    folded = _tr_fold(text)

    # ISO format
    m_iso = re.search(r"\b(20\d{2})-(\d{1,2})-(\d{1,2})\b", folded)
    if m_iso:
        try:
            return datetime(int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))).strftime("%Y-%m-%d")
        except ValueError:
            pass

    # DD.MM.YYYY or DD/MM/YYYY
    m_dmy = re.search(r"\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b", folded)
    if m_dmy:
        try:
            return datetime(int(m_dmy.group(3)), int(m_dmy.group(2)), int(m_dmy.group(1))).strftime("%Y-%m-%d")
        except ValueError:
            pass

    # Day + Turkish month name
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

    # Relative weekday expressions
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
    """Extract meaningful subject tokens from a delete request."""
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
    """Resolve delete targets deterministically against stored items and rank near matches."""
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

        # Exact match evaluation
        if subject_words and target_dt:
            if has_strong_text and (date_diff == 0 or it_dt is None):
                exact_matches.append((exact_stem_hits + fuzzy_best, it))
                continue
        elif subject_words:
            if has_strong_text:
                exact_matches.append((exact_stem_hits + fuzzy_best, it))
                continue
        elif target_dt:
            # Date-only deletion scope
            if date_diff == 0:
                exact_matches.append((1.0, it))
                continue

        # Fallback near-candidate scoring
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
    """Format a fallback response listing closest matches when a delete target is missing."""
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
    """Return the next 30-minute slot today, or 10:00 tomorrow if past 23:00."""
    target = now_dt + timedelta(minutes=30)
    minute = 0 if target.minute < 30 else 30
    target = target.replace(minute=minute, second=0, microsecond=0)
    if target.hour >= 23 or target.date() > now_dt.date():
        tomorrow = (now_dt + timedelta(days=1)).strftime("%Y-%m-%d")
        return tomorrow, "10:00"
    return target.strftime("%Y-%m-%d"), target.strftime("%H:%M")


def _personal_prompt_sig(user_settings: dict | None = None) -> str:
    st = user_settings or {}
    raw = json.dumps({
        "i": str(st.get("aiPersonalInstructions") or "").strip()[:500],
        "t": str(st.get("aiTone") or "balanced").strip().lower(),
    }, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:12]


def _is_daily_cache_fresh(
    cached_data: dict,
    items: list[dict],
    now_dt: datetime,
    today_str: str,
    now_time: str,
    user_settings: dict | None = None,
) -> bool:
    """Verify daily AI cache freshness against TTL, elapsed events, and prompt signature."""
    if not isinstance(cached_data, dict):
        return False
    if user_settings is not None:
        if cached_data.get("_promptSig", "") != _personal_prompt_sig(user_settings):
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
    """Normalize AI action payloads across daily, plan, and chat endpoints."""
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
    """Sanitize Vision AI items and lock ticket dates/times to departure fields."""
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
    """Serialize scheduled items to an RFC 5545 iCalendar (.ics) string."""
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
            dur_min = normalize_duration_min(it.get("durationMin", 60))
            dt_end = dt_start + timedelta(minutes=dur_min)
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


def _ics_unescape(text: str) -> str:
    return (
        str(text or "")
        .replace("\\n", "\n")
        .replace("\\N", "\n")
        .replace("\\,", ",")
        .replace("\\;", ";")
        .replace("\\\\", "\\")
    ).strip()


def _parse_ics_dt(raw_val: str) -> tuple[str, str, datetime | None]:
    """Parse RFC 5545 DTSTART/DTEND values into local (date, time, datetime)."""
    v = str(raw_val or "").strip()
    if not v:
        return "", "", None
    m_date = re.match(r"^(\d{4})(\d{2})(\d{2})$", v)
    if m_date:
        try:
            dt = datetime(int(m_date.group(1)), int(m_date.group(2)), int(m_date.group(3)))
            return dt.strftime("%Y-%m-%d"), "", dt
        except ValueError:
            return "", "", None
    m_dt = re.match(r"^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z?)$", v, re.IGNORECASE)
    if m_dt:
        try:
            dt = datetime(
                int(m_dt.group(1)), int(m_dt.group(2)), int(m_dt.group(3)),
                int(m_dt.group(4)), int(m_dt.group(5)), int(m_dt.group(6) or 0),
            )
            if m_dt.group(7).upper() == "Z":
                dt = dt.replace(tzinfo=timezone.utc).astimezone().replace(tzinfo=None)
            return dt.strftime("%Y-%m-%d"), dt.strftime("%H:%M"), dt
        except ValueError:
            return "", "", None
    return "", "", None


def parse_ics_calendar(ics_text: str) -> list[dict]:
    """Parse an RFC 5545 .ics document into item dictionaries."""
    if not isinstance(ics_text, str) or "BEGIN:VEVENT" not in ics_text.upper():
        return []
    # Unfold RFC 5545 line continuations
    unfolded = re.sub(r"\r?\n[ \t]", "", ics_text)
    raw_lines = unfolded.splitlines()

    events: list[dict] = []
    cur: dict | None = None
    for line in raw_lines:
        s = line.strip()
        if not s:
            continue
        up = s.upper()
        if up == "BEGIN:VEVENT":
            cur = {}
            continue
        if up == "END:VEVENT":
            if cur is not None:
                d_start, t_start, dt_s = _parse_ics_dt(cur.get("DTSTART", ""))
                _, _, dt_e = _parse_ics_dt(cur.get("DTEND", ""))
                title = _ics_unescape(cur.get("SUMMARY", "")) or "İçe Aktarılan Etkinlik"
                desc = _ics_unescape(cur.get("DESCRIPTION", ""))
                dur = 60
                if dt_s and dt_e and t_start:
                    diff_m = int((dt_e - dt_s).total_seconds() // 60)
                    if 15 <= diff_m <= 960:
                        dur = diff_m
                raw_cats = _ics_unescape(cur.get("CATEGORIES", ""))
                tags = [c.strip().lower()[:14] for c in raw_cats.split(",") if c.strip()][:2]
                ics_prio = 0
                try:
                    p_num = int(cur.get("PRIORITY", "0"))
                    if 1 <= p_num <= 4:
                        ics_prio = 3
                    elif p_num == 5:
                        ics_prio = 2
                    elif 6 <= p_num <= 9:
                        ics_prio = 1
                except ValueError:
                    ics_prio = 0
                completed = str(cur.get("STATUS", "")).upper() == "COMPLETED"
                if d_start:
                    events.append({
                        "type": "event",
                        "title": title[:100],
                        "content": desc[:2000],
                        "date": d_start,
                        "time": t_start,
                        "durationMin": dur,
                        "tags": tags or ["plan"],
                        "priority": ics_prio,
                        "completed": completed,
                        "source": "ics-import",
                    })
            cur = None
            continue
        if cur is not None and ":" in s:
            key_part, _, val_part = s.partition(":")
            base_key = key_part.split(";", 1)[0].strip().upper()
            if base_key in ("SUMMARY", "DESCRIPTION", "DTSTART", "DTEND", "CATEGORIES", "PRIORITY", "STATUS", "UID"):
                cur[base_key] = val_part.strip()
    return events


# ==========================================================================
# Schedule Engine (Conflicts, Duplicates, Free Windows & Auto-Slot)
# ==========================================================================
def _time_to_min(time_str: str) -> int | None:
    t = normalize_time_str(time_str)
    if not t:
        return None
    hh, mm = map(int, t.split(":"))
    return hh * 60 + mm


def _min_to_time(mins: int) -> str:
    mins = max(0, min(23 * 60 + 59, int(mins)))
    return f"{mins // 60:02d}:{mins % 60:02d}"


def _title_similarity(a: str, b: str) -> float:
    fa = re.sub(r"\s+", " ", _tr_fold(a)).strip()
    fb = re.sub(r"\s+", " ", _tr_fold(b)).strip()
    if not fa or not fb:
        return 0.0
    if fa == fb:
        return 1.0
    return difflib.SequenceMatcher(None, fa, fb).ratio()


_EXAM_EVENT_RE = re.compile(r"\b(vize\w*|final\w*|sinav\w*|quiz\w*|butunleme\w*)\b")
_EXAM_PREP_RE = re.compile(r"\b(calis\w*|hazirlik\w*|tekrar\w*|ozet\w*|plan\w*|not\w*)\b")


def _extract_exam_from_item(it: dict) -> dict | None:
    """Detect whether a calendar item is an actual exam (not a study/prep block)."""
    if not isinstance(it, dict) or it.get("completed"):
        return None
    d = normalize_date_str(it.get("date"))
    if not d:
        return None
    title = str(it.get("title") or "").strip()
    folded = _tr_fold(title)
    if not folded or _EXAM_PREP_RE.search(folded):
        return None
    m = _EXAM_EVENT_RE.search(folded)
    tags = [str(t).lower() for t in (it.get("tags") or [])]
    if not m and "sınav" not in tags and "sinav" not in tags:
        return None
    ex_type = "Final" if "final" in folded else ("Vize" if "vize" in folded else "Sınav")
    clean_course = re.sub(r"(?i)\b(vize\w*|final\w*|sınav\w*|sinav\w*|quiz\w*|bütünleme\w*|butunleme\w*)\b", "", title)
    clean_course = re.sub(r"[\s:\-–—]+", " ", clean_course).strip() or title
    return {
        "date": d,
        "type": ex_type,
        "course": clean_course[:42],
        "time": normalize_time_str(it.get("time", "")),
        "priority": normalize_priority(it.get("priority", 0)),
        "source": "item",
    }


def _collect_exams_in_range(start_str: str, end_str: str, items: list[dict], user_settings: dict) -> list[dict]:
    """Collect deduplicated exams from both Settings (roleConfig.exams) and Calendar items in [start_str, end_str]."""
    found: list[dict] = []
    seen: set[tuple[str, str]] = set()
    role = user_settings.get("role", "student")
    role_cfg = user_settings.get("roleConfig") if isinstance(user_settings.get("roleConfig"), dict) else {}

    if role == "student" and isinstance(role_cfg.get("exams"), list):
        for ex in role_cfg["exams"]:
            if not isinstance(ex, dict):
                continue
            s = normalize_date_str(ex.get("startDate") or ex.get("date"))
            e = normalize_date_str(ex.get("endDate")) or s
            if not s or e < start_str or s > end_str:
                continue
            dt_cur = max(datetime.strptime(s, "%Y-%m-%d"), datetime.strptime(start_str, "%Y-%m-%d"))
            dt_end = min(datetime.strptime(e, "%Y-%m-%d"), datetime.strptime(end_str, "%Y-%m-%d"))
            course = str(ex.get("course") or "Sınav").strip()
            ex_type = str(ex.get("type") or "Sınav").strip()
            stems = _extract_stems(course)
            key_stem = sorted(stems)[0] if stems else _tr_fold(course)[:8]
            while dt_cur <= dt_end:
                d_s = dt_cur.strftime("%Y-%m-%d")
                if (d_s, key_stem) not in seen:
                    seen.add((d_s, key_stem))
                    found.append({
                        "date": d_s,
                        "type": ex_type,
                        "course": course,
                        "time": normalize_time_str(ex.get("time", "")),
                        "priority": normalize_priority(ex.get("priority", 0)),
                        "source": "settings",
                    })
                dt_cur += timedelta(days=1)

    for it in items:
        d_it = normalize_date_str(it.get("date"))
        if not d_it or d_it < start_str or d_it > end_str:
            continue
        parsed = _extract_exam_from_item(it)
        if not parsed:
            continue
        stems = _extract_stems(parsed["course"])
        key_stem = sorted(stems)[0] if stems else _tr_fold(parsed["course"])[:8]
        if (parsed["date"], key_stem) not in seen:
            seen.add((parsed["date"], key_stem))
            found.append(parsed)

    found.sort(key=lambda x: (x["date"], x["time"] or "99:99", x["course"]))
    return found


def _classify_exam_week_label(exams_list: list[dict]) -> str:
    finals = sum(1 for e in exams_list if "final" in _tr_fold(e.get("type") or ""))
    midterms = sum(1 for e in exams_list if "vize" in _tr_fold(e.get("type") or ""))
    if finals > 0 and finals >= midterms:
        return "Final Haftası"
    if midterms > 0:
        return "Vize Haftası"
    return "Sınav Haftası"


def _compute_exam_week_context(d_norm: str, items: list[dict], user_settings: dict) -> dict | None:
    """Detect whether d_norm falls inside or immediately before a multi-exam week (2+ exams in Mon-Sun)."""
    try:
        dt = datetime.strptime(d_norm, "%Y-%m-%d")
    except ValueError:
        return None

    mon = dt - timedelta(days=dt.weekday())
    sun = mon + timedelta(days=6)
    week_exams = _collect_exams_in_range(mon.strftime("%Y-%m-%d"), sun.strftime("%Y-%m-%d"), items, user_settings)

    if len(week_exams) >= 2:
        label = _classify_exam_week_label(week_exams)
        first_date = week_exams[0]["date"]
        last_date = week_exams[-1]["date"]
        day_exams = [e for e in week_exams if e["date"] == d_norm]
        done_so_far = sum(1 for e in week_exams if e["date"] <= d_norm)

        if d_norm == first_date:
            phase = "start"
        elif d_norm == last_date:
            phase = "end"
        elif day_exams:
            phase = "active"
        elif first_date < d_norm < last_date:
            phase = "gap"
        elif d_norm == (datetime.strptime(first_date, "%Y-%m-%d") - timedelta(days=1)).strftime("%Y-%m-%d"):
            phase = "eve"
        else:
            return None

        next_exam = next((e for e in week_exams if e["date"] > d_norm), None)
        return {
            "label": label,
            "phase": phase,
            "total": len(week_exams),
            "dayIndex": done_so_far,
            "firstDate": first_date,
            "lastDate": last_date,
            "dayExams": day_exams,
            "nextExam": next_exam,
        }

    # Check if tomorrow starts a multi-exam week (e.g., Sunday before Monday exam week)
    tomorrow = dt + timedelta(days=1)
    if tomorrow.weekday() == 0:
        next_mon = tomorrow
        next_sun = next_mon + timedelta(days=6)
        next_exams = _collect_exams_in_range(next_mon.strftime("%Y-%m-%d"), next_sun.strftime("%Y-%m-%d"), items, user_settings)
        if len(next_exams) >= 2 and next_exams[0]["date"] == tomorrow.strftime("%Y-%m-%d"):
            return {
                "label": _classify_exam_week_label(next_exams),
                "phase": "eve",
                "total": len(next_exams),
                "dayIndex": 0,
                "firstDate": next_exams[0]["date"],
                "lastDate": next_exams[-1]["date"],
                "dayExams": [],
                "nextExam": next_exams[0],
            }
    return None


def analyze_day_schedule(date_str: str, items: list[dict], user_settings: dict) -> dict:
    """Analyze timed blocks, overlaps, duplicates, role busy periods, and free windows for a day."""
    d_norm = normalize_date_str(date_str) or datetime.now().strftime("%Y-%m-%d")
    day_items = [it for it in items if it.get("date") == d_norm]

    timed_blocks = []
    all_day_items = []
    for it in day_items:
        sm = _time_to_min(it.get("time", ""))
        if sm is None:
            all_day_items.append(it)
            continue
        dur = normalize_duration_min(it.get("durationMin", 60))
        em = min(24 * 60, sm + dur)
        timed_blocks.append({
            "id": it["id"],
            "title": it["title"],
            "shortLabel": it.get("shortLabel") or "",
            "type": it.get("type") or "event",
            "date": d_norm,
            "time": _min_to_time(sm),
            "endTime": _min_to_time(em),
            "startMin": sm,
            "endMin": em,
            "durationMin": dur,
            "priority": normalize_priority(it.get("priority", 0)),
            "completed": bool(it.get("completed", False)),
            "tags": it.get("tags") or [],
            "conflict": False,
            "duplicate": False,
        })

    timed_blocks.sort(key=lambda x: (x["startMin"], -x["priority"], x["title"]))

    conflicts = []
    duplicates = []
    seen_pairs = set()

    active_blocks = [b for b in timed_blocks if not b["completed"]]
    for i in range(len(active_blocks)):
        for j in range(i + 1, len(active_blocks)):
            a = active_blocks[i]
            b = active_blocks[j]
            if a["startMin"] < b["endMin"] and b["startMin"] < a["endMin"]:
                pair_key = (a["id"], b["id"])
                if pair_key in seen_pairs:
                    continue
                seen_pairs.add(pair_key)
                sim = _title_similarity(a["title"], b["title"])
                if sim >= 0.82 and abs(a["startMin"] - b["startMin"]) <= 30:
                    a["duplicate"] = True
                    b["duplicate"] = True
                    duplicates.append({
                        "aId": a["id"], "bId": b["id"],
                        "aTitle": a["title"], "bTitle": b["title"],
                        "time": a["time"],
                    })
                else:
                    a["conflict"] = True
                    b["conflict"] = True
                    conflicts.append({
                        "aId": a["id"], "bId": b["id"],
                        "aTitle": a["title"], "bTitle": b["title"],
                        "aTime": a["time"], "bTime": b["time"],
                        "overlapStart": _min_to_time(max(a["startMin"], b["startMin"])),
                        "overlapEnd": _min_to_time(min(a["endMin"], b["endMin"])),
                    })

    # Role-derived busy periods (exams, shifts, leaves)
    role = user_settings.get("role", "student")
    role_cfg = user_settings.get("roleConfig") if isinstance(user_settings.get("roleConfig"), dict) else {}
    exam_busy = []
    exam_busy = _collect_exams_in_range(d_norm, d_norm, items, user_settings)
    exam_week = _compute_exam_week_context(d_norm, items, user_settings)

    shift_busy = []
    leave_busy = []
    if role == "employee" and role_cfg.get("shiftMode") == "shift":
        for so in (role_cfg.get("shiftOffDates") or []):
            if isinstance(so, dict) and normalize_date_str(so.get("date")) == d_norm:
                if so.get("type") == "work":
                    shift_busy.append({"label": str(so.get("label") or "Çalışma Vardiyası").strip()})
                else:
                    leave_busy.append({"title": str(so.get("label") or "Vardiya İzni").strip()})
        for lv in (role_cfg.get("leaveDates") or []):
            if not isinstance(lv, dict):
                continue
            s = normalize_date_str(lv.get("startDate") or lv.get("date"))
            e = normalize_date_str(lv.get("endDate")) or s
            if s and s <= d_norm <= e:
                leave_busy.append({"title": str(lv.get("title") or "Planlı İzin").strip()})

    # Compute free windows across the full 24h day (00:00 - 24:00) with 15-min grid snapping
    day_start = 0
    day_end = 24 * 60
    now_dt = datetime.now()
    if d_norm == now_dt.strftime("%Y-%m-%d"):
        cur_m = now_dt.hour * 60 + now_dt.minute + 15
        cur_m = ((cur_m + 14) // 15) * 15
        day_start = min(day_end, max(day_start, cur_m))

    busy_intervals = sorted(
        [(b["startMin"], b["endMin"]) for b in active_blocks],
        key=lambda x: x[0],
    )
    merged_busy = []
    for s, e in busy_intervals:
        if not merged_busy or s > merged_busy[-1][1]:
            merged_busy.append([s, e])
        else:
            merged_busy[-1][1] = max(merged_busy[-1][1], e)

    today_str_now = now_dt.strftime("%Y-%m-%d")
    is_past_day = d_norm < today_str_now
    is_today = d_norm == today_str_now

    free_slots = []
    if not is_past_day:
        cursor = day_start
        prev_was_event = False
        for s, e in merged_busy:
            if s > cursor and (s - cursor) >= 30:
                free_slots.append({
                    "startMin": cursor,
                    "endMin": min(s, day_end),
                    "start": _min_to_time(cursor),
                    "end": _min_to_time(min(s, day_end)),
                    "durationMin": min(s, day_end) - cursor,
                    "hasPrevBlock": prev_was_event,
                })
            if e > cursor:
                cursor = e
                prev_was_event = True
        if cursor < day_end and (day_end - cursor) >= 30:
            free_slots.append({
                "startMin": cursor,
                "endMin": day_end,
                "start": _min_to_time(cursor),
                "end": _min_to_time(day_end),
                "durationMin": day_end - cursor,
                "hasPrevBlock": prev_was_event,
            })

    # Detect official fixed holidays or rest/vacation all-day entries so we never suggest work on holidays
    fixed_holidays = {
        "01-01": "Yılbaşı",
        "04-23": "23 Nisan Ulusal Egemenlik ve Çocuk Bayramı",
        "05-01": "Emek ve Dayanışma Günü",
        "05-19": "19 Mayıs Atatürk'ü Anma, Gençlik ve Spor Bayramı",
        "07-15": "Demokrasi ve Millî Birlik Günü",
        "08-30": "30 Ağustos Zafer Bayramı",
        "10-29": "29 Ekim Cumhuriyet Bayramı",
    }
    mm_dd = d_norm[5:10] if len(d_norm) >= 10 else ""
    active_all_day = [it for it in all_day_items if not it.get("completed")]

    rest_keywords = ("tatil", "yilbasi", "bayram", "izin", "dinlen", "mola", "gezi", "seyahat", "dogum gun")
    rest_all_day = next(
        (
            it for it in active_all_day
            if any(k in _tr_fold(it.get("title") or "") for k in rest_keywords)
            or any(t in ("tatil", "dinlenme", "mola", "seyahat") for t in (it.get("tags") or []))
        ),
        None,
    )
    holiday_label = fixed_holidays.get(mm_dd, "") or (rest_all_day["title"] if rest_all_day else "")
    is_new_year = mm_dd == "01-01" or ("yilbasi" in _tr_fold(holiday_label))

    # Build warm, conversational personal-assistant summary (avoid robotic metrics like "23h free" or "focus block")
    if is_past_day:
        done_cnt = sum(1 for b in timed_blocks if b["completed"])
        if timed_blocks:
            if done_cnt == len(timed_blocks):
                day_insight = f"Bu gündeki {len(timed_blocks)} planın tamamını halletmişsin, eline sağlık."
            else:
                day_insight = f"Bu günde {len(timed_blocks)} plandan {done_cnt} tanesi tamamlanmış görünüyor."
        elif exam_busy:
            ex_lbl = ", ".join(f"{e['type']} ({e['course']})" for e in exam_busy[:2])
            day_insight = f"Bu günde {ex_lbl} sınavın vardı."
        elif holiday_label:
            day_insight = f"{holiday_label} günüydü."
        else:
            day_insight = "Bu geçmiş günde planlanmış bir şey görünmüyor."
    elif conflicts:
        c0 = conflicts[0]
        day_insight = f"{c0['overlapStart']} civarında '{c0['aTitle']}' ile '{c0['bTitle']}' üst üste biniyor; istersen birini başka bir saate alalım."
    elif duplicates:
        d0 = duplicates[0]
        day_insight = f"{d0['time']} saatinde '{d0['aTitle']}' iki kez görünüyor; fazlalığı silebilirsin."
    elif exam_busy:
        ex_lbl = ", ".join(f"{e['course']} {e['type'].lower()}i" if e["type"].lower() in ("final", "vize") else f"{e['type']} ({e['course']})" for e in exam_busy[:2])
        if exam_week and exam_week["phase"] == "start":
            wk_lbl = exam_week["label"].lower()
            day_insight = f"{exam_week['label']} başlangıcı — bugün {ex_lbl} var, bu hafta toplam {exam_week['total']} sınav seni bekliyor; temponu dengeli tut."
        elif exam_week and exam_week["phase"] == "end":
            day_insight = f"{exam_week['label']} son günü — bugün {ex_lbl} de bitince güzel bir dinlenmeyi hak ediyorsun."
        elif exam_week and exam_week["phase"] == "active":
            day_insight = f"{exam_week['label']} devam ediyor ({exam_week['dayIndex']}/{exam_week['total']}) — bugün {ex_lbl} var; çıkışta kısa bir mola verip yarına hazırlanabilirsin."
        elif active_blocks:
            day_insight = f"Bugün {ex_lbl} yanında birkaç planın daha var; sınav öncesinde kendine sakin bir nefes payı bırak."
        else:
            day_insight = f"Bugün {ex_lbl} var; kendini yormadan kısa bir gözden geçirmenin ardından dinlenmen iyi gelir."
    elif exam_week and exam_week["phase"] == "eve" and not holiday_label:
        day_insight = f"Yarın {exam_week['label'].lower()} başlıyor ({exam_week['total']} sınav); bugün kendini yormadan hafif bir tekrar yapıp erken dinlenmen iyi gelir."
    elif exam_week and exam_week["phase"] == "gap" and not holiday_label:
        nxt_ex = exam_week.get("nextExam")
        if nxt_ex:
            dt_nx = datetime.strptime(nxt_ex["date"], "%Y-%m-%d")
            nx_lbl = f"{dt_nx.day} {TR_MONTHS_DISPLAY[dt_nx.month]} {nxt_ex['course']}"
            day_insight = f"{exam_week['label']} ara günü — sıradaki sınavın ({nx_lbl}) için sakin bir tekrar yapıp dinlenebilirsin."
        else:
            day_insight = f"{exam_week['label']} ara günü — bugün hem dinlenip hem hafifçe toparlanabilirsin."
    elif holiday_label and not active_blocks:
        if is_new_year:
            day_insight = "Yılbaşı tatili — bugün işleri bir kenara bırakıp yeni yıla keyifle dinlenerek başlayabilirsin."
        else:
            day_insight = f"{holiday_label} — bugün kendini yormadan dinlenmenin ve günün tadını çıkarabilirsin."
    elif holiday_label and active_blocks:
        day_insight = f"{holiday_label} günü, yanında {len(active_blocks)} planın var; araya bolca dinlenme zamanı bırakmayı unutma."
    elif shift_busy and not active_blocks:
        day_insight = f"Bugün çalışma vardiyan var ({shift_busy[0]['label']}); kişisel işlerini mesai dışına bırakman daha rahat olur."
    elif leave_busy and not active_blocks:
        day_insight = f"Bugün izinlisin ({leave_busy[0]['title']}); keyifle dinlenebilir ya da kendine vakit ayırabilirsin."
    elif active_all_day and not active_blocks:
        if len(active_all_day) == 1:
            day_insight = f"Bugün aklında tutman gereken '{active_all_day[0]['title']}' var; günün geri kalanı şimdilik serbest."
        else:
            day_insight = f"Bugün '{active_all_day[0]['title']}' dahil {len(active_all_day)} gün boyu hatırlatman var; saatlerin ise serbest."
    elif not active_blocks:
        if is_today:
            h_now = now_dt.hour
            if h_now >= 22 or h_now < 5:
                day_insight = "Günün sonuna geldik; artık dinlenip yarın için enerji toplayabilirsin."
            elif h_now >= 18:
                day_insight = "Akşamın geri kalanı tamamen sana ait; dinlenebilir ya da küçük bir işini aradan çıkarabilirsin."
            else:
                day_insight = "Bugün için planlanmış bir şey yok; günü dilediğin gibi sakin geçirebilirsin."
        else:
            day_insight = "Bu gün şimdilik tamamen boş; dilediğin gibi şekillendirebilir ya da kendine ayırabilirsin."
    else:
        upcoming_b = [b for b in active_blocks if (not is_today) or b["startMin"] >= (now_dt.hour * 60 + now_dt.minute)]
        if upcoming_b:
            nxt = upcoming_b[0]
            nxt_h = nxt["startMin"] // 60
            part_word = "sabah" if nxt_h < 12 else ("öğleden sonra" if nxt_h < 18 else "akşam")
            if len(upcoming_b) == 1:
                day_insight = f"{part_word.capitalize()} {nxt['time']}'te '{nxt['title']}' var; günün geri kalanı oldukça sakin görünüyor."
            elif len(upcoming_b) <= 3:
                day_insight = f"Önünde {nxt['time']}'te '{nxt['title']}' ile başlayan {len(upcoming_b)} plan var; tempon gayet dengeli."
            else:
                day_insight = f"{nxt['time']}'te '{nxt['title']}' ile başlayan yoğun bir gün seni bekliyor; aralarda kısa molalar vermeyi unutma."
        else:
            day_insight = "Bugünkü planlarının vakti geçti; bitirdiklerini işaretleyip günü huzurla kapatabilirsin."

    return {
        "ok": True,
        "date": d_norm,
        "isPast": is_past_day,
        "blocks": timed_blocks,
        "allDayItems": all_day_items,
        "conflicts": conflicts,
        "duplicates": duplicates,
        "freeSlots": free_slots,
        "examBusy": exam_busy,
        "examWeek": exam_week,
        "shiftBusy": shift_busy,
        "leaveBusy": leave_busy,
        "dayInsight": day_insight,
    }


def find_best_free_slot(
    duration_min: int,
    target_date: str,
    items: list[dict],
    user_settings: dict,
    priority: int = 0,
    exclude_id: str = "",
) -> dict:
    """Score free windows over the next 4 days to select the optimal slot."""
    dur = normalize_duration_min(duration_min, default=60)
    today_dt = datetime.now()
    today_str = today_dt.strftime("%Y-%m-%d")
    start_date_str = normalize_date_str(target_date) or today_str
    if start_date_str < today_str:
        start_date_str = today_str
    base_dt = datetime.strptime(start_date_str, "%Y-%m-%d")
    filtered_items = [it for it in items if it.get("id") != exclude_id]

    instr_folded = _tr_fold(user_settings.get("aiPersonalInstructions") or "")
    prefers_morning = any(k in instr_folded for k in ("sabah", "09:00", "ogleden once"))
    prefers_evening = any(k in instr_folded for k in ("aksam", "gece"))

    candidates = []
    for day_offset in range(4):
        cand_date = (base_dt + timedelta(days=day_offset)).strftime("%Y-%m-%d")
        analysis = analyze_day_schedule(cand_date, filtered_items, user_settings)
        
        day_load = len([b for b in analysis["blocks"] if not b["completed"]])
        has_exam = bool(analysis["examBusy"])

        for slot in analysis["freeSlots"]:
            s_min = slot["startMin"]
            e_min = slot["endMin"]
            if e_min - s_min < dur:
                continue
            has_prev = bool(slot.get("hasPrevBlock", False))
            # Apply 15-min breathing buffer only immediately after an existing block
            earliest = s_min + 15 if (has_prev and e_min - (s_min + 15) >= dur) else s_min
            earliest = ((earliest + 14) // 15) * 15
            if earliest + dur > e_min:
                earliest = s_min

            # Evaluate earliest valid start plus waking-hour anchors inside wide 24h windows
            start_options = [earliest]
            for anchor in (9 * 60, 14 * 60, 19 * 60):
                if anchor > earliest and anchor + dur <= e_min:
                    start_options.append(anchor)

            for adj_start in start_options:
                score = 100.0 - (day_offset * 18.0) - (day_load * 4.0)
                if has_exam:
                    score -= 45.0
                hour = adj_start // 60
                if 9 <= hour <= 12:
                    score += 12.0 if (priority >= 2 or prefers_morning) else 6.0
                elif 14 <= hour <= 17:
                    score += 9.0
                elif 18 <= hour <= 20:
                    score += 10.0 if prefers_evening else 2.0
                elif hour < 8 or hour >= 22:
                    score -= 48.0
                else:
                    score -= 6.0

                reason_parts = []
                if day_offset == 0:
                    reason_parts.append("Çakışmasız ilk uygun saat")
                else:
                    dt_c = datetime.strptime(cand_date, "%Y-%m-%d")
                    reason_parts.append(f"{dt_c.day} {TR_MONTHS_DISPLAY[dt_c.month]} en ferah aralık")
                if has_exam:
                    reason_parts.append("sınav günü")
                elif 9 <= hour <= 12 and (priority >= 2 or prefers_morning):
                    reason_parts.append("odak saatleri")
                elif has_prev and adj_start == earliest and adj_start > s_min:
                    reason_parts.append("önceki kayıttan 15 dk sonra")

                candidates.append({
                    "score": round(score, 1),
                    "date": cand_date,
                    "time": _min_to_time(adj_start),
                    "endTime": _min_to_time(adj_start + dur),
                    "durationMin": dur,
                    "reason": " • ".join(reason_parts),
                })

    candidates.sort(key=lambda c: (-c["score"], c["date"], c["time"]))
    if not candidates:
        fallback_date = (base_dt + timedelta(days=1)).strftime("%Y-%m-%d")
        return {
            "ok": True,
            "slot": {
                "date": fallback_date,
                "time": "10:00",
                "endTime": _min_to_time(10 * 60 + dur),
                "durationMin": dur,
                "reason": "Ertesi sabah ilk uygun saat",
            },
            "alternatives": [],
        }

    return {
        "ok": True,
        "slot": candidates[0],
        "alternatives": candidates[1:4],
    }


def suggest_conflict_resolutions(date_str: str, items: list[dict], user_settings: dict) -> dict:
    """Generate non-overlapping rescheduling proposals for conflicting items."""
    d_norm = normalize_date_str(date_str) or datetime.now().strftime("%Y-%m-%d")
    analysis = analyze_day_schedule(d_norm, items, user_settings)
    if not analysis["conflicts"]:
        return {"ok": True, "date": d_norm, "proposals": []}

    working_items = [dict(it) for it in items]
    by_id = {it["id"]: it for it in working_items}
    moved_ids = set()
    proposals = []

    for c in analysis["conflicts"]:
        a = by_id.get(c["aId"])
        b = by_id.get(c["bId"])
        if not a or not b:
            continue
        # Move lower-priority (or later-starting) item
        pa = normalize_priority(a.get("priority", 0))
        pb = normalize_priority(b.get("priority", 0))
        mover = b if pa >= pb else a
        anchor = a if mover is b else b
        if mover["id"] in moved_ids:
            continue
        moved_ids.add(mover["id"])

        dur = normalize_duration_min(mover.get("durationMin", 60))
        res = find_best_free_slot(
            duration_min=dur,
            target_date=d_norm,
            items=working_items,
            user_settings=user_settings,
            priority=normalize_priority(mover.get("priority", 0)),
            exclude_id=mover["id"],
        )
        slot = res.get("slot")
        if slot:
            old_time = mover.get("time") or ""
            mover["date"] = slot["date"]
            mover["time"] = slot["time"]
            proposals.append({
                "itemId": mover["id"],
                "title": mover["title"],
                "fromDate": d_norm,
                "fromTime": old_time,
                "toDate": slot["date"],
                "toTime": slot["time"],
                "toEndTime": slot["endTime"],
                "durationMin": dur,
                "reason": f"'{anchor['title']}' ile çakışma giderildi",
            })

    return {"ok": True, "date": d_norm, "proposals": proposals}




def get_export_json_bytes(include_key: bool = False) -> bytes:
    with get_conn() as conn:
        user_settings = get_user_settings_from_db(conn)
        if not include_key:
            user_settings.pop("nvidiaApiKey", None)

        item_rows = conn.execute(
            "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
            "FROM items ORDER BY updated_at DESC"
        ).fetchall()
        items = [row_to_item(r) for r in item_rows]
        _sync_exam_priorities_in_role_config(conn, user_settings, items, allow_default_exam_ai=False)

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
            "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
            "FROM items WHERE date != '' ORDER BY date ASC, time ASC"
        ).fetchall()
        items = [row_to_item(r) for r in item_rows]
    return build_ics_calendar(items).encode("utf-8")


def create_sqlite_backup(max_keep: int = 7) -> Path | None:
    """Create a hot SQLite backup and retain the latest max_keep files."""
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
# Obsidian-Compatible Markdown Vault & Smart Drawer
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


def _atomic_write_text(path: Path, text: str) -> None:
    """Write text atomically via a temporary file and os.replace."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    try:
        with open(tmp, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
            f.flush()
        os.replace(tmp, path)
    except Exception:
        try:
            if tmp.exists():
                tmp.unlink()
        except OSError:
            pass
        raise


def _atomic_write_json(path: Path, data) -> None:
    _atomic_write_text(path, json.dumps(data, ensure_ascii=False, indent=2))


class _DATA_BLOB(ctypes.Structure):
    _fields_ = [("cbData", ctypes.c_uint32), ("pbData", ctypes.POINTER(ctypes.c_char))]


def _dpapi_protect(plain_text: str) -> str:
    """Encrypt secrets with Windows DPAPI scoped to the current user session."""
    val = str(plain_text or "")
    if not val:
        return ""
    if sys.platform != "win32":
        return val
    try:
        crypt32 = ctypes.windll.crypt32
        kernel32 = ctypes.windll.kernel32
        crypt32.CryptProtectData.argtypes = [
            ctypes.POINTER(_DATA_BLOB), ctypes.c_wchar_p, ctypes.c_void_p,
            ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(_DATA_BLOB),
        ]
        crypt32.CryptProtectData.restype = ctypes.c_bool
        kernel32.LocalFree.argtypes = [ctypes.c_void_p]
        kernel32.LocalFree.restype = ctypes.c_void_p

        raw = val.encode("utf-8")
        buf = ctypes.create_string_buffer(raw, len(raw))
        in_blob = _DATA_BLOB(len(raw), buf)
        out_blob = _DATA_BLOB()
        # CRYPTPROTECT_UI_FORBIDDEN = 0x01
        if not crypt32.CryptProtectData(ctypes.byref(in_blob), "AuroraSecret", None, None, None, 0x01, ctypes.byref(out_blob)):
            return val
        try:
            enc_bytes = ctypes.string_at(out_blob.pbData, out_blob.cbData)
            return "dpapi:" + base64.b64encode(enc_bytes).decode("ascii")
        finally:
            kernel32.LocalFree(out_blob.pbData)
    except Exception:
        return val


def _dpapi_unprotect(stored_val: str) -> str:
    """Decrypt DPAPI-protected values with backwards compatibility for legacy plaintext."""
    s = str(stored_val or "").strip()
    if not s:
        return ""
    if not s.startswith("dpapi:"):
        return s
    if sys.platform != "win32":
        return ""
    try:
        crypt32 = ctypes.windll.crypt32
        kernel32 = ctypes.windll.kernel32
        crypt32.CryptUnprotectData.argtypes = [
            ctypes.POINTER(_DATA_BLOB), ctypes.c_void_p, ctypes.c_void_p,
            ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(_DATA_BLOB),
        ]
        crypt32.CryptUnprotectData.restype = ctypes.c_bool
        kernel32.LocalFree.argtypes = [ctypes.c_void_p]
        kernel32.LocalFree.restype = ctypes.c_void_p

        enc_bytes = base64.b64decode(s[len("dpapi:"):])
        buf = ctypes.create_string_buffer(enc_bytes, len(enc_bytes))
        in_blob = _DATA_BLOB(len(enc_bytes), buf)
        out_blob = _DATA_BLOB()
        if not crypt32.CryptUnprotectData(ctypes.byref(in_blob), None, None, None, None, 0x01, ctypes.byref(out_blob)):
            return ""
        try:
            plain_bytes = ctypes.string_at(out_blob.pbData, out_blob.cbData)
            return plain_bytes.decode("utf-8", errors="ignore").strip()
        finally:
            kernel32.LocalFree(out_blob.pbData)
    except Exception:
        return ""


def is_masked_api_key(val: str) -> bool:
    return MASK_SENTINEL in str(val or "")


def mask_api_key(api_key: str) -> str:
    k = str(api_key or "").strip()
    if not k:
        return ""
    if is_masked_api_key(k):
        return k
    if k.startswith("nvapi-") and len(k) > 10:
        return f"nvapi-{MASK_SENTINEL}{k[-4:]}"
    if len(k) > 8:
        return f"{k[:3]}{MASK_SENTINEL}{k[-4:]}"
    return f"{MASK_SENTINEL}{k[-2:]}" if len(k) >= 2 else MASK_SENTINEL


def invalidate_reminder_cache() -> None:
    with _REMINDER_CACHE_LOCK:
        _REMINDER_CACHE["date"] = ""
        _REMINDER_CACHE["items"] = None


def get_today_pending_timed_items() -> list[dict]:
    """Return cached active timed items for today for the background reminder loop."""
    today_str = datetime.now().strftime("%Y-%m-%d")
    with _REMINDER_CACHE_LOCK:
        if _REMINDER_CACHE["date"] == today_str and _REMINDER_CACHE["items"] is not None:
            return list(_REMINDER_CACHE["items"])
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, title, date, time, type FROM items "
            "WHERE COALESCE(completed, 0) = 0 AND date = ? AND time != ''",
            (today_str,),
        ).fetchall()
    result = [
        {"id": r["id"], "title": r["title"] or "Plan", "date": r["date"], "time": (r["time"] or "").strip(), "type": r["type"] or "event"}
        for r in rows
    ]
    with _REMINDER_CACHE_LOCK:
        _REMINDER_CACHE["date"] = today_str
        _REMINDER_CACHE["items"] = result
    return list(result)


def _safe_filename(name: str, max_len: int = 68) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", str(name or "")).strip()
    cleaned = re.sub(r"\s+", " ", cleaned).strip(". ")
    if not cleaned:
        cleaned = "Kayit"
    return cleaned[:max_len].strip(". ")


def ensure_vault_structure(force: bool = False) -> None:
    """Initialize the Obsidian-compatible AuroraKasa directory layout."""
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

        # Migrate legacy scratchpad.txt into the vault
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
    cached = _VAULT_ID_INDEX.get(item_id)
    if cached and cached.exists():
        return cached
    marker = f"id: {item_id}"
    for folder in (VAULT_EVENTS_DIR, VAULT_NOTES_DIR):
        if not folder.exists():
            continue
        for md in folder.glob("*.md"):
            try:
                head = md.read_text(encoding="utf-8", errors="ignore")[:500]
                m_id = re.search(r"^id:\s*(.+)$", head, re.MULTILINE)
                if m_id:
                    _VAULT_ID_INDEX[m_id.group(1).strip()] = md
                if marker in head:
                    _VAULT_ID_INDEX[item_id] = md
                    return md
            except OSError:
                continue
    _VAULT_ID_INDEX.pop(item_id, None)
    return None


def sync_item_to_vault(item: dict) -> Path | None:
    """Persist a single item as a Markdown file with YAML frontmatter in the vault."""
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
            _atomic_write_text(target, md_text)
            if item_id:
                _VAULT_ID_INDEX[item_id] = target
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
            _VAULT_ID_INDEX.pop(item_id, None)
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
    """Non-destructive bidirectional sync between SQLite items and vault Markdown files."""
    ensure_vault_structure()
    exported = 0
    imported = 0
    updated_from_md = 0

    with _VAULT_LOCK:
        with get_conn() as conn:
            rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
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
                            (id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, duration_min)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                new_item["id"], new_item["type"], new_item["title"],
                                new_item["content"], new_item["date"], new_item["time"],
                                json.dumps(new_item["tags"], ensure_ascii=False),
                                new_item["source"], new_item["updatedAt"],
                                new_item["priority"], 1 if new_item["completed"] else 0,
                                new_item["shortLabel"],
                                new_item["durationMin"],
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
    if imported or updated_from_md:
        invalidate_reminder_cache()

    return {
        "ok": True,
        "exported": exported,
        "imported": imported,
        "updatedFromVault": updated_from_md,
        "vaultDir": str(VAULT_DIR),
    }


# Drawer storage (links, images, text snippets)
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
        _atomic_write_json(DRAWER_INDEX_FILE, normalized)
    snapshot = [dict(x) for x in normalized]
    threading.Thread(target=export_drawer_markdown, args=(snapshot,), name="AuroraDrawerMd", daemon=True).start()


def export_drawer_markdown(items: list[dict]) -> None:
    """Export drawer entries to Markdown indexes inside the vault."""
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
            _atomic_write_text(VAULT_DRAWER_DIR / fname, "\n".join(lines))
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


def _is_safe_public_http_url(url: str) -> bool:
    """Validate HTTP(S) URL and block loopback, RFC1918, link-local, and non-global IPs (SSRF guard)."""
    try:
        p = urlparse(str(url or "").strip())
        if p.scheme not in ("http", "https") or not p.hostname:
            return False
        host = p.hostname.lower().strip(".")
        if host in ("localhost", "ip6-localhost", "ip6-loopback") or host.endswith(".local"):
            return False
        infos = socket.getaddrinfo(host, p.port or (443 if p.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
        if not infos:
            return False
        for info in infos:
            ip_obj = ipaddress.ip_address(info[4][0])
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_multicast
                or ip_obj.is_reserved
                or ip_obj.is_unspecified
            ):
                return False
        return True
    except Exception:
        return False


class _SafePublicRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _is_safe_public_http_url(newurl):
            raise urllib.error.URLError("Blocked redirect to non-public address")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_SAFE_URL_OPENER = urllib.request.build_opener(_SafePublicRedirectHandler)


def _fetch_url_title_async(item_id: str, url: str) -> None:
    """Fetch remote og:title or <title> asynchronously for public HTTP(S) links."""
    if not _is_safe_public_http_url(url):
        return

    def worker():
        try:
            if not _is_safe_public_http_url(url):
                return
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
                    "Accept": "text/html,application/xhtml+xml",
                },
            )
            with _SAFE_URL_OPENER.open(req, timeout=3.0) as resp:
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
    """Classify and persist a drawer item as image, link, or text."""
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

    if image_data_url.startswith("data:image/"):
        header, _, b64_part = image_data_url.partition(",")
        if not b64_part or len(b64_part) > 16_500_000:
            raise ValueError("Görsel boyutu 12 MB sınırını aşıyor.")
        try:
            img_bytes = base64.b64decode(b64_part, validate=True)
        except Exception as exc:
            raise ValueError("Geçersiz görsel verisi.") from exc
        if len(img_bytes) > 12 * 1024 * 1024:
            raise ValueError("Görsel boyutu 12 MB sınırını aşıyor.")
        if img_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
            ext = "png"
        elif img_bytes.startswith(b"\xff\xd8\xff"):
            ext = "jpg"
        elif img_bytes.startswith(b"RIFF") and img_bytes[8:12] == b"WEBP":
            ext = "webp"
        elif img_bytes.startswith((b"GIF87a", b"GIF89a")):
            ext = "gif"
        else:
            raise ValueError("Desteklenmeyen görsel biçimi (PNG, JPEG, WebP veya GIF olmalı).")
        stamp = now.strftime("%Y-%m-%d_%H%M%S")
        img_name = f"gorsel_{stamp}_{item_id[-4:]}.{ext}"
        target_img = VAULT_IMAGES_DIR / img_name
        tmp_img = target_img.with_suffix(f".{ext}.tmp")
        tmp_img.write_bytes(img_bytes)
        os.replace(tmp_img, target_img)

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

    # Link classification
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

    # Text classification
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


# Vault secrets & legacy DB migration
def load_vault_secrets() -> dict:
    with _VAULT_LOCK:
        if not SECRETS_FILE.exists():
            return {}
        try:
            raw = json.loads(SECRETS_FILE.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                return {}
        except (OSError, json.JSONDecodeError):
            return {}

        out = dict(raw)
        raw_key = str(raw.get("nvidiaApiKey") or "").strip()
        if raw_key.startswith("dpapi:"):
            out["nvidiaApiKey"] = _dpapi_unprotect(raw_key)
        elif raw_key and sys.platform == "win32":
            # Transparently upgrade legacy plaintext API key to DPAPI
            out["nvidiaApiKey"] = raw_key
            try:
                migrated = dict(raw)
                migrated["nvidiaApiKey"] = _dpapi_protect(raw_key)
                _atomic_write_json(SECRETS_FILE, migrated)
            except OSError:
                pass
        return out


def save_vault_secrets(updates: dict) -> None:
    if not isinstance(updates, dict):
        return
    with _VAULT_LOCK:
        VAULT_META_DIR.mkdir(parents=True, exist_ok=True)
        current = load_vault_secrets()
        current.update(updates)
        to_disk = dict(current)
        plain_key = str(to_disk.get("nvidiaApiKey") or "").strip()
        if plain_key:
            to_disk["nvidiaApiKey"] = _dpapi_protect(plain_key)
        else:
            to_disk["nvidiaApiKey"] = ""
        _atomic_write_json(SECRETS_FILE, to_disk)


def migrate_legacy_root_data_to_vault() -> None:
    """Move legacy root planner.db and backup files into AuroraKasa/.aurora."""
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
    conn = sqlite3.connect(DB_PATH, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=10000;")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init_db() -> None:
    ensure_vault_structure()
    migrate_legacy_root_data_to_vault()
    VAULT_META_DIR.mkdir(parents=True, exist_ok=True)
    with get_conn() as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA temp_store=MEMORY;")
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
                short_label TEXT DEFAULT '',
                duration_min INTEGER DEFAULT 60
            );

            CREATE TABLE IF NOT EXISTS chat_sessions (
                id TEXT PRIMARY KEY,
                title TEXT,
                created_at TEXT,
                updated_at TEXT
            );

            CREATE TABLE IF NOT EXISTS chat_messages (
                id TEXT PRIMARY KEY,
                session_id TEXT,
                role TEXT,
                content TEXT,
                actions_json TEXT,
                images_count INTEGER DEFAULT 0,
                created_at TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_chat_msg_session ON chat_messages(session_id, created_at ASC);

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
        if "duration_min" not in cols:
            conn.execute("ALTER TABLE items ADD COLUMN duration_min INTEGER DEFAULT 60")

        for key, value in DEFAULT_SETTINGS.items():
            if key == "nvidiaApiKey":
                continue
            val_str = json.dumps(value, ensure_ascii=False) if isinstance(value, (dict, list)) else str(value)
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                (key, val_str),
            )

        # Migrate any API key stored in SQLite settings to DPAPI-protected secrets.json
        row_key = conn.execute("SELECT value FROM settings WHERE key = 'nvidiaApiKey'").fetchone()
        if row_key and (row_key["value"] or "").strip():
            existing_secrets = load_vault_secrets()
            if not (existing_secrets.get("nvidiaApiKey") or "").strip():
                save_vault_secrets({"nvidiaApiKey": (row_key["value"] or "").strip()})
            conn.execute("DELETE FROM settings WHERE key = 'nvidiaApiKey'")


def _key_hash(api_key: str) -> str:
    k = str(api_key or "").strip()
    return hashlib.sha256(k.encode("utf-8")).hexdigest()[:16] if k else ""


def get_user_settings_from_db(conn: sqlite3.Connection | None = None, mask_secret: bool = False) -> dict:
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
            elif k in ("aiAutoOrganize", "aiAmbientEnabled"):
                user_settings[k] = str(v).strip().lower() not in ("false", "0", "no", "off")
            elif k in ("nvidiaApiKey", "aiKeyVerified", "hasApiKey"):
                continue
            elif k == "nvidiaModel":
                if not DESKTOP_MODE and str(v or "").strip():
                    user_settings[k] = str(v).strip()
                continue
            else:
                user_settings[k] = v
        if DESKTOP_MODE or not str(user_settings.get("nvidiaModel") or "").strip():
            user_settings["nvidiaModel"] = DEFAULT_MODEL
        vault_secrets = load_vault_secrets()
        api_key = str(vault_secrets.get("nvidiaApiKey") or "").strip() or os.environ.get("NVIDIA_API_KEY", "").strip()
        verified_hash = str(vault_secrets.get("verifiedKeyHash") or "").strip()
        user_settings["hasApiKey"] = bool(api_key)
        user_settings["nvidiaApiKey"] = mask_api_key(api_key) if mask_secret else api_key
        user_settings["aiKeyVerified"] = bool(api_key and verified_hash and verified_hash == _key_hash(api_key))
        return user_settings

    if conn is not None:
        return _load(conn)
    with get_conn() as c:
        return _load(c)


def _item_matches_exam(it: dict, ex: dict) -> bool:
    """Return True if a calendar item clearly corresponds to the given Settings exam."""
    if not isinstance(it, dict) or not isinstance(ex, dict) or it.get("completed"):
        return False
    course_stems = _extract_stems(str(ex.get("course") or ""))
    if not course_stems:
        return False
    it_blob = f"{it.get('title') or ''} {it.get('content') or ''}"
    it_stems = _extract_stems(it_blob)
    if not (course_stems & it_stems):
        return False
    it_fold = _tr_fold(it_blob)
    ex_s = normalize_date_str(ex.get("startDate") or ex.get("date"))
    ex_e = normalize_date_str(ex.get("endDate")) or ex_s
    it_d = normalize_date_str(it.get("date"))
    on_exam_date = bool(it_d and ex_s and ex_s <= it_d <= ex_e)
    has_exam_word = bool(_EXAM_EVENT_RE.search(it_fold)) or any(
        t in ("sınav", "sinav") for t in (it.get("tags") or [])
    )
    return on_exam_date or has_exam_word


def _sync_exam_priorities_in_role_config(
    conn: sqlite3.Connection,
    user_settings: dict,
    items: list[dict],
    allow_default_exam_ai: bool = False,
    overwrite_from_item: bool = False,
) -> bool:
    """Propagate item/AI priority changes into roleConfig exams so Settings and Calendar stay consistent."""
    role_cfg = user_settings.get("roleConfig")
    if not isinstance(role_cfg, dict):
        return False
    exams = role_cfg.get("exams")
    if not isinstance(exams, list) or not exams:
        return False

    auto_org = bool(user_settings.get("aiAutoOrganize", True))
    active_items = [it for it in items if not it.get("completed")]

    changed = False
    new_exams = []
    for raw_ex in exams:
        if not isinstance(raw_ex, dict):
            new_exams.append(raw_ex)
            continue
        ex = dict(raw_ex)
        cur_p = normalize_priority(ex.get("priority", 0))
        is_manual = bool(ex.get("priorityManual", False))

        matched_items = [it for it in active_items if _item_matches_exam(it, ex)]
        if overwrite_from_item and matched_items:
            latest_p = normalize_priority(matched_items[0].get("priority", 0))
            if latest_p != cur_p:
                ex["priority"] = latest_p
                ex["priorityManual"] = (latest_p == 0)
                changed = True
        elif cur_p == 0 and not is_manual:
            rated_prios = [normalize_priority(it.get("priority", 0)) for it in matched_items if normalize_priority(it.get("priority", 0)) > 0]
            if rated_prios:
                ex["priority"] = max(rated_prios)
                changed = True
            elif allow_default_exam_ai and auto_org:
                ex_type_fold = _tr_fold(str(ex.get("type") or ""))
                ex["priority"] = 3 if "final" in ex_type_fold else 2
                changed = True
        new_exams.append(ex)

    if changed:
        updated_cfg = {**role_cfg, "exams": new_exams}
        user_settings["roleConfig"] = updated_cfg
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('roleConfig', ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (json.dumps(updated_cfg, ensure_ascii=False),),
        )
    return changed


def _sync_items_from_role_config_exams(conn: sqlite3.Connection, role_cfg: dict) -> int:
    """Propagate Settings exam priority changes to matching active calendar items."""
    if not isinstance(role_cfg, dict):
        return 0
    exams = role_cfg.get("exams")
    if not isinstance(exams, list) or not exams:
        return 0
    rows = conn.execute(
        "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
        "FROM items WHERE COALESCE(completed, 0) = 0"
    ).fetchall()
    active_items = [row_to_item(r) for r in rows]
    updated_cnt = 0
    now_iso = utc_now_iso()
    for ex in exams:
        if not isinstance(ex, dict):
            continue
        ex_p = normalize_priority(ex.get("priority", 0))
        for it in active_items:
            if _item_matches_exam(it, ex) and normalize_priority(it.get("priority", 0)) != ex_p:
                conn.execute(
                    "UPDATE items SET priority = ?, updated_at = ? WHERE id = ?",
                    (ex_p, now_iso, it["id"]),
                )
                it["priority"] = ex_p
                updated_cnt += 1
    return updated_cnt


def get_full_state_dict() -> dict:
    with get_conn() as conn:
        user_settings = get_user_settings_from_db(conn, mask_secret=True)

        item_rows = conn.execute(
            "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
            "FROM items ORDER BY updated_at DESC"
        ).fetchall()
        items = [row_to_item(r) for r in item_rows]
        _sync_exam_priorities_in_role_config(conn, user_settings, items, allow_default_exam_ai=False)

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
    raw_body_key = (body.get("nvidiaApiKey") or "").strip() if isinstance(body, dict) else ""
    body_key = "" if is_masked_api_key(raw_body_key) else raw_body_key
    settings_key = (user_settings.get("nvidiaApiKey") or "").strip()
    if is_masked_api_key(settings_key):
        settings_key = str(load_vault_secrets().get("nvidiaApiKey") or "").strip()
    api_key = body_key or settings_key or os.environ.get("NVIDIA_API_KEY", "").strip()
    if DESKTOP_MODE:
        return api_key, DEFAULT_MODEL
    body_model = (body.get("nvidiaModel") or "").strip() if isinstance(body, dict) else ""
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
        "durationMin": normalize_duration_min(row["duration_min"] if "duration_min" in keys else 60),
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
        "durationMin": normalize_duration_min(data.get("durationMin", data.get("duration_min", 60))),
    }


def _extract_json_from_model_output(raw: str) -> dict:
    """Extract the first valid JSON object from raw LLM output."""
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


class RateLimitError(Exception):
    """Raised when NVIDIA API rate limits or local cooldowns prevent a request."""


class NvidiaRateLimiter:
    """Concurrency and cooldown guard for NVIDIA API calls (max 2 concurrent, 429 backoff)."""

    def __init__(self, max_concurrent: int = 2) -> None:
        self._lock = threading.Lock()
        self._sem = threading.Semaphore(max_concurrent)
        self._cooldown_until: float = 0.0
        self._last_bg_call: float = 0.0

    def get_status(self) -> dict:
        with self._lock:
            now = time.monotonic()
            cd = max(0, int(round(self._cooldown_until - now)))
            return {"cooldownSec": cd}

    def acquire(self, priority: str = "interactive") -> None:
        is_bg = (priority == "background")
        wait_left = 0.0
        with self._lock:
            now = time.monotonic()
            if now < self._cooldown_until:
                wait_left = self._cooldown_until - now
                if is_bg or wait_left > 8.0:
                    raise RateLimitError(
                        f"Kısa bir bekleme süresi aktif ({int(wait_left) + 1} sn sonra tekrar deneyin)."
                    )
            if is_bg:
                if (now - self._last_bg_call) < 4.0:
                    raise RateLimitError("Arka plan soğuma süresi aktif.")
                self._last_bg_call = now
                return

        if wait_left > 0:
            time.sleep(min(wait_left, 8.0))

    def note_429(self, retry_after_sec: float | None = None, priority: str = "interactive") -> float:
        with self._lock:
            now = time.monotonic()
            base = retry_after_sec if (retry_after_sec and retry_after_sec > 0) else (18.0 if priority == "background" else 8.0)
            wait_sec = min(max(base, 3.0), 45.0)
            self._cooldown_until = max(self._cooldown_until, now + wait_sec)
            return wait_sec


NVIDIA_RATE_LIMITER = NvidiaRateLimiter(max_concurrent=2)
_AMBIENT_CACHE_LOCK = threading.Lock()
_AMBIENT_INFLIGHT_COND = threading.Condition(_AMBIENT_CACHE_LOCK)
_AMBIENT_INFLIGHT = False
_AMBIENT_CACHE: dict = {"sig": "", "ts": 0.0, "data": None}
_ENRICH_LOCK = threading.Lock()
_LAST_ENRICH_TS: float = 0.0
_ENRICH_TIMER: threading.Timer | None = None


def _parse_retry_after(err: urllib.error.HTTPError) -> float | None:
    try:
        hdr = err.headers.get("Retry-After") if err.headers else None
        if hdr:
            return float(hdr.strip())
    except Exception:
        pass
    return None


def _nvidia_request(api_key: str, payload: dict, timeout: int = 60, priority: str = "interactive") -> dict:
    NVIDIA_RATE_LIMITER.acquire(priority=priority)
    data_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    max_attempts = 1 if priority == "background" else 2

    with NVIDIA_RATE_LIMITER._sem:
        for attempt in range(max_attempts):
            req = urllib.request.Request(
                NVIDIA_CHAT_URL,
                data=data_bytes,
                headers={
                    "Authorization": f"Bearer {(api_key or '').strip()}",
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    "User-Agent": f"Aurora-Planner/{APP_VERSION}",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    res_body = resp.read().decode("utf-8")
                    return json.loads(res_body)
            except urllib.error.HTTPError as e:
                if e.code in (429, 503):
                    ra = _parse_retry_after(e)
                    NVIDIA_RATE_LIMITER.note_429(retry_after_sec=ra, priority=priority)
                    if attempt + 1 < max_attempts:
                        backoff = min(ra or (2.5 * (attempt + 1)), 5.0)
                        time.sleep(backoff)
                        continue
                    raise RateLimitError("NVIDIA API hız sınırına ulaşıldı (HTTP 429). Kısa süre sonra otomatik devam edilecek.") from e
                raise
    raise RateLimitError("NVIDIA API isteği tamamlanamadı.")


def _get_personal_ai_rules(user_settings: dict | None = None) -> tuple[str, str]:
    """Return the active tone instruction and custom user prompt."""
    st = user_settings or {}
    tone_map = {
        "concise": "Yanıtların ekstra kısa, maddesiz, gereksiz uzatmasız ve doğrudan özlü olsun.",
        "motivating": "Sıcak, pozitif, destekleyici ve harekete geçirici bir üslup kullan.",
        "formal": "Resmi, mesafeli, saygılı ('siz' dili) ve profesyonel bir üslup kullan; asla laubali olma.",
        "balanced": "",
    }
    tone_note = tone_map.get(str(st.get("aiTone") or "balanced").strip().lower(), "")
    instr = str(st.get("aiPersonalInstructions") or "").strip()[:500]
    return tone_note, instr


def build_personal_ai_prefix(user_settings: dict | None = None) -> str:
    """Build the leading personalization block for system prompts."""
    tone_note, instr = _get_personal_ai_rules(user_settings)
    parts = []
    if tone_note:
        parts.append(f"İLETİŞİM TARZI: {tone_note}")
    if instr:
        parts.append(f"KULLANICI ÖZEL TALİMATI (EN YÜKSEK ÖNCELİKLİ): {instr}")
    if not parts:
        return ""
    return "KİŞİSELLEŞTİRME KURALLARI (TÜM VARSAYILAN TONLARDAN ÜSTÜNDÜR):\n- " + "\n- ".join(parts) + "\n\n"


def build_personal_ai_enforcement(user_settings: dict | None = None) -> str:
    """Build the trailing personalization reminder for recency adherence."""
    tone_note, instr = _get_personal_ai_rules(user_settings)
    if not tone_note and not instr:
        return ""
    lines = ["\n\nZORUNLU KİŞİSELLEŞTİRME KONTROLÜ (YANITINI YAZMADAN ÖNCE KESİNLİKLE UYGULA):"]
    if tone_note:
        lines.append(f"- Seçili iletişim tarzı: {tone_note}")
    if instr:
        lines.append(f'- Kullanıcının özel talimatı: "{instr}" — Bu talimatı asla görmezden gelme; yukarıdaki genel üslup ifadeleriyle çelişirse HER ZAMAN kullanıcının bu talimatı geçerlidir.')
    return "\n".join(lines)


_LOCAL_KEYWORD_RULES = [
    (r"\bmakal\w*", "Makale", "ders", 2),
    (r"\bslayt\w*|\bsunum\w*", "Sunum", "proje", 2),
    (r"\brapor\w*", "Rapor", "iş", 2),
    (r"\bproje\w*", "Proje", "proje", 2),
    (r"\bodev\w*", "Ödev", "ders", 2),
    (r"\bvize\w*", "Vize", "sınav", 3),
    (r"\bfinal\w*", "Final", "sınav", 3),
    (r"\bsinav\w*|\bquiz\w*", "Sınav", "sınav", 3),
    (r"\botel\w*|\bkonaklama\w*", "Otel", "otel", 3),
    (r"\bucus\w*|\bucak\w*", "Uçuş", "bilet", 3),
    (r"\bbilet\w*", "Bilet", "bilet", 3),
    (r"\btren\w*|\botobus\w*", "Yolculuk", "ulaşım", 3),
    (r"\btoplanti\w*|\bzoom\b|\bmeet\b", "Toplantı", "toplantı", 2),
    (r"\brandevu\w*", "Randevu", "randevu", 3),
    (r"\bdisci\w*|\bdis\s+hek", "Dişçi", "sağlık", 3),
    (r"\bdoktor\w*|\bhastane\w*|\bmuayene\w*", "Doktor", "sağlık", 3),
    (r"\bspor\w*|\bantrenman\w*|\bgym\b|\bkosu\w*|\bmacfit\b", "Spor", "spor", 1),
    (r"\bderbi\w*|\bmac\w*", "Maç", "eğlence", 1),
    (r"\bfatura\w*|\bodeme\w*|\bkira\w*|\btaksit\w*", "Ödeme", "kişisel", 2),
    (r"\balisveris\w*|\bmarket\w*", "Market", "alışveriş", 1),
    (r"\bkargo\w*|\bteslimat\w*", "Kargo", "kişisel", 1),
    (r"\bteslim\w*|\bdeadline\b", "Teslim", "teslim", 3),
    (r"\bmulakat\w*|\bstaj\w*|\bbasvuru\w*", "Başvuru", "iş", 3),
    (r"\bkutuphane\w*", "Kütüphane", "çalışma", 1),
    (r"\bkitap\w*", "Kitap", "dinlenme", 1),
    (r"\bdogum\s+gun", "Doğum G.", "arkadaş", 2),
    (r"\brezervasyon\w*", "Rezervasyon", "rezervasyon", 3),
    (r"\bvardiya\w*|\bnobet\w*", "Vardiya", "iş", 2),
    (r"\baraba\w*|\barac\w*|\bservis\w*|\bbakim\w*", "Araç", "kişisel", 2),
    (r"\bkuafor\w*|\bberber\w*", "Berber", "kişisel", 1),
    (r"\bpasaport\w*|\bvize\s+basvuru", "Pasaport", "seyahat", 3),
    (r"\bkahve\w*|\bbulusma\w*", "Buluşma", "arkadaş", 1),
    (r"\byemek\w*|\bkahvalti\w*", "Yemek", "kişisel", 1),
    (r"\bkod\w*|\byazilim\w*|\bpython\b|\bgithub\b", "Yazılım", "proje", 2),
    (r"\btatil\w*", "Tatil", "tatil", 1),
    (r"\bders\w*|\bkurs\w*", "Ders", "ders", 2),
]


def local_enrich_item(item: dict) -> dict:
    """Populate missing shortLabel, tags, and priority using local keyword heuristics."""
    out = dict(item)
    blob = _tr_fold(f"{out.get('title') or ''} {out.get('content') or ''}")
    matched_label = ""
    matched_tag = ""
    matched_prio = 0
    for pattern, lbl, tag, prio in _LOCAL_KEYWORD_RULES:
        if re.search(pattern, blob):
            matched_label, matched_tag, matched_prio = lbl, tag, prio
            break

    if not str(out.get("shortLabel") or "").strip():
        if matched_label:
            out["shortLabel"] = matched_label
        else:
            words = [w for w in re.findall(r"[A-Za-zÇĞİÖŞÜçğıöşü0-9]+", str(out.get("title") or "")) if _tr_fold(w) not in TR_STOPWORDS and len(w) >= 3]
            if words:
                w0 = words[0]
                out["shortLabel"] = (w0[0].upper() + w0[1:])[:13]

    if not out.get("tags") and matched_tag:
        out["tags"] = [matched_tag]

    if normalize_priority(out.get("priority", 0)) == 0 and matched_prio >= 3 and out.get("date"):
        out["priority"] = matched_prio
    return out


def build_local_ambient_insights(items: list[dict], user_settings: dict, drawer_items: list[dict] | None = None) -> dict:
    """Generate deterministic local insights for each tab when AI is unavailable."""
    now = datetime.now()
    today_str = now.strftime("%Y-%m-%d")
    now_time = now.strftime("%H:%M")
    week_end = (now + timedelta(days=7)).strftime("%Y-%m-%d")

    active = [it for it in items if not it.get("completed")]
    today_items = [it for it in active if it.get("date") == today_str]
    overdue = [it for it in active if it.get("date") and (it["date"] < today_str or (it["date"] == today_str and it.get("time") and it["time"] < now_time))]
    week_items = [it for it in active if it.get("date") and today_str <= it["date"] <= week_end]
    unscheduled_notes = [it for it in active if not it.get("date")]
    critical_items = [it for it in active if normalize_priority(it.get("priority", 0)) == 3]

    # Calendar summary: detect conflicts, upcoming exams, and busiest day
    day_counts: dict[str, int] = {}
    slot_counts: dict[tuple[str, str], list[str]] = {}
    for it in week_items:
        d = it["date"]
        day_counts[d] = day_counts.get(d, 0) + 1
        if it.get("time"):
            slot_counts.setdefault((d, it["time"]), []).append(it["title"])

    role_for_cal = user_settings.get("role", "student")
    role_cfg_cal = user_settings.get("roleConfig") if isinstance(user_settings.get("roleConfig"), dict) else {}
    upcoming_exams_cal = []
    if role_for_cal == "student" and isinstance(role_cfg_cal.get("exams"), list):
        month_ahead = (now + timedelta(days=21)).strftime("%Y-%m-%d")
        for ex in role_cfg_cal["exams"]:
            if not isinstance(ex, dict):
                continue
            sd = normalize_date_str(ex.get("startDate") or ex.get("date"))
            ed = normalize_date_str(ex.get("endDate")) or sd
            if sd and ed >= today_str and sd <= month_ahead:
                upcoming_exams_cal.append((sd, ex))
        upcoming_exams_cal.sort(key=lambda x: x[0])

    conflicts = [(k, v) for k, v in slot_counts.items() if len(v) > 1]
    if conflicts:
        (cd, ct), c_titles = conflicts[0]
        cal_text = f"{cd} saat {ct} civarında {' ve '.join(c_titles[:2])} üst üste biniyor; istersen birini kaydıralım."
    elif upcoming_exams_cal:
        ex_sd, ex_obj = upcoming_exams_cal[0]
        dt_ex = datetime.strptime(ex_sd, "%Y-%m-%d")
        ex_lbl = f"{dt_ex.day} {TR_MONTHS_DISPLAY[dt_ex.month]}"
        ew_ctx = _compute_exam_week_context(ex_sd, items, user_settings)
        if ew_ctx and ew_ctx["total"] >= 2:
            cal_text = f"{ex_lbl} haftasında {ew_ctx['label'].lower()} başlıyor ({ew_ctx['total']} sınav); hazırlıklarını son güne bırakmadan dengeli yayabilirsin."
        else:
            cal_text = f"{ex_lbl} tarihinde {ex_obj.get('course', 'Ders')} {ex_obj.get('type', 'sınavı').lower()} yaklaşıyor; hazırlıklarını son güne bırakmadan yayabilirsin."
    elif day_counts:
        busiest_d, busiest_c = max(day_counts.items(), key=lambda kv: kv[1])
        dt_b = datetime.strptime(busiest_d, "%Y-%m-%d")
        b_lbl = f"{dt_b.day} {TR_MONTHS_DISPLAY[dt_b.month]}"
        if busiest_c >= 3:
            cal_text = f"Bu hafta en yoğun günün {b_lbl} görünüyor; mümkünse bir işini daha sakin bir güne almak iyi gelir."
        else:
            cal_text = "Önümüzdeki hafta tempon gayet dengeli görünüyor; kendine de rahatça vakit kalacak."
    else:
        cal_text = "Önümüzdeki birkaç gün oldukça ferah; aklındaki planları rahatça yerleştirebilirsin."

    # Notes summary
    if overdue:
        notes_text = f"Geçmişten bekleyen {len(overdue)} yarım işin var; istersen önce onları hızlıca gözden geçirelim."
    elif len(unscheduled_notes) >= 4:
        notes_text = f"Tarihsiz duran {len(unscheduled_notes)} notun var; önemlilerine tarih ekleyip takvimine alabilirsin."
    elif critical_items:
        notes_text = f"Öncelikli işlerinin başında '{critical_items[0]['title']}' var; göz önünde tutmakta fayda var."
    else:
        notes_text = "Notların derli toplu duruyor; yeni bir nota tarih yazarsan takvimine kendiliğinden eklenir."

    # Holidays summary
    role = user_settings.get("role", "student")
    role_cfg = user_settings.get("roleConfig") if isinstance(user_settings.get("roleConfig"), dict) else {}
    exams = [ex for ex in (role_cfg.get("exams") or []) if isinstance(ex, dict) and (ex.get("startDate") or ex.get("date", "")) >= today_str]
    if role == "student" and exams:
        exams.sort(key=lambda x: x.get("startDate") or x.get("date", ""))
        next_ex = exams[0]
        hol_text = f"Yaklaşan {next_ex.get('course', 'ders')} sınavını hesaba kattım; mola önerilerini sınav günlerini bölmeden hazırlıyorum."
    elif role == "employee":
        hol_text = "Resmi tatilleri çalışma düzeninle birleştirip güzel uzun hafta sonları yakalayabilirsin."
    else:
        hol_text = "Yoğun dönemler arasında kendine küçük dinlenme araları ayırmayı unutma."

    # Home summary
    if today_items:
        home_text = f"Bugün önünde '{today_items[0]['title']}' ile başlayan sakin bir akış var."
    elif overdue:
        home_text = f"Bugün yeni bir şey yok ama geçmişten kalan {len(overdue)} işi toparlamak isteyebilirsin."
    else:
        home_text = "Bugün günün oldukça sakin; kendine vakit ayırabilir ya da aklındaki bir işe başlayabilirsin."

    today_sched = analyze_day_schedule(today_str, items, user_settings)
    cal_day_text = today_sched.get("dayInsight") or home_text

    return {
        "home": home_text,
        "calendar": cal_text,
        "calendarDay": cal_day_text,
        "notes": notes_text,
        "holidays": hol_text,
    }


def _strip_leading_clock_from_day_insight(text: str) -> str:
    """Strip any model-generated leading clock prefix so the client renders a live timestamp."""
    s = str(text or "").strip()
    if not s:
        return ""
    s = re.sub(
        r"^(?:bugün|bugun|şu\s*an|su\s*an)?\s*(?:saat\s*)?(?:[01]?\d|2[0-3])[:.][0-5]\d(?:'?(?:d[ae]|t[ae]|'da|'de|'ta|'te))?\s*[,;:\-–—]?\s*",
        "",
        s,
        flags=re.IGNORECASE,
    ).strip()
    s = re.sub(r"^(?:bugün|bugun)\s*[,;:\-–—]\s*", "", s, flags=re.IGNORECASE).strip()
    if len(s) > 1 and s[0].isupper() and not s[:2].isupper() and not s.startswith(("'", '"')):
        # Lowercase initial character using Turkish casing rules for inline continuation
        first = "i" if s[0] == "İ" else ("ı" if s[0] == "I" else s[0].lower())
        s = first + s[1:]
    return s


def _compute_ambient_signature(items: list[dict], user_settings: dict) -> str:
    now_dt = datetime.now()
    today_str = now_dt.strftime("%Y-%m-%d")
    mini = [
        (it.get("id"), it.get("title"), it.get("date"), it.get("time"), it.get("priority"), it.get("completed"))
        for it in items[:25]
    ]
    raw = json.dumps({
        "d": today_str,
        "p": _get_time_period_hint(now_dt),
        "r": user_settings.get("role"),
        "rc": user_settings.get("roleConfig") or {},
        "i": user_settings.get("aiPersonalInstructions", ""),
        "t": user_settings.get("aiTone", "balanced"),
        "m": mini,
    }, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def _load_ambient_cache_from_db() -> dict | None:
    try:
        with get_conn() as conn:
            row = conn.execute("SELECT payload FROM ai_cache WHERE cache_date = 'ambient_v4'").fetchone()
        if row and row["payload"]:
            parsed = json.loads(row["payload"])
            if isinstance(parsed, dict) and isinstance(parsed.get("data"), dict):
                return {
                    "sig": str(parsed.get("sig") or ""),
                    "ts": float(parsed.get("ts") or 0.0),
                    "data": parsed["data"],
                }
    except Exception:
        pass
    return None


def _save_ambient_cache_to_db(sig: str, ts: float, data: dict) -> None:
    try:
        payload = json.dumps({"sig": sig, "ts": ts, "data": data}, ensure_ascii=False)
        with get_conn() as conn:
            conn.execute(
                "INSERT INTO ai_cache (cache_date, payload) VALUES ('ambient_v4', ?) "
                "ON CONFLICT(cache_date) DO UPDATE SET payload = excluded.payload",
                (payload,),
            )
    except Exception:
        pass


def get_ambient_insights(force: bool = False, priority: str = "background") -> dict:
    """Compute batched ambient insights with SQLite persistence and single-flight locking."""
    global _AMBIENT_INFLIGHT
    now_dt = datetime.now()
    today_str = now_dt.strftime("%Y-%m-%d")
    now_time = now_dt.strftime("%H:%M")

    with get_conn() as conn:
        user_settings = get_user_settings_from_db(conn)
        rows = conn.execute(
            "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
            "FROM items ORDER BY COALESCE(completed, 0) ASC, date ASC, priority DESC, updated_at DESC LIMIT 35"
        ).fetchall()
        items = [row_to_item(r) for r in rows]

    drawer_items = load_drawer_items()[:10]
    local_insights = build_local_ambient_insights(items, user_settings, drawer_items)

    if user_settings.get("aiAmbientEnabled") is False:
        return {
            "ok": True,
            "disabled": True,
            "mode": "off",
            "cached": False,
            "rateLimited": False,
            "insights": {},
            "updatedAt": utc_now_iso(),
        }

    api_key, model = get_nvidia_credentials(user_settings)
    if not api_key:
        return {
            "ok": True,
            "mode": "local",
            "cached": False,
            "rateLimited": False,
            "insights": local_insights,
            "updatedAt": utc_now_iso(),
        }

    sig = _compute_ambient_signature(items, user_settings)
    now_wall = time.time()

    with _AMBIENT_INFLIGHT_COND:
        # Hydrate in-memory cache from SQLite on cold boot
        if not _AMBIENT_CACHE.get("data"):
            db_cached = _load_ambient_cache_from_db()
            if db_cached:
                _AMBIENT_CACHE["sig"] = db_cached["sig"]
                _AMBIENT_CACHE["ts"] = db_cached["ts"]
                _AMBIENT_CACHE["data"] = db_cached["data"]

        # Wait on single-flight condition to avoid duplicate concurrent NVIDIA calls
        if _AMBIENT_INFLIGHT and not force:
            _AMBIENT_INFLIGHT_COND.wait(timeout=40.0)
            now_wall = time.time()

        cached_data = _AMBIENT_CACHE.get("data")
        cached_sig = _AMBIENT_CACHE.get("sig")
        cached_ts = float(_AMBIENT_CACHE.get("ts") or 0.0)
        age = max(0.0, now_wall - cached_ts)
        if cached_data and not force:
            if (cached_sig == sig and age < 2400) or age < 25:
                return {
                    "ok": True,
                    "mode": "ai",
                    "cached": True,
                    "rateLimited": False,
                    "insights": cached_data,
                    "updatedAt": utc_now_iso(),
                }

        _AMBIENT_INFLIGHT = True

    personal_prefix = build_personal_ai_prefix(user_settings)
    personal_enforce = build_personal_ai_enforcement(user_settings)
    system_prompt = (
        f"{personal_prefix}"
        "Sen kullanıcının sıcak, samimi ve sağduyulu kişisel asistanı Aurora'sın.\n"
        f"Bugün: {today_str} ({TR_WEEKDAYS[now_dt.weekday()]}), Saat: {now_time}.\n"
        "ÜSLUP KURALI: Asla teknik veya robotik konuşma; 'sıradaki blok', '23 saat boş alan', 'saatli odak bloğu', 'aktif kayıt', 'slot' gibi ifadeler KESİNLİKLE kullanma. Gerçek bir kişisel asistan gibi yumuşak, doğal ve günlük Türkçe konuş. Tatil, bayram veya yılbaşı günlerinde asla ders/çalışma/odak önerme; dinlenmeyi öner.\n"
        "Her sekme için en fazla 1 kısa cümle (max 140 karakter) yaz:\n"
        '- "home": Günün vaktine uygun sıcak ve kısa bir hatırlatma\n'
        '- "calendar": Haftalık yoğunluk ve genel denge üzerine yumuşak bir gözlem\n'
        '- "calendarDay": Günün akışı üzerine samimi 1 cümle. KESİNLİKLE "Bugün" veya saat (örn. "19:41") YAZMA; doğrudan küçük harfle başlayan devam cümlesi yaz (örn: "akşamın geri kalanı oldukça sakin görünüyor, kendine biraz dinlenme vakti ayırabilirsin."), çünkü sistem "Bugün HH:MM, " kısmını canlı olarak kendisi yazar.\n'
        '- "notes": Bekleyen veya önemli notlara dair nazik bir hatırlatma\n'
        '- "holidays": Sınav/çalışma temposuna uygun kısa bir mola tavsiyesi\n'
        "YALNIZCA geçerli JSON döndür (ek metin/markdown yok):\n"
        '{"home": "...", "calendar": "...", "calendarDay": "...", "notes": "...", "holidays": "..."}'
        f"{personal_enforce}"
    )

    compact_items = [
        {
            "title": it["title"][:60],
            "date": it["date"],
            "time": it["time"],
            "type": it["type"],
            "priority": it["priority"],
            "completed": it["completed"],
        }
        for it in items[:18]
    ]
    compact_drawer = [
        {"title": str(d.get("title") or "")[:50], "category": d.get("category", "text")}
        for d in drawer_items[:5]
    ]
    user_content = json.dumps({
        "name": user_settings.get("name", ""),
        "role": user_settings.get("role", "student"),
        "roleConfig": user_settings.get("roleConfig", {}),
        "items": compact_items,
        "recentDrawer": compact_drawer,
    }, ensure_ascii=False)

    try:
        ai_res = call_nvidia_chat(
            api_key, model, system_prompt, user_content,
            timeout=35, max_tokens=520, temperature=0.3, priority=priority,
        )
        merged = {
            "home": str(ai_res.get("home") or local_insights["home"]).strip()[:180],
            "calendar": str(ai_res.get("calendar") or local_insights["calendar"]).strip()[:180],
            "calendarDay": _strip_leading_clock_from_day_insight(ai_res.get("calendarDay") or local_insights["calendarDay"])[:180],
            "notes": str(ai_res.get("notes") or local_insights["notes"]).strip()[:180],
            "holidays": str(ai_res.get("holidays") or local_insights["holidays"]).strip()[:180],
        }
        if not user_settings.get("aiKeyVerified"):
            save_vault_secrets({"verifiedKeyHash": _key_hash(api_key)})
        saved_ts = time.time()
        with _AMBIENT_INFLIGHT_COND:
            _AMBIENT_CACHE["sig"] = sig
            _AMBIENT_CACHE["ts"] = saved_ts
            _AMBIENT_CACHE["data"] = merged
            _AMBIENT_INFLIGHT = False
            _AMBIENT_INFLIGHT_COND.notify_all()
        _save_ambient_cache_to_db(sig, saved_ts, merged)
        return {
            "ok": True,
            "mode": "ai",
            "cached": False,
            "rateLimited": False,
            "insights": merged,
            "updatedAt": utc_now_iso(),
        }
    except RateLimitError:
        with _AMBIENT_INFLIGHT_COND:
            _AMBIENT_INFLIGHT = False
            _AMBIENT_INFLIGHT_COND.notify_all()
            fallback_ai = _AMBIENT_CACHE.get("data")
        return {
            "ok": True,
            "mode": "ai" if fallback_ai else "local",
            "cached": bool(fallback_ai),
            "rateLimited": True,
            "insights": fallback_ai or local_insights,
            "updatedAt": utc_now_iso(),
        }
    except Exception:
        with _AMBIENT_INFLIGHT_COND:
            _AMBIENT_INFLIGHT = False
            _AMBIENT_INFLIGHT_COND.notify_all()
            fallback_ai = _AMBIENT_CACHE.get("data")
        return {
            "ok": True,
            "mode": "ai" if fallback_ai else "local",
            "cached": bool(fallback_ai),
            "rateLimited": False,
            "insights": fallback_ai or local_insights,
            "updatedAt": utc_now_iso(),
        }

def run_silent_ai_organize(force: bool = False) -> dict:
    """Silently backfill missing short labels, tags, and priorities in batches."""
    global _LAST_ENRICH_TS
    with _ENRICH_LOCK:
        now_m = time.monotonic()
        if not force and (now_m - _LAST_ENRICH_TS) < 600:
            return {"ok": True, "skipped": True, "updated": 0}
        _LAST_ENRICH_TS = now_m

    with get_conn() as conn:
        user_settings = get_user_settings_from_db(conn)
        rows = conn.execute(
            "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
            "FROM items WHERE COALESCE(completed, 0) = 0 ORDER BY updated_at DESC LIMIT 20"
        ).fetchall()
        items = [row_to_item(r) for r in rows]

    candidates = [
        it for it in items
        if not str(it.get("shortLabel") or "").strip() or not it.get("tags")
    ][:8]

    exam_synced = False
    with get_conn() as conn:
        exam_synced = _sync_exam_priorities_in_role_config(conn, user_settings, items, allow_default_exam_ai=True)

    if not candidates:
        return {"ok": True, "updated": 1 if exam_synced else 0, "mode": "exam-sync" if exam_synced else "none"}

    api_key, model = get_nvidia_credentials(user_settings)
    use_ai = bool(api_key and user_settings.get("aiAutoOrganize", True))

    updated_count = 0
    if use_ai:
        personal_prefix = build_personal_ai_prefix(user_settings)
        system_prompt = (
            f"{personal_prefix}"
            "Sen Aurora'nın sessiz arka plan düzenleyicisisin. Verilen kayıtlar için:\n"
            "- shortLabel: Takvim kutucuğuna sığacak 1 kelimelik net Türkçe kısa ad (max 12 karakter)\n"
            "- tags: En fazla 2 küçük harfli tek kelimelik Türkçe etiket (izinli: tatil, bilet, otel, sınav, iş, ders, hazırlık, seyahat, rezervasyon, ulaşım, alışveriş, mola, dinlenme, çalışma, teslim, proje, yaratıcı, iletişim, özet, tekrar, plan, not, hatırlatma, toplantı, randevu, sağlık, spor, eğlence, aile, arkadaş, kişisel, diğer)\n"
            "- priority: Mevcut priority 0 ise uygun değer öner (0, 1, 2 veya 3; sınav/bilet/teslim/randevu=3)\n"
            "YALNIZCA JSON döndür:\n"
            '{"updates": [{"id": "...", "shortLabel": "TekKelime", "tags": ["plan"], "priority": 2}]}'
        )
        req_items = [
            {"id": c["id"], "title": c["title"][:70], "content": (c.get("content") or "")[:90], "date": c["date"], "priority": c["priority"]}
            for c in candidates
        ]
        try:
            ai_res = call_nvidia_chat(
                api_key, model, system_prompt,
                json.dumps({"items": req_items}, ensure_ascii=False),
                timeout=35, max_tokens=700, temperature=0.15, priority="background",
            )
            upd_list = ai_res.get("updates") if isinstance(ai_res, dict) else []
            by_id = {c["id"]: c for c in candidates}
            if isinstance(upd_list, list) and upd_list:
                with get_conn() as conn:
                    for u in upd_list:
                        if not isinstance(u, dict):
                            continue
                        uid = str(u.get("id") or "")
                        orig = by_id.get(uid)
                        if not orig:
                            continue
                        new_sl = str(u.get("shortLabel") or orig.get("shortLabel") or "").strip()[:14]
                        new_tags = orig["tags"] if orig.get("tags") else normalize_ai_tags(u.get("tags"), orig["type"])
                        new_prio = orig["priority"] if orig["priority"] > 0 else normalize_priority(u.get("priority", 0))
                        if new_sl != orig.get("shortLabel") or new_tags != orig.get("tags") or new_prio != orig.get("priority"):
                            conn.execute(
                                "UPDATE items SET short_label = ?, tags = ?, priority = ? WHERE id = ?",
                                (new_sl, json.dumps(new_tags, ensure_ascii=False), new_prio, uid),
                            )
                            updated_count += 1
                return {"ok": True, "updated": updated_count, "mode": "ai"}
        except Exception:
            pass

    # Local heuristic fallback when AI is unavailable or rate-limited
    with get_conn() as conn:
        for orig in candidates:
            enriched = local_enrich_item(orig)
            if (
                enriched.get("shortLabel") != orig.get("shortLabel")
                or enriched.get("tags") != orig.get("tags")
                or enriched.get("priority") != orig.get("priority")
            ):
                conn.execute(
                    "UPDATE items SET short_label = ?, tags = ?, priority = ? WHERE id = ?",
                    (
                        enriched.get("shortLabel") or "",
                        json.dumps(enriched.get("tags") or [], ensure_ascii=False),
                        normalize_priority(enriched.get("priority", 0)),
                        orig["id"],
                    ),
                )
                updated_count += 1
    return {"ok": True, "updated": updated_count, "mode": "local"}


def _schedule_debounced_organize() -> None:
    global _ENRICH_TIMER
    with _ENRICH_LOCK:
        if _ENRICH_TIMER is not None:
            try:
                _ENRICH_TIMER.cancel()
            except Exception:
                pass
        _ENRICH_TIMER = threading.Timer(15.0, lambda: run_silent_ai_organize(force=False))
        _ENRICH_TIMER.daemon = True
        _ENRICH_TIMER.start()


def prewarm_ai_systems() -> None:
    """Prewarm ambient insights and silent organizer in a background thread on startup."""
    def _worker():
        try:
            user_settings = get_user_settings_from_db()
            api_key, _ = get_nvidia_credentials(user_settings)
            if api_key:
                # Ambient call also verifies the API key without an extra test request
                res = get_ambient_insights(force=False, priority="background")
                if res.get("mode") == "ai" and user_settings.get("aiAutoOrganize", True):
                    time.sleep(4.2)
                    run_silent_ai_organize(force=False)
            else:
                run_silent_ai_organize(force=False)
        except Exception:
            pass

    threading.Thread(target=_worker, name="AuroraAiPrewarm", daemon=True).start()


# ==========================================================================
# Persistent AI Chat Sessions (SQLite)
# ==========================================================================
def list_chat_sessions(limit: int = 50) -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT s.id, s.title, s.created_at, s.updated_at,
                   (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id) AS msg_count,
                   (SELECT content FROM chat_messages m WHERE m.session_id = s.id ORDER BY m.created_at DESC LIMIT 1) AS last_preview
            FROM chat_sessions s
            ORDER BY s.updated_at DESC
            LIMIT ?
            """,
            (int(limit),),
        ).fetchall()
    return [
        {
            "id": r["id"],
            "title": r["title"] or "Yeni Sohbet",
            "createdAt": r["created_at"] or "",
            "updatedAt": r["updated_at"] or "",
            "messageCount": int(r["msg_count"] or 0),
            "preview": str(r["last_preview"] or "")[:90],
        }
        for r in rows
    ]


def create_chat_session(title: str = "Yeni Sohbet") -> dict:
    now = utc_now_iso()
    sid = f"chat_{int(time.time() * 1000)}_{secrets.token_hex(3)}"
    clean_title = (str(title or "").strip()[:80]) or "Yeni Sohbet"
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (sid, clean_title, now, now),
        )
    return {"id": sid, "title": clean_title, "createdAt": now, "updatedAt": now, "messageCount": 0, "preview": ""}


def get_chat_session_detail(session_id: str) -> dict | None:
    with get_conn() as conn:
        srow = conn.execute(
            "SELECT id, title, created_at, updated_at FROM chat_sessions WHERE id = ?",
            (session_id,),
        ).fetchone()
        if not srow:
            return None
        mrows = conn.execute(
            "SELECT id, role, content, actions_json, images_count, created_at "
            "FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC",
            (session_id,),
        ).fetchall()
    msgs = []
    for m in mrows:
        try:
            acts = json.loads(m["actions_json"]) if m["actions_json"] else []
            if not isinstance(acts, list):
                acts = []
        except json.JSONDecodeError:
            acts = []
        msgs.append({
            "id": m["id"],
            "role": m["role"],
            "content": m["content"] or "",
            "actions": acts,
            "imagesCount": int(m["images_count"] or 0),
            "createdAt": m["created_at"] or "",
        })
    return {
        "id": srow["id"],
        "title": srow["title"] or "Yeni Sohbet",
        "createdAt": srow["created_at"] or "",
        "updatedAt": srow["updated_at"] or "",
        "messages": msgs,
    }


def append_chat_turn(
    session_id: str,
    user_text: str,
    assistant_reply: str,
    actions: list[dict],
    images_count: int = 0,
) -> dict | None:
    if not session_id:
        return None
    now1 = utc_now_iso()
    time.sleep(0.002)
    now2 = utc_now_iso()
    uid = f"msg_{int(time.time() * 1000)}_{secrets.token_hex(2)}u"
    aid = f"msg_{int(time.time() * 1000)}_{secrets.token_hex(2)}a"
    with get_conn() as conn:
        srow = conn.execute("SELECT id, title FROM chat_sessions WHERE id = ?", (session_id,)).fetchone()
        if not srow:
            auto_title = (user_text.splitlines()[0].strip()[:52] if user_text else "Görsel Analizi") or "Yeni Sohbet"
            conn.execute(
                "INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
                (session_id, auto_title, now1, now2),
            )
            title_out = auto_title
        else:
            title_out = srow["title"] or "Yeni Sohbet"
            if title_out in ("Yeni Sohbet", "") and (user_text or images_count):
                title_out = (user_text.splitlines()[0].strip()[:52] if user_text else "Görsel Analizi") or "Yeni Sohbet"
            conn.execute(
                "UPDATE chat_sessions SET title = ?, updated_at = ? WHERE id = ?",
                (title_out, now2, session_id),
            )
        conn.execute(
            "INSERT INTO chat_messages (id, session_id, role, content, actions_json, images_count, created_at) VALUES (?, ?, 'user', ?, '[]', ?, ?)",
            (uid, session_id, user_text, int(images_count), now1),
        )
        conn.execute(
            "INSERT INTO chat_messages (id, session_id, role, content, actions_json, images_count, created_at) VALUES (?, ?, 'assistant', ?, ?, 0, ?)",
            (aid, session_id, assistant_reply, json.dumps(actions or [], ensure_ascii=False), now2),
        )
    return {"id": session_id, "title": title_out, "updatedAt": now2}


def call_nvidia_messages(
    api_key: str,
    model: str,
    messages: list[dict],
    timeout: int = 60,
    max_tokens: int = 1600,
    temperature: float = 0.35,
    priority: str = "interactive",
) -> dict:
    payload = {
        "model": DEFAULT_MODEL if DESKTOP_MODE else (model or DEFAULT_MODEL),
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    parsed = _nvidia_request(api_key, payload, timeout=timeout, priority=priority)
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
    priority: str = "interactive",
) -> dict:
    payload = {
        "model": DEFAULT_MODEL if DESKTOP_MODE else (model or DEFAULT_MODEL),
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
        "temperature": temperature,
        "max_tokens": max_tokens,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    parsed = _nvidia_request(api_key, payload, timeout=timeout, priority=priority)
    raw_msg = _extract_choice_text(parsed)
    return _extract_json_from_model_output(raw_msg)


def call_nvidia_test(api_key: str, model: str, timeout: int = 15, priority: str = "interactive") -> dict:
    payload = {
        "model": DEFAULT_MODEL if DESKTOP_MODE else (model or DEFAULT_MODEL),
        "messages": [{"role": "user", "content": "Sadece OK yaz"}],
        "temperature": 0.1,
        "max_tokens": 256,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    start = time.time()
    parsed = _nvidia_request(api_key, payload, timeout=timeout, priority=priority)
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
        if not getattr(self, "_custom_cache_header", False):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Permissions-Policy", "camera=(), geolocation=(), payment=(), usb=()")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; "
            "object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        )
        super().end_headers()

    def _is_valid_local_host(self) -> bool:
        host_hdr = (self.headers.get("Host") or "").strip().lower()
        if not host_hdr:
            return True
        host_only = host_hdr.split(":", 1)[0]
        return host_only in ("127.0.0.1", "localhost")

    def _is_valid_local_origin(self) -> bool:
        for hdr_name in ("Origin", "Referer"):
            val = (self.headers.get(hdr_name) or "").strip()
            if not val:
                continue
            p = urlparse(val)
            if p.scheme not in ("http", "https") or (p.hostname or "").lower() not in ("127.0.0.1", "localhost"):
                return False
        return True

    def _is_authorized_request(self, parsed, allow_wakeup: bool = False) -> bool:
        if not self._is_valid_local_host() or not self._is_valid_local_origin():
            return False
        if not DESKTOP_MODE or not DESKTOP_TOKEN:
            return True
        if allow_wakeup:
            wk = (self.headers.get("X-Aurora-Wakeup") or "").strip()
            if not DESKTOP_WAKEUP_TOKEN or (wk and secrets.compare_digest(wk, DESKTOP_WAKEUP_TOKEN)):
                return True
        if self._is_desktop_client(parsed):
            return True
        hdr_tok = (self.headers.get("X-Aurora-Token") or "").strip()
        return bool(hdr_tok and secrets.compare_digest(hdr_tok, DESKTOP_TOKEN))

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
        if length > 28 * 1024 * 1024:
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

        if not self._is_authorized_request(parsed, allow_wakeup=(path == "/api/desktop/wakeup")):
            return self._send_json(403, {"error": "Bu yerel sunucu yalnızca Aurora masaüstü uygulamasına açıktır."})

        if path == "/api/state":
            return self._handle_get_state()
        if path == "/api/drawer":
            return self._handle_get_drawer()
        if path.startswith("/api/vault/image/"):
            return self._handle_get_vault_image(path)
        if path == "/api/ai/daily":
            return self._handle_ai_daily()
        if path == "/api/ai/ambient":
            return self._handle_ai_ambient()
        if path == "/api/ai/status":
            return self._handle_ai_status()
        if path == "/api/ai/sessions":
            return self._handle_list_chat_sessions()
        if path.startswith("/api/ai/sessions/"):
            sid = unquote(path[len("/api/ai/sessions/"):]).strip("/")
            if sid:
                return self._handle_get_chat_session(sid)
        if path == "/api/schedule/day":
            return self._handle_schedule_day()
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
        if path in ("/", "/index.html"):
            is_desktop = bool(DESKTOP_MODE and self._is_desktop_client(parsed))
            return self._serve_index_html(is_desktop=is_desktop)

        decoded_rel = unquote(path).lstrip("/")
        path_parts = [p for p in Path(decoded_rel).parts if p not in ("/", "\\")]
        ext = Path(decoded_rel).suffix.lower()
        if (
            not path_parts
            or any(p.startswith(".") or p == ".." or p.lower() == "aurorakasa" for p in path_parts)
            or ext not in STATIC_ALLOWED_EXTENSIONS
        ):
            return self._send_json(403, {"error": "Bu dosyaya doğrudan erişim yasaktır"})
        try:
            resolved_target = (BASE_DIR / decoded_rel).resolve()
            resolved_target.relative_to(BASE_DIR.resolve())
        except Exception:
            return self._send_json(403, {"error": "Bu dosyaya doğrudan erişim yasaktır"})

        super().do_GET()

    def _is_desktop_client(self, parsed) -> bool:
        """Verify desktop session token from query string or HttpOnly cookie."""
        if not DESKTOP_TOKEN:
            return False
        qs = parse_qs(parsed.query)
        q_tok = qs.get("desktop", [""])[0]
        if q_tok and secrets.compare_digest(q_tok, DESKTOP_TOKEN):
            return True
        cookie_hdr = self.headers.get("Cookie") or ""
        for part in cookie_hdr.split(";"):
            k, _, v = part.strip().partition("=")
            if k == "aurora_desktop" and v and secrets.compare_digest(v, DESKTOP_TOKEN):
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
                "#themeSelector{grid-template-columns:repeat(3,minmax(0,1fr))!important;}"
                ".theme-preview-system{background:linear-gradient(135deg,#FAF8F5 0%,#FAF8F5 49%,#1A1B22 51%,#1A1B22 100%)!important;border:1px solid var(--border)!important;}"
                "@media (max-width:520px){#themeSelector{grid-template-columns:1fr!important;}}"
                ".settings-season-info .card-badge,.settings-season-info [data-static-badge='1']{cursor:default!important;user-select:none!important;pointer-events:none!important;}"
                "input,textarea,[contenteditable='true']{user-select:text!important;-webkit-user-select:text!important;}"
                + (
                    "#sidebarBrandBtn,.sidebar-brand,#cmdPaletteBtn,#themeToggleBtn,.sidebar-footer{display:none!important;}"
                    "@media (min-width:769px){.sidebar{padding-top:14px!important;}}"
                    if is_desktop
                    else ""
                )
                + (
                    ".aurora-ambient-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 13px;margin:0 0 14px 0;border-radius:12px;background:var(--surface);border:1px solid var(--border);font-size:12.5px;color:var(--text);line-height:1.45;box-shadow:0 2px 10px rgba(0,0,0,0.03);transition:border-color .18s ease,background-color .18s ease,opacity .18s ease;}"
                    ".aurora-ambient-bar.is-ai{border-color:rgba(142,132,216,0.42);background:linear-gradient(90deg,var(--accent-soft),var(--surface));}"
                    ".aurora-ambient-left{display:flex;align-items:center;gap:8px;min-width:0;flex:1;}"
                    ".aurora-ambient-pill{font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--accent-soft);color:var(--accent);white-space:nowrap;flex-shrink:0;}"
                    ".aurora-ambient-bar:not(.is-ai) .aurora-ambient-pill{background:var(--secondary-soft);color:var(--secondary);}"
                    ".aurora-ambient-text{min-width:0;color:var(--text);}"
                    ".ai-model-readonly-pill{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 11px;border-radius:9px;background:var(--bg);border:1px solid var(--border);font-size:12px;color:var(--muted);}"
                    ".ai-model-readonly-pill code{font-family:ui-monospace,Consolas,monospace;color:var(--text);font-size:11.5px;user-select:text!important;-webkit-user-select:text!important;cursor:text!important;}"
                    ".ai-model-lock-badge{font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:var(--accent-soft);color:var(--accent);white-space:nowrap;}"
                    ".ai-key-info-banner{margin-top:8px;padding:10px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);border-left:3px solid var(--accent);font-size:12px;line-height:1.5;color:var(--muted);}"
                    ".ai-key-info-banner strong{color:var(--text);}"
                    ".vision-multi-queue{margin-top:12px;padding:10px 12px;border-radius:12px;background:var(--bg);border:1px solid var(--border);display:flex;flex-direction:column;gap:10px;}"
                    ".vision-queue-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-weight:700;color:var(--text);}"
                    ".vision-queue-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:8px;}"
                    ".vision-thumb-card{position:relative;border-radius:9px;overflow:hidden;border:1px solid var(--border);background:var(--surface);aspect-ratio:4/3;}"
                    ".vision-thumb-card img{width:100%;height:100%;object-fit:cover;display:block;}"
                    ".vision-thumb-remove{position:absolute;top:4px;right:4px;width:20px;height:20px;border-radius:50%;background:rgba(15,17,24,0.82);color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center;cursor:pointer;border:none;}"
                    ".vision-confirm-gallery{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px;}"
                    ".vision-confirm-gallery img{width:92px;height:68px;object-fit:cover;border-radius:8px;border:1px solid var(--border);}"
                    ".ai-profile-stack{display:flex;flex-direction:column;gap:14px;max-width:760px;}"
                    ".ai-preset-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;}"
                    ".ai-preset-chip{padding:5px 10px;border-radius:999px;border:1px solid var(--border);background:var(--bg);color:var(--muted);font-size:11.5px;font-weight:600;cursor:pointer;}"
                    ".ai-preset-chip:hover{border-color:var(--accent);color:var(--accent);background:var(--accent-soft);}"
                    "#navAiProfileBtn .nav-label{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;text-align:center;}"
                    ".aurora-ambient-refresh{width:24px;height:24px;border-radius:7px;border:1px solid transparent;background:transparent;color:var(--muted);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;transition:background-color .14s ease,color .14s ease;}"
                    ".aurora-ambient-refresh:hover{background:var(--bg);color:var(--accent);border-color:var(--border);}"
                    ".aurora-ambient-refresh:disabled{opacity:.45;cursor:default;}"
                    ".ai-tone-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:4px;}"
                    ".ai-tone-card{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:12px 13px;border-radius:12px;background:var(--bg);border:1.5px solid var(--border);color:var(--text);text-align:left;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,box-shadow .16s ease,transform .12s ease;}"
                    ".ai-tone-card:hover{border-color:rgba(142,132,216,0.55);background:var(--surface);transform:translateY(-1px);}"
                    ".ai-tone-card.is-selected{background:var(--accent-soft);border-color:var(--accent);box-shadow:0 0 0 1px var(--accent),0 6px 16px rgba(142,132,216,0.18);}"
                    ".ai-tone-card-top{display:flex;align-items:center;justify-content:space-between;width:100%;gap:6px;}"
                    ".ai-tone-card-title{font-size:13px;font-weight:700;color:var(--text);display:inline-flex;align-items:center;gap:6px;}"
                    ".ai-tone-card.is-selected .ai-tone-card-title{color:var(--accent);}"
                    ".ai-tone-card-check{width:16px;height:16px;border-radius:50%;border:1.5px solid var(--border);display:inline-flex;align-items:center;justify-content:center;font-size:10px;color:transparent;flex-shrink:0;}"
                    ".ai-tone-card.is-selected .ai-tone-card-check{background:var(--accent);border-color:var(--accent);color:#fff;}"
                    "[data-theme='dark'] .ai-tone-card.is-selected .ai-tone-card-check{color:#1A1B22;}"
                    ".ai-tone-card-sub{font-size:11.5px;color:var(--muted);line-height:1.35;}"
                    ".vision-limit-pill{display:inline-flex;align-items:center;gap:6px;margin-top:8px;padding:4px 10px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:11.5px;font-weight:600;}"
                    ".note-ai-polish-btn{display:inline-flex;align-items:center;gap:5px;padding:8px 13px;border-radius:var(--radius-sm);border:1px solid rgba(142,132,216,0.45);background:var(--accent-soft);color:var(--accent);font-size:12.5px;font-weight:600;cursor:pointer;transition:background-color .14s ease,border-color .14s ease;}"
                    ".note-ai-polish-btn:hover:not(:disabled){border-color:var(--accent);}"
                    ".note-ai-polish-btn:disabled{opacity:.65;cursor:default;}"
                    "@media (max-width:680px){.ai-tone-grid{grid-template-columns:repeat(2,minmax(0,1fr));}}"
                    "@keyframes auroraAmbientShimmer{0%{background-position:200% 0;}100%{background-position:-200% 0;}}"
                    ".aurora-ambient-bar.is-loading .aurora-ambient-text{opacity:.55;}"
                    ".aurora-ambient-bar.is-loading{background:linear-gradient(90deg,var(--surface) 25%,var(--accent-soft) 50%,var(--surface) 75%);background-size:200% 100%;animation:auroraAmbientShimmer 1.6s ease-in-out infinite;}"
                    "html.desktop-sleeping .aurora-ambient-bar.is-loading,html.perf-lite .aurora-ambient-bar.is-loading{animation:none!important;}"
                    "button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid rgba(142,132,216,0.65);outline-offset:2px;}"
                    ".ai-instr-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px;flex-wrap:wrap;}"
                    ".ai-instr-toolbar-left{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}"
                    ".ai-optimize-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:9px;border:1px solid rgba(142,132,216,0.48);background:var(--accent-soft);color:var(--accent);font-size:12px;font-weight:700;cursor:pointer;transition:background-color .14s ease,border-color .14s ease,color .14s ease,transform .1s ease;}"
                    ".ai-optimize-btn:hover:not(:disabled){background:var(--accent);color:#fff;border-color:var(--accent);}"
                    "[data-theme='dark'] .ai-optimize-btn:hover:not(:disabled){color:#1A1B22;}"
                    ".ai-optimize-btn:disabled{opacity:.65;cursor:default;}"
                    ".ai-undo-btn{display:inline-flex;align-items:center;gap:4px;padding:6px 10px;border-radius:9px;border:1px solid var(--border);background:var(--bg);color:var(--muted);font-size:11.5px;font-weight:600;cursor:pointer;}"
                    ".ai-undo-btn:hover{border-color:var(--accent);color:var(--text);}"
                    ".ai-save-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-radius:14px;background:var(--surface);border:1px solid var(--border);}"
                    ".ai-save-bar-hint{font-size:12px;color:var(--muted);line-height:1.4;}"
                    ".ai-inline-action-btn{padding:5px 10px;border-radius:8px;border:1px solid var(--border);background:var(--surface);color:var(--muted);font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;transition:border-color .14s ease,color .14s ease,background-color .14s ease;}"
                    ".ai-inline-action-btn:hover:not(:disabled){border-color:var(--accent);color:var(--accent);background:var(--accent-soft);}"
                    ".ai-inline-action-btn:disabled{opacity:.55;cursor:default;}"
                    ".ai-row-controls{display:flex;align-items:center;gap:10px;flex-shrink:0;}"
                )
                + "</style>"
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
                else:
                    classes.append("web-app")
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
            else:
                if "web.css" not in html_text:
                    html_text = html_text.replace(
                        "</head>",
                        '  <link rel="stylesheet" href="web.css" />\n</head>',
                        1,
                    )

            body = html_text.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            if is_desktop and DESKTOP_TOKEN:
                self.send_header("Set-Cookie", f"aurora_desktop={DESKTOP_TOKEN}; Path=/; HttpOnly; SameSite=Strict")
            self.end_headers()
            self.wfile.write(body)
        except OSError as e:
            self._send_json(500, {"error": f"index.html okunamadı: {e}"})

    # --- POST ---
    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if not self._is_authorized_request(parsed, allow_wakeup=(path == "/api/desktop/wakeup")):
            return self._send_json(403, {"error": "Yetkisiz yerel istek reddedildi."})

        if path == "/api/items":
            return self._handle_create_item()
        if path == "/api/drawer":
            return self._handle_create_drawer_item()
        if path == "/api/vault/sync":
            return self._handle_vault_sync()
        if path == "/api/import":
            return self._handle_import_json()
        if path == "/api/import/ics":
            return self._handle_import_ics()
        if path == "/api/schedule/auto-slot":
            return self._handle_schedule_auto_slot()
        if path == "/api/schedule/resolve-conflicts":
            return self._handle_schedule_resolve_conflicts()
        if path == "/api/ai/sessions":
            return self._handle_create_chat_session()
        if path == "/api/ai/plan":
            return self._handle_ai_plan()
        if path == "/api/ai/chat":
            return self._handle_ai_chat()
        if path == "/api/ai/vision":
            return self._handle_ai_vision()
        if path == "/api/ai/parse-quick":
            return self._handle_ai_parse_quick()
        if path == "/api/ai/organize":
            return self._handle_ai_organize()
        if path == "/api/ai/polish":
            return self._handle_ai_polish()
        if path == "/api/ai/optimize-prompt":
            return self._handle_ai_optimize_prompt()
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
        parsed = urlparse(self.path)
        path = parsed.path

        if not self._is_authorized_request(parsed):
            return self._send_json(403, {"error": "Yetkisiz yerel istek reddedildi."})

        if path == "/api/settings":
            return self._handle_update_settings()
        if path == "/api/habit-profile":
            return self._handle_update_habit_profile()

        if path.startswith("/api/drawer/"):
            drw_id = unquote(path[len("/api/drawer/"):]).strip("/")
            if drw_id:
                return self._handle_update_drawer_item(drw_id)
        if path.startswith("/api/ai/sessions/"):
            sid = unquote(path[len("/api/ai/sessions/"):]).strip("/")
            if sid:
                return self._handle_rename_chat_session(sid)

        item_id = self._parse_item_id(path)
        if item_id:
            return self._handle_update_item(item_id)

        self._send_json(404, {"error": "Endpoint bulunamadı"})

    # --- DELETE ---
    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if not self._is_authorized_request(parsed):
            return self._send_json(403, {"error": "Yetkisiz yerel istek reddedildi."})

        if path.startswith("/api/drawer/"):
            drw_id = unquote(path[len("/api/drawer/"):]).strip("/")
            if drw_id:
                return self._handle_delete_drawer_item(drw_id)
        if path.startswith("/api/ai/sessions/"):
            sid = unquote(path[len("/api/ai/sessions/"):]).strip("/")
            if sid:
                return self._handle_delete_chat_session(sid)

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
            self._custom_cache_header = True
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "private, max-age=300")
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
        today_str = datetime.now().strftime("%Y-%m-%d")

        with get_conn() as conn:
            user_settings = get_user_settings_from_db(conn)
            user_settings.pop("nvidiaApiKey", None)

            item_rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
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
                for raw in raw_items[:5000]:
                    if not isinstance(raw, dict):
                        continue
                    item = sanitize_item(raw)
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO items
                        (id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, duration_min)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                            item["durationMin"],
                        ),
                    )
                    imported_count += 1

            conn.execute("DELETE FROM ai_cache WHERE cache_date = ?", (datetime.now().strftime("%Y-%m-%d"),))
            total_items = conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]

        invalidate_reminder_cache()
        threading.Thread(target=sync_vault_with_db, daemon=True).start()
        self._send_json(200, {"ok": True, "importedItems": imported_count, "totalItems": total_items})

    def _handle_export_ics(self) -> None:
        today_str = datetime.now().strftime("%Y-%m-%d")
        with get_conn() as conn:
            item_rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
                "FROM items WHERE date != '' ORDER BY date ASC, time ASC"
            ).fetchall()
            items = [row_to_item(r) for r in item_rows]

        ics_text = build_ics_calendar(items)
        self._send_download(
            ics_text.encode("utf-8"),
            "text/calendar; charset=utf-8",
            f"aurora-takvim-{today_str}.ics",
        )

    def _handle_import_ics(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz istek gövdesi"})
        ics_text = str(body.get("icsText") or body.get("content") or "")
        if not ics_text.strip():
            return self._send_json(400, {"error": "Boş .ics dosyası"})
        parsed_events = parse_ics_calendar(ics_text)
        if not parsed_events:
            return self._send_json(400, {"error": "Dosyada geçerli takvim etkinliği (VEVENT) bulunamadı."})

        imported = 0
        skipped = 0
        with get_conn() as conn:
            existing_rows = conn.execute("SELECT title, date, time FROM items").fetchall()
            existing_keys = {
                (_tr_fold(r["title"] or "").strip(), r["date"] or "", r["time"] or "")
                for r in existing_rows
            }
            for ev in parsed_events[:5000]:
                item = local_enrich_item(sanitize_item(ev))
                key = (_tr_fold(item["title"]).strip(), item["date"], item["time"])
                if key in existing_keys:
                    skipped += 1
                    continue
                existing_keys.add(key)
                conn.execute(
                    """
                    INSERT OR REPLACE INTO items
                    (id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, duration_min)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        item["id"], item["type"], item["title"], item["content"],
                        item["date"], item["time"],
                        json.dumps(item["tags"], ensure_ascii=False),
                        item["source"], item["updatedAt"],
                        item["priority"], 1 if item["completed"] else 0,
                        item["shortLabel"], item["durationMin"],
                    ),
                )
                imported += 1
            conn.execute("DELETE FROM ai_cache WHERE cache_date = ?", (datetime.now().strftime("%Y-%m-%d"),))

        invalidate_reminder_cache()
        if imported > 0:
            threading.Thread(target=sync_vault_with_db, daemon=True).start()
        self._send_json(200, {"ok": True, "imported": imported, "skipped": skipped, "totalParsed": len(parsed_events)})

    def _handle_schedule_day(self) -> None:
        params = parse_qs(urlparse(self.path).query)
        date_str = normalize_date_str(params.get("date", [""])[0]) or datetime.now().strftime("%Y-%m-%d")
        dt_target = datetime.strptime(date_str, "%Y-%m-%d")
        win_start = (dt_target - timedelta(days=dt_target.weekday())).strftime("%Y-%m-%d")
        win_end = (dt_target - timedelta(days=dt_target.weekday()) + timedelta(days=13)).strftime("%Y-%m-%d")
        with get_conn() as conn:
            user_settings = get_user_settings_from_db(conn)
            rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
                "FROM items WHERE date >= ? AND date <= ?",
                (win_start, win_end),
            ).fetchall()
            items = [row_to_item(r) for r in rows]
        self._send_json(200, analyze_day_schedule(date_str, items, user_settings))

    def _handle_schedule_auto_slot(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})
        dur = normalize_duration_min(body.get("durationMin", 60))
        target_date = normalize_date_str(body.get("date")) or datetime.now().strftime("%Y-%m-%d")
        prio = normalize_priority(body.get("priority", 0))
        exclude_id = str(body.get("excludeId") or "").strip()
        end_range = (datetime.strptime(target_date, "%Y-%m-%d") + timedelta(days=5)).strftime("%Y-%m-%d")
        with get_conn() as conn:
            user_settings = get_user_settings_from_db(conn)
            rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
                "FROM items WHERE date >= ? AND date <= ?",
                (target_date, end_range),
            ).fetchall()
            items = [row_to_item(r) for r in rows]
        res = find_best_free_slot(dur, target_date, items, user_settings, priority=prio, exclude_id=exclude_id)
        self._send_json(200, res)

    def _handle_schedule_resolve_conflicts(self) -> None:
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})
        date_str = normalize_date_str(body.get("date")) or datetime.now().strftime("%Y-%m-%d")
        end_range = (datetime.strptime(date_str, "%Y-%m-%d") + timedelta(days=5)).strftime("%Y-%m-%d")
        with get_conn() as conn:
            user_settings = get_user_settings_from_db(conn)
            rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
                "FROM items WHERE date >= ? AND date <= ?",
                (date_str, end_range),
            ).fetchall()
            items = [row_to_item(r) for r in rows]
        res = suggest_conflict_resolutions(date_str, items, user_settings)
        self._send_json(200, res)

    def _handle_list_chat_sessions(self) -> None:
        self._send_json(200, {"ok": True, "sessions": list_chat_sessions()})

    def _handle_create_chat_session(self) -> None:
        body = self._read_json_body() or {}
        session = create_chat_session(str(body.get("title") or "Yeni Sohbet"))
        self._send_json(201, {"ok": True, "session": session})

    def _handle_get_chat_session(self, session_id: str) -> None:
        detail = get_chat_session_detail(session_id)
        if not detail:
            return self._send_json(404, {"error": "Sohbet bulunamadı"})
        self._send_json(200, {"ok": True, "session": detail})

    def _handle_rename_chat_session(self, session_id: str) -> None:
        body = self._read_json_body() or {}
        title = str(body.get("title") or "").strip()[:80]
        if not title:
            return self._send_json(400, {"error": "Başlık boş olamaz"})
        with get_conn() as conn:
            cur = conn.execute("UPDATE chat_sessions SET title = ? WHERE id = ?", (title, session_id))
            if cur.rowcount == 0:
                return self._send_json(404, {"error": "Sohbet bulunamadı"})
        self._send_json(200, {"ok": True, "id": session_id, "title": title})

    def _handle_delete_chat_session(self, session_id: str) -> None:
        with get_conn() as conn:
            conn.execute("DELETE FROM chat_messages WHERE session_id = ?", (session_id,))
            cur = conn.execute("DELETE FROM chat_sessions WHERE id = ?", (session_id,))
            if cur.rowcount == 0:
                return self._send_json(404, {"error": "Sohbet bulunamadı"})
        self._send_json(200, {"ok": True, "deleted": True, "id": session_id})

    def _handle_update_settings(self) -> None:
        body = self._read_json_body()
        if body is None:
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        allowed = {
            "name", "role", "theme", "roleConfig", "nvidiaApiKey",
            "aiPersonalInstructions", "aiTone", "aiAutoOrganize", "aiAmbientEnabled",
            "lastView",
        }
        if not DESKTOP_MODE:
            allowed.add("nvidiaModel")
        updates = {}
        new_api_key = None
        for k, v in body.items():
            if k in allowed:
                if k == "nvidiaApiKey":
                    new_api_key = str(v or "").strip()
                elif k == "roleConfig":
                    updates[k] = json.dumps(v if isinstance(v, dict) else {}, ensure_ascii=False)
                elif k == "aiPersonalInstructions":
                    updates[k] = str(v or "").strip()[:500]
                elif k == "aiTone":
                    tone = str(v or "balanced").strip().lower()
                    updates[k] = tone if tone in ("balanced", "concise", "motivating", "formal") else "balanced"
                elif k in ("aiAutoOrganize", "aiAmbientEnabled"):
                    updates[k] = "1" if bool(v) else "0"
                elif k == "lastView":
                    lv = str(v or "home").strip().lower()
                    if lv in ("home", "calendar", "notes", "holidays", "vision", "ai-profile", "aurora-ai", "settings"):
                        updates[k] = lv
                else:
                    updates[k] = str(v)
        if DESKTOP_MODE:
            updates["nvidiaModel"] = DEFAULT_MODEL

        if new_api_key is not None and not is_masked_api_key(new_api_key):
            prev_secrets = load_vault_secrets()
            prev_key = str(prev_secrets.get("nvidiaApiKey") or "").strip()
            secret_patch = {"nvidiaApiKey": new_api_key}
            if new_api_key != prev_key:
                secret_patch["verifiedKeyHash"] = ""
            save_vault_secrets(secret_patch)
            if new_api_key and new_api_key != prev_key:
                prewarm_ai_systems()

        ai_profile_changed = any(k in updates for k in ("aiPersonalInstructions", "aiTone", "role", "roleConfig"))
        if ai_profile_changed:
            with _AMBIENT_CACHE_LOCK:
                _AMBIENT_CACHE["sig"] = ""
                _AMBIENT_CACHE["ts"] = 0.0
                _AMBIENT_CACHE["data"] = None

        with get_conn() as conn:
            for key, value in updates.items():
                conn.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (key, value),
                )
            conn.execute("DELETE FROM settings WHERE key = 'nvidiaApiKey'")
            if "roleConfig" in updates and isinstance(body.get("roleConfig"), dict):
                _sync_items_from_role_config_exams(conn, body["roleConfig"])
            if ai_profile_changed:
                conn.execute("DELETE FROM ai_cache WHERE cache_date IN ('ambient_v4', ?)", (datetime.now().strftime("%Y-%m-%d"),))
            current = get_user_settings_from_db(conn, mask_secret=True)

        self._send_json(200, {"userSettings": current})

    def _handle_create_item(self) -> None:
        body = self._read_json_body()
        if body is None:
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        item = local_enrich_item(sanitize_item(body))
        with get_conn() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO items
                (id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, duration_min)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                    item["durationMin"],
                ),
            )
            if item["priority"] > 0 and not item["completed"]:
                cur_settings = get_user_settings_from_db(conn)
                _sync_exam_priorities_in_role_config(conn, cur_settings, [item], allow_default_exam_ai=False)
            conn.execute("DELETE FROM ai_cache WHERE cache_date = ?", (datetime.now().strftime("%Y-%m-%d"),))

        invalidate_reminder_cache()
        sync_item_to_vault(item)
        _schedule_debounced_organize()
        self._send_json(201, {"item": item})

    def _handle_update_item(self, item_id: str) -> None:
        body = self._read_json_body()
        if body is None:
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        with get_conn() as conn:
            existing = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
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
                    tags = ?, source = ?, updated_at = ?, priority = ?, completed = ?, short_label = ?, duration_min = ?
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
                    item["durationMin"],
                    item_id,
                ),
            )
            if not item["completed"] and ("priority" in body or item["priority"] > 0):
                cur_settings = get_user_settings_from_db(conn)
                _sync_exam_priorities_in_role_config(conn, cur_settings, [item], allow_default_exam_ai=False, overwrite_from_item=("priority" in body))
            if was_completed != item["completed"]:
                conn.execute("DELETE FROM ai_cache WHERE cache_date = ?", (datetime.now().strftime("%Y-%m-%d"),))

        invalidate_reminder_cache()
        sync_item_to_vault(item)
        self._send_json(200, {"item": item})

    def _handle_delete_item(self, item_id: str) -> None:
        with get_conn() as conn:
            cur = conn.execute("DELETE FROM items WHERE id = ?", (item_id,))
            if cur.rowcount == 0:
                return self._send_json(404, {"error": "Kayıt bulunamadı"})
            conn.execute("DELETE FROM ai_cache WHERE cache_date = ?", (datetime.now().strftime("%Y-%m-%d"),))

        invalidate_reminder_cache()
        remove_item_from_vault(item_id)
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
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
                "FROM items "
                "WHERE COALESCE(completed, 0) = 0 AND (date = '' OR date >= ?) "
                "ORDER BY CASE WHEN date = ? THEN 0 WHEN date > ? THEN 1 ELSE 2 END, "
                "date ASC, priority DESC, updated_at DESC LIMIT 30",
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
                if _is_daily_cache_fresh(cached_data, items, now_dt, today_str, now_time, user_settings=user_settings):
                    if isinstance(cached_data.get("quickActions"), list):
                        for act in cached_data["quickActions"]:
                            if isinstance(act, dict):
                                matched = find_matching_existing_item(act, items)
                                if matched:
                                    act["existingItemId"] = matched["id"]
                                    act["existingDate"] = matched.get("date") or ""
                                    act["priority"] = normalize_priority(matched.get("priority", 0))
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
                    act["priority"] = normalize_priority(matched.get("priority", 0))
                    act["mode"] = "open"
            return self._send_json(200, {
                "cached": False,
                "fallback": True,
                "errorReason": "NVIDIA API anahtarı ayarlanmamış.",
                "data": fb,
            })

        daily_tone_desc = {
            "concise": "çok kısa, doğrudan ve özlü",
            "motivating": "sıcak, pozitif ve motive edici",
            "formal": "resmi, saygılı ('siz' dili) ve profesyonel",
        }.get(str(user_settings.get("aiTone") or "balanced").strip().lower(), "kısa, doğal ve aksiyon odaklı")
        system_prompt = (
            f"{build_personal_ai_prefix(user_settings)}"
            f"Sen Aurora kişisel planlama asistanısın. Kullanıcının günlük durumuna göre {daily_tone_desc} Türkçe öneri üretirsin.\n"
            "Yanıtını SADECE şu JSON şemasında ver:\n"
            '{"headline": "kısa başlık", "suggestion": "1-2 cümle kişisel öneri", "quickActions": [{"label": "buton metni", "title": "etkinlik başlığı", "date": "YYYY-MM-DD", "time": "HH:MM", "priority": 1|2|3, "tags": ["tag1","tag2"]}]}.\n'
            f"KRITIK ZAMAN KURALI: Bugünün tarihi {today_str} (YYYY-MM-DD) ve ŞU ANKİ SAAT {now_time} (24 saat). ASLA bugünden önceki bir tarih üretme.\n"
            f"- `pendingItems` içindeki bir görevin `status` alanı `saati_gecti_gecikmis` ise, o görevin saati ({now_time}'den önce olduğu için) GEÇMİŞTİR! ASLA gelecek zamanla '13:00'da yapmayı unutma' gibi geçmiş bir saati gelecekmiş gibi yazma. Bunun yerine '13:00'teki X görevi gecikmiş görünüyor; tamamladıysan işaretle, değilse şimdi hallet' gibi gerçek zamana uygun konuş ya da yaklaşan diğer işlere odaklan.\n"
            f"- Bugüne ({today_str}) önerilen tüm `quickActions` saatleri KESİNLİKLE şimdiki saatten ({now_time}) SONRA olmalıdır; akşam geç saatse yarına öner.\n"
            "Sadece `pendingItems` listesindeki TAMAMLANMAMIŞ aktif işlere odaklan; liste boşsa günün bu saatine uygun kısa bir verimlilik veya dinlenme önerisi ver.\n"
            "KRITIK ÇİFT KAYIT YASAĞI: `pendingItems` listesindeki işler kullanıcının takviminde ZATEN KAYITLIDIR! Bu işleri `suggestion` metninde hatırlatabilirsin ancak `quickActions` içine zaten var olan bir işi yeniden ekleyecek buton ASLA koyma. `quickActions` yalnızca takvimde henüz bulunmayan YENİ, tamamlayıcı/hazırlık adımları içermelidir; yeni bir adım gerekmiyorsa `quickActions` boş `[]` döndür.\n"
            "Önem derecesi (priority): 1=Düşük, 2=Orta, 3=Kritik (rezervasyon, bilet, sınav, başvuru, teslim).\n"
            "Etiketler: En fazla 1-2 adet, tek kelimeli, küçük harfli Türkçe etiket (tatil, bilet, otel, sınav, iş, ders, hazırlık, seyahat, rezervasyon, ulaşım, alışveriş, mola, dinlenme, çalışma, teslim, proje, yaratıcı, iletişim, özet, tekrar, plan, not, hatırlatma, toplantı, randevu, sağlık, spor, eğlence, aile, arkadaş, kişisel, diğer). 'ai' etiketi ASLA kullanma.\n"
            "ÜSLUP: Sıcak, doğal ve insani bir kişisel asistan gibi konuş; 'blok', 'slot', 'aktif kayıt', 'odak bloğu' gibi teknik/robotik ifadeler kullanma. Tatil veya yılbaşı günlerinde ders/çalışma önerme.\n"
            "Başka hiçbir metin veya markdown çiti ekleme."
            f"{build_personal_ai_enforcement(user_settings)}"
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
                    act["priority"] = normalize_priority(matched.get("priority", 0))
                    act["mode"] = "open"
            ai_res["quickActions"] = sanitized_actions
            ai_res["_generatedAt"] = now_dt.isoformat()
            ai_res["_promptSig"] = _personal_prompt_sig(user_settings)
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
                    act["priority"] = normalize_priority(matched.get("priority", 0))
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
        session_id = str(body.get("sessionId") or "").strip()
        raw_imgs = body.get("imageDataUrls") if isinstance(body.get("imageDataUrls"), list) else []
        chat_images = [u for u in raw_imgs[:MAX_VISION_IMAGES] if isinstance(u, str) and u.startswith("data:image/")]
        history = body.get("history") if isinstance(body.get("history"), list) else []
        if session_id and not history:
            s_det = get_chat_session_detail(session_id)
            if s_det and s_det.get("messages"):
                history = [{"role": m["role"], "content": m["content"]} for m in s_det["messages"][-12:]]

        if not message and not chat_images:
            return self._send_json(400, {"error": "Mesaj veya görsel boş olamaz"})

        now_dt = datetime.now()
        today_str = now_dt.strftime("%Y-%m-%d")
        now_time = now_dt.strftime("%H:%M")
        weekday_tr = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"][now_dt.weekday()]

        recent_floor_str = (now_dt - timedelta(days=14)).strftime("%Y-%m-%d")
        with get_conn() as conn:
            user_settings = get_user_settings_from_db(conn)
            item_rows = conn.execute(
                "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60) AS duration_min "
                "FROM items "
                "WHERE date = '' OR date >= ? "
                "ORDER BY COALESCE(completed, 0) ASC, "
                "CASE WHEN date = ? THEN 0 WHEN date > ? THEN 1 WHEN date = '' THEN 2 ELSE 3 END, "
                "date ASC, priority DESC, updated_at DESC LIMIT 80",
                (recent_floor_str, today_str, today_str),
            ).fetchall()
            all_items = [row_to_item(r) for r in item_rows]

        # Active upcoming items vs full recent lookup pool
        items = [
            it for it in all_items
            if not it.get("completed") and (not it.get("date") or it["date"] >= today_str)
        ]

        api_key, model = get_nvidia_credentials(user_settings)
        if not api_key:
            fb = local_chat_fallback(message, today_str, now_time, user_settings, all_items)
            sess_meta = append_chat_turn(session_id, message or f"[{len(chat_images)} görsel]", fb["reply"], fb["actions"], len(chat_images)) if session_id else None
            return self._send_json(200, {"fallback": True, "reply": fb["reply"], "actions": fb["actions"], "session": sess_meta})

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

        # Pre-resolve delete requests deterministically against the database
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

        # Assemble LLM context including any completed delete candidates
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

        # Avoid repeating late-night reminders across consecutive turns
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
        _ci = str(user_settings.get("aiPersonalInstructions") or "").strip()[:500]
        if _ci:
            context_payload["userCustomInstructions"] = _ci
        if user_settings.get("aiTone") and user_settings.get("aiTone") != "balanced":
            context_payload["preferredTone"] = user_settings.get("aiTone")
        if delete_check_ctx is not None:
            context_payload["deleteCheck"] = delete_check_ctx

        system_prompt = (
            f"{build_personal_ai_prefix(user_settings)}"
            f"{identity_line}\n"
            f"Bugün: {today_str} ({weekday_tr}), Saat: {now_time} ({time_period_hint}).\n"
            f"{_build_week_calendar_guide(now_dt)}\n"
            "Kullanıcıyla seçili iletişim tarzına ve özel talimatlarına tam uyarak doğal, net ve pratik Türkçe sohbet et. Önceki sohbet mesajlarını (`history`) mutlaka hatırla ve aynı şeyi tekrar etme.\n"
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
            '{"reply": "Seçili üsluba ve kullanıcı talimatlarına uygun faydalı Türkçe yanıt", "actions": [{"op": "add|delete", "itemId": "sadece delete için pendingItems id", "label": "Kısa buton metni", "title": "Başlık", "shortLabel": "TekKelime", "content": "", "type": "event|note", "date": "YYYY-MM-DD", "time": "HH:MM veya boş", "priority": 0|1|2|3, "tags": ["plan"]}]}\n\n'
            f"Kullanıcı Bağlamı: {json.dumps(context_payload, ensure_ascii=False)}"
            f"{build_personal_ai_enforcement(user_settings)}"
        )

        messages = [{"role": "system", "content": system_prompt}]
        for turn in recent_turns:
            r = turn.get("role")
            c = str(turn.get("content") or "").strip()
            if r in ("user", "assistant") and c:
                messages.append({"role": r, "content": c[:1200]})
        if chat_images:
            user_prompt_text = message[:1500] or "Ekteki görselleri incele, Türkçe özetle ve takvime eklenebilecek etkinlik/notları actions dizisinde hazırla (biletlerde kalkış tarih ve saatini kullan)."
            user_parts = [{"type": "text", "text": user_prompt_text + f" (Ekli görsel sayısı: {len(chat_images)}. Biletlerde KESİNLİKLE kalkış saatini kullan.)"}]
            for img_u in chat_images:
                user_parts.append({"type": "image_url", "image_url": {"url": img_u}})
            messages.append({"role": "user", "content": user_parts})
        else:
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
                    # Suppress hallucinated delete actions when no exact match exists
                    if is_current_delete_req and not is_confirming_prev_delete and not exact_match_ids:
                        continue
                    target = items_by_id.get(act.get("itemId", ""))
                    if not target:
                        target = find_matching_existing_item(act, all_items)
                    # Reject out-of-scope item IDs when exact matches are known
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
                    # Block stray add actions during pure delete requests
                    if is_current_delete_req and not any(k in msg_folded for k in ("ekle", "olustur", "yerine", "degistir")):
                        continue
                    act["op"] = "add"
                    if act.get("date") == today_str and act.get("time") and act["time"] <= now_time:
                        act["date"], act["time"] = _next_upcoming_slot(now_dt)
                    matched = find_matching_existing_item(act, items)
                    if matched:
                        act["existingItemId"] = matched["id"]
                        act["existingDate"] = matched.get("date") or ""
                        act["priority"] = normalize_priority(matched.get("priority", 0))
                        act["mode"] = "open"
                    final_actions.append(act)

            # Guard 1: enforce accurate not-found reply if model hallucinates a match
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

            # Guard 2: inject deterministic delete actions if omitted by the model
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

            # Guard 3: resolve confirmed candidate from the previous assistant turn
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

            sess_meta = append_chat_turn(session_id, message or f"[{len(chat_images)} görsel gönderildi]", reply, final_actions, len(chat_images)) if session_id else None
            return self._send_json(200, {"fallback": False, "reply": reply, "actions": final_actions, "session": sess_meta})
        except Exception as e:
            fb = local_chat_fallback(message, today_str, now_time, user_settings, items)
            return self._send_json(200, {
                "fallback": True,
                "errorReason": f"NVIDIA API hatası: {e}",
                "reply": fb["reply"],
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
            f"{build_personal_ai_prefix(user_settings)}"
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
            f"{build_personal_ai_enforcement(user_settings)}"
        )

        user_content = json.dumps({"prompt": prompt, "context": context}, ensure_ascii=False)

        try:
            ai_res = call_nvidia_chat(api_key, model, system_prompt, user_content, max_tokens=2048)
            summary = str(ai_res.get("summary") or "Plan oluşturuldu.").strip()
            actions = sanitize_ai_actions(ai_res.get("actions", []), today_str)

            # Lock next-week relative dates against off-by-one-week model drift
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

        raw_list = body.get("imageDataUrls")
        images: list[str] = []
        if isinstance(raw_list, list) and raw_list:
            for u in raw_list[:MAX_VISION_IMAGES]:
                if isinstance(u, str) and u.startswith("data:image/"):
                    images.append(u)
        else:
            single = body.get("imageDataUrl", "")
            if isinstance(single, str) and single.startswith("data:image/"):
                images.append(single)

        hint = str(body.get("hint", "")).strip()
        context = body.get("context", {}) if isinstance(body.get("context"), dict) else {}

        if not images:
            return self._send_json(400, {"error": "En az bir geçerli görsel (data:image/...) gönderilmelidir"})
        if sum(len(u) for u in images) > 26_000_000:
            return self._send_json(413, {"error": "Toplam görsel boyutu çok büyük. Daha az veya küçük görseller deneyin."})

        user_settings = get_user_settings_from_db()
        api_key, model = get_nvidia_credentials(user_settings)

        if not api_key:
            return self._send_json(200, {
                "fallback": True,
                "errorReason": "Görsel AI için Ayarlar sekmesinden ücretsiz NVIDIA API anahtarını eklemen gerekir.",
                "summary": "API anahtarı gerekli",
                "items": [],
            })

        today_str = normalize_date_str(context.get("today")) or datetime.now().strftime("%Y-%m-%d")
        img_count = len(images)
        multi_rule = (
            f"Sana toplam {img_count} görsel gönderildi. TÜM görselleri sırayla ve birlikte incele; her görseldeki etkinlik/notları tek listede birleştir, aynı etkinliği iki kez ekleme.\n"
            if img_count > 1
            else ""
        )

        system_prompt = (
            f"{build_personal_ai_prefix(user_settings)}"
            "Sen Aurora'nın profesyonel Görsel Analiz (Vision AI) asistanısın. "
            "Sana yüklenen görselleri (uçak/tren/otobüs bileti, biniş kartı, sınav takvimi, ders programı, konser/etkinlik afişi, randevu fişi veya el yazısı not) dikkatle oku ve takvime eklenebilecek kayıtları çıkar.\n\n"
            f"{multi_rule}"
            f"Referans Bugün: {today_str} (YYYY-MM-DD).\n\n"
            "KESİN KURALLAR:\n"
            "1. BAĞLAM İZOLASYONU: YALNIZCA yüklenen görsellerde fiziksel olarak görünen metin ve tarihleri çıkar. Görsellerde olmayan hiçbir sınav, ders, vardiya veya etkinlik UYDURMA.\n"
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
            '  "summary": "Görsellerin 1 cümlelik Türkçe özeti",\n'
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
            f"{build_personal_ai_enforcement(user_settings)}"
        )

        user_meta = {"today": today_str, "imageCount": img_count}
        if hint:
            user_meta["userHint"] = hint

        user_parts: list[dict] = [
            {
                "type": "text",
                "text": (
                    f"Yalnızca ekteki {img_count} görseli analiz et ve tek bir birleşik JSON döndür. "
                    f"Meta bilgi: {json.dumps(user_meta, ensure_ascii=False)}"
                ),
            }
        ]
        for img_url in images:
            user_parts.append({"type": "image_url", "image_url": {"url": img_url}})

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_parts},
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

        except RateLimitError as e:
            return self._send_json(200, {
                "fallback": True,
                "errorReason": str(e),
                "summary": "Kısa bekleme",
                "items": [],
            })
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
            f"{build_personal_ai_prefix(user_settings)}"
            "Sen Aurora'nın hızlı Türkçe doğal dil ayrıştırıcısısın. "
            "Kullanıcının girdiği metin TEK bir iş/not olabileceği gibi BİRDEN FAZLA ayrı iş/not da içerebilir "
            "(ör. 'Yarın 10da sunumu at acil, bir de yeni uygulama fikrini not al' -> 1 etkinlik + 1 not). "
            "Her bir ayrı öğeyi `items` dizisine çıkar.\n"
            f"{_build_week_calendar_guide(pq_now_dt)}\n"
            f"Bugünün tarihi: {today_str} ({weekday}). 'Haftaya <gün>' her zaman 'Haftaya / Gelecek hafta' satırındaki tarihtir. ASLA bugünden önceki tarih üretme; yıl belirtilmemiş ve geçmişse bir sonraki yılı kullan.\n"
            "SADECE GEÇERLİ JSON DÖNDÜR:\n"
            '{"items": [{"title": "...", "date": "YYYY-MM-DD veya null", "time": "HH:MM veya null", "durationMin": 60, "type": "event|note", "priority": 0|1|2|3, "tags": ["tag1"], "description": ""}]}\n'
            "Kurallar:\n"
            "- Metinde tek iş varsa `items` 1 elemanlı, birden fazla ayrı iş/fikir varsa (max 5) ayrı elemanlı olsun.\n"
            "- Fikir/not niteliğindeki tarihsiz kısımlar için `type: note`, `date: null`, `time: null` ver.\n"
            "- Süre belirtilmişse (ör. '30 dk', '2 saat') `durationMin` olarak dakika yaz; yoksa 60.\n"
            "- Günün vakti -> saat (rakamsal saat yoksa): sabah=09:00, öğle/öğlen=13:00, öğleden sonra=15:00, akşam=19:00, gece=22:00.\n"
            "- priority: 0=Yok, 1=Düşük, 2=Orta, 3=Kritik (acil, bilet, sınav, teslim, rezervasyon, randevu).\n"
            "- tags: max 2 tek kelimeli küçük harf Türkçe etiket ('ai' kullanma).\n"
            "- title: tarih/saat kelimeleri temizlenmiş net başlık (max 70 karakter).\n"
            "Başka hiçbir metin veya markdown çiti ekleme."
            f"{build_personal_ai_enforcement(user_settings)}"
        )

        user_content = json.dumps({"text": text, "today": today_str, "weekday": weekday}, ensure_ascii=False)

        try:
            ai_res = call_nvidia_chat(api_key, model, system_prompt, user_content, timeout=30, max_tokens=1100, temperature=0.15)
            if not isinstance(ai_res, dict) or not ai_res:
                return self._send_json(200, {"fallback": True, "errorReason": "Boş yanıt", "parsed": {}, "items": []})

            raw_items = ai_res.get("items") if isinstance(ai_res.get("items"), list) and ai_res.get("items") else [ai_res]
            parsed_list = []
            for raw in raw_items[:5]:
                if not isinstance(raw, dict):
                    continue
                parsed_date = normalize_date_str(raw.get("date"))
                parsed_time = normalize_time_str(raw.get("time"))
                item_type = raw.get("type") if raw.get("type") in ("event", "note") else ("event" if parsed_time else "note")
                p_obj = {
                    "title": str(raw.get("title") or "").strip()[:70] or text[:70],
                    "date": parsed_date or None,
                    "time": parsed_time or None,
                    "durationMin": normalize_duration_min(raw.get("durationMin", 60)),
                    "type": item_type,
                    "priority": normalize_priority(raw.get("priority", 0)),
                    "description": str(raw.get("description") or "").strip(),
                    "tags": normalize_ai_tags(raw.get("tags", []), item_type=item_type),
                }
                if p_obj["date"]:
                    fix_past_dates(p_obj, ["date"], today_str)
                parsed_list.append(p_obj)

            if not parsed_list:
                return self._send_json(200, {"fallback": True, "errorReason": "Boş sonuç", "parsed": {}, "items": []})

            return self._send_json(200, {"fallback": False, "parsed": parsed_list[0], "items": parsed_list})

        except Exception as e:
            return self._send_json(200, {"fallback": True, "errorReason": f"NVIDIA API hatası: {e}", "parsed": {}})

    def _handle_ai_ambient(self) -> None:
        params = parse_qs(urlparse(self.path).query)
        force = params.get("force", ["0"])[0] == "1"
        prio = "interactive" if force else "background"
        res = get_ambient_insights(force=force, priority=prio)
        self._send_json(200, res)

    def _handle_ai_status(self) -> None:
        user_settings = get_user_settings_from_db()
        api_key = (user_settings.get("nvidiaApiKey") or "").strip()
        self._send_json(200, {
            "ok": True,
            "hasKey": bool(api_key),
            "maskedKey": mask_api_key(api_key),
            "verified": bool(user_settings.get("aiKeyVerified", False)),
            "model": DEFAULT_MODEL,
            "maxVisionImages": MAX_VISION_IMAGES,
            "aiPersonalInstructions": user_settings.get("aiPersonalInstructions", ""),
            "aiTone": user_settings.get("aiTone", "balanced"),
            "aiAutoOrganize": bool(user_settings.get("aiAutoOrganize", True)),
            "aiAmbientEnabled": bool(user_settings.get("aiAmbientEnabled", True)),
        })

    def _handle_ai_organize(self) -> None:
        res = run_silent_ai_organize(force=True)
        self._send_json(200, res)

    def _handle_ai_polish(self) -> None:
        """Polish a note or convert a drawer item into a structured calendar/note record."""
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        mode = str(body.get("mode") or "note").strip().lower()
        title_in = str(body.get("title") or "").strip()
        content_in = str(body.get("content") or body.get("text") or "").strip()
        url_in = str(body.get("url") or "").strip()
        if not title_in and not content_in and not url_in:
            return self._send_json(400, {"error": "Düzenlenecek içerik boş olamaz"})

        now_dt = datetime.now()
        today_str = now_dt.strftime("%Y-%m-%d")
        user_settings = get_user_settings_from_db()
        api_key, model = get_nvidia_credentials(user_settings)
        if not api_key:
            return self._send_json(200, {"ok": False, "error": "Bu özellik için Ayarlar'dan API anahtarı ekleyebilirsin."})

        personal_prefix = build_personal_ai_prefix(user_settings)
        if mode == "drawer_to_item":
            role_desc = (
                "Kullanıcının Çekmece'deki bir notunu veya bağlantısını temiz bir Takvim etkinliği ya da Not kaydına dönüştür.\n"
                "Tarih/saat geçiyorsa YYYY-MM-DD ve HH:MM olarak çıkar; yoksa `date` ve `time` alanlarını boş bırak ve `type` olarak `note` seç."
            )
        else:
            role_desc = (
                "Kullanıcının dağınık veya kısa notunu net, akıcı, düzenli Türkçe bir başlık ve içeriğe dönüştür.\n"
                "İçerikte tarih veya saat geçiyorsa `date` (YYYY-MM-DD) ve `time` (HH:MM) olarak çıkar, metinden fazlalık tarih kalıntısını temizle."
            )

        system_prompt = (
            f"{personal_prefix}"
            f"{role_desc}\n"
            f"{_build_week_calendar_guide(now_dt)}\n"
            "YALNIZCA geçerli JSON döndür:\n"
            '{"title": "Net kısa başlık (max 70 krk)", "content": "Düzenlenmiş, okunabilir Türkçe içerik", "type": "event|note", "date": "YYYY-MM-DD veya boş", "time": "HH:MM veya boş", "priority": 0|1|2|3, "tags": ["etiket"], "shortLabel": "TekKelime"}'
            f"{build_personal_ai_enforcement(user_settings)}"
        )

        user_content = json.dumps({
            "title": title_in[:200],
            "content": content_in[:1800],
            "url": url_in[:300],
        }, ensure_ascii=False)

        try:
            ai_res = call_nvidia_chat(
                api_key, model, system_prompt, user_content,
                timeout=35, max_tokens=900, temperature=0.25, priority="interactive",
            )
            if not isinstance(ai_res, dict) or not ai_res:
                return self._send_json(200, {"ok": False, "error": "İçerik düzenlenemedi, tekrar dene."})

            if not user_settings.get("aiKeyVerified"):
                save_vault_secrets({"verifiedKeyHash": _key_hash(api_key)})

            item_type = "event" if ai_res.get("type") == "event" else "note"
            d_str = normalize_date_str(ai_res.get("date"))
            t_str = normalize_time_str(ai_res.get("time"))
            out = {
                "title": str(ai_res.get("title") or title_in or content_in[:60]).strip()[:80],
                "content": str(ai_res.get("content") or content_in).strip(),
                "type": item_type if (item_type == "note" or d_str) else "note",
                "date": d_str,
                "time": t_str,
                "priority": normalize_priority(ai_res.get("priority", 0)),
                "tags": normalize_ai_tags(ai_res.get("tags", []), item_type=item_type),
                "shortLabel": str(ai_res.get("shortLabel") or "").strip()[:14],
            }
            if out["date"]:
                fix_past_dates(out, ["date"], today_str)
            return self._send_json(200, {"ok": True, "item": out})
        except RateLimitError as e:
            return self._send_json(200, {"ok": False, "error": str(e)})
        except Exception as e:
            return self._send_json(200, {"ok": False, "error": f"Düzenleme başarısız: {e}"})

    def _handle_ai_optimize_prompt(self) -> None:
        """Refine raw user instructions into concise, unambiguous system directives."""
        body = self._read_json_body()
        if body is None or not isinstance(body, dict):
            return self._send_json(400, {"error": "Geçersiz JSON gövdesi"})

        raw_instr = str(body.get("instructions") or body.get("text") or "").strip()[:500]
        tone = str(body.get("tone") or "balanced").strip().lower()
        if not raw_instr:
            return self._send_json(400, {"error": "Önce düzenlenecek kısa bir talimat yazmalısın."})

        user_settings = get_user_settings_from_db()
        api_key, model = get_nvidia_credentials(user_settings)
        if not api_key:
            return self._send_json(200, {"ok": False, "error": "Bu özellik için Ayarlar'dan API anahtarı eklemelisin."})

        tone_label = {
            "concise": "Kısa ve Net",
            "motivating": "Motive Edici",
            "formal": "Resmi",
            "balanced": "Dengeli",
        }.get(tone, "Dengeli")

        system_prompt = (
            "Sen uzman bir Prompt Engineer'sın (istem mühendisi). Görevin, bir kişisel takvim/planlama asistanı (Aurora) "
            "için kullanıcının yazdığı ham kişisel talimatı, yapay zekânın her seferinde istisnasız ve yüksek doğrulukla "
            "uygulayacağı net, açık, çelişkisiz ve güçlü bir Türkçe talimat metnine dönüştürmektir.\n"
            "KURALLAR:\n"
            "1. Kullanıcının belirttiği tüm tercihleri, üslup isteklerini, öncelik ve çalışma saatlerini EKSİKSİZ koru; kullanıcının söylemediği rastgele kurallar UYDURMA.\n"
            "2. Belirsiz ifadeleri eyleme dökülebilir, net emir cümlelerine çevir (ör. 'kısa yaz' -> 'Yanıtları en fazla 2-3 cümlede, gereksiz giriş yapmadan doğrudan ver.').\n"
            "3. Aurora'nın JSON çıktısını veya takvim işlevlerini bozacak kurallar ekleme.\n"
            "4. Sonuç akıcı Türkçe, 1 paragraf veya kısa net cümleler hâlinde, EN FAZLA 460 karakter olsun.\n"
            "5. YALNIZCA geçerli JSON döndür (ek açıklama veya markdown çiti yok):\n"
            '{"optimized": "Düzenlenmiş güçlü talimat metni"}'
        )

        user_content = json.dumps({
            "rawInstructions": raw_instr,
            "selectedTone": tone_label,
        }, ensure_ascii=False)

        try:
            ai_res = call_nvidia_chat(
                api_key, model, system_prompt, user_content,
                timeout=35, max_tokens=700, temperature=0.2, priority="interactive",
            )
            optimized = str(ai_res.get("optimized") or "").strip()[:500]
            if not optimized:
                return self._send_json(200, {"ok": False, "error": "Talimat düzenlenemedi, lütfen tekrar dene."})
            if not user_settings.get("aiKeyVerified"):
                save_vault_secrets({"verifiedKeyHash": _key_hash(api_key)})
            return self._send_json(200, {"ok": True, "optimized": optimized})
        except RateLimitError as e:
            return self._send_json(200, {"ok": False, "error": str(e)})
        except Exception as e:
            return self._send_json(200, {"ok": False, "error": f"Talimat düzenlenemedi: {e}"})

    def _handle_ai_test(self) -> None:
        body = self._read_json_body()
        user_settings = get_user_settings_from_db()
        api_key, model = get_nvidia_credentials(user_settings, body=body)

        if not api_key:
            save_vault_secrets({"verifiedKeyHash": ""})
            return self._send_json(200, {
                "ok": False,
                "verified": False,
                "error": "NVIDIA API anahtarı ayarlanmamış.",
                "model": model,
            })

        try:
            result = call_nvidia_test(api_key, model, priority="interactive")
            if result.get("ok"):
                save_vault_secrets({"nvidiaApiKey": api_key, "verifiedKeyHash": _key_hash(api_key)})
                result["verified"] = True
                prewarm_ai_systems()
            return self._send_json(200, result)
        except RateLimitError as e:
            return self._send_json(200, {
                "ok": False,
                "rateLimited": True,
                "error": str(e),
                "model": model,
            })
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            if e.code in (401, 403):
                save_vault_secrets({"verifiedKeyHash": ""})
            print(f"[NVIDIA ERROR] url={NVIDIA_CHAT_URL} model={model} code={e.code} body={err_body}")
            return self._send_json(200, {
                "ok": False,
                "verified": False,
                "error": f"HTTP {e.code}: Anahtar doğrulanamadı. Geçerli bir NVIDIA API anahtarı girin.",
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


def start_embedded_server(preferred_port: int = PORT, desktop_mode: bool = True, wakeup_callback=None, desktop_token: str = "", wakeup_token: str = ""):
    """Start the embedded local HTTP server on a background daemon thread."""
    global DESKTOP_MODE, DESKTOP_TOKEN, DESKTOP_WAKEUP_TOKEN, DESKTOP_WAKEUP_CALLBACK
    DESKTOP_MODE = desktop_mode
    DESKTOP_TOKEN = desktop_token
    DESKTOP_WAKEUP_TOKEN = wakeup_token
    DESKTOP_WAKEUP_CALLBACK = wakeup_callback
    init_db()
    chosen_port = _pick_free_port(preferred_port)
    server = ThreadingHTTPServer((HOST, chosen_port), PlannerRequestHandler)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, name="AuroraHttpServer", daemon=True)
    thread.start()
    prewarm_ai_systems()
    return server, chosen_port


def run() -> None:
    global DESKTOP_MODE
    DESKTOP_MODE = False
    init_db()
    prewarm_ai_systems()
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

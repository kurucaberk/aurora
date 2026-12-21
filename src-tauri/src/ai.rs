use crate::db::{local_enrich_item, week_start, Database};
use crate::models::{tr_fold, utc_now_iso, Item, UserSettings, DEFAULT_MODEL, MAX_VISION_IMAGES};
use crate::schedule::{analyze_day_schedule, week_bounds};
use crate::secrets::{key_hash, SecretStore};
use chrono::{Datelike, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeDelta, Timelike};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const NVIDIA_ENDPOINT: &str = "https://integrate.api.nvidia.com/v1/chat/completions";
const PROFILE_CACHE_KEY: &str = "aurora_user_profile_v1";
const MANUAL_NOTES_HEADER: &str = "## Kendi Notlarım";
const MAX_MEMORIES: usize = 40;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct MemoryEntry {
    kind: String,   // "preference" | "routine" | "goal" | "fact"
    text: String,
    source: String, // "explicit" | "chat"
    hits: u32,
    first_seen: String,
    last_seen: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct HabitSnapshot {
    chronotype: String,
    peak_hours: Vec<String>,
    busiest_days: Vec<String>,
    calmest_days: Vec<String>,
    top_topics: Vec<String>,
    completion_rate: u8,
    overdue_count: usize,
    active_count: usize,
    total_tracked: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct UserAiProfile {
    version: u32,
    updated_at: String,
    interactions: u32,
    avg_msg_chars: u32,
    style_hint: String,
    habits: HabitSnapshot,
    memories: Vec<MemoryEntry>,
    #[serde(default)]
    manual_notes: String,
}

fn user_home_dir() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from)
}

/// Locates the active local AuroraKasa folder (Documents/AuroraKasa or portable exe_dir/AuroraKasa).
fn locate_vault_dir() -> Option<PathBuf> {
    let docs = user_home_dir().map(|h| h.join("Documents").join("AuroraKasa"));
    let portable = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("AuroraKasa")));
    for cand in [&docs, &portable].into_iter().flatten() {
        if cand.join(".aurora").join("planner.db").exists() { return Some(cand.clone()); }
    }
    for cand in [&docs, &portable].into_iter().flatten() {
        if cand.exists() { return Some(cand.clone()); }
    }
    docs.or(portable)
}

fn atomic_write_text(path: &Path, text: &str) {
    if let Some(parent) = path.parent() {
        if fs::create_dir_all(parent).is_err() { return; }
    }
    let tmp = path.with_extension(format!("tmp.{}", std::process::id()));
    if fs::write(&tmp, text.as_bytes()).is_ok() && fs::rename(&tmp, path).is_err() {
        let _ = fs::write(path, text.as_bytes());
        let _ = fs::remove_file(&tmp);
    }
}

fn extract_manual_notes_from_md(md: &str) -> String {
    let Some(pos) = md.find(MANUAL_NOTES_HEADER) else { return String::new(); };
    let body = md[pos + MANUAL_NOTES_HEADER.len()..].split("\n## ").next().unwrap_or("");
    body.lines()
        .map(|l| l.trim_end())
        .filter(|l| {
            let t = l.trim();
            !t.starts_with("<!--") && !t.ends_with("-->") && !t.starts_with("> Bu bölüm")
        })
        .collect::<Vec<_>>().join("\n").trim().chars().take(1200).collect()
}

fn render_profile_markdown(profile: &UserAiProfile, settings: &UserSettings) -> String {
    let user_name = if settings.name.trim().is_empty() { "Kullanıcı" } else { settings.name.trim() };
    let chrono_lbl = match profile.habits.chronotype.as_str() {
        "sabahci" => "Sabah odaklı", "oglen" => "Öğle odaklı",
        "aksamci" => "Akşam odaklı", "gececi" => "Gece odaklı", _ => "Dengeli",
    };
    let style_lbl = match profile.style_hint.as_str() {
        "kisa" => "Kısa ve net", "detayli" => "Detaylı ve açıklamalı", _ => "Dengeli",
    };
    let join_or = |v: &[String], empty: &str| if v.is_empty() { empty.to_string() } else { v.join(", ") };

    let mut out = format!(
        "---\ntur: ai_profil\nkullanici: \"{}\"\nrol: \"{}\"\nkronotip: \"{}\"\n\
         tamamlanma_orani: {}\netkilesim_sayisi: {}\nguncellendi: \"{}\"\n---\n\n\
         # Aurora AI — Kişisel Profilim\n\n\
         Bu dosya tamamen **yerel** olarak `AuroraKasa` içinde tutulur; takvim alışkanlıklarına ve sohbetlerine göre zamanla güncellenir.\n\n\
         ## Öğrenilen Alışkanlıklar (Otomatik)\n\
         - **Zaman ritmi:** {chrono_lbl}\n- **En verimli saatler:** {}\n\
         - **En yoğun günler:** {}\n- **En sakin günler:** {}\n\
         - **Öne çıkan konular:** {}\n- **Tamamlanma oranı:** %{} (aktif: {}, geciken: {})\n\
         - **İletişim temposu:** {style_lbl}\n\n## Kişisel Hafıza\n",
        user_name.replace('"', "'"), settings.role.replace('"', "'"), profile.habits.chronotype,
        profile.habits.completion_rate, profile.interactions, profile.updated_at,
        join_or(&profile.habits.peak_hours, "Henüz yeterli veri yok"),
        join_or(&profile.habits.busiest_days, "—"), join_or(&profile.habits.calmest_days, "—"),
        join_or(&profile.habits.top_topics, "—"),
        profile.habits.completion_rate, profile.habits.active_count, profile.habits.overdue_count,
    );

    if profile.memories.is_empty() {
        out.push_str("- Henüz kaydedilmiş kişisel tercih veya rutin yok. Sohbette tercihlerinden bahsettikçe buraya otomatik eklenir.\n");
    } else {
        for (kind, heading) in [("preference", "Tercihler"), ("routine", "Rutinler"), ("goal", "Hedefler"), ("fact", "Kişisel Bağlam")] {
            let group: Vec<&MemoryEntry> = profile.memories.iter().filter(|m| m.kind == kind).collect();
            if !group.is_empty() {
                out.push_str(&format!("\n### {heading}\n"));
                for m in group { out.push_str(&format!("- {}\n", m.text)); }
            }
        }
    }

    out.push_str(&format!(
        "\n{MANUAL_NOTES_HEADER}\n\
         > Bu bölüm senin düzenlemen içindir; Obsidian veya metin düzenleyici ile yazdıkların korunur ve Aurora AI tarafından her yanıtta dikkate alınır.\n\n"
    ));
    if !profile.manual_notes.trim().is_empty() {
        out.push_str(profile.manual_notes.trim());
        out.push('\n');
    }
    out
}

fn load_profile(db: &Database) -> UserAiProfile {
    let from_db = db.get_ai_cache(PROFILE_CACHE_KEY).and_then(|v| serde_json::from_value::<UserAiProfile>(v).ok());
    let vault = locate_vault_dir();
    let from_file = vault.as_ref()
        .and_then(|v| fs::read_to_string(v.join(".aurora").join("ai_profile.json")).ok())
        .and_then(|s| serde_json::from_str::<UserAiProfile>(&s).ok());

    let mut profile = match (from_db, from_file) {
        (Some(d), Some(f)) => if f.updated_at > d.updated_at { f } else { d },
        (Some(d), None) => d,
        (None, Some(f)) => f,
        (None, None) => UserAiProfile { version: 1, style_hint: "dengeli".to_string(), ..Default::default() },
    };
    if profile.version == 0 { profile.version = 1; }
    if let Some(vdir) = vault {
        if let Ok(md) = fs::read_to_string(vdir.join("AI-Profilim.md")) {
            profile.manual_notes = extract_manual_notes_from_md(&md);
        }
    }
    profile
}

fn save_profile(db: &Database, profile: &mut UserAiProfile, settings: &UserSettings) {
    profile.version = 1;
    profile.updated_at = utc_now_iso();
    if let Ok(val) = serde_json::to_value(&*profile) { db.set_ai_cache(PROFILE_CACHE_KEY, &val); }
    if let Some(vdir) = locate_vault_dir() {
        if let Ok(json_str) = serde_json::to_string_pretty(&*profile) {
            atomic_write_text(&vdir.join(".aurora").join("ai_profile.json"), &json_str);
        }
        atomic_write_text(&vdir.join("AI-Profilim.md"), &render_profile_markdown(profile, settings));
    }
}

/// Zero-token behavioral analytics directly over the user's local SQLite items.
fn compute_habit_snapshot(items: &[Item], today: NaiveDate) -> HabitSnapshot {
    let (mut hour_counts, mut weekday_counts) = ([0u32; 24], [0u32; 7]);
    let mut topic_counts: HashMap<String, u32> = HashMap::new();
    let (mut completed_count, mut active_count, mut overdue_count) = (0usize, 0usize, 0usize);
    let stop: HashSet<&str> = [
        "plan", "not", "etkinlik", "gorev", "yeni", "genel", "bugun", "yarin", "hafta",
        "saat", "icin", "ile", "veya", "olan", "blok", "blogu", "odak", "odaklanma",
    ].into_iter().collect();

    for it in items {
        if it.completed { completed_count += 1; } else {
            active_count += 1;
            if parse_flexible_date(&it.date).is_some_and(|d| d < today) { overdue_count += 1; }
        }
        if let Some(d) = parse_flexible_date(&it.date) { weekday_counts[d.weekday().num_days_from_monday() as usize] += 1; }
        if let Ok(t) = NaiveTime::parse_from_str(&it.time.trim().replace('.', ":"), "%H:%M") { hour_counts[t.hour() as usize] += 1; }
        for tag in &it.tags {
            let f = tr_fold(tag);
            if f.len() >= 3 && !stop.contains(f.as_str()) { *topic_counts.entry(f).or_insert(0) += 3; }
        }
        for w in tr_fold(&it.title).split(|c: char| !c.is_alphanumeric()) {
            if w.len() >= 4 && !w.chars().all(|c| c.is_ascii_digit()) && !stop.contains(w) { *topic_counts.entry(w.to_string()).or_insert(0) += 1; }
        }
    }

    let (morning, midday, evening) = (hour_counts[6..=11].iter().sum::<u32>(), hour_counts[12..=16].iter().sum::<u32>(), hour_counts[17..=21].iter().sum::<u32>());
    let night = hour_counts[22..=23].iter().sum::<u32>() + hour_counts[0..=5].iter().sum::<u32>();
    let chronotype = if morning + midday + evening + night < 3 { "dengeli" } else {
        [("sabahci", morning), ("oglen", midday), ("aksamci", evening), ("gececi", night)]
            .iter().max_by_key(|(_, c)| *c).map(|(k, _)| *k).unwrap_or("dengeli")
    }.to_string();

    let mut ranked_hours: Vec<(usize, u32)> = hour_counts.iter().enumerate().filter(|(_, &c)| c > 0).map(|(h, &c)| (h, c)).collect();
    ranked_hours.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let peak_hours = ranked_hours.into_iter().take(3).map(|(h, _)| format!("{h:02}:00")).collect();

    let wd_names = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
    let (busiest_days, calmest_days) = if weekday_counts.iter().sum::<u32>() >= 4 {
        let mut by_load: Vec<(usize, u32)> = weekday_counts.iter().copied().enumerate().collect();
        by_load.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
        let busy = by_load.iter().take(2).filter(|(_, c)| *c > 0).map(|(i, _)| wd_names[*i].to_string()).collect();
        by_load.sort_by(|a, b| a.1.cmp(&b.1).then_with(|| a.0.cmp(&b.0)));
        let calm = by_load.iter().take(2).map(|(i, _)| wd_names[*i].to_string()).collect();
        (busy, calm)
    } else { (Vec::new(), Vec::new()) };

    let mut ranked_topics: Vec<(String, u32)> = topic_counts.into_iter().filter(|(_, c)| *c >= 2).collect();
    ranked_topics.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let top_topics = ranked_topics.into_iter().take(6).map(|(t, _)| t).collect();

    let total_tracked = items.len();
    let completion_rate = if total_tracked == 0 { 0 } else { ((completed_count * 100) / total_tracked).min(100) as u8 };
    HabitSnapshot { chronotype, peak_hours, busiest_days, calmest_days, top_topics, completion_rate, overdue_count, active_count, total_tracked }
}

fn token_overlap_ratio(a: &str, b: &str) -> f32 {
    let tok = |s: &str| -> HashSet<String> {
        tr_fold(s).split(|c: char| !c.is_alphanumeric()).filter(|w| w.len() >= 3).map(|w| w.to_string()).collect()
    };
    let (sa, sb) = (tok(a), tok(b));
    if sa.is_empty() || sb.is_empty() { return 0.0; }
    sa.intersection(&sb).count() as f32 / sa.len().min(sb.len()) as f32
}

fn upsert_memory(profile: &mut UserAiProfile, kind: &str, raw_text: &str, source: &str) -> bool {
    let text: String = raw_text.trim().trim_matches(|c: char| matches!(c, '"' | '\'' | '-' | '•' | '*'))
        .trim().chars().take(160).collect();
    if text.len() < 4 { return false; }
    let norm_kind = match kind.trim().to_lowercase().as_str() {
        "preference" | "tercih" => "preference",
        "routine" | "rutin" => "routine",
        "goal" | "hedef" => "goal",
        _ => "fact",
    };
    let now = utc_now_iso();
    if let Some(ex) = profile.memories.iter_mut().find(|m| tr_fold(&m.text) == tr_fold(&text) || token_overlap_ratio(&m.text, &text) >= 0.72) {
        ex.hits = ex.hits.saturating_add(1);
        ex.last_seen = now;
        if text.len() > ex.text.len() { ex.text = text; }
        return true;
    }
    profile.memories.push(MemoryEntry { kind: norm_kind.to_string(), text, source: source.to_string(), hits: 1, first_seen: now.clone(), last_seen: now });
    if profile.memories.len() > MAX_MEMORIES {
        profile.memories.sort_by(|a, b| b.hits.cmp(&a.hits).then_with(|| b.last_seen.cmp(&a.last_seen)));
        profile.memories.truncate(MAX_MEMORIES);
    }
    true
}

fn forget_memories_matching(profile: &mut UserAiProfile, query: &str) -> usize {
    let q_words: Vec<String> = tr_fold(query).split(|c: char| !c.is_alphanumeric()).filter(|w| w.len() >= 3).map(|w| w.to_string()).collect();
    if q_words.is_empty() { return 0; }
    let before = profile.memories.len();
    profile.memories.retain(|m| { let hay = tr_fold(&m.text); !q_words.iter().any(|w| keyword_matches_haystack(w, &hay)) });
    before - profile.memories.len()
}

fn strip_folded_prefix<'a>(original: &'a str, folded_prefix: &str) -> Option<&'a str> {
    let target_chars = folded_prefix.chars().count();
    let (mut end_byte, mut count) = (0usize, 0usize);
    for (idx, ch) in original.char_indices() {
        if count == target_chars { end_byte = idx; break; }
        count += 1;
        end_byte = idx + ch.len_utf8();
    }
    if count >= target_chars && tr_fold(&original[..end_byte]) == folded_prefix { Some(original[end_byte..].trim()) } else { None }
}

fn extract_explicit_memories(message: &str, profile: &mut UserAiProfile) -> bool {
    let trimmed = message.trim();
    if trimmed.len() < 8 || trimmed.len() > 260 { return false; }
    for seg in trimmed.split(&['.', '\n'][..]).map(|s| s.trim()).filter(|s| s.len() >= 8) {
        for trigger in ["unutma ", "unutma:", "unutma,", "hatirla ", "hatirla:", "aklinda tut ", "aklinda tut:"] {
            if let Some(tail) = strip_folded_prefix(seg, trigger) {
                if tail.len() >= 4 { return upsert_memory(profile, "preference", tail, "explicit"); }
            }
        }
    }
    let folded = tr_fold(trimmed);
    if has_delete_keyword(&folded) { return false; }
    if folded.contains("sevmem") || folded.contains("sevmiyorum") || folded.contains("istemiyorum")
        || folded.contains("tercih ederim") || folded.contains("tercih ediyorum") {
        return upsert_memory(profile, "preference", trimmed, "explicit");
    }
    if (folded.starts_with("her ") || folded.contains("haftada ") || folded.contains("rutinim")) && !has_add_keyword(&folded) {
        return upsert_memory(profile, "routine", trimmed, "explicit");
    }
    if folded.contains("hedefim") || folded.contains("hazirlaniyorum") {
        return upsert_memory(profile, "goal", trimmed, "explicit");
    }
    false
}

fn update_interaction_style(profile: &mut UserAiProfile, message: &str) {
    let len = message.chars().count() as u32;
    if len == 0 { return; }
    profile.interactions = profile.interactions.saturating_add(1);
    profile.avg_msg_chars = if profile.interactions == 1 || profile.avg_msg_chars == 0 { len } else { ((profile.avg_msg_chars * 3) + len) / 4 };
    profile.style_hint = if profile.avg_msg_chars <= 38 { "kisa" } else if profile.avg_msg_chars >= 120 { "detayli" } else { "dengeli" }.to_string();
}

fn format_profile_for_prompt(profile: &UserAiProfile) -> String {
    let h = &profile.habits;
    let mut lines = vec![format!(
        "- Ritim: {} | Verimli saatler: {} | Tamamlanma: %{} (aktif: {}, geciken: {})",
        h.chronotype,
        if h.peak_hours.is_empty() { "belirsiz".to_string() } else { h.peak_hours.join(", ") },
        h.completion_rate, h.active_count, h.overdue_count
    )];
    if !h.busiest_days.is_empty() || !h.calmest_days.is_empty() {
        lines.push(format!("- Haftalık yük: yoğun [{}], sakin [{}]", h.busiest_days.join(", "), h.calmest_days.join(", ")));
    }
    if !h.top_topics.is_empty() { lines.push(format!("- Öne çıkan alanlar: {}", h.top_topics.join(", "))); }
    if profile.style_hint == "kisa" { lines.push("- Kullanıcı kısa mesajlar yazıyor; yanıtları öz ve net tut.".to_string()); }
    if !profile.memories.is_empty() {
        lines.push("- Kayıtlı kişisel hafıza:".to_string());
        for m in profile.memories.iter().take(20) { lines.push(format!("  * [{}] {}", m.kind, m.text)); }
    }
    if !profile.manual_notes.trim().is_empty() {
        lines.push(format!("- Kullanıcının AuroraKasa/AI-Profilim.md özel notları:\n{}", profile.manual_notes.trim()));
    }
    lines.join("\n")
}

fn try_profile_command(message: &str, profile: &mut UserAiProfile, settings: &UserSettings) -> Option<(String, bool)> {
    let folded = tr_fold(message);
    if (folded.contains("hafizayi sifirla") || folded.contains("hafizami sifirla") || folded.contains("profilimi sifirla") || folded.contains("profili temizle"))
        && folded.split_whitespace().count() <= 6 {
        profile.memories.clear();
        return Some(("Öğrenilen kişisel hafızanı sıfırladım ve AuroraKasa/AI-Profilim.md dosyasını güncelledim. ('Kendi Notlarım' bölümün korundu.)".to_string(), true));
    }
    if (folded.contains("hafiza") || folded.contains("profil")) && (folded.contains("unut") || folded.contains("sil") || folded.contains("kaldir")) {
        let stop: HashSet<&str> = ["hafizamdan", "hafizadan", "hafizani", "profilimden", "profilden", "unut", "sil", "kaldir", "bilgisini", "bilgiyi", "kaydini", "lutfen"].into_iter().collect();
        let target: String = folded.split(|c: char| !c.is_alphanumeric()).filter(|w| w.len() >= 3 && !stop.contains(*w)).collect::<Vec<_>>().join(" ");
        if !target.is_empty() {
            let removed = forget_memories_matching(profile, &target);
            return Some(if removed > 0 {
                (format!("Hafızandan {removed} ilgili bilgiyi kaldırdım ve AuroraKasa/AI-Profilim.md dosyasını güncelledim."), true)
            } else {
                ("Hafızanda bu ifadeyle eşleşen bir kayıt bulamadım. Tümünü görmek için 'profilimi göster' yazabilirsin.".to_string(), false)
            });
        }
    }
    if folded.contains("profilimi goster") || folded.contains("profilimde ne var") || folded.contains("hafizanda ne var")
        || folded.contains("benim hakkimda ne") || folded.contains("beni ne kadar taniyorsun") || folded.contains("neler ogrendin") {
        let h = &profile.habits;
        let peak = if h.peak_hours.is_empty() { "henüz belirlenmedi".to_string() } else { h.peak_hours.join(", ") };
        let topics = if h.top_topics.is_empty() { "henüz yok".to_string() } else { h.top_topics.join(", ") };
        let mem_lines = if profile.memories.is_empty() { "Henüz sohbetten kaydedilmiş özel tercih/rutin yok.".to_string() }
            else { profile.memories.iter().take(10).map(|m| format!("• {}", m.text)).collect::<Vec<_>>().join("\n") };
        let manual_hint = if profile.manual_notes.trim().is_empty() {
            "İstersen AuroraKasa/AI-Profilim.md dosyasındaki 'Kendi Notlarım' altına ekleme yapabilirsin."
        } else {
            "AuroraKasa/AI-Profilim.md içindeki 'Kendi Notlarım' bölümün de aktif olarak kullanılıyor."
        };
        let name = if settings.name.trim().is_empty() { "Kullanıcı" } else { settings.name.trim() };
        return Some((format!(
            "{name} için yerel AuroraKasa profilin:\n• Zaman ritmi: {} (verimli saatler: {peak})\n\
             • Tamamlanma oranı: %{} | Odak alanları: {topics}\n• Kayıtlı hafıza ({} madde):\n{mem_lines}\n\n{manual_hint}",
            h.chronotype, h.completion_rate, profile.memories.len()
        ), false));
    }
    None
}

// Model output has no write authority. Only a committed calendar_turn may report success.
fn proposal_reply(reply: String, actions: &[Value]) -> String {
    let folded = tr_fold(&reply);
    if [
        "ekledim", "eklendi", "kaydettim", "kaydedildi", "sildim", "silindi",
        "kaldirdim", "kaldirildi", "isaretledim", "isaretlendi", "tamamlandi",
        "guncelledim", "guncellendi", "iptal ettim", "olusturdum", "olusturuldu",
        "tasidim", "planladim", "duzenledim", "islem tamam", "onayini bekliyorum",
        "eklemis", "kayit tamam", "iptal edildi", "takvimine isledim", "ayarladim",
        "kaydini yaptim", "sildik", "kaldirdik", "ekledik", "tamamladim", "geri aldim",
    ].iter().any(|word| folded.contains(*word)) {
        if !actions.is_empty() { return "Önerileri hazırladım. Uygulamak istediğin işlemi aşağıdan seç.".to_owned(); }
        return "Takvimde değişiklik yapmadım. Hangi kaydı ve tarihi kastediyorsun?".to_owned();
    }
    reply
}

fn guard_chat_reply(reply: String, actions: &[Value]) -> String {
    let reply = proposal_reply(reply, actions);
    if !actions.is_empty() { return reply; }
    let folded = tr_fold(&reply);
    if ["onerileri hazirladim", "asagidan sec", "asagidan onayla", "asagidaki buton", "asagidaki islem", "onay icin hazirladim", "secip onaylayabilirsin"]
        .iter().any(|p| folded.contains(*p)) {
        return "Eşleşen bir işlem önerisi oluşturamadım. Hangi tarih veya kaydı kastettiğini belirtir misin?".to_owned();
    }
    reply
}

#[derive(Clone, Copy)]
struct CallOpts { max_tokens: u32, temperature: f32, timeout_secs: u64, json_mode: bool, frequency_penalty: f32 }

pub struct AiClient { http: reqwest::Client, last_call: Mutex<Option<Instant>> }

impl AiClient {
    pub fn new() -> Self {
        let http = reqwest::Client::builder().timeout(Duration::from_secs(75)).user_agent("Aurora-Desktop/3.0").build().expect("reqwest client");
        Self { http, last_call: Mutex::new(None) }
    }

    async fn call_nvidia(&self, api_key: &str, messages: Vec<Value>, opts: CallOpts) -> Result<String, String> {
        let key = api_key.trim();
        if key.is_empty() { return Err("NVIDIA API anahtarı tanımlı değil.".to_string()); }
        let wait = {
            let mut guard = self.last_call.lock().unwrap();
            let now = Instant::now();
            let delay = guard.and_then(|prev| Duration::from_millis(1100).checked_sub(now.duration_since(prev)));
            *guard = Some(now + delay.unwrap_or_default());
            delay
        };
        if let Some(d) = wait { tokio::time::sleep(d).await; }

        let (mut limit, mut strict_extras) = (opts.max_tokens, true);
        let deadline = Instant::now() + Duration::from_secs(opts.timeout_secs);
        for attempt in 0..2 {
            let mut body = json!({
                "model": DEFAULT_MODEL, "messages": &messages, "temperature": opts.temperature,
                "top_p": 0.9, "max_tokens": limit, "stream": false
            });
            if strict_extras {
                body["chat_template_kwargs"] = json!({ "enable_thinking": false });
                if opts.json_mode { body["response_format"] = json!({ "type": "json_object" }); }
                if opts.frequency_penalty > 0.0 {
                    body["frequency_penalty"] = json!(opts.frequency_penalty);
                    body["presence_penalty"] = json!(0.15);
                }
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() { return Err("NVIDIA yanıtı zaman aşımına uğradı.".into()); }
            let resp = self.http.post(NVIDIA_ENDPOINT).bearer_auth(key).timeout(remaining).json(&body).send().await
                .map_err(|e| format!("NVIDIA NIM bağlantı hatası: {e}"))?;
            let status = resp.status().as_u16();
            if attempt == 0 && matches!(status, 400 | 422) { strict_extras = false; limit = limit.max(1024); continue; }
            if !(200..300).contains(&status) {
                return Err(match status {
                    401 => "NVIDIA anahtarı kabul etmedi (401). Anahtarı kontrol et.".into(),
                    403 => "NVIDIA bu modele erişim izni vermedi (403).".into(),
                    429 => "NVIDIA hız sınırına ulaşıldı (429). Bir süre sonra tekrar dene.".into(),
                    code => format!("NVIDIA API hatası (HTTP {code})"),
                });
            }
            let parsed: Value = resp.json().await.map_err(|_| "NVIDIA geçerli bir JSON yanıtı göndermedi.".to_string())?;
            let choice = &parsed["choices"][0];
            let answer = visible_answer(choice);
            if !answer.is_empty() { return Ok(answer); }
            if choice["finish_reason"] == "content_filter" || !choice["message"]["refusal"].is_null() {
                return Err("NVIDIA bu isteği yanıtlamadı. İsteği değiştirip tekrar dene.".into());
            }
            if !choice["message"].is_object() { return Err("NVIDIA beklenen mesaj biçimini göndermedi.".into()); }
            limit = (limit * 2).max(1024);
        }
        Err("NVIDIA bağlantısı kuruldu ancak model yanıt metni üretmedi. Bir süre sonra tekrar dene.".into())
    }

    pub async fn test_connection(&self, raw_key: &str, secrets: &SecretStore) -> Value {
        let key = if raw_key.trim().is_empty() || raw_key.contains("••••") { secrets.retry_api_key() } else { raw_key.trim().to_string() };
        if key.is_empty() {
            return json!({
                "ok": false, "model": DEFAULT_MODEL,
                "error": if cfg!(target_os = "macos") {
                    "Anahtara erişilemedi. NVIDIA anahtarını gir veya Anahtar Zinciri erişimine izin verip tekrar dene."
                } else { "API anahtarı boş. Ayarlar'dan NVIDIA NIM anahtarını gir." }
            });
        }
        let start = Instant::now();
        let msgs = vec![json!({ "role": "user", "content": "Sadece 'OK' yaz." })];
        let opts = CallOpts { max_tokens: 64, temperature: 0.1, timeout_secs: 45, json_mode: false, frequency_penalty: 0.0 };
        match self.call_nvidia(&key, msgs, opts).await {
            Ok(reply) => {
                if secrets.passive_key() == key { secrets.set_verified_hash(&key_hash(&key)); }
                json!({ "ok": true, "model": DEFAULT_MODEL, "latencyMs": start.elapsed().as_millis() as u64, "response": reply.chars().take(60).collect::<String>() })
            }
            Err(err) => json!({ "ok": false, "model": DEFAULT_MODEL, "error": err }),
        }
    }

    pub async fn get_daily(&self, force: bool, db: &Database, secrets: &SecretStore) -> Value {
        let today_date = Local::now().date_naive();
        let today = today_date.format("%Y-%m-%d").to_string();
        let settings = db.preferences();
        let mut profile = load_profile(db);
        profile.habits = compute_habit_snapshot(&db.list_items(), today_date);
        save_profile(db, &mut profile, &settings);

        if !force {
            if let Some(mut cached) = db.get_ai_cache(&today) {
                filter_proposals(&mut cached, "quickActions", Local::now().naive_local());
                return json!({ "cached": true, "fallback": false, "data": cached });
            }
        }
        let api_key = if force { secrets.get_api_key() } else { secrets.passive_key() };
        let daily_fallback = || {
            let (start, end) = week_bounds(&today);
            build_local_daily(&today, &db.calendar_items(&start, &end, None), &settings, &profile)
        };
        if api_key.is_empty() { return json!({ "cached": false, "fallback": true, "data": daily_fallback() }); }
        let summary = build_context_summary(today_date, &db.active_context(), &settings, "");
        let sys = format!(
            "Sen Aurora kişisel planlama asistanısın. {} Tek bir geçerli JSON nesnesi döndür; tekrar etme.\n\
             Şema: {{\"headline\":\"kısa başlık\",\"suggestion\":\"en fazla 2 cümle doğal Türkçe tavsiye\",\"quickActions\":[{{\"label\":\"kısa buton\",\"title\":\"etkinlik başlığı\",\"shortLabel\":\"tek kelime\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"priority\":2,\"tags\":[\"plan\"]}}]}}.\n\
             {}\nKİŞİSEL PROFİL:\n{}\nSaatleri kullanıcının verimli saatlerine ve tercihlerine uydur. {}",
            planning_clock(), date_reference_block(today_date), format_profile_for_prompt(&profile), tone_directive(&settings)
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": format!("Kullanıcı özeti:\n{summary}\n\nBugün için 1-2 kişiselleştirilmiş somut aksiyon öner.") }),
        ];
        let opts = CallOpts { max_tokens: 600, temperature: 0.3, timeout_secs: 45, json_mode: true, frequency_penalty: 0.35 };
        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(mut obj) = extract_json_object(&raw) {
                    if obj.get("headline").is_some() && obj.get("suggestion").is_some() {
                        secrets.set_verified_hash(&key_hash(&api_key));
                        filter_proposals(&mut obj, "quickActions", Local::now().naive_local());
                        db.set_ai_cache(&today, &obj);
                        return json!({ "cached": false, "fallback": false, "data": obj });
                    }
                }
                json!({ "cached": false, "fallback": true, "errorReason": "AI çıktısı ayrıştırılamadı.", "data": daily_fallback() })
            }
            Err(err) => json!({ "cached": false, "fallback": true, "errorReason": err, "data": daily_fallback() }),
        }
    }

    pub async fn get_ambient(&self, force: bool, db: &Database, secrets: &SecretStore) -> Value {
        let settings = db.preferences();
        if !settings.ai_ambient_enabled { return json!({ "ok": true, "disabled": true, "mode": "off", "insights": {} }); }
        let today_date = Local::now().date_naive();
        let today = today_date.format("%Y-%m-%d").to_string();
        let profile = load_profile(db);
        let pblock = format_profile_for_prompt(&profile);
        let ctx = build_context_summary(today_date, &db.active_context(), &settings, "");
        let fp = key_hash(&format!("{ctx}\0{pblock}\0{}", tone_directive(&settings)));
        if !force {
            if let Some(cached) = db.get_ai_cache("ambient_v4") {
                if cached["fingerprint"].as_str() == Some(&fp) {
                    return json!({ "ok": true, "mode": cached["mode"].as_str().unwrap_or("ai"), "cached": true, "insights": cached["insights"], "updatedAt": cached["updatedAt"] });
                }
            }
        }
        let api_key = if force { secrets.get_api_key() } else { secrets.passive_key() };
        let (start, end) = week_bounds(&today);
        let local = build_local_ambient(&today, &db.calendar_items(&start, &end, None), &settings, db.unscheduled_count());
        if api_key.is_empty() { return json!({ "ok": true, "mode": "local", "cached": false, "insights": local, "updatedAt": utc_now_iso() }); }
        let sys = format!(
            "Sen Aurora'nın sessiz inceleme motorusun. Tek bir geçerli JSON nesnesi döndür: \
             {{\"home\":\"...\",\"calendar\":\"...\",\"calendarDay\":\"...\",\"notes\":\"...\",\"holidays\":\"...\"}}. \
             Her alan tek cümle, sakin ve doğal Türkçe olsun.\nKİŞİSEL PROFİL:\n{pblock}\n{}",
            tone_directive(&settings)
        );
        let msgs = vec![json!({ "role": "system", "content": sys }), json!({ "role": "user", "content": ctx })];
        let opts = CallOpts { max_tokens: 400, temperature: 0.25, timeout_secs: 35, json_mode: true, frequency_penalty: 0.3 };
        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_json_object(&raw) {
                    if obj.get("home").is_some() {
                        secrets.set_verified_hash(&key_hash(&api_key));
                        let now = utc_now_iso();
                        db.set_ai_cache("ambient_v4", &json!({ "fingerprint": fp, "mode": "ai", "insights": obj, "updatedAt": now }));
                        return json!({ "ok": true, "mode": "ai", "cached": false, "insights": obj, "updatedAt": now });
                    }
                }
                json!({ "ok": true, "mode": "local", "cached": false, "insights": local, "updatedAt": utc_now_iso() })
            }
            Err(_) => json!({ "ok": true, "mode": "local", "cached": false, "insights": local, "updatedAt": utc_now_iso() }),
        }
    }

    pub async fn plan_prompt(&self, payload: &Value, db: &Database, secrets: &SecretStore) -> Value {
        let prompt = payload["prompt"].as_str().unwrap_or("").trim();
        let today_date = Local::now().date_naive();
        let today = payload["context"]["today"].as_str().filter(|s| !s.is_empty())
            .map(|s| s.to_string()).unwrap_or_else(|| today_date.format("%Y-%m-%d").to_string());
        if prompt.is_empty() { return json!({ "fallback": true, "summary": "Plan metni boş.", "actions": [] }); }
        let settings = db.preferences();
        let mut profile = load_profile(db);
        profile.habits = compute_habit_snapshot(&db.list_items(), today_date);
        let api_key = secrets.get_api_key();
        let local_fb = || json!({
            "fallback": true, "summary": "Yerel mod: metnin tek adım olarak hazırlandı.",
            "actions": [{
                "title": prompt.chars().take(72).collect::<String>(),
                "shortLabel": prompt.split_whitespace().next().unwrap_or("Plan").chars().take(12).collect::<String>(),
                "content": "", "type": "event",
                "date": payload["context"]["detectedDate"].as_str().filter(|s| !s.is_empty()).unwrap_or(&today),
                "time": payload["context"]["detectedTime"].as_str().unwrap_or(""), "priority": 1, "tags": ["plan"]
            }]
        });
        if api_key.is_empty() { return local_fb(); }
        let sys = format!(
            "Sen Aurora planlayıcısısın. Kullanıcının isteğini yapılandırılmış adımlara böl. Tek bir geçerli JSON nesnesi döndür: \
             {{\"summary\":\"kısa özet\",\"actions\":[{{\"title\":\"...\",\"shortLabel\":\"...\",\"content\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"priority\":0-3,\"tags\":[\"plan\"]}}]}}.\n\
             {}\nKİŞİSEL PROFİL (sakin günlere ve verimli saatlere öncelik ver):\n{}\n{} {}",
            date_reference_block(today_date), format_profile_for_prompt(&profile), planning_clock(), tone_directive(&settings)
        );
        let msgs = vec![json!({ "role": "system", "content": sys }), json!({ "role": "user", "content": prompt })];
        let opts = CallOpts { max_tokens: 700, temperature: 0.25, timeout_secs: 45, json_mode: true, frequency_penalty: 0.35 };
        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(mut obj) = extract_json_object(&raw) {
                    secrets.set_verified_hash(&key_hash(&api_key));
                    filter_proposals(&mut obj, "actions", Local::now().naive_local());
                    return json!({ "fallback": false, "summary": obj["summary"].as_str().unwrap_or("Plan hazırlandı."), "actions": obj["actions"].as_array().cloned().unwrap_or_default() });
                }
                let mut fb = local_fb(); fb["errorReason"] = Value::String("AI çıktısı ayrıştırılamadı.".to_string()); fb
            }
            Err(err) => { let mut fb = local_fb(); fb["errorReason"] = Value::String(err); fb }
        }
    }

    pub async fn chat_reply(&self, payload: &Value, db: &Database, secrets: &SecretStore) -> Value {
        let message = payload["message"].as_str().unwrap_or("").trim();
        let session_id = payload["sessionId"].as_str().unwrap_or("").trim();
        let images: Vec<String> = payload["imageDataUrls"].as_array()
            .map(|a| a.iter().filter_map(|v| v.as_str()).filter(|s| s.starts_with("data:image/")).take(MAX_VISION_IMAGES).map(|s| s.to_string()).collect())
            .unwrap_or_default();
        if message.is_empty() && images.is_empty() {
            return json!({ "fallback": true, "reply": "Lütfen bir mesaj yaz veya görsel ekle.", "actions": [] });
        }

        let today_date = Local::now().date_naive();
        let settings = db.preferences();
        let all_items = db.list_items();
        let history = payload["history"].as_array().map(|v| v.as_slice()).unwrap_or(&[]);

        let mut profile = load_profile(db);
        profile.habits = compute_habit_snapshot(&all_items, today_date);
        update_interaction_style(&mut profile, message);

        if images.is_empty() {
            if let Some((cmd_reply, dirty)) = try_profile_command(message, &mut profile, &settings) {
                if dirty || profile.interactions <= 2 { save_profile(db, &mut profile, &settings); }
                let sess_meta = db.append_chat_turn(session_id, message, &cmd_reply, &[], 0);
                return json!({ "fallback": false, "reply": cmd_reply, "actions": [], "session": sess_meta });
            }
            let _ = extract_explicit_memories(message, &mut profile);
        }

        let api_key = secrets.get_api_key();
        let (reply, actions, fallback) = if api_key.is_empty() {
            save_profile(db, &mut profile, &settings);
            (
                if cfg!(target_os = "macos") {
                    "Ayarlar’dan NVIDIA anahtarını ekle veya kayıtlı anahtar için “Bağlantıyı Test Et”e bas."
                } else { "Sohbete başlamak için Ayarlar’dan NVIDIA anahtarını ekle." }.to_string(),
                Vec::new(), true,
            )
        } else {
            if images.is_empty() {
                if let Some((det_reply, det_actions)) = try_deterministic_delete(message, history, &all_items, today_date) {
                    save_profile(db, &mut profile, &settings);
                    let reply = guard_chat_reply(det_reply, &det_actions);
                    let sess_meta = db.append_chat_turn(session_id, message, &reply, &det_actions, 0);
                    return json!({ "fallback": false, "reply": reply, "actions": det_actions, "session": sess_meta });
                }
            }

            let search_query = format!("{message} {}", collect_history_hint(history));
            let ctx = build_context_summary(today_date, &all_items, &settings, &search_query);
            let sys = format!(
                "Sen Aurora kişisel planlama asistanısın. Yanıtını kısa, doğal ve sade Türkçeyle yaz. İlk cümlede sonucu söyle. {}\n\
                 {}\n\nKİŞİSEL PROFİL & ÖĞRENİLEN ALIŞKANLIKLAR (yerel AuroraKasa):\n{}\n\n\
                 KULLANICI KAYITLARI:\n{ctx}\n\n\
                 KESİN KURALLAR:\n\
                 1. YALNIZCA tek bir geçerli JSON nesnesi döndür: {{\"reply\":\"...\",\"actions\":[...],\"memory\":[...],\"forget\":[...]}}. JSON dışına metin yazma ve JSON nesnesini ASLA tekrarlama.\n\
                 2. Takvimi doğrudan değiştiremezsin; arayüz `actions` içindeki her öneriyi tıklanabilir onay butonu olarak sunar. İşlemin yapıldığını ASLA söyleme; `actions` boşsa ASLA 'önerileri hazırladım' veya 'aşağıdan seç' deme.\n\
                 3. Listede eşleşen kayıt varsa 'emin misiniz?' ya da gereksiz saat sorusu SORMA — doğrudan `actions` içine ekle.\n\
                 4. Desteklenen `actions` biçimleri:\n\
                    - Tek kayıt silme: {{\"op\":\"delete\",\"itemId\":\"GERCEK_ID\",\"title\":\"Başlık\",\"label\":\"Başlık\"}}\n\
                    - Aralık silme: {{\"op\":\"deleteRange\",\"startDate\":\"YYYY-MM-DD\",\"endDate\":\"YYYY-MM-DD\",\"title\":\"opsiyonel\"}}\n\
                    - Yeni kayıt: {{\"op\":\"add\",\"label\":\"...\",\"title\":\"...\",\"shortLabel\":\"...\",\"content\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM veya boş\",\"priority\":0-3,\"tags\":[\"plan\"]}}\n\
                    - Tüm hafta: {{\"op\":\"addWeek\",\"title\":\"Final haftası\",\"date\":\"YYYY-MM-DD\",\"endDate\":\"YYYY-MM-DD\"}} (Pzt–Paz)\n\
                    - Taşıma/saat değiştirme: {{\"op\":\"reschedule\",\"itemId\":\"GERCEK_ID\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\"}}\n\
                 5. SESSİZ KİŞİSELLEŞTİRME: Kullanıcı kalıcı bir tercih, rutin, hedef veya kişisel bilgi paylaşırsa `memory` içine ekle: {{\"kind\":\"preference|routine|goal|fact\",\"text\":\"kısa net cümle\"}}. Eski bilgi değiştiyse `forget` içine anahtar kelime yaz. Yeni bilgi yoksa `memory:[]` bırak.\n\
                 6. Özet istendiğinde yalnızca yukarıdaki gerçek kayıtları özetle; geçmiş saatler için ekleme önerme. {}",
                planning_clock(), date_reference_block(today_date), format_profile_for_prompt(&profile), tone_directive(&settings)
            );

            let mut msgs = vec![json!({ "role": "system", "content": sys })];
            for h in history.iter().rev().take(8).rev() {
                let (role, content) = (h["role"].as_str().unwrap_or(""), h["content"].as_str().unwrap_or("").trim());
                if role == "user" && !content.is_empty() {
                    msgs.push(json!({ "role": "user", "content": content }));
                } else if role == "assistant" && !content.is_empty() {
                    let prior_acts = h["actions"].as_array().cloned().unwrap_or_default();
                    msgs.push(json!({ "role": "assistant", "content": json!({ "reply": content, "actions": prior_acts }).to_string() }));
                }
            }
            if images.is_empty() {
                msgs.push(json!({ "role": "user", "content": message }));
            } else {
                let mut parts = vec![json!({
                    "type": "text",
                    "text": if message.is_empty() { "Bu görselleri incele ve takvime eklenebilecek etkinlikleri JSON formatında çıkar." } else { message }
                })];
                for img in &images { parts.push(json!({ "type": "image_url", "image_url": { "url": img } })); }
                msgs.push(json!({ "role": "user", "content": parts }));
            }

            let opts = CallOpts { max_tokens: 950, temperature: 0.25, timeout_secs: 70, json_mode: true, frequency_penalty: 0.45 };
            match self.call_nvidia(&api_key, msgs, opts).await {
                Ok(raw) => {
                    secrets.set_verified_hash(&key_hash(&api_key));
                    let (r, a) = parse_chat_response(&raw, &all_items, db, Local::now().naive_local(), &mut profile);
                    save_profile(db, &mut profile, &settings);
                    (r, a, false)
                }
                Err(err) => { save_profile(db, &mut profile, &settings); (err, Vec::new(), true) }
            }
        };

        let reply = guard_chat_reply(reply, &actions);
        let sess_meta = db.append_chat_turn(session_id, if message.is_empty() { "[Görsel]" } else { message }, &reply, &actions, images.len());
        json!({ "fallback": fallback, "reply": reply, "actions": actions, "session": sess_meta })
    }

    pub async fn analyze_vision(&self, payload: &Value, db: &Database, secrets: &SecretStore) -> Value {
        let mut images: Vec<String> = payload["imageDataUrls"].as_array()
            .map(|a| a.iter().filter_map(|v| v.as_str()).filter(|s| s.starts_with("data:image/")).take(MAX_VISION_IMAGES).map(|s| s.to_string()).collect())
            .unwrap_or_default();
        if images.is_empty() {
            if let Some(s) = payload["imageDataUrl"].as_str().filter(|s| s.starts_with("data:image/")) { images.push(s.to_string()); }
        }
        if images.is_empty() { return json!({ "fallback": true, "errorReason": "Analiz edilecek görsel bulunamadı.", "items": [] }); }
        let api_key = secrets.get_api_key();
        if api_key.is_empty() { return json!({ "fallback": true, "errorReason": "Görsel AI için Ayarlar sekmesinden NVIDIA API anahtarını eklemen gerekiyor.", "items": [] }); }
        let today = payload["context"]["today"].as_str().filter(|s| !s.is_empty()).map(|s| s.to_string()).unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());
        let hint = payload["hint"].as_str().unwrap_or("").trim();
        let settings = db.preferences();
        let profile = load_profile(db);
        let sys = format!(
            "Sen Aurora Vision AI'sın. Görsellerdeki ders programı, sınav takvimi, uçak/tren bileti veya notları çıkar. \
             Biletlerde `time` alanına HER ZAMAN kalkış saatini yaz, varış saatini açıklamaya ekle. Bugün: {today}. \
             Tek bir geçerli JSON nesnesi döndür: {{\"summary\":\"kısa özet\",\"items\":[{{\"title\":\"...\",\"shortLabel\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"description\":\"...\",\"priority\":0-3,\"tags\":[\"plan\"]}}]}}.\n\
             KULLANICI PROFİLİ:\n{}\n{}",
            format_profile_for_prompt(&profile), tone_directive(&settings)
        );
        let mut parts = vec![json!({
            "type": "text",
            "text": if hint.is_empty() { "Görseldeki tüm etkinlik, sınav veya bilet bilgilerini JSON olarak çıkar.".to_string() }
                    else { format!("Görseldeki bilgileri çıkar. Kullanıcı notu: {hint}") }
        })];
        for img in &images { parts.push(json!({ "type": "image_url", "image_url": { "url": img } })); }
        let msgs = vec![json!({ "role": "system", "content": sys }), json!({ "role": "user", "content": parts })];
        let opts = CallOpts { max_tokens: 1500, temperature: 0.2, timeout_secs: 75, json_mode: true, frequency_penalty: 0.3 };
        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                secrets.set_verified_hash(&key_hash(&api_key));
                if let Some(obj) = extract_json_object(&raw) {
                    return json!({ "fallback": false, "summary": obj["summary"].as_str().unwrap_or("Görseller analiz edildi."), "items": obj["items"].as_array().cloned().unwrap_or_default() });
                }
                json!({ "fallback": true, "errorReason": "Görsel analizi JSON olarak ayrıştırılamadı.", "items": [] })
            }
            Err(err) => json!({ "fallback": true, "errorReason": err, "items": [] }),
        }
    }

    pub async fn parse_quick(&self, payload: &Value, secrets: &SecretStore) -> Value {
        let text = payload["text"].as_str().unwrap_or("").trim();
        let today = payload["today"].as_str().filter(|s| !s.is_empty()).map(|s| s.to_string()).unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());
        let weekday = payload["weekday"].as_str().unwrap_or("");
        let api_key = secrets.passive_key();
        if text.is_empty() || api_key.is_empty() { return json!({ "fallback": true, "parsed": Value::Null, "items": [] }); }
        let sys = format!(
            "Türkçe plan metnini ayrıştır. Bugün: {today} ({weekday}). \
             Tek bir geçerli JSON nesnesi döndür: {{\"items\":[{{\"title\":\"...\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM veya null\",\"durationMin\":60,\"type\":\"event|note\",\"priority\":0-3,\"description\":\"...\",\"tags\":[\"plan\"]}}]}}."
        );
        let msgs = vec![json!({ "role": "system", "content": sys }), json!({ "role": "user", "content": text })];
        let opts = CallOpts { max_tokens: 450, temperature: 0.1, timeout_secs: 25, json_mode: true, frequency_penalty: 0.2 };
        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_json_object(&raw) {
                    let arr = obj["items"].as_array().cloned().unwrap_or_default();
                    return json!({ "fallback": false, "parsed": arr.first().cloned().unwrap_or(Value::Null), "items": arr });
                }
                json!({ "fallback": true, "parsed": Value::Null, "items": [] })
            }
            Err(_) => json!({ "fallback": true, "parsed": Value::Null, "items": [] }),
        }
    }

    pub async fn organize_items(&self, db: &Database) -> Value {
        let items = db.list_items();
        let mut updated = 0usize;
        for it in &items {
            if it.short_label.trim().is_empty() || it.tags.is_empty() {
                let before = (it.short_label.clone(), it.tags.clone(), it.priority);
                let enriched = local_enrich_item(it.clone());
                if enriched.short_label != before.0 || enriched.tags != before.1 || enriched.priority != before.2 {
                    db.update_item_enrichment(&enriched.id, &enriched.short_label, &enriched.tags, enriched.priority);
                    updated += 1;
                }
            }
        }
        let mut profile = load_profile(db);
        profile.habits = compute_habit_snapshot(&db.list_items(), Local::now().date_naive());
        save_profile(db, &mut profile, &db.preferences());
        json!({ "ok": true, "updated": updated, "mode": "local" })
    }

    pub async fn polish_item(&self, payload: &Value, db: &Database, secrets: &SecretStore) -> Value {
        let (mode, title, content, url) = (
            payload["mode"].as_str().unwrap_or("note"), payload["title"].as_str().unwrap_or("").trim(),
            payload["content"].as_str().unwrap_or("").trim(), payload["url"].as_str().unwrap_or("").trim(),
        );
        let api_key = secrets.get_api_key();
        let fallback_item = || {
            let clean_title: String = if !title.is_empty() { title.chars().take(72).collect() } else { content.lines().next().unwrap_or("Not").trim().chars().take(72).collect() };
            let mut body = content.to_string();
            if !url.is_empty() && !body.contains(url) { if !body.is_empty() { body.push('\n'); } body.push_str(url); }
            json!({ "ok": true, "item": { "title": clean_title, "content": body, "type": "note", "date": "", "time": "", "priority": 0, "tags": ["not"], "shortLabel": clean_title.split_whitespace().next().unwrap_or("Not").chars().take(12).collect::<String>() } })
        };
        if api_key.is_empty() { return fallback_item(); }
        let today = Local::now().format("%Y-%m-%d").to_string();
        let settings = db.preferences();
        let profile = load_profile(db);
        let sys = format!(
            "Notu/kaydı temizle, imlayı düzelt ve yapılandır. Mod: {mode}. Bugün: {today}. \
             Tek bir geçerli JSON nesnesi döndür: {{\"title\":\"...\",\"content\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD veya boş\",\"time\":\"HH:MM veya boş\",\"priority\":0-3,\"tags\":[\"not\"],\"shortLabel\":\"...\"}}.\n\
             KULLANICI PROFİLİ:\n{}\n{}",
            format_profile_for_prompt(&profile), tone_directive(&settings)
        );
        let msgs = vec![json!({ "role": "system", "content": sys }), json!({ "role": "user", "content": format!("Başlık: {title}\nİçerik: {content}\nURL: {url}") })];
        let opts = CallOpts { max_tokens: 500, temperature: 0.25, timeout_secs: 35, json_mode: true, frequency_penalty: 0.25 };
        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => extract_json_object(&raw).map(|obj| json!({ "ok": true, "item": obj })).unwrap_or_else(fallback_item),
            Err(_) => fallback_item(),
        }
    }

    pub async fn optimize_prompt(&self, payload: &Value, secrets: &SecretStore) -> Value {
        let instructions = payload["instructions"].as_str().unwrap_or("").trim();
        let tone = payload["tone"].as_str().unwrap_or("balanced");
        if instructions.is_empty() { return json!({ "ok": false, "error": "Önce bir talimat yaz." }); }
        let api_key = secrets.get_api_key();
        if api_key.is_empty() { return json!({ "ok": false, "error": "Talimat düzenlemek için NVIDIA API anahtarı gerekli." }); }
        let sys = "Kullanıcının yapay zekâ kişiselleştirme talimatını daha net, tutarlı ve en fazla 450 karakter olacak şekilde Türkçe yeniden yaz. Sadece düzenlenmiş talimat metnini döndür.";
        let msgs = vec![json!({ "role": "system", "content": sys }), json!({ "role": "user", "content": format!("Üslup: {tone}\nHam talimat: {instructions}") })];
        let opts = CallOpts { max_tokens: 260, temperature: 0.25, timeout_secs: 30, json_mode: false, frequency_penalty: 0.25 };
        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(opt) => json!({ "ok": true, "optimized": opt.chars().take(500).collect::<String>() }),
            Err(err) => json!({ "ok": false, "error": err }),
        }
    }
}

struct DateScope { start: NaiveDate, end: NaiveDate, label: String }

fn week_mon_sun(date: NaiveDate) -> (NaiveDate, NaiveDate) {
    let mon = date - TimeDelta::days(date.weekday().num_days_from_monday() as i64);
    (mon, mon + TimeDelta::days(6))
}

fn date_reference_block(today: NaiveDate) -> String {
    let tmr = today + TimeDelta::days(1);
    let (tm, ts) = week_mon_sun(today);
    let (nm, ns) = (tm + TimeDelta::days(7), tm + TimeDelta::days(13));
    format!(
        "TARİH REFERANSI:\n- Bugün: {} ({})\n- Yarın: {} ({})\n- Bu hafta (Pzt–Paz): {} .. {}\n- Haftaya / Gelecek hafta (Pzt–Paz): {} .. {}",
        today.format("%Y-%m-%d"), tr_weekday(today), tmr.format("%Y-%m-%d"), tr_weekday(tmr),
        tm.format("%Y-%m-%d"), ts.format("%Y-%m-%d"), nm.format("%Y-%m-%d"), ns.format("%Y-%m-%d"),
    )
}

fn find_weekday_offset(folded: &str) -> Option<i64> {
    let map = [("pazartesi", 0), ("sali", 1), ("carsamba", 2), ("persembe", 3), ("cuma", 4), ("cumartesi", 5), ("pazar", 6)];
    let words: Vec<&str> = folded.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    for (name, idx) in map {
        if words.iter().any(|w| *w == name || (name != "cuma" && name != "pazar" && w.starts_with(name))) { return Some(idx); }
    }
    None
}

fn resolve_date_scope(text: &str, today: NaiveDate) -> Option<DateScope> {
    let folded = tr_fold(text);
    let (this_mon, this_sun) = week_mon_sun(today);
    let (next_mon, next_sun) = (this_mon + TimeDelta::days(7), this_mon + TimeDelta::days(13));

    for tok in text.split_whitespace() {
        let clean = tok.trim_matches(|c: char| !c.is_ascii_digit() && c != '-' && c != '.' && c != '/');
        if let Some(d) = parse_flexible_date(clean) {
            if folded.contains("hafta") {
                let (m, s) = week_mon_sun(d);
                return Some(DateScope { start: m, end: s, label: format!("{} – {} haftası", m.format("%d.%m.%Y"), s.format("%d.%m.%Y")) });
            }
            return Some(DateScope { start: d, end: d, label: d.format("%d.%m.%Y").to_string() });
        }
    }
    if let Some(d) = parse_tr_day_month(&folded, today) {
        if folded.contains("hafta") {
            let (m, s) = week_mon_sun(d);
            return Some(DateScope { start: m, end: s, label: format!("{} – {} haftası", m.format("%d.%m.%Y"), s.format("%d.%m.%Y")) });
        }
        return Some(DateScope { start: d, end: d, label: d.format("%d.%m.%Y").to_string() });
    }
    if folded.contains("haftaya") || folded.contains("gelecek hafta") || folded.contains("onumuzdeki hafta") || folded.contains("sonraki hafta") {
        if let Some(wd) = find_weekday_offset(&folded) {
            let d = next_mon + TimeDelta::days(wd);
            return Some(DateScope { start: d, end: d, label: format!("{} ({})", d.format("%d.%m.%Y"), tr_weekday(d)) });
        }
        return Some(DateScope { start: next_mon, end: next_sun, label: format!("Gelecek hafta ({} – {})", next_mon.format("%d.%m.%Y"), next_sun.format("%d.%m.%Y")) });
    }
    if folded.contains("bu hafta") {
        if let Some(wd) = find_weekday_offset(&folded) {
            let d = this_mon + TimeDelta::days(wd);
            return Some(DateScope { start: d, end: d, label: format!("{} ({})", d.format("%d.%m.%Y"), tr_weekday(d)) });
        }
        return Some(DateScope { start: this_mon, end: this_sun, label: format!("Bu hafta ({} – {})", this_mon.format("%d.%m.%Y"), this_sun.format("%d.%m.%Y")) });
    }
    if folded.contains("gecen hafta") {
        let (pm, ps) = (this_mon - TimeDelta::days(7), this_mon - TimeDelta::days(1));
        return Some(DateScope { start: pm, end: ps, label: format!("Geçen hafta ({} – {})", pm.format("%d.%m.%Y"), ps.format("%d.%m.%Y")) });
    }
    if folded.contains("yarin") {
        let tmr = today + TimeDelta::days(1);
        return Some(DateScope { start: tmr, end: tmr, label: format!("Yarın ({})", tmr.format("%d.%m.%Y")) });
    }
    if folded.contains("bugun") {
        return Some(DateScope { start: today, end: today, label: format!("Bugün ({})", today.format("%d.%m.%Y")) });
    }
    if folded.contains("bu ay") {
        let start = NaiveDate::from_ymd_opt(today.year(), today.month(), 1)?;
        let next_m = if today.month() == 12 { NaiveDate::from_ymd_opt(today.year() + 1, 1, 1)? } else { NaiveDate::from_ymd_opt(today.year(), today.month() + 1, 1)? };
        let end = next_m - TimeDelta::days(1);
        return Some(DateScope { start, end, label: format!("Bu ay ({} – {})", start.format("%d.%m.%Y"), end.format("%d.%m.%Y")) });
    }
    None
}

fn parse_tr_day_month(folded: &str, today: NaiveDate) -> Option<NaiveDate> {
    let months = [("ocak", 1), ("subat", 2), ("mart", 3), ("nisan", 4), ("mayis", 5), ("haziran", 6), ("temmuz", 7), ("agustos", 8), ("eylul", 9), ("ekim", 10), ("kasim", 11), ("aralik", 12)];
    let tokens: Vec<&str> = folded.split(|c: char| !c.is_alphanumeric()).filter(|t| !t.is_empty()).collect();
    for win in tokens.windows(2) {
        if let Ok(day) = win[0].parse::<u32>() {
            if (1..=31).contains(&day) {
                for (m_name, m_num) in months {
                    if win[1].starts_with(m_name) {
                        let cand = NaiveDate::from_ymd_opt(today.year(), m_num, day)?;
                        return if cand < today - TimeDelta::days(180) { NaiveDate::from_ymd_opt(today.year() + 1, m_num, day) } else { Some(cand) };
                    }
                }
            }
        }
    }
    None
}

fn has_delete_keyword(folded: &str) -> bool {
    let words: Vec<&str> = folded.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    words.iter().any(|w| ["sil", "kaldir", "temizle", "iptal", "bosalt", "cikar"].iter().any(|k| *w == *k || w.starts_with(k)))
        || folded.contains("tam tersini") || folded.contains("geri al")
}

fn has_add_keyword(folded: &str) -> bool {
    let words: Vec<&str> = folded.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    words.iter().any(|w| ["ekle", "olustur", "planla", "kaydet", "isaretle"].iter().any(|k| *w == *k || w.starts_with(k)))
}

fn extract_filter_keywords(text: &str) -> Vec<String> {
    let stop: HashSet<&str> = [
        "sil", "silin", "siler", "misin", "kaldir", "temizle", "iptal", "et", "bosalt", "cikar",
        "etkinlik", "etkinligi", "etkinlikleri", "etkinlikler", "kayit", "kaydi", "kayitlari",
        "kayitlar", "not", "notu", "notlari", "plan", "plani", "planlari", "gorev", "gorevleri",
        "tum", "tumu", "tumunu", "hepsi", "hepsini", "butun", "tamamini", "haftaya", "gelecek",
        "onumuzdeki", "sonraki", "gecen", "hafta", "haftaki", "bugun", "bugunku", "yarin", "yarinki",
        "gun", "gunu", "gunku", "pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi", "pazar",
        "bu", "ay", "ayki", "olan", "olanlari", "hayir", "tam", "tersini", "yap", "lutfen", "yok",
        "yoklar", "buton", "oneri", "ve", "ile", "icin", "bir", "su", "ocak", "subat", "mart",
        "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik",
    ].into_iter().collect();
    tr_fold(text).split(|c: char| !c.is_alphanumeric()).filter(|w| w.len() >= 3 && !w.chars().all(|c| c.is_ascii_digit()) && !stop.contains(*w)).map(|w| w.to_string()).collect()
}

fn keyword_matches_haystack(kw: &str, hay: &str) -> bool {
    hay.contains(kw) || (kw.len() >= 6 && hay.contains(&kw.chars().take(5).collect::<String>()))
}

fn make_delete_action(real: &Item) -> Value {
    let d = format_tr_date(&real.date);
    let label = match (d.is_empty(), real.time.is_empty()) {
        (false, false) => format!("{} ({} {})", real.title, d, real.time),
        (false, true) => format!("{} ({})", real.title, d),
        _ => real.title.clone(),
    };
    json!({ "op": "delete", "itemId": real.id, "title": real.title, "label": label, "date": real.date, "time": real.time })
}

fn try_deterministic_delete(message: &str, history: &[Value], items: &[Item], today: NaiveDate) -> Option<(String, Vec<Value>)> {
    let folded_msg = tr_fold(message);
    if has_add_keyword(&folded_msg) && !has_delete_keyword(&folded_msg) { return None; }
    let recent_user_msgs: Vec<&str> = history.iter().rev().filter(|m| m["role"].as_str() == Some("user")).filter_map(|m| m["content"].as_str()).take(3).collect();
    let direct_delete = has_delete_keyword(&folded_msg);
    let inherited_delete = !direct_delete && folded_msg.split_whitespace().count() <= 6 && recent_user_msgs.iter().any(|prev| has_delete_keyword(&tr_fold(prev)));
    if !direct_delete && !inherited_delete { return None; }

    let scope = resolve_date_scope(message, today).or_else(|| recent_user_msgs.iter().find_map(|prev| resolve_date_scope(prev, today)));
    let msg_keywords = extract_filter_keywords(message);
    let wants_all = ["tum", "tumu", "hepsi", "hepsini", "butun", "tamamini"].iter().any(|k| folded_msg.split(|c: char| !c.is_alphanumeric()).any(|w| w == *k));
    let keywords: Vec<String> = if !msg_keywords.is_empty() { msg_keywords } else if wants_all { Vec::new() }
        else { recent_user_msgs.first().map(|p| extract_filter_keywords(p)).unwrap_or_default() };
    if scope.is_none() && keywords.is_empty() { return None; }

    let mut matched: Vec<&Item> = items.iter().filter(|it| {
        let date_ok = match &scope { Some(sc) => parse_flexible_date(&it.date).is_some_and(|d| d >= sc.start && d <= sc.end), None => true };
        if !date_ok { return false; }
        if keywords.is_empty() { return true; }
        let hay = tr_fold(&format!("{} {}", it.title, it.tags.join(" ")));
        keywords.iter().all(|kw| keyword_matches_haystack(kw, &hay)) || keywords.iter().any(|kw| kw.len() >= 4 && keyword_matches_haystack(kw, &hay))
    }).collect();
    matched.sort_by(|a, b| a.date.cmp(&b.date).then_with(|| a.time.cmp(&b.time)));

    if matched.is_empty() { return scope.map(|sc| (format!("{} için eşleşen kayıt bulunamadı.", sc.label), Vec::new())); }
    let total = matched.len();
    let actions: Vec<Value> = matched.into_iter().take(20).map(make_delete_action).collect();
    let prefix = scope.map(|s| format!("{} için ", s.label)).unwrap_or_default();
    let reply = if total > actions.len() {
        format!("{prefix}{total} kayıt buldum (ilk {} tanesi listelendi). Silmek istediklerini aşağıdan onaylayabilirsin.", actions.len())
    } else {
        format!("{prefix}{total} kayıt buldum. Silmek istediklerini aşağıdan onaylayabilirsin.")
    };
    Some((reply, actions))
}

fn collect_history_hint(history: &[Value]) -> String {
    history.iter().rev().take(4).filter_map(|m| m["content"].as_str()).collect::<Vec<_>>().join(" ")
}

fn parse_chat_response(raw: &str, items: &[Item], db: &Database, received: NaiveDateTime, profile: &mut UserAiProfile) -> (String, Vec<Value>) {
    if let Some(obj) = extract_json_object(raw) {
        if let Some(forgets) = obj["forget"].as_array() {
            for f in forgets.iter().filter_map(|v| v.as_str()) { let _ = forget_memories_matching(profile, f); }
        }
        if let Some(mems) = obj["memory"].as_array() {
            for m in mems.iter().take(4) {
                if let Some(txt) = m["text"].as_str() { let _ = upsert_memory(profile, m["kind"].as_str().unwrap_or("fact"), txt, "chat"); }
                else if let Some(txt) = m.as_str() { let _ = upsert_memory(profile, "fact", txt, "chat"); }
            }
        }
        let mut raw_acts = obj["actions"].as_array().cloned().unwrap_or_default();
        if raw_acts.is_empty() && obj.get("op").is_some() { raw_acts.push(obj.clone()); }
        let actions = sanitize_chat_actions(raw_acts, items, db, received);
        let reply = obj["reply"].as_str().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).unwrap_or_else(|| {
            if !actions.is_empty() { "Önerileri hazırladım. Uygulamak istediğin işlemi aşağıdan seç.".to_string() }
            else { "İsteğini işleyemedim. Hangi tarih veya kaydı kastettiğini belirtir misin?".to_string() }
        });
        return (reply, actions);
    }
    if let Some(recovered) = recover_reply_field(raw) { return (recovered, Vec::new()); }
    let trimmed = raw.trim();
    if trimmed.starts_with('{') || trimmed.contains("\"reply\"") || trimmed.contains("\"actions\"") {
        return ("Yanıt biçimlendirilirken sorun oluştu. İsteğini kısaca tekrar yazar mısın?".to_string(), Vec::new());
    }
    (trimmed.to_string(), Vec::new())
}

fn expand_reschedule_action(a: &Value, items: &[Item], by_id: &HashMap<&str, &Item>, received: NaiveDateTime) -> Vec<Value> {
    let explicit_id = a["itemId"].as_str().or_else(|| a["id"].as_str()).unwrap_or("").trim();
    let target = by_id.get(explicit_id).copied().or_else(|| {
        let want = tr_fold(a["title"].as_str().or_else(|| a["label"].as_str()).unwrap_or(""));
        if want.len() < 3 { return None; }
        items.iter().find(|it| tr_fold(&it.title).contains(&want))
    });
    let Some(real) = target else { return Vec::new(); };
    let mut add_act = json!({
        "op": "add", "title": a["newTitle"].as_str().filter(|s| !s.trim().is_empty()).unwrap_or(&real.title),
        "label": real.title, "shortLabel": real.short_label, "content": "", "type": "event",
        "date": a["date"].as_str().or_else(|| a["newDate"].as_str()).unwrap_or(&real.date),
        "time": a["time"].as_str().or_else(|| a["newTime"].as_str()).unwrap_or(&real.time),
        "priority": real.priority, "tags": real.tags
    });
    normalize_action_dates(&mut add_act);
    if !eligible_proposal(&add_act, received) { return Vec::new(); }
    vec![make_delete_action(real), add_act]
}

fn sanitize_chat_actions(raw_acts: Vec<Value>, items: &[Item], db: &Database, received: NaiveDateTime) -> Vec<Value> {
    let by_id: HashMap<&str, &Item> = items.iter().map(|i| (i.id.as_str(), i)).collect();
    let mut seen: HashSet<String> = HashSet::new();
    let mut out = Vec::new();

    for mut a in raw_acts {
        let op = a["op"].as_str().unwrap_or("").trim().to_lowercase();
        if matches!(op.as_str(), "reschedule" | "move" | "tasi" | "update") {
            for exp in expand_reschedule_action(&a, items, &by_id, received) {
                if seen.insert(format!("{}:{}:{}", exp["op"], exp["itemId"], exp["date"])) { out.push(exp); }
            }
        } else if matches!(op.as_str(), "deleterange" | "delete_range" | "deleteweek" | "delete_week" | "deleteall" | "clearrange") {
            let start_d = a["startDate"].as_str().or_else(|| a["date"].as_str()).and_then(parse_flexible_date);
            let end_d = a["endDate"].as_str().and_then(parse_flexible_date).or_else(|| start_d.map(|s| week_mon_sun(s).1));
            if let (Some(sd), Some(ed)) = (start_d, end_d) {
                let want = tr_fold(a["title"].as_str().or_else(|| a["query"].as_str()).or_else(|| a["filter"].as_str()).unwrap_or(""));
                for it in items {
                    if parse_flexible_date(&it.date).is_some_and(|d| d >= sd && d <= ed)
                        && (want.len() < 3 || tr_fold(&it.title).contains(&want))
                        && seen.insert(format!("del:{}", it.id)) { out.push(make_delete_action(it)); }
                }
            }
        } else if matches!(op.as_str(), "delete" | "remove" | "cancel" | "sil") {
            let explicit_id = a["itemId"].as_str().or_else(|| a["id"].as_str()).unwrap_or("").trim();
            if !explicit_id.is_empty() && db.item_exists(explicit_id) {
                if let Some(real) = by_id.get(explicit_id).copied() {
                    if seen.insert(format!("del:{}", real.id)) { out.push(make_delete_action(real)); }
                }
                continue;
            }
            let want_title = tr_fold(a["title"].as_str().or_else(|| a["label"].as_str()).unwrap_or(""));
            let want_date = a["date"].as_str().and_then(parse_flexible_date);
            if want_title.len() < 3 && want_date.is_none() { continue; }
            for it in items {
                let title_ok = want_title.len() < 3 || { let t = tr_fold(&it.title); t == want_title || t.contains(&want_title) || want_title.contains(&t) };
                let date_ok = want_date.map(|wd| parse_flexible_date(&it.date) == Some(wd)).unwrap_or(true);
                if title_ok && date_ok && seen.insert(format!("del:{}", it.id)) { out.push(make_delete_action(it)); }
            }
        } else if op == "addweek" || op == "add_week" {
            normalize_action_dates(&mut a);
            a["op"] = json!("addWeek");
            if let Some(start) = week_start(&a) {
                let title = a["title"].as_str().or_else(|| a["label"].as_str()).unwrap_or("Hafta Planı").trim();
                if !title.is_empty() && seen.insert(format!("week:{}|{}", tr_fold(title), start)) { out.push(a); }
            }
        } else if op == "add" || (op.is_empty() && a["title"].as_str().is_some()) {
            normalize_action_dates(&mut a);
            a["op"] = json!("add");
            let title = a["title"].as_str().unwrap_or("").trim();
            if !title.is_empty() && eligible_proposal(&a, received) {
                if seen.insert(format!("add:{}|{}|{}", tr_fold(title), a["date"].as_str().unwrap_or(""), a["time"].as_str().unwrap_or(""))) { out.push(a); }
            }
        }
    }
    out
}

fn normalize_action_dates(a: &mut Value) {
    for key in ["date", "endDate", "startDate"] {
        if let Some(d) = a[key].as_str().and_then(parse_flexible_date) { a[key] = json!(d.format("%Y-%m-%d").to_string()); }
    }
    if let Some(raw_t) = a["time"].as_str().map(|s| s.trim().to_string()) {
        let lower = tr_fold(&raw_t);
        if lower.is_empty() || matches!(lower.as_str(), "null" | "yok" | "bos" | "tum gun" | "tum-gun") { a["time"] = json!(""); }
        else if let Ok(t) = NaiveTime::parse_from_str(&raw_t.replace('.', ":"), "%H:%M") { a["time"] = json!(t.format("%H:%M").to_string()); }
    } else if a["time"].is_null() { a["time"] = json!(""); }
}

fn parse_flexible_date(raw: &str) -> Option<NaiveDate> {
    let s = raw.trim();
    if s.len() < 8 { return None; }
    NaiveDate::parse_from_str(s, "%Y-%m-%d").or_else(|_| NaiveDate::parse_from_str(s, "%d.%m.%Y")).or_else(|_| NaiveDate::parse_from_str(s, "%d/%m/%Y")).ok()
}

fn format_tr_date(ymd: &str) -> String { parse_flexible_date(ymd).map(|d| d.format("%d.%m.%Y").to_string()).unwrap_or_default() }

fn planning_clock() -> String {
    format!(
        "Yerel tarih ve saat {}. Yeni etkinlik önerileri yalnızca gelecekte olsun. \
         Yanıt metnindeki tarihleri GG.AA.YYYY biçiminde, JSON date ve endDate alanlarını YYYY-MM-DD biçiminde yaz.",
        Local::now().format("%d.%m.%Y %H:%M")
    )
}

fn tr_weekday(date: NaiveDate) -> &'static str {
    match date.weekday() {
        chrono::Weekday::Mon => "Pazartesi", chrono::Weekday::Tue => "Salı",
        chrono::Weekday::Wed => "Çarşamba",  chrono::Weekday::Thu => "Perşembe",
        chrono::Weekday::Fri => "Cuma",      chrono::Weekday::Sat => "Cumartesi",
        chrono::Weekday::Sun => "Pazar",
    }
}

fn eligible_proposal(action: &Value, now: NaiveDateTime) -> bool {
    if action["op"] == "delete" || action["mode"] == "open" || action["op"] == "addWeek" { return true; }
    let date = match action["date"].as_str().unwrap_or("").trim() {
        "" => now.date(),
        raw => match NaiveDate::parse_from_str(raw, "%Y-%m-%d") { Ok(d) => d, Err(_) => return false },
    };
    let time = action["time"].as_str().unwrap_or("").trim();
    if time.is_empty() { return date >= now.date(); }
    NaiveTime::parse_from_str(&time.replace('.', ":"), "%H:%M").is_ok_and(|t| date.and_time(t) > now)
}

fn filter_proposals(data: &mut Value, key: &str, now: NaiveDateTime) {
    if let Some(actions) = data.get_mut(key).and_then(Value::as_array_mut) { actions.retain(|a| eligible_proposal(a, now)); }
}

fn tone_directive(settings: &UserSettings) -> String {
    let base = match settings.ai_tone.as_str() {
        "concise" => "Çok kısa ve doğrudan yaz.", "motivating" => "Pozitif ve destekleyici bir dil kullan.",
        "formal" => "Resmi ve saygılı bir dil kullan.", _ => "Doğal, sakin ve dengeli bir Türkçe kullan.",
    };
    if settings.ai_personal_instructions.trim().is_empty() { base.to_string() }
    else { format!("{base} Kullanıcı talimatı: {}", settings.ai_personal_instructions.trim()) }
}

fn build_context_summary(today: NaiveDate, items: &[Item], settings: &UserSettings, query: &str) -> String {
    let today_str = today.format("%Y-%m-%d").to_string();
    let mut lines = vec![format!("Kullanıcı: {} | Rol: {} | Bugün: {today_str} ({})", settings.name, settings.role, tr_weekday(today))];
    let scope = resolve_date_scope(query, today);
    let q_words: Vec<String> = tr_fold(query).split(|c: char| !c.is_alphanumeric()).filter(|w| w.len() >= 2).map(|w| w.to_string()).collect();
    let mut ranked: Vec<(i32, &Item)> = items.iter().map(|it| {
        let mut score = if !it.completed { 20 } else { 0 };
        if !it.date.is_empty() && it.date.as_str() >= today_str.as_str() { score += 15; }
        if let Some(sc) = &scope { if parse_flexible_date(&it.date).is_some_and(|d| d >= sc.start && d <= sc.end) { score += 150; } }
        if !q_words.is_empty() {
            let hay = tr_fold(&format!("{} {} {} {}", it.title, it.date, format_tr_date(&it.date), it.tags.join(" ")));
            for w in &q_words { if hay.contains(w.as_str()) { score += 60; } }
        }
        (score, it)
    }).collect();
    ranked.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.date.cmp(&b.1.date)));

    if ranked.is_empty() {
        lines.push("Kayıtlı etkinlik veya not yok.".to_string());
    } else {
        lines.push("Kayıtlar (itemId | tarih saat | durum | başlık | önem):".to_string());
        for (_, it) in ranked.into_iter().take(60) {
            lines.push(format!(
                "- {} | {} {} | {} | {} | önem:{}",
                it.id, if it.date.is_empty() { "tarihsiz" } else { &it.date },
                if it.time.is_empty() { "tüm-gün" } else { &it.time },
                if it.completed { "bitti" } else { "aktif" }, it.title, it.priority
            ));
        }
    }
    lines.join("\n")
}

fn build_local_daily(today: &str, items: &[Item], settings: &UserSettings, profile: &UserAiProfile) -> Value {
    let active_today = items.iter().any(|i| !i.completed && i.date == today);
    let sched = analyze_day_schedule(today, items, settings);
    let has_conflict = sched["conflicts"].as_array().map(|a| !a.is_empty()).unwrap_or(false);
    let tomorrow = (Local::now().date_naive() + TimeDelta::days(1)).format("%Y-%m-%d").to_string();
    let best_time = profile.habits.peak_hours.first().map(|s| s.as_str()).unwrap_or("14:00");
    let (headline, suggestion) = if has_conflict {
        ("Saat Çakışması Tespit Edildi", "Bugün üst üste binen etkinliklerin var. Takvim → Günlük Akış görünümünden tek tıkla çakışmaları çözebilirsin.")
    } else if active_today {
        ("Günün Planı Hazır", "Bugünkü öncelikli görevine odaklanıp aralarda kısa molalar vererek sakin bir tempo yakalayabilirsin.")
    } else {
        ("Sakin Bir Gün", "Bugün için bekleyen kayıt görünmüyor; dinlenebilir veya en verimli saatine kısa bir odak bloğu ekleyebilirsin.")
    };
    json!({
        "headline": headline, "suggestion": suggestion,
        "quickActions": [{ "label": "45 Dk Odaklanma Bloğu", "title": "Odaklanma Bloğu", "shortLabel": "Odak", "date": tomorrow, "time": best_time, "priority": 2, "tags": ["plan"] }]
    })
}

fn build_local_ambient(today: &str, items: &[Item], settings: &UserSettings, unscheduled: usize) -> Value {
    let sched = analyze_day_schedule(today, items, settings);
    json!({
        "home": sched["dayInsight"].as_str().unwrap_or("Günün sakin görünüyor."),
        "calendar": "Aylık görünüm ile 24 saatlik Günlük Akış arasında geçerek çakışmaları kolayca yönetebilirsin.",
        "calendarDay": sched["dayInsight"].as_str().unwrap_or("Bugün sakin görünüyor."),
        "notes": if unscheduled > 0 { format!("Tarihsiz duran {unscheduled} notun var; önemlilerine tarih ekleyip takvimine bağlayabilirsin.") }
                 else { "Notların düzenli duruyor; metin içine tarih yazarsan takvimine otomatik işlenir.".to_string() },
        "holidays": "Resmi tatil dönemlerini sınav ve çalışma düzenini bölmeden dinlenme bloklarına dönüştürebilirsin."
    })
}

fn visible_answer(choice: &Value) -> String {
    let text = match &choice["message"]["content"] {
        Value::String(text) => text.clone(),
        Value::Array(parts) => parts.iter().filter(|p| p["type"] == "text" || p["type"] == "output_text").filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    };
    strip_think_tags(&text)
}

fn strip_think_tags(s: &str) -> String {
    let mut out = s.to_string();
    while let Some(start) = out.find("<think>") {
        if let Some(end) = out[start..].find("</think>") { out.replace_range(start..start + end + 8, ""); }
        else { out.truncate(start); break; }
    }
    out.trim().to_string()
}

fn extract_json_object(raw: &str) -> Option<Value> {
    let cleaned = raw.trim().trim_start_matches("```json").trim_start_matches("```").trim_end_matches("```").trim();
    if let Ok(v) = serde_json::from_str::<Value>(cleaned) { if v.is_object() { return Some(v); } }
    let bytes = cleaned.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'{' {
            let (mut depth, mut in_str, mut esc, mut j) = (0i32, false, false, i);
            while j < bytes.len() {
                let b = bytes[j];
                if in_str {
                    if esc { esc = false; } else if b == b'\\' { esc = true; } else if b == b'"' { in_str = false; }
                } else {
                    match b {
                        b'"' => in_str = true,
                        b'{' => depth += 1,
                        b'}' => {
                            depth -= 1;
                            if depth == 0 {
                                if let Some(val) = cleaned.get(i..=j).and_then(|s| serde_json::from_str::<Value>(s).ok()) {
                                    if val.is_object() { return Some(val); }
                                }
                                break;
                            }
                        }
                        _ => {}
                    }
                }
                j += 1;
            }
        }
        i += 1;
    }
    None
}

fn recover_reply_field(raw: &str) -> Option<String> {
    let pos = raw.find("\"reply\"")?;
    let rest = &raw[pos + 7..];
    let after = rest[rest.find(':')? + 1..].trim_start();
    if !after.starts_with('"') { return None; }
    let (mut out, mut esc) = (String::new(), false);
    for ch in after[1..].chars() {
        if esc { out.push(match ch { 'n' => '\n', 't' => '\t', '"' => '"', '\\' => '\\', o => o }); esc = false; }
        else if ch == '\\' { esc = true; }
        else if ch == '"' { let t = out.trim().to_string(); return if t.is_empty() { None } else { Some(t) }; }
        else { out.push(ch); }
    }
    None
}

#[cfg(test)]
mod nvidia_tests {
    use super::*;

    #[test]
    fn proposals_cannot_report_calendar_writes() {
        assert!("Tüm kayıtları sildim.".to_string() != proposal_reply("Tüm kayıtları sildim.".into(), &[]));
        assert!(proposal_reply("Ekledim.".into(), &[json!({"op":"add"})]).contains("Önerileri"));
        assert_eq!(proposal_reply("Bugün toplantın var.".into(), &[]), "Bugün toplantın var.");
    }

    #[test]
    fn empty_actions_never_claim_buttons_exist() {
        let guarded = guard_chat_reply("Önerileri hazırladım. Uygulamak istediğin işlemi aşağıdan seç.".into(), &[]);
        assert!(!guarded.contains("Önerileri hazırladım") && !guarded.contains("aşağıdan seç"));
    }

    #[test]
    fn no_past_slots_in_chat_or_cached_daily_actions() {
        let now = NaiveDate::from_ymd_opt(2026, 12, 21).unwrap().and_hms_opt(15, 8, 0).unwrap();
        let mut daily = json!({"quickActions":[]});
        for time in ["09:00", "11:00", "14:00", "14.30", "15:08", "15:09"] {
            let action = json!({"op":"add", "date":"2026-12-21", "time":time});
            assert_eq!(eligible_proposal(&action, now), time == "15:09");
            daily["quickActions"].as_array_mut().unwrap().push(action);
        }
        filter_proposals(&mut daily, "quickActions", now);
        assert_eq!(daily["quickActions"].as_array().unwrap().len(), 1);
        assert!(!eligible_proposal(&json!({"time":"09:00"}), now));
        assert!(eligible_proposal(&json!({"date":"2026-12-22","time":"09:00"}), now));
        assert!(eligible_proposal(&json!({"date":"2026-12-21","time":""}), now));
        assert!(eligible_proposal(&json!({"op":"delete","date":"2026-12-21","time":"09:00"}), now));
    }

    #[test]
    fn only_display_final_text() {
        for content in [Value::Null, json!(" "), json!("<think>partial"), json!("<think>done</think>")] {
            assert!(visible_answer(&json!({"message":{"content":content,"reasoning_content":"private"}})).is_empty());
        }
        assert_eq!(visible_answer(&json!({"message":{"content":"<think>hidden</think> OK"}})), "OK");
        assert_eq!(visible_answer(&json!({"message":{"content":[{"type":"reasoning","text":"hidden"},{"type":"text","text":"OK"}]}})), "OK");
    }

    #[test]
    fn extracts_first_json_from_repeated_output() {
        let broken = concat!(
            r#"{"reply":"Final Haftası kaydını kaldırmak için aşağıdan onaylayabilirsin.","actions":[{"op":"delete","itemId":"item_1","label":"Final Haftası"}]}"#,
            "\n", r#"{"reply":"Tekrar eden kopya","actions":[{"op":"delete","itemId":"item_1"}]}"#,
            "\n", r#"{"reply":"Kesilmiş kopya"#
        );
        let obj = extract_json_object(broken).expect("should extract first valid JSON object");
        assert_eq!(obj["actions"].as_array().unwrap().len(), 1);
        assert_eq!(obj["actions"][0]["itemId"], "item_1");
    }

    #[test]
    fn resolves_next_week_and_turkish_month_scopes() {
        let tue = NaiveDate::from_ymd_opt(2026, 12, 22).unwrap();
        let next_w = resolve_date_scope("haftaya tüm etkinlikleri sil", tue).unwrap();
        assert_eq!(next_w.start, NaiveDate::from_ymd_opt(2026, 12, 28).unwrap());
        assert_eq!(next_w.end, NaiveDate::from_ymd_opt(2027, 1, 3).unwrap());
        let next_tue = resolve_date_scope("haftaya salı toplantıyı sil", tue).unwrap();
        assert_eq!(next_tue.start, NaiveDate::from_ymd_opt(2026, 12, 29).unwrap());
        let dec28 = resolve_date_scope("28 aralık final haftası", tue).unwrap();
        assert_eq!(dec28.start, NaiveDate::from_ymd_opt(2026, 12, 28).unwrap());
    }

    #[test]
    fn normalizes_turkish_date_and_all_day_time() {
        let mut act = json!({"op": "add", "title": "Final", "date": "28.12.2026", "time": "tüm gün"});
        normalize_action_dates(&mut act);
        assert_eq!(act["date"], "2026-12-28");
        assert_eq!(act["time"], "");
    }

    #[test]
    fn profile_memory_learns_deduplicates_and_forgets() {
        let mut prof = UserAiProfile::default();
        assert!(extract_explicit_memories("Unutma: sabah 9'dan önce toplantı istemiyorum", &mut prof));
        assert_eq!(prof.memories.len(), 1);
        assert!(upsert_memory(&mut prof, "preference", "Sabah 9'dan önce toplantı istemiyor", "chat"));
        assert_eq!(prof.memories.len(), 1);
        assert_eq!(prof.memories[0].hits, 2);
        assert_eq!(forget_memories_matching(&mut prof, "toplantı"), 1);
        assert!(prof.memories.is_empty());
    }

    #[test]
    fn vault_markdown_preserves_manual_notes() {
        let sample = format!("# Aurora AI\n\n## Kişisel Hafıza\n- Test\n\n{MANUAL_NOTES_HEADER}\n> Bu bölüm senin...\n\nCuma akşamları boş kalsın.\n");
        assert_eq!(extract_manual_notes_from_md(&sample), "Cuma akşamları boş kalsın.");
    }
}

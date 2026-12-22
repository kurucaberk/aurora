use crate::db::{local_enrich_item, week_start, Database};
use crate::models::{tr_fold, utc_now_iso, Item, UserSettings, DEFAULT_MODEL, MAX_VISION_IMAGES};
use crate::paths::atomic_write_text as safe_atomic_write;
use crate::schedule::{analyze_day_schedule, week_bounds};
use crate::secrets::{key_hash, SecretStore};
use chrono::{Datelike, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeDelta, Timelike};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const NVIDIA_CHAT_ENDPOINT: &str = "https://integrate.api.nvidia.com/v1/chat/completions";
const NVIDIA_EMBED_ENDPOINT: &str = "https://integrate.api.nvidia.com/v1/embeddings";
const PROFILE_CACHE_KEY: &str = "aurora_user_profile_v2";
const VECTOR_CACHE_KEY: &str = "aurora_rag_vectors_v1";
const MANUAL_NOTES_HEADER: &str = "## Kendi Notlarım";
const MAX_MEMORIES: usize = 40;
const MAX_VECTORS: usize = 140;
const MODEL_COOLDOWN_SECS: u64 = 900;

// Task-based NVIDIA NIM model routing (all work with the same free NIM API key;
// every route falls back automatically to DEFAULT_MODEL on HTTP 400/403/404/410/422/503).
const FAST_MODELS: &[&str] = &["meta/llama-3.3-70b-instruct", DEFAULT_MODEL];
const CHAT_MODELS: &[&str] = &["meta/llama-3.3-70b-instruct", "qwen/qwen2.5-72b-instruct", DEFAULT_MODEL];
const VISION_MODELS: &[&str] = &[DEFAULT_MODEL];
const EMBED_MODELS: &[&str] = &["baai/bge-m3", "nvidia/nv-embedqa-e5-v5"];

#[derive(Clone, Copy, PartialEq, Eq)]
enum ModelRole {
    Fast,
    Chat,
    Vision,
}

impl ModelRole {
    fn candidates(self) -> &'static [&'static str] {
        match self {
            ModelRole::Fast => FAST_MODELS,
            ModelRole::Chat => CHAT_MODELS,
            ModelRole::Vision => VISION_MODELS,
        }
    }
}

#[derive(Clone, Copy)]
struct CallOpts {
    role: ModelRole,
    max_tokens: u32,
    temperature: f32,
    timeout_secs: u64,
    json_mode: bool,
    frequency_penalty: f32,
}

// ==========================================================================
// 1. Local AuroraKasa User Profile & Weekly Coaching Distillation
// ==========================================================================

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct MemoryEntry {
    kind: String,   // "preference" | "routine" | "goal" | "fact"
    text: String,
    source: String, // "explicit" | "chat" | "tool"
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
    coaching_brief: String,
    #[serde(default)]
    last_distilled_date: String,
    #[serde(default)]
    manual_notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct VectorRecord {
    hash: String,
    kind: String, // "item" | "memory"
    ref_id: String,
    text: String,
    vec: Vec<f32>,
    #[serde(default)]
    updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct VectorStore {
    model: String,
    entries: HashMap<String, VectorRecord>,
}

fn write_vault_text(path: &Path, text: &str) {
    let _ = safe_atomic_write(path, text);
}

fn sanitize_yaml_scalar(s: &str) -> String {
    s.replace(['\r', '\n'], " ")
        .replace('\\', "/")
        .replace('"', "'")
        .trim()
        .to_string()
}

/// Reads everything after `## Kendi Notlarım` to EOF so Obsidian `##` / `###` subheadings are preserved.
fn extract_manual_notes_from_md(md: &str) -> String {
    let Some(pos) = md.find(MANUAL_NOTES_HEADER) else { return String::new(); };
    let body = &md[pos + MANUAL_NOTES_HEADER.len()..];
    body.lines()
        .map(|l| l.trim_end())
        .filter(|l| {
            let t = l.trim();
            !t.starts_with("<!--") && !t.ends_with("-->") && !t.starts_with("> Bu bölüm")
        })
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .chars()
        .take(2400)
        .collect()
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
         tamamlanma_orani: {}\netkilesim_sayisi: {}\nson_damitma: \"{}\"\nguncellendi: \"{}\"\n---\n\n\
         # Aurora AI — Kişisel Profilim\n\n\
         Bu dosya tamamen **yerel** olarak `AuroraKasa` içinde tutulur; alışkanlıklarına ve sohbetlerine göre zamanla kişiselleşir.\n\n\
         ## Öğrenilen Alışkanlıklar (Otomatik)\n\
- **Zaman ritmi:** {chrono_lbl}\n- **En verimli saatler:** {}\n\
- **En yoğun günler:** {}\n- **En sakin günler:** {}\n\
- **Öne çıkan konular:** {}\n- **Tamamlanma oranı:** %{} (aktif: {}, geciken: {})\n\
- **İletişim temposu:** {style_lbl}\n",
        sanitize_yaml_scalar(user_name), sanitize_yaml_scalar(&settings.role), profile.habits.chronotype,
        profile.habits.completion_rate, profile.interactions, profile.last_distilled_date, profile.updated_at,
        join_or(&profile.habits.peak_hours, "Henüz yeterli veri yok"),
        join_or(&profile.habits.busiest_days, "—"), join_or(&profile.habits.calmest_days, "—"),
        join_or(&profile.habits.top_topics, "—"),
        profile.habits.completion_rate, profile.habits.active_count, profile.habits.overdue_count,
    );

    if !profile.coaching_brief.trim().is_empty() {
        out.push_str(&format!("\n## Haftalık AI Değerlendirmesi\n{}\n", profile.coaching_brief.trim()));
    }

    out.push_str("\n## Kişisel Hafıza\n");
    if profile.memories.is_empty() {
        out.push_str("- Henüz kaydedilmiş kişisel tercih veya rutin yok. Sohbette bahsettikçe buraya otomatik eklenir.\n");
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
    let from_db = db.get_ai_cache(PROFILE_CACHE_KEY)
        .or_else(|| db.get_ai_cache("aurora_user_profile_v1"))
        .and_then(|v| serde_json::from_value::<UserAiProfile>(v).ok());
    let vdir = db.vault_dir();
    let from_file = fs::read_to_string(vdir.join(".aurora").join("ai_profile.json")).ok()
        .and_then(|s| serde_json::from_str::<UserAiProfile>(&s).ok());

    let mut profile = match (from_db, from_file) {
        (Some(d), Some(f)) => if f.updated_at > d.updated_at { f } else { d },
        (Some(d), None) => d,
        (None, Some(f)) => f,
        (None, None) => UserAiProfile { version: 2, style_hint: "dengeli".to_string(), ..Default::default() },
    };
    profile.version = 2;
    if let Ok(md) = fs::read_to_string(vdir.join("AI-Profilim.md")) {
        profile.manual_notes = extract_manual_notes_from_md(&md);
    }
    profile
}

fn save_profile(db: &Database, profile: &mut UserAiProfile, settings: &UserSettings) {
    profile.version = 2;
    profile.updated_at = utc_now_iso();
    if let Ok(val) = serde_json::to_value(&*profile) { db.set_ai_cache(PROFILE_CACHE_KEY, &val); }
    let vdir = db.vault_dir();
    if let Ok(json_str) = serde_json::to_string_pretty(&*profile) {
        write_vault_text(&vdir.join(".aurora").join("ai_profile.json"), &json_str);
    }
    write_vault_text(&vdir.join("AI-Profilim.md"), &render_profile_markdown(profile, settings));
}

fn load_vector_store_from_dir(vdir: &Path, db: Option<&Database>) -> VectorStore {
    if let Ok(raw) = fs::read_to_string(vdir.join(".aurora").join("ai_vectors.json")) {
        if let Ok(store) = serde_json::from_str::<VectorStore>(&raw) { return store; }
    }
    db.and_then(|d| d.get_ai_cache(VECTOR_CACHE_KEY))
        .and_then(|v| serde_json::from_value::<VectorStore>(v).ok())
        .unwrap_or_default()
}

fn save_vector_store_to_dir(vdir: &Path, db: Option<&Database>, store: &VectorStore) {
    if let Some(d) = db {
        if let Ok(val) = serde_json::to_value(store) { d.set_ai_cache(VECTOR_CACHE_KEY, &val); }
    }
    if let Ok(s) = serde_json::to_string(store) {
        write_vault_text(&vdir.join(".aurora").join("ai_vectors.json"), &s);
    }
}

/// Keeps all memory vectors first, then most recently updated item vectors up to `MAX_VECTORS`.
fn prune_vector_store(store: &mut VectorStore) {
    if store.entries.len() <= MAX_VECTORS { return; }
    let mut ordered: Vec<(String, u8, String)> = store.entries.iter()
        .map(|(k, rec)| (k.clone(), if rec.kind == "memory" { 0u8 } else { 1u8 }, rec.updated_at.clone()))
        .collect();
    ordered.sort_by(|a, b| a.1.cmp(&b.1).then_with(|| b.2.cmp(&a.2)));
    let keep: HashSet<String> = ordered.into_iter().take(MAX_VECTORS).map(|(k, _, _)| k).collect();
    store.entries.retain(|k, _| keep.contains(k));
}

fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.is_empty() || a.len() != b.len() { return 0.0; }
    let (mut dot, mut na, mut nb) = (0.0f32, 0.0f32, 0.0f32);
    for (x, y) in a.iter().zip(b.iter()) {
        dot += x * y;
        na += x * x;
        nb += y * y;
    }
    let denom = na.sqrt() * nb.sqrt();
    if denom <= 1e-8 { 0.0 } else { dot / denom }
}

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

    let (morn, mid, eve) = (hour_counts[6..=11].iter().sum::<u32>(), hour_counts[12..=16].iter().sum::<u32>(), hour_counts[17..=21].iter().sum::<u32>());
    let night = hour_counts[22..=23].iter().sum::<u32>() + hour_counts[0..=5].iter().sum::<u32>();
    let chronotype = if morn + mid + eve + night < 3 { "dengeli" } else {
        [("sabahci", morn), ("oglen", mid), ("aksamci", eve), ("gececi", night)]
            .iter().max_by_key(|(_, c)| *c).map(|(k, _)| *k).unwrap_or("dengeli")
    }.to_string();

    let mut rh: Vec<(usize, u32)> = hour_counts.iter().enumerate().filter(|(_, &c)| c > 0).map(|(h, &c)| (h, c)).collect();
    rh.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let peak_hours = rh.into_iter().take(3).map(|(h, _)| format!("{h:02}:00")).collect();

    let wds = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
    let (busiest_days, calmest_days) = if weekday_counts.iter().sum::<u32>() >= 4 {
        let mut by_load: Vec<(usize, u32)> = weekday_counts.iter().copied().enumerate().collect();
        by_load.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
        let busy = by_load.iter().take(2).filter(|(_, c)| *c > 0).map(|(i, _)| wds[*i].to_string()).collect();
        by_load.sort_by(|a, b| a.1.cmp(&b.1).then_with(|| a.0.cmp(&b.0)));
        let calm = by_load.iter().take(2).map(|(i, _)| wds[*i].to_string()).collect();
        (busy, calm)
    } else { (Vec::new(), Vec::new()) };

    let mut rt: Vec<(String, u32)> = topic_counts.into_iter().filter(|(_, c)| *c >= 2).collect();
    rt.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let top_topics = rt.into_iter().take(6).map(|(t, _)| t).collect();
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

struct MemoryUpsertOutcome {
    saved: bool,
    replaced: Option<String>,
    related: Vec<String>,
}

fn upsert_memory_detailed(profile: &mut UserAiProfile, kind: &str, raw_text: &str, source: &str) -> MemoryUpsertOutcome {
    let text: String = raw_text.trim().trim_matches(|c: char| matches!(c, '"' | '\'' | '-' | '•' | '*'))
        .trim().chars().take(160).collect();
    if text.len() < 4 {
        return MemoryUpsertOutcome { saved: false, replaced: None, related: Vec::new() };
    }
    let norm_kind = match kind.trim().to_lowercase().as_str() {
        "preference" | "tercih" => "preference",
        "routine" | "rutin" => "routine",
        "goal" | "hedef" => "goal",
        _ => "fact",
    };
    let now = utc_now_iso();
    let folded_new = tr_fold(&text);

    // Collect moderately related memories so the model can spot contradictions (e.g., old time preference)
    let related: Vec<String> = profile.memories.iter()
        .filter(|m| {
            let ratio = token_overlap_ratio(&m.text, &text);
            ratio >= 0.35 && ratio < 0.72 && tr_fold(&m.text) != folded_new
        })
        .map(|m| m.text.clone())
        .take(3)
        .collect();

    if let Some(ex) = profile.memories.iter_mut().find(|m| tr_fold(&m.text) == folded_new || token_overlap_ratio(&m.text, &text) >= 0.72) {
        let prev = if tr_fold(&ex.text) != folded_new { Some(ex.text.clone()) } else { None };
        ex.hits = ex.hits.saturating_add(1);
        ex.last_seen = now;
        if text.len() >= ex.text.len() || source == "tool" || source == "explicit" {
            ex.text = text;
        }
        return MemoryUpsertOutcome { saved: true, replaced: prev, related };
    }

    profile.memories.push(MemoryEntry {
        kind: norm_kind.to_string(), text, source: source.to_string(),
        hits: 1, first_seen: now.clone(), last_seen: now,
    });
    if profile.memories.len() > MAX_MEMORIES {
        profile.memories.sort_by(|a, b| b.hits.cmp(&a.hits).then_with(|| b.last_seen.cmp(&a.last_seen)));
        profile.memories.truncate(MAX_MEMORIES);
    }
    MemoryUpsertOutcome { saved: true, replaced: None, related }
}

fn upsert_memory(profile: &mut UserAiProfile, kind: &str, raw_text: &str, source: &str) -> bool {
    upsert_memory_detailed(profile, kind, raw_text, source).saved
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

fn is_question_sentence(trimmed: &str, folded: &str) -> bool {
    if trimmed.ends_with('?') { return true; }
    let words: Vec<&str> = folded.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    words.iter().any(|w| matches!(*w, "mi" | "mu" | "misin" | "musun" | "miyim" | "muyum" | "kac" | "nasil" | "neden" | "niye" | "hangi"))
        || folded.contains("ne zaman")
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
    if is_question_sentence(trimmed, &folded) || has_delete_keyword(&folded) { return false; }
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

fn needs_weekly_distillation(profile: &UserAiProfile, today: NaiveDate) -> bool {
    if profile.habits.total_tracked < 4 && profile.interactions < 3 { return false; }
    match parse_flexible_date(&profile.last_distilled_date) {
        Some(prev) => (today - prev).num_days() >= 7,
        None => true,
    }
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
    if !profile.coaching_brief.trim().is_empty() {
        lines.push(format!("- Haftalık koçluk özeti:\n{}", profile.coaching_brief.trim()));
    }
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
        profile.coaching_brief.clear();
        profile.last_distilled_date.clear();
        return Some(("Öğrenilen kişisel hafızanı ve haftalık özetini sıfırladım; AuroraKasa/AI-Profilim.md güncellendi. ('Kendi Notlarım' bölümün korundu.)".to_string(), true));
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
        let brief = if profile.coaching_brief.trim().is_empty() { String::new() }
            else { format!("\n• Haftalık değerlendirme:\n{}\n", profile.coaching_brief.trim()) };
        let name = if settings.name.trim().is_empty() { "Kullanıcı" } else { settings.name.trim() };
        return Some((format!(
            "{name} için yerel AuroraKasa profilin:\n• Zaman ritmi: {} (verimli saatler: {peak})\n\
- Tamamlanma oranı: %{} | Odak alanları: {topics}{brief}\n• Kayıtlı hafıza ({} madde):\n{mem_lines}\n\n\
             Not: AuroraKasa/AI-Profilim.md dosyasından elle düzenleme yapabilir veya 'haftalık analiz yap' diyerek koçluk özetini yenileyebilirsin.",
            h.chronotype, h.completion_rate, profile.memories.len()
        ), false));
    }
    None
}

// ==========================================================================
// 2. Write-Authority & Empty-Action Guards
// ==========================================================================

/// Model output has no calendar write authority; only user-approved buttons write to DB.
/// Preserves legitimate read-only status summaries ("3 görevin tamamlandı") and memory saves ("hafızana kaydettim").
fn proposal_reply(reply: String, actions: &[Value]) -> String {
    let folded = tr_fold(&reply);
    let is_memory_context = ["hafiza", "profil", "not ettim", "aklimda"].iter().any(|k| folded.contains(*k));
    let claims_calendar_write = [
        "ekledim", "sildim", "kaldirdim", "iptal ettim", "olusturdum", "tasidim",
        "planladim", "duzenledim", "takvimine isledim", "ayarladim", "kaydini yaptim",
        "sildik", "kaldirdik", "ekledik", "tamamladim", "geri aldim", "isaretledim",
        "takvime eklendi", "kayit silindi", "etkinlik silindi", "iptal edildi", "islem tamam",
    ].iter().any(|word| folded.contains(*word))
        || (!is_memory_context && ["kaydettim", "guncelledim", "kayit tamam"].iter().any(|w| folded.contains(*w)));

    if claims_calendar_write {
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

// ==========================================================================
// 3. AiClient: Model Router + Streaming Tool Calling + Conditional/Async RAG
// ==========================================================================

pub struct AiClient {
    http: reqwest::Client,
    last_call: Mutex<Option<Instant>>,
    failed_models: Mutex<HashMap<String, Instant>>,
}

impl AiClient {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(75))
            .user_agent("Aurora-Desktop/3.0")
            .build()
            .expect("reqwest client");
        Self {
            http,
            last_call: Mutex::new(None),
            failed_models: Mutex::new(HashMap::new()),
        }
    }

    async fn throttle(&self, gap_ms: u64) {
        let wait = {
            let mut guard = self.last_call.lock().unwrap();
            let now = Instant::now();
            let delay = guard.and_then(|prev| Duration::from_millis(gap_ms).checked_sub(now.duration_since(prev)));
            *guard = Some(now + delay.unwrap_or_default());
            delay
        };
        if let Some(d) = wait { tokio::time::sleep(d).await; }
    }

    fn is_model_cooled_down(&self, model: &str) -> bool {
        let guard = self.failed_models.lock().unwrap();
        match guard.get(model) {
            Some(ts) => ts.elapsed().as_secs() < MODEL_COOLDOWN_SECS,
            None => false,
        }
    }

    fn mark_model_failed(&self, model: &str) {
        if model != DEFAULT_MODEL {
            self.failed_models.lock().unwrap().insert(model.to_string(), Instant::now());
        }
    }

    fn active_candidates(&self, role: ModelRole) -> Vec<&'static str> {
        let all = role.candidates();
        let mut list: Vec<&'static str> = all.iter().copied().filter(|m| !self.is_model_cooled_down(m)).collect();
        if list.is_empty() { list.push(DEFAULT_MODEL); }
        list
    }

    fn build_chat_body(
        &self,
        model: &str,
        messages: &[Value],
        opts: CallOpts,
        limit: u32,
        strict_extras: bool,
        tools: Option<&Value>,
        stream: bool,
    ) -> Value {
        let mut body = json!({
            "model": model, "messages": messages, "temperature": opts.temperature,
            "top_p": 0.9, "max_tokens": limit, "stream": stream
        });
        if let Some(t) = tools {
            body["tools"] = t.clone();
            body["tool_choice"] = json!("auto");
        }
        if strict_extras {
            if model.contains("nemotron") || model.contains("qwen") {
                body["chat_template_kwargs"] = json!({ "enable_thinking": false });
            }
            if opts.json_mode && tools.is_none() && !stream {
                body["response_format"] = json!({ "type": "json_object" });
            }
            if opts.frequency_penalty > 0.0 && tools.is_none() {
                body["frequency_penalty"] = json!(opts.frequency_penalty);
                body["presence_penalty"] = json!(0.15);
            }
        }
        body
    }

    async fn call_nvidia_model(
        &self,
        api_key: &str,
        model: &str,
        messages: &[Value],
        opts: CallOpts,
        tools: Option<&Value>,
    ) -> Result<Value, (u16, String)> {
        self.throttle(650).await;
        let (mut limit, mut strict_extras) = (opts.max_tokens, true);
        let deadline = Instant::now() + Duration::from_secs(opts.timeout_secs);

        for attempt in 0..2 {
            let body = self.build_chat_body(model, messages, opts, limit, strict_extras, tools, false);
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() { return Err((408, "NVIDIA yanıtı zaman aşımına uğradı.".into())); }

            let resp = self.http.post(NVIDIA_CHAT_ENDPOINT).bearer_auth(api_key).timeout(remaining).json(&body).send().await
                .map_err(|e| (0u16, format!("NVIDIA NIM bağlantı hatası: {e}")))?;
            let status = resp.status().as_u16();
            if attempt == 0 && matches!(status, 400 | 422) && strict_extras {
                strict_extras = false;
                limit = limit.max(1024);
                continue;
            }
            if !(200..300).contains(&status) {
                return Err((status, format_http_error(status)));
            }
            let parsed: Value = resp.json().await
                .map_err(|_| (502u16, "NVIDIA geçerli bir JSON yanıtı göndermedi.".to_string()))?;
            let choice = &parsed["choices"][0];
            let has_tool_calls = choice["message"]["tool_calls"].as_array().is_some_and(|a| !a.is_empty());
            if has_tool_calls || !visible_answer(choice).is_empty() {
                return Ok(choice.clone());
            }
            if choice["finish_reason"] == "content_filter" || !choice["message"]["refusal"].is_null() {
                return Err((400, "NVIDIA bu isteği yanıtlamadı. İsteği değiştirip tekrar dene.".into()));
            }
            if !choice["message"].is_object() {
                return Err((502, "NVIDIA beklenen mesaj biçimini göndermedi.".into()));
            }
            limit = (limit * 2).max(1024);
        }
        Err((502, "NVIDIA bağlantısı kuruldu ancak model yanıt metni üretmedi. Bir süre sonra tekrar dene.".into()))
    }

    /// Streams chat completion via SSE (`resp.chunk()`), emitting `aurora:ai-chunk` events live.
    /// Also accumulates streamed `tool_calls` deltas cleanly so tool loops stay 100% compatible.
    async fn call_nvidia_model_stream(
        &self,
        api_key: &str,
        model: &str,
        messages: &[Value],
        opts: CallOpts,
        tools: Option<&Value>,
        app: Option<&AppHandle>,
        session_id: &str,
    ) -> Result<Value, (u16, String)> {
        let Some(handle) = app else {
            return self.call_nvidia_model(api_key, model, messages, opts, tools).await;
        };
        self.throttle(500).await;
        let body = self.build_chat_body(model, messages, opts, opts.max_tokens, true, tools, true);
        let mut resp = self.http.post(NVIDIA_CHAT_ENDPOINT)
            .bearer_auth(api_key)
            .timeout(Duration::from_secs(opts.timeout_secs))
            .json(&body)
            .send()
            .await
            .map_err(|e| (0u16, format!("NVIDIA NIM bağlantı hatası: {e}")))?;

        let status = resp.status().as_u16();
        if !(200..300).contains(&status) {
            return Err((status, format_http_error(status)));
        }

        let mut buf = String::new();
        let mut full_text = String::new();
        let mut in_think = false;
        let mut tool_acc: HashMap<usize, (String, String, String)> = HashMap::new(); // idx -> (id, name, args)

        while let Ok(Some(bytes)) = resp.chunk().await {
            buf.push_str(&String::from_utf8_lossy(&bytes));
            while let Some(nl) = buf.find('\n') {
                let line = buf[..nl].trim().to_string();
                buf.drain(..=nl);
                let Some(data) = line.strip_prefix("data:").map(|s| s.trim()) else { continue; };
                if data.is_empty() || data == "[DONE]" { continue; }
                let Ok(ev) = serde_json::from_str::<Value>(data) else { continue; };
                let delta = &ev["choices"][0]["delta"];

                if let Some(tcs) = delta["tool_calls"].as_array() {
                    for tc in tcs {
                        let idx = tc["index"].as_u64().unwrap_or(0) as usize;
                        let entry = tool_acc.entry(idx).or_insert_with(|| (String::new(), String::new(), String::new()));
                        if let Some(id) = tc["id"].as_str() { if !id.is_empty() { entry.0 = id.to_string(); } }
                        if let Some(name) = tc["function"]["name"].as_str() { entry.1.push_str(name); }
                        if let Some(args) = tc["function"]["arguments"].as_str() { entry.2.push_str(args); }
                    }
                }

                if let Some(piece) = delta["content"].as_str() {
                    if !piece.is_empty() {
                        full_text.push_str(piece);
                        if piece.contains("<think>") { in_think = true; }
                        if !in_think && tool_acc.is_empty() {
                            let _ = handle.emit("aurora:ai-chunk", json!({ "sessionId": session_id, "delta": piece }));
                        }
                        if piece.contains("</think>") { in_think = false; }
                    }
                }
            }
        }

        let mut tc_list: Vec<(usize, Value)> = tool_acc.into_iter().map(|(idx, (id, name, args))| {
            (idx, json!({
                "id": if id.is_empty() { format!("call_{idx}") } else { id },
                "type": "function",
                "function": { "name": name, "arguments": args }
            }))
        }).collect();
        tc_list.sort_by_key(|(idx, _)| *idx);
        let tool_calls: Vec<Value> = tc_list.into_iter().map(|(_, v)| v).collect();

        if !tool_calls.is_empty() {
            return Ok(json!({ "message": { "role": "assistant", "content": Value::Null, "tool_calls": tool_calls } }));
        }
        let clean = strip_think_tags(&full_text);
        if clean.is_empty() {
            return Err((502, "NVIDIA akışı boş yanıt döndürdü.".into()));
        }
        Ok(json!({ "message": { "role": "assistant", "content": clean } }))
    }

    async fn call_nvidia(&self, api_key: &str, messages: Vec<Value>, opts: CallOpts) -> Result<String, String> {
        let key = api_key.trim();
        if key.is_empty() { return Err("NVIDIA API anahtarı tanımlı değil.".to_string()); }
        let mut last_err = "NVIDIA API yanıt vermedi.".to_string();

        for model in self.active_candidates(opts.role) {
            match self.call_nvidia_model(key, model, &messages, opts, None).await {
                Ok(choice) => {
                    let text = visible_answer(&choice);
                    if !text.is_empty() { return Ok(text); }
                }
                Err((status, msg)) => {
                    last_err = msg;
                    if status == 401 || status == 429 { return Err(last_err); }
                    if matches!(status, 400 | 403 | 404 | 410 | 422 | 500 | 502 | 503 | 504) {
                        self.mark_model_failed(model);
                        continue;
                    }
                    return Err(last_err);
                }
            }
        }
        Err(last_err)
    }

    /// Cloud embeddings on NVIDIA NIM (zero local CPU/RAM model load).
    async fn fetch_embeddings(&self, api_key: &str, inputs: &[String], input_type: &str) -> Option<(String, Vec<Vec<f32>>)> {
        fetch_embeddings_http(&self.http, api_key, inputs, input_type, Some(&self.failed_models)).await
    }

    /// Spawns non-blocking background vector indexing (max 16 changed docs) so chat latency is never penalized.
    fn spawn_background_vector_sync(&self, api_key: &str, items: &[Item], profile: &UserAiProfile, vdir: &Path) {
        let key = api_key.trim().to_string();
        if key.is_empty() { return; }
        let http = self.http.clone();
        let vault_dir = vdir.to_path_buf();
        let docs = build_rag_docs(items, profile);

        tokio::spawn(async move {
            let mut store = load_vector_store_from_dir(&vault_dir, None);
            let valid_keys: HashSet<String> = docs.iter().map(|(k, _, _, _)| k.clone()).collect();
            store.entries.retain(|k, _| valid_keys.contains(k));

            let pending: Vec<(String, String, String, String, String)> = docs.into_iter()
                .filter_map(|(k, kind, ref_id, text)| {
                    let h = key_hash(&text);
                    let unchanged = store.entries.get(&k).is_some_and(|e| e.hash == h && !e.vec.is_empty());
                    if unchanged { None } else { Some((k, kind, ref_id, text, h)) }
                })
                .take(16)
                .collect();
            if pending.is_empty() { return; }

            let texts: Vec<String> = pending.iter().map(|(_, _, _, t, _)| t.clone()).collect();
            if let Some((model, vecs)) = fetch_embeddings_http(&http, &key, &texts, "passage", None).await {
                if !store.model.is_empty() && store.model != model { store.entries.clear(); }
                store.model = model;
                let now = utc_now_iso();
                for ((k, kind, ref_id, text, hash), vec) in pending.into_iter().zip(vecs.into_iter()) {
                    store.entries.insert(k, VectorRecord { hash, kind, ref_id, text, vec, updated_at: now.clone() });
                }
                prune_vector_store(&mut store);
                save_vector_store_to_dir(&vault_dir, None, &store);
            }
        });
    }

    /// Fast query-only semantic search against locally cached vectors (<1ms cosine similarity).
    async fn semantic_rag_query(
        &self,
        api_key: &str,
        query: &str,
        db: &Database,
        top_k: usize,
    ) -> Vec<String> {
        if query.trim().len() < 3 || api_key.trim().is_empty() { return Vec::new(); }
        let store = load_vector_store_from_dir(db.vault_dir(), Some(db));
        if store.entries.is_empty() { return Vec::new(); }

        let q_vec = match self.fetch_embeddings(api_key, &[query.to_string()], "query").await {
            Some((model, mut vecs)) if !vecs.is_empty() && (store.model.is_empty() || store.model == model) => vecs.remove(0),
            _ => return Vec::new(),
        };

        let mut scored: Vec<(f32, &VectorRecord)> = store.entries.values()
            .map(|rec| (cosine_similarity(&q_vec, &rec.vec), rec))
            .filter(|(s, _)| *s >= 0.42)
            .collect();
        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        scored.into_iter().take(top_k)
            .map(|(s, rec)| format!("({:.2}) [{}] {}: {}", s, rec.kind, rec.ref_id, rec.text))
            .collect()
    }

    /// Runs once every 7 days (or on user command) to distill habits & memories into a coaching brief.
    async fn distill_weekly_profile(
        &self,
        api_key: &str,
        profile: &mut UserAiProfile,
        items: &[Item],
        settings: &UserSettings,
        today: NaiveDate,
    ) -> Option<String> {
        if api_key.trim().is_empty() { return None; }
        profile.habits = compute_habit_snapshot(items, today);
        let recent_done: Vec<String> = items.iter().filter(|i| i.completed).take(12).map(|i| format!("- {} ({})", i.title, i.date)).collect();
        let recent_open: Vec<String> = items.iter().filter(|i| !i.completed).take(12).map(|i| format!("- {} ({} {})", i.title, i.date, i.time)).collect();
        let sys = "Sen Aurora'nın haftalık profil damıtma motorusun. Kullanıcının ritmine, tamamlanma oranına ve hafızasına bakarak \
                   en fazla 3 kısa madde halinde (toplam <= 420 karakter) sade Türkçe kişisel koçluk rehberi yaz. Sadece maddeleri döndür.";
        let user = format!(
            "Kullanıcı: {} ({})\nProfil:\n{}\nTamamlananlar:\n{}\nAçık işler:\n{}",
            settings.name, settings.role, format_profile_for_prompt(profile),
            if recent_done.is_empty() { "Yok".into() } else { recent_done.join("\n") },
            if recent_open.is_empty() { "Yok".into() } else { recent_open.join("\n") },
        );
        let opts = CallOpts { role: ModelRole::Chat, max_tokens: 280, temperature: 0.3, timeout_secs: 30, json_mode: false, frequency_penalty: 0.25 };
        if let Ok(brief) = self.call_nvidia(api_key, vec![json!({ "role": "system", "content": sys }), json!({ "role": "user", "content": user })], opts).await {
            let clean: String = brief.trim().chars().take(520).collect();
            if !clean.is_empty() {
                profile.coaching_brief = clean.clone();
                profile.last_distilled_date = today.format("%Y-%m-%d").to_string();
                return Some(clean);
            }
        }
        None
    }

    /// Native OpenAI-compatible Tool Calling chat loop (up to 3 rounds) with live SSE streaming.
    async fn run_tool_calling_chat(
        &self,
        api_key: &str,
        message: &str,
        session_id: &str,
        history: &[Value],
        all_items: &[Item],
        db: &Database,
        settings: &UserSettings,
        profile: &mut UserAiProfile,
        today: NaiveDate,
        rag_hits: &[String],
        app: Option<&AppHandle>,
    ) -> Result<(String, Vec<Value>), String> {
        let ctx = build_context_summary(today, all_items, settings, &format!("{message} {}", collect_history_hint(history)));
        let rag_block = if rag_hits.is_empty() { String::new() }
            else { format!("\nANLAMSAL HAFIZA EŞLEŞMELERİ (Cloud RAG):\n{}\n", rag_hits.join("\n")) };

        let sys = format!(
            "Sen Aurora kişisel planlama asistanısın. Sakin, sade ve net Türkçe konuş. İlk cümlede sonucu söyle. {}\n\
             {}\n\nKİŞİSEL PROFİL (yerel AuroraKasa):\n{}{rag_block}\n\
             GÜNCEL KAYIT ÖZETİ:\n{ctx}\n\n\
             ÇALIŞMA İLKELERİN:\n\
1. Düz, doğal Türkçe ile yanıt ver (ASLA ham JSON veya kod bloğu yazma).\n\
2. Takvimde ekleme, silme, taşıma veya haftalık işaretleme istendiğinde mutlaka ilgili `propose_*` aracını çağır. Araçlar doğrudan yazmaz, kullanıcıya tıklanabilir onay butonu oluşturur.\n\
3. Kullanıcı saat belirtmediyse veya 'öğleden sonra / akşam / sabah' gibi doğal bir aralık verdiyse `propose_add_event` içine `timeHint` olarak geç; araç o gündeki en uygun boş saati otomatik seçer ve sana döner.\n\
4. Geçmiş bir kaydı ararken emin değilsen `search_calendar` veya `search_vault_memory` aracını kullan.\n\
5. Kullanıcı kalıcı bir tercih, rutin, hedef veya bilgi paylaştıysa `save_user_memory` aracını sessizce çağır; çelişen eski bilgi varsa `forget_user_memory` ile temizle.\n\
6. Takvim işleminin zaten yapıldığını ASLA söyleme ('sildim/ekledim' deme; 'aşağıdan onaylayabilirsin' de). Listede eşleşen kayıt varsa gereksiz 'emin misiniz?' sorusu sorma.\n\
7. {}",
            planning_clock(), date_reference_block(today), format_profile_for_prompt(profile), tone_directive(settings)
        );

        let mut msgs = vec![json!({ "role": "system", "content": sys })];
        msgs.extend(aurora_few_shot_examples());
        for h in history.iter().rev().take(8).rev() {
            let (role, content) = (h["role"].as_str().unwrap_or(""), h["content"].as_str().unwrap_or("").trim());
            if matches!(role, "user" | "assistant") && !content.is_empty() {
                msgs.push(json!({ "role": role, "content": content }));
            }
        }
        msgs.push(json!({ "role": "user", "content": message }));

        let tools = aurora_tool_definitions();
        let opts = CallOpts { role: ModelRole::Chat, max_tokens: 750, temperature: 0.25, timeout_secs: 60, json_mode: false, frequency_penalty: 0.0 };
        let mut proposed: Vec<Value> = Vec::new();
        let received = Local::now().naive_local();

        let mut chosen_model: Option<&'static str> = None;
        let mut first_choice: Option<Value> = None;
        let mut last_err = String::new();

        for model in self.active_candidates(ModelRole::Chat) {
            match self.call_nvidia_model_stream(api_key, model, &msgs, opts, Some(&tools), app, session_id).await {
                Ok(choice) => { chosen_model = Some(model); first_choice = Some(choice); break; }
                Err((status, msg)) => {
                    last_err = msg;
                    if status == 401 || status == 429 { return Err(last_err); }
                    if matches!(status, 400 | 403 | 404 | 410 | 422 | 500 | 502 | 503 | 504) {
                        self.mark_model_failed(model);
                        continue;
                    }
                }
            }
        }

        let (Some(model), Some(mut choice)) = (chosen_model, first_choice) else {
            return Err(if last_err.is_empty() { "TOOL_UNSUPPORTED".into() } else { last_err });
        };

        for _round in 0..3 {
            let tool_calls = choice["message"]["tool_calls"].as_array().cloned().unwrap_or_default();
            if tool_calls.is_empty() {
                let text = visible_answer(&choice);
                let final_actions = sanitize_chat_actions(proposed, all_items, db, received);
                let reply = if text.is_empty() && !final_actions.is_empty() {
                    "Önerileri hazırladım. Uygulamak istediğin işlemi aşağıdan seç.".to_string()
                } else {
                    text
                };
                return Ok((reply, final_actions));
            }

            let assistant_content = choice["message"]["content"]
                .as_str()
                .filter(|s| !s.trim().is_empty())
                .map(|s| Value::String(s.to_string()))
                .unwrap_or(Value::Null);
            msgs.push(json!({
                "role": "assistant",
                "content": assistant_content,
                "tool_calls": tool_calls
            }));

            for tc in &tool_calls {
                let tc_id = tc["id"].as_str().unwrap_or("call_0");
                let fname = tc["function"]["name"].as_str().unwrap_or("");
                let args: Value = tc["function"]["arguments"]
                    .as_str()
                    .and_then(|s| serde_json::from_str(s).ok())
                    .or_else(|| tc["function"]["arguments"].as_object().map(|o| Value::Object(o.clone())))
                    .unwrap_or_else(|| json!({}));

                let tool_result = if fname == "search_vault_memory" {
                    let q = args["query"].as_str().unwrap_or("");
                    let hits = self.semantic_rag_query(api_key, q, db, 6).await;
                    if hits.is_empty() {
                        execute_local_tool("search_calendar", &json!({ "query": q }), all_items, settings, profile, &mut proposed, today, received)
                    } else {
                        json!({ "ok": true, "matches": hits })
                    }
                } else {
                    execute_local_tool(fname, &args, all_items, settings, profile, &mut proposed, today, received)
                };

                msgs.push(json!({
                    "role": "tool",
                    "tool_call_id": tc_id,
                    "name": fname,
                    "content": tool_result.to_string()
                }));
            }

            match self.call_nvidia_model_stream(api_key, model, &msgs, opts, Some(&tools), app, session_id).await {
                Ok(next_choice) => choice = next_choice,
                Err((_, msg)) => {
                    let final_actions = sanitize_chat_actions(proposed, all_items, db, received);
                    if !final_actions.is_empty() {
                        return Ok(("Önerileri hazırladım. Uygulamak istediğin işlemi aşağıdan seç.".into(), final_actions));
                    }
                    return Err(msg);
                }
            }
        }

        let final_actions = sanitize_chat_actions(proposed, all_items, db, received);
        let text = visible_answer(&choice);
        let reply = if !text.is_empty() { text } else if !final_actions.is_empty() {
            "Önerileri hazırladım. Uygulamak istediğin işlemi aşağıdan seç.".into()
        } else {
            "İsteğini tamamlamak için biraz daha detay verebilir misin?".into()
        };
        Ok((reply, final_actions))
    }

    // ---- Public Commands ----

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
        let opts = CallOpts { role: ModelRole::Vision, max_tokens: 64, temperature: 0.1, timeout_secs: 45, json_mode: false, frequency_penalty: 0.0 };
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
        let all_items = db.list_items();

        let mut profile = load_profile(db);
        profile.habits = compute_habit_snapshot(&all_items, today_date);
        save_profile(db, &mut profile, &settings);

        // Return cached daily advice immediately without blocking boot for weekly distillation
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

        // Only distill on cache miss / manual refresh (and persist updated profile)
        if needs_weekly_distillation(&profile, today_date) {
            if self.distill_weekly_profile(&api_key, &mut profile, &all_items, &settings, today_date).await.is_some() {
                save_profile(db, &mut profile, &settings);
            }
        }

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
        let opts = CallOpts { role: ModelRole::Chat, max_tokens: 600, temperature: 0.3, timeout_secs: 45, json_mode: true, frequency_penalty: 0.35 };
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
        let opts = CallOpts { role: ModelRole::Fast, max_tokens: 400, temperature: 0.25, timeout_secs: 35, json_mode: true, frequency_penalty: 0.3 };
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
        let all_items = db.list_items();
        let mut profile = load_profile(db);
        profile.habits = compute_habit_snapshot(&all_items, today_date);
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
        let opts = CallOpts { role: ModelRole::Chat, max_tokens: 700, temperature: 0.25, timeout_secs: 45, json_mode: true, frequency_penalty: 0.35 };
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

    pub async fn chat_reply(&self, payload: &Value, db: &Database, secrets: &SecretStore, app: Option<&AppHandle>) -> Value {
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
        let api_key = secrets.get_api_key();

        if images.is_empty() {
            let folded = tr_fold(message);
            if folded.contains("haftalik analiz") || folded.contains("profilimi guncelle") || folded.contains("profili guncelle") {
                let reply = if api_key.is_empty() {
                    "Haftalık AI değerlendirmesi için Ayarlar'dan NVIDIA anahtarını eklemen gerekiyor.".to_string()
                } else if let Some(brief) = self.distill_weekly_profile(&api_key, &mut profile, &all_items, &settings, today_date).await {
                    save_profile(db, &mut profile, &settings);
                    format!("Haftalık profil değerlendirmeni güncelledim ve AuroraKasa/AI-Profilim.md dosyasına kaydettim:\n\n{brief}")
                } else {
                    "Haftalık değerlendirme şu an üretilemedi, kısa süre sonra tekrar dener misin?".to_string()
                };
                let sess_meta = db.append_chat_turn(session_id, message, &reply, &[], 0);
                return json!({ "fallback": api_key.is_empty(), "reply": reply, "actions": [], "session": sess_meta });
            }

            if let Some((cmd_reply, dirty)) = try_profile_command(message, &mut profile, &settings) {
                if dirty || profile.interactions <= 2 { save_profile(db, &mut profile, &settings); }
                let sess_meta = db.append_chat_turn(session_id, message, &cmd_reply, &[], 0);
                return json!({ "fallback": false, "reply": cmd_reply, "actions": [], "session": sess_meta });
            }
            let _ = extract_explicit_memories(message, &mut profile);
        }

        let (reply, actions, fallback) = if api_key.is_empty() {
            save_profile(db, &mut profile, &settings);
            (
                if cfg!(target_os = "macos") {
                    "Ayarlar’dan NVIDIA anahtarını ekle veya kayıtlı anahtar için “Bağlantıyı Test Et”e bas."
                } else { "Sohbete başlamak için Ayarlar’dan NVIDIA anahtarını ekle." }.to_string(),
                Vec::new(), true,
            )
        } else if images.is_empty() {
            if let Some((det_reply, det_actions)) = try_deterministic_delete(message, history, &all_items, today_date) {
                save_profile(db, &mut profile, &settings);
                let reply = guard_chat_reply(det_reply, &det_actions);
                let sess_meta = db.append_chat_turn(session_id, message, &reply, &det_actions, 0);
                return json!({ "fallback": false, "reply": reply, "actions": det_actions, "session": sess_meta });
            }

            // Non-blocking background vector indexing (zero latency impact on this turn)
            self.spawn_background_vector_sync(&api_key, &all_items, &profile, db.vault_dir());

            // Conditional query-only RAG: skip on short greetings/simple commands
            let rag_hits = if should_run_rag(message) {
                self.semantic_rag_query(&api_key, message, db, 5).await
            } else {
                Vec::new()
            };

            match self.run_tool_calling_chat(&api_key, message, session_id, history, &all_items, db, &settings, &mut profile, today_date, &rag_hits, app).await {
                Ok((r, a)) => {
                    secrets.set_verified_hash(&key_hash(&api_key));
                    save_profile(db, &mut profile, &settings);
                    (r, a, false)
                }
                Err(tool_err) => {
                    if tool_err.contains("(401)") || tool_err.contains("(429)") {
                        save_profile(db, &mut profile, &settings);
                        (tool_err, Vec::new(), true)
                    } else {
                        let res = self.chat_json_fallback(&api_key, message, &images, history, &all_items, db, &settings, &mut profile, today_date, &rag_hits).await;
                        save_profile(db, &mut profile, &settings);
                        res
                    }
                }
            }
        } else {
            let res = self.chat_json_fallback(&api_key, message, &images, history, &all_items, db, &settings, &mut profile, today_date, &[]).await;
            save_profile(db, &mut profile, &settings);
            res
        };

        let reply = guard_chat_reply(reply, &actions);
        let sess_meta = db.append_chat_turn(session_id, if message.is_empty() { "[Görsel]" } else { message }, &reply, &actions, images.len());
        json!({ "fallback": fallback, "reply": reply, "actions": actions, "session": sess_meta })
    }

    async fn chat_json_fallback(
        &self,
        api_key: &str,
        message: &str,
        images: &[String],
        history: &[Value],
        all_items: &[Item],
        db: &Database,
        settings: &UserSettings,
        profile: &mut UserAiProfile,
        today_date: NaiveDate,
        rag_hits: &[String],
    ) -> (String, Vec<Value>, bool) {
        let search_query = format!("{message} {}", collect_history_hint(history));
        let ctx = build_context_summary(today_date, all_items, settings, &search_query);
        let rag_block = if rag_hits.is_empty() { String::new() } else { format!("\nANLAMSAL HAFIZA (RAG):\n{}\n", rag_hits.join("\n")) };
        let sys = format!(
            "Sen Aurora kişisel planlama asistanısın. Yanıtını kısa, doğal ve sade Türkçeyle yaz. İlk cümlede sonucu söyle. {}\n\
             {}\n\nKİŞİSEL PROFİL:\n{}{rag_block}\nKULLANICI KAYITLARI:\n{ctx}\n\n\
             KESİN KURALLAR:\n\
1. YALNIZCA tek bir geçerli JSON nesnesi döndür: {{\"reply\":\"...\",\"actions\":[...],\"memory\":[...],\"forget\":[...]}}. JSON dışına metin yazma ve tekrarlama.\n\
2. Takvimi doğrudan değiştiremezsin; arayüz `actions` içindeki her öneriyi onay butonu olarak sunar. İşlemin yapıldığını ASLA söyleme; `actions` boşsa ASLA 'önerileri hazırladım' deme.\n\
3. Desteklenen `actions`: delete (itemId), deleteRange (startDate,endDate), add (title,date,time,type,priority,tags), addWeek (title,date,endDate), update (itemId,date,time,title).\n\
4. Kalıcı tercih/rutin/hedef varsa `memory` içine ekle; yoksa `memory:[]` bırak. {}",
            planning_clock(), date_reference_block(today_date), format_profile_for_prompt(profile), tone_directive(settings)
        );
        let mut msgs = vec![json!({ "role": "system", "content": sys })];
        for h in history.iter().rev().take(6).rev() {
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
            for img in images { parts.push(json!({ "type": "image_url", "image_url": { "url": img } })); }
            msgs.push(json!({ "role": "user", "content": parts }));
        }

        let role = if images.is_empty() { ModelRole::Chat } else { ModelRole::Vision };
        let opts = CallOpts { role, max_tokens: 950, temperature: 0.25, timeout_secs: 70, json_mode: true, frequency_penalty: 0.45 };
        match self.call_nvidia(api_key, msgs, opts).await {
            Ok(raw) => {
                secrets.set_verified_hash(&key_hash(api_key));
                let (r, a) = parse_chat_response(&raw, all_items, db, Local::now().naive_local(), profile);
                (r, a, false)
            }
            Err(err) => (err, Vec::new(), true),
        }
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
        let opts = CallOpts { role: ModelRole::Vision, max_tokens: 1500, temperature: 0.2, timeout_secs: 75, json_mode: true, frequency_penalty: 0.3 };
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
        let opts = CallOpts { role: ModelRole::Fast, max_tokens: 450, temperature: 0.1, timeout_secs: 25, json_mode: true, frequency_penalty: 0.2 };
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
        let opts = CallOpts { role: ModelRole::Chat, max_tokens: 500, temperature: 0.25, timeout_secs: 35, json_mode: true, frequency_penalty: 0.25 };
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
        let opts = CallOpts { role: ModelRole::Fast, max_tokens: 260, temperature: 0.25, timeout_secs: 30, json_mode: false, frequency_penalty: 0.25 };
        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(opt) => json!({ "ok": true, "optimized": opt.chars().take(500).collect::<String>() }),
            Err(err) => json!({ "ok": false, "error": err }),
        }
    }
}

fn format_http_error(status: u16) -> String {
    match status {
        401 => "NVIDIA anahtarı kabul etmedi (401). Anahtarı kontrol et.".into(),
        403 => "NVIDIA bu modele erişim izni vermedi (403).".into(),
        429 => "NVIDIA hız sınırına ulaşıldı (429). Bir süre sonra tekrar dene.".into(),
        code => format!("NVIDIA API hatası (HTTP {code})"),
    }
}

fn build_rag_docs(items: &[Item], profile: &UserAiProfile) -> Vec<(String, String, String, String)> {
    let mut docs = Vec::new();
    for it in items.iter().take(100) {
        let txt = format!("{} | {} {} | {}", it.title, it.date, it.time, it.tags.join(" "));
        docs.push((format!("item:{}", it.id), "item".into(), it.id.clone(), txt));
    }
    for m in profile.memories.iter().take(MAX_MEMORIES) {
        let stable_id = key_hash(&m.text);
        let txt = format!("[{}] {}", m.kind, m.text);
        docs.push((format!("mem:{stable_id}"), "memory".into(), format!("mem_{}", &stable_id[..8.min(stable_id.len())]), txt));
    }
    docs
}

fn should_run_rag(message: &str) -> bool {
    let trimmed = message.trim();
    if trimmed.chars().count() < 12 { return false; }
    let folded = tr_fold(trimmed);
    let simple_greetings = ["merhaba", "selam", "gunaydin", "iyi aksamlar", "iyi geceler", "tesekkur", "sag ol", "tamam", "eyvallah"];
    if folded.split_whitespace().count() <= 3 && simple_greetings.iter().any(|g| folded.contains(*g)) {
        return false;
    }
    true
}

async fn fetch_embeddings_http(
    http: &reqwest::Client,
    api_key: &str,
    inputs: &[String],
    input_type: &str,
    failed_models: Option<&Mutex<HashMap<String, Instant>>>,
) -> Option<(String, Vec<Vec<f32>>)> {
    let key = api_key.trim();
    if key.is_empty() || inputs.is_empty() { return None; }

    for &model in EMBED_MODELS {
        if let Some(fm) = failed_models {
            if fm.lock().unwrap().get(model).is_some_and(|ts| ts.elapsed().as_secs() < MODEL_COOLDOWN_SECS) {
                continue;
            }
        }
        let mut body = json!({ "model": model, "input": inputs, "encoding_format": "float" });
        if model.contains("nv-embed") {
            body["input_type"] = json!(input_type);
            body["truncate"] = json!("END");
        }
        let Ok(resp) = http.post(NVIDIA_EMBED_ENDPOINT).bearer_auth(key)
            .timeout(Duration::from_secs(10)).json(&body).send().await else { continue; };
        let status = resp.status().as_u16();
        if status == 401 || status == 429 { return None; }
        if !(200..300).contains(&status) {
            if matches!(status, 400 | 403 | 404 | 410 | 422) {
                if let Some(fm) = failed_models {
                    fm.lock().unwrap().insert(model.to_string(), Instant::now());
                }
            }
            continue;
        }
        let Ok(parsed) = resp.json::<Value>().await else { continue; };
        let Some(data) = parsed["data"].as_array() else { continue; };
        let mut indexed: Vec<(usize, Vec<f32>)> = data.iter().filter_map(|row| {
            let idx = row["index"].as_u64()? as usize;
            let vec: Vec<f32> = row["embedding"].as_array()?.iter().filter_map(|v| v.as_f64().map(|f| f as f32)).collect();
            if vec.is_empty() { None } else { Some((idx, vec)) }
        }).collect();
        indexed.sort_by_key(|(idx, _)| *idx);
        if indexed.len() == inputs.len() {
            return Some((model.to_string(), indexed.into_iter().map(|(_, v)| v).collect()));
        }
    }
    None
}

// ==========================================================================
// 4. Native Tool Definitions, Auto Free-Slot Picker & Local Tool Executor
// ==========================================================================

/// Clean persona-only few-shot (no fake tool-less calendar write claims).
fn aurora_few_shot_examples() -> Vec<Value> {
    vec![
        json!({ "role": "user", "content": "Sabah 9'dan önce toplantı sevmiyorum, aklında tut." }),
        json!({ "role": "assistant", "content": "Not ettim; bundan sonra sabah 09:00 öncesine toplantı önermeyeceğim." }),
    ]
}

fn aurora_tool_definitions() -> Value {
    json!([
        {
            "type": "function",
            "function": {
                "name": "search_calendar",
                "description": "Takvim ve not kayıtlarını tarih aralığı veya anahtar kelimeyle arar ve gerçek itemId'leri döndürür.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": { "type": "string", "description": "Başlık veya etiket arama metni" },
                        "startDate": { "type": "string", "description": "Başlangıç tarihi YYYY-MM-DD" },
                        "endDate": { "type": "string", "description": "Bitiş tarihi YYYY-MM-DD" },
                        "includeCompleted": { "type": "boolean" }
                    }
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "check_day_schedule",
                "description": "Belirli bir günün mevcut etkinliklerini, çakışmalarını ve boş saat aralıklarını (freeSlots) analiz eder.",
                "parameters": {
                    "type": "object",
                    "properties": { "date": { "type": "string", "description": "Tarih YYYY-MM-DD" } },
                    "required": ["date"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "search_vault_memory",
                "description": "AuroraKasa içindeki notlarda ve uzun süreli kişisel hafızada anlam tabanlı (RAG) arama yapar.",
                "parameters": {
                    "type": "object",
                    "properties": { "query": { "type": "string", "description": "Aranacak konu veya soru" } },
                    "required": ["query"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "propose_add_event",
                "description": "Kullanıcının onayına sunulacak yeni bir etkinlik veya not önerisi ekler. Saat boşsa veya timeHint ('sabah'/'öğleden sonra'/'akşam') verilirse çakışmasız en uygun boş saati otomatik seçer.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "title": { "type": "string" },
                        "date": { "type": "string", "description": "YYYY-MM-DD" },
                        "time": { "type": "string", "description": "HH:MM veya boş" },
                        "timeHint": { "type": "string", "description": "Doğal saat ipucu: sabah, öğle, öğleden sonra, akşamüstü, akşam, gece" },
                        "durationMin": { "type": "integer", "minimum": 15, "maximum": 360 },
                        "type": { "type": "string", "enum": ["event", "note"] },
                        "priority": { "type": "integer", "minimum": 0, "maximum": 3 },
                        "content": { "type": "string" },
                        "shortLabel": { "type": "string" },
                        "tags": { "type": "array", "items": { "type": "string" } }
                    },
                    "required": ["title", "date"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "propose_add_week",
                "description": "Tüm bir haftayı (Pazartesi–Pazar) kapsayan tek bir işaretleme önerisi hazırlar.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "title": { "type": "string" },
                        "date": { "type": "string", "description": "Pazartesi YYYY-MM-DD" },
                        "endDate": { "type": "string", "description": "Pazar YYYY-MM-DD" }
                    },
                    "required": ["title", "date"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "propose_delete_items",
                "description": "Verilen itemId'ler veya tarih aralığı/başlık filtresiyle eşleşen kayıtlar için onaylı silme butonları hazırlar.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "itemIds": { "type": "array", "items": { "type": "string" } },
                        "startDate": { "type": "string", "description": "YYYY-MM-DD" },
                        "endDate": { "type": "string", "description": "YYYY-MM-DD" },
                        "titleFilter": { "type": "string" }
                    }
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "propose_reschedule",
                "description": "Mevcut bir kaydı içeriğini ve etiketlerini koruyarak yeni tarih/saate güncellemek için tek bir onaylı taşıma önerisi hazırlar.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "itemId": { "type": "string" },
                        "title": { "type": "string" },
                        "newDate": { "type": "string", "description": "YYYY-MM-DD" },
                        "newTime": { "type": "string", "description": "HH:MM veya boş" },
                        "timeHint": { "type": "string", "description": "Doğal saat ipucu: sabah, öğleden sonra, akşam vb." }
                    },
                    "required": ["newDate"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "save_user_memory",
                "description": "Kullanıcının kalıcı tercih, rutin, hedef veya kişisel bağlam bilgisini yerel AuroraKasa profiline kaydeder; benzer/çelişen eski kayıt varsa bildirir.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "kind": { "type": "string", "enum": ["preference", "routine", "goal", "fact"] },
                        "text": { "type": "string", "description": "Kısa ve net Türkçe bilgi cümlesi" }
                    },
                    "required": ["kind", "text"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "forget_user_memory",
                "description": "Artık geçerli olmayan veya çelişen bir kişisel hafıza kaydını yerel AuroraKasa profilinden siler.",
                "parameters": {
                    "type": "object",
                    "properties": { "query": { "type": "string" } },
                    "required": ["query"]
                }
            }
        }
    ])
}

/// Resolves Turkish natural time-of-day phrases into (start_min, end_min) windows.
fn resolve_tr_time_window(hint: &str) -> Option<(i32, i32)> {
    let f = tr_fold(hint);
    if f.is_empty() { return None; }
    if f.contains("ogleden sonra") { return Some((13 * 60, 17 * 60 + 30)); }
    if f.contains("aksamustu") || f.contains("ikindi") { return Some((17 * 60, 19 * 60 + 30)); }
    if f.contains("sabah") { return Some((8 * 60, 12 * 60)); }
    if f.contains("ogle") { return Some((12 * 60, 14 * 60)); }
    if f.contains("aksam") { return Some((19 * 60, 22 * 60)); }
    if f.contains("gece") { return Some((21 * 60 + 30, 23 * 60 + 30)); }
    None
}

fn parse_hm_to_min(hm: &str) -> Option<i32> {
    NaiveTime::parse_from_str(&hm.trim().replace('.', ":"), "%H:%M")
        .ok()
        .map(|t| (t.hour() * 60 + t.minute()) as i32)
}

fn format_min_hm(mins: i32) -> String {
    let clamped = mins.clamp(0, 23 * 60 + 59);
    format!("{:02}:{:02}", clamped / 60, clamped % 60)
}

/// Picks the best conflict-free slot on `date_str` matching `time_hint` or user's `peak_hours`.
fn pick_best_free_slot(
    date_str: &str,
    duration_min: i32,
    time_hint: &str,
    items: &[Item],
    settings: &UserSettings,
    profile: &UserAiProfile,
) -> Option<String> {
    let analysis = analyze_day_schedule(date_str, items, settings);
    let slots = analysis["freeSlots"].as_array()?;
    let dur = duration_min.clamp(15, 360);
    let window = resolve_tr_time_window(time_hint);

    // 1. If a natural window ("öğleden sonra", "akşam", ...) is specified, intersect with freeSlots
    if let Some((w_start, w_end)) = window {
        for s in slots {
            let s0 = s["startMin"].as_i64()? as i32;
            let s1 = s["endMin"].as_i64()? as i32;
            let cand_start = s0.max(w_start);
            let cand_end = s1.min(w_end);
            if cand_end - cand_start >= dur {
                return Some(format_min_hm(cand_start));
            }
        }
    }

    // 2. Otherwise prefer user's learned peak hours if they fit inside a freeSlot
    for peak in &profile.habits.peak_hours {
        if let Some(pm) = parse_hm_to_min(peak) {
            for s in slots {
                let s0 = s["startMin"].as_i64()? as i32;
                let s1 = s["endMin"].as_i64()? as i32;
                if pm >= s0 && pm + dur <= s1 {
                    return Some(format_min_hm(pm));
                }
            }
        }
    }

    // 3. Fallback: first freeSlot with enough duration (prefer >= 09:00)
    for s in slots {
        let s0 = s["startMin"].as_i64()? as i32;
        let s1 = s["endMin"].as_i64()? as i32;
        let cand = s0.max(9 * 60);
        if s1 - cand >= dur {
            return Some(format_min_hm(cand));
        }
    }
    for s in slots {
        let s0 = s["startMin"].as_i64()? as i32;
        let s1 = s["endMin"].as_i64()? as i32;
        if s1 - s0 >= dur {
            return Some(format_min_hm(s0));
        }
    }
    None
}

fn execute_local_tool(
    name: &str,
    args: &Value,
    items: &[Item],
    settings: &UserSettings,
    profile: &mut UserAiProfile,
    proposed: &mut Vec<Value>,
    today: NaiveDate,
    received: NaiveDateTime,
) -> Value {
    match name {
        "search_calendar" => {
            let q = tr_fold(args["query"].as_str().unwrap_or(""));
            let sd = args["startDate"].as_str().and_then(parse_flexible_date);
            let ed = args["endDate"].as_str().and_then(parse_flexible_date).or(sd);
            let inc_done = args["includeCompleted"].as_bool().unwrap_or(true);
            let hits: Vec<Value> = items.iter().filter(|it| {
                if !inc_done && it.completed { return false; }
                let date_ok = match (sd, ed) {
                    (Some(s), Some(e)) => parse_flexible_date(&it.date).is_some_and(|d| d >= s && d <= e),
                    _ => true,
                };
                if !date_ok { return false; }
                if q.len() < 2 { return true; }
                let hay = tr_fold(&format!("{} {} {}", it.title, it.date, it.tags.join(" ")));
                q.split_whitespace().all(|w| keyword_matches_haystack(w, &hay))
            }).take(30).map(|it| json!({
                "itemId": it.id, "title": it.title, "date": it.date,
                "time": it.time, "priority": it.priority, "completed": it.completed
            })).collect();
            json!({ "ok": true, "count": hits.len(), "items": hits })
        }
        "check_day_schedule" => {
            let date_str = args["date"].as_str()
                .and_then(parse_flexible_date)
                .unwrap_or(today)
                .format("%Y-%m-%d")
                .to_string();
            let analysis = analyze_day_schedule(&date_str, items, settings);
            json!({
                "ok": true, "date": date_str,
                "dayInsight": analysis["dayInsight"],
                "conflicts": analysis["conflicts"],
                "freeSlots": analysis["freeSlots"]
            })
        }
        "propose_add_event" => {
            let title = args["title"].as_str().unwrap_or("").trim();
            if title.is_empty() { return json!({ "ok": false, "error": "Başlık boş olamaz." }); }
            let item_type = if args["type"].as_str() == Some("note") { "note" } else { "event" };
            let raw_date = args["date"].as_str().unwrap_or("");
            let norm_date = parse_flexible_date(raw_date).map(|d| d.format("%Y-%m-%d").to_string()).unwrap_or_else(|| raw_date.to_string());
            let duration_min = args["durationMin"].as_i64().unwrap_or(60).clamp(15, 360) as i32;
            let raw_time = args["time"].as_str().unwrap_or("").trim();
            let time_hint = args["timeHint"].as_str().unwrap_or("").trim();

            let mut resolved_time = if parse_hm_to_min(raw_time).is_some() {
                raw_time.to_string()
            } else {
                String::new()
            };
            let mut auto_picked = false;
            if resolved_time.is_empty() && item_type == "event" && !norm_date.is_empty() {
                let hint = if !time_hint.is_empty() { time_hint } else { raw_time };
                if let Some(slot) = pick_best_free_slot(&norm_date, duration_min, hint, items, settings, profile) {
                    resolved_time = slot;
                    auto_picked = true;
                }
            }

            let mut act = json!({
                "op": "add",
                "label": title,
                "title": title,
                "shortLabel": args["shortLabel"].as_str().unwrap_or(""),
                "content": args["content"].as_str().unwrap_or(""),
                "type": item_type,
                "date": norm_date,
                "time": resolved_time,
                "durationMin": duration_min,
                "priority": args["priority"].as_i64().unwrap_or(1).clamp(0, 3),
                "tags": args["tags"].as_array().cloned().unwrap_or_else(|| vec![json!("plan")])
            });
            normalize_action_dates(&mut act);
            if !eligible_proposal(&act, received) {
                return json!({
                    "ok": false,
                    "error": "Bu tarih veya saat geçmişte kalıyor. Gelecekte bir tarih/saat seçip tekrar öner."
                });
            }
            let chosen_time = act["time"].as_str().unwrap_or("").to_string();
            let chosen_date = act["date"].as_str().unwrap_or("").to_string();
            proposed.push(act);
            json!({
                "ok": true, "queued": true,
                "date": chosen_date, "time": chosen_time, "autoPickedSlot": auto_picked,
                "note": "Kullanıcı onay butonuna eklendi."
            })
        }
        "propose_add_week" => {
            let title = args["title"].as_str().unwrap_or("").trim();
            let date = args["date"].as_str().unwrap_or("");
            let end_date = args["endDate"].as_str().unwrap_or("");
            if title.is_empty() || date.is_empty() { return json!({ "ok": false, "error": "Başlık ve başlangıç tarihi gerekli." }); }
            let mut act = json!({ "op": "addWeek", "title": title, "date": date, "endDate": end_date });
            normalize_action_dates(&mut act);
            proposed.push(act);
            json!({ "ok": true, "queued": true })
        }
        "propose_delete_items" => {
            let valid_ids: HashSet<&str> = items.iter().map(|i| i.id.as_str()).collect();
            let mut count = 0usize;
            if let Some(ids) = args["itemIds"].as_array() {
                for id in ids.iter().filter_map(|v| v.as_str()) {
                    if valid_ids.contains(id) {
                        proposed.push(json!({ "op": "delete", "itemId": id }));
                        count += 1;
                    }
                }
            }
            if count == 0 {
                let sd = args["startDate"].as_str().unwrap_or("");
                let ed = args["endDate"].as_str().unwrap_or(sd);
                let tf = args["titleFilter"].as_str().unwrap_or("");
                if !sd.is_empty() {
                    proposed.push(json!({ "op": "deleteRange", "startDate": sd, "endDate": ed, "title": tf }));
                    count += 1;
                } else if !tf.is_empty() {
                    proposed.push(json!({ "op": "delete", "title": tf }));
                    count += 1;
                }
            }
            if count == 0 {
                return json!({ "ok": false, "error": "Eşleşen geçerli kayıt bulunamadı; önce search_calendar ile itemId bul." });
            }
            json!({ "ok": true, "queued": count, "note": "Silme önerileri kullanıcı onayına sunuldu." })
        }
        "propose_reschedule" => {
            let raw_date = args["newDate"].as_str().unwrap_or("");
            let norm_date = parse_flexible_date(raw_date).map(|d| d.format("%Y-%m-%d").to_string()).unwrap_or_else(|| raw_date.to_string());
            let raw_time = args["newTime"].as_str().unwrap_or("").trim();
            let time_hint = args["timeHint"].as_str().unwrap_or("").trim();
            let mut resolved_time = if parse_hm_to_min(raw_time).is_some() { raw_time.to_string() } else { String::new() };
            if resolved_time.is_empty() && !time_hint.is_empty() && !norm_date.is_empty() {
                if let Some(slot) = pick_best_free_slot(&norm_date, 60, time_hint, items, settings, profile) {
                    resolved_time = slot;
                }
            }
            let mut act = json!({
                "op": "update",
                "itemId": args["itemId"].as_str().unwrap_or(""),
                "title": args["title"].as_str().unwrap_or(""),
                "date": norm_date,
                "time": resolved_time
            });
            normalize_action_dates(&mut act);
            if !eligible_proposal(&act, received) {
                return json!({ "ok": false, "error": "Yeni tarih veya saat geçmişte kalıyor." });
            }
            let by_id: HashMap<&str, &Item> = items.iter().map(|i| (i.id.as_str(), i)).collect();
            let Some(resolved) = build_update_action(&act, items, &by_id, received) else {
                return json!({ "ok": false, "error": "Taşınacak kayıt bulunamadı; önce search_calendar ile kontrol et." });
            };
            let chosen_time = resolved["time"].as_str().unwrap_or("").to_string();
            let chosen_date = resolved["date"].as_str().unwrap_or("").to_string();
            proposed.push(resolved);
            json!({ "ok": true, "queued": true, "date": chosen_date, "time": chosen_time, "note": "Tek adımda güncelleme önerisi eklendi (içerik ve etiketler korunur)." })
        }
        "save_user_memory" => {
            let outcome = upsert_memory_detailed(profile, args["kind"].as_str().unwrap_or("fact"), args["text"].as_str().unwrap_or(""), "tool");
            json!({
                "ok": outcome.saved,
                "replaced": outcome.replaced,
                "relatedExistingMemories": outcome.related
            })
        }
        "forget_user_memory" => {
            let removed = forget_memories_matching(profile, args["query"].as_str().unwrap_or(""));
            json!({ "ok": true, "removed": removed })
        }
        _ => json!({ "ok": false, "error": "Bilinmeyen araç" }),
    }
}

// ==========================================================================
// 5. Turkish Date Scope, Deterministic Delete & JSON Parsing Helpers
// ==========================================================================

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
    let exact_or_verb = [
        "sil", "silin", "siler", "silme", "silelim",
        "kaldir", "kaldirin", "kaldirir",
        "temizle", "temizleyin", "iptal", "bosalt", "cikar", "cikarin",
    ];
    words.iter().any(|w| exact_or_verb.contains(w))
        || folded.contains("tam tersini")
        || folded.contains("geri al")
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
        // Require ALL keywords to match so "matematik dersini sil" never matches "Fizik dersi"
        keywords.iter().all(|kw| keyword_matches_haystack(kw, &hay))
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

/// Builds a single atomic `op: "update"` action preserving itemId, content, tags, priority & completed state.
fn build_update_action(a: &Value, items: &[Item], by_id: &HashMap<&str, &Item>, received: NaiveDateTime) -> Option<Value> {
    let explicit_id = a["itemId"].as_str().or_else(|| a["id"].as_str()).unwrap_or("").trim();
    let real = by_id.get(explicit_id).copied().or_else(|| {
        let want = tr_fold(a["title"].as_str().or_else(|| a["label"].as_str()).unwrap_or(""));
        if want.len() < 3 { return None; }
        items.iter().find(|it| tr_fold(&it.title).contains(&want))
    })?;

    let new_title = a["newTitle"].as_str().filter(|s| !s.trim().is_empty()).unwrap_or(&real.title);
    let new_date = a["date"].as_str().or_else(|| a["newDate"].as_str()).filter(|s| !s.trim().is_empty()).unwrap_or(&real.date);
    let new_time = a["time"].as_str().or_else(|| a["newTime"].as_str()).unwrap_or(&real.time);

    let mut upd = json!({
        "op": "update",
        "itemId": real.id,
        "title": new_title,
        "date": new_date,
        "time": new_time,
        "content": real.content,
        "priority": real.priority,
        "tags": real.tags,
        "shortLabel": real.short_label,
        "label": format!("{} ({}{})", new_title, format_tr_date(new_date), if new_time.is_empty() { String::new() } else { format!(" {new_time}") })
    });
    normalize_action_dates(&mut upd);
    if !eligible_proposal(&upd, received) { return None; }
    Some(upd)
}

fn sanitize_chat_actions(raw_acts: Vec<Value>, items: &[Item], db: &Database, received: NaiveDateTime) -> Vec<Value> {
    let by_id: HashMap<&str, &Item> = items.iter().map(|i| (i.id.as_str(), i)).collect();
    let mut seen: HashSet<String> = HashSet::new();
    let mut out = Vec::new();

    for mut a in raw_acts {
        let op = a["op"].as_str().unwrap_or("").trim().to_lowercase();
        if matches!(op.as_str(), "reschedule" | "move" | "tasi" | "update") {
            if let Some(upd) = build_update_action(&a, items, &by_id, received) {
                if seen.insert(format!("upd:{}:{}:{}", upd["itemId"], upd["date"], upd["time"])) {
                    out.push(upd);
                }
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

    fn sample_item(id: &str, title: &str, date: &str, time: &str, content: &str) -> Item {
        Item {
            id: id.to_string(),
            item_type: "event".to_string(),
            title: title.to_string(),
            content: content.to_string(),
            date: date.to_string(),
            time: time.to_string(),
            tags: vec!["ders".to_string()],
            source: "manual".to_string(),
            updated_at: String::new(),
            priority: 2,
            completed: false,
            short_label: title.chars().take(10).collect(),
            duration_min: 60,
        }
    }

    #[test]
    fn proposals_cannot_report_calendar_writes_but_keep_status_and_memory() {
        assert_ne!(proposal_reply("Tüm kayıtları sildim.".into(), &[]), "Tüm kayıtları sildim.");
        assert!(proposal_reply("Ekledim.".into(), &[json!({"op":"add"})]).contains("Önerileri"));
        assert_eq!(proposal_reply("Bugün 3 görevin tamamlandı.".into(), &[]), "Bugün 3 görevin tamamlandı.");
        assert_eq!(proposal_reply("Bu tercihini hafızana kaydettim.".into(), &[]), "Bu tercihini hafızana kaydettim.");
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
    }

    #[test]
    fn only_display_final_text() {
        for content in [Value::Null, json!(" "), json!("<think>partial"), json!("<think>done</think>")] {
            assert!(visible_answer(&json!({"message":{"content":content,"reasoning_content":"private"}})).is_empty());
        }
        assert_eq!(visible_answer(&json!({"message":{"content":"<think>hidden</think> OK"}})), "OK");
    }

    #[test]
    fn extracts_first_json_from_repeated_output() {
        let broken = concat!(
            r#"{"reply":"Final Haftası kaydını kaldırmak için aşağıdan onaylayabilirsin.","actions":[{"op":"delete","itemId":"item_1","label":"Final Haftası"}]}"#,
            "\n", r#"{"reply":"Tekrar eden kopya","actions":[{"op":"delete","itemId":"item_1"}]}"#
        );
        let obj = extract_json_object(broken).expect("should extract first valid JSON object");
        assert_eq!(obj["actions"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn resolves_next_week_and_turkish_time_windows() {
        let tue = NaiveDate::from_ymd_opt(2026, 12, 22).unwrap();
        let next_w = resolve_date_scope("haftaya tüm etkinlikleri sil", tue).unwrap();
        assert_eq!(next_w.start, NaiveDate::from_ymd_opt(2026, 12, 28).unwrap());
        assert_eq!(next_w.end, NaiveDate::from_ymd_opt(2027, 1, 3).unwrap());
        assert_eq!(resolve_tr_time_window("öğleden sonra"), Some((13 * 60, 17 * 60 + 30)));
        assert_eq!(resolve_tr_time_window("akşam"), Some((19 * 60, 22 * 60)));
    }

    #[test]
    fn deterministic_delete_does_not_overmatch_unrelated_items() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 22).unwrap();
        let items = vec![
            sample_item("1", "Matematik dersi", "2026-12-23", "10:00", ""),
            sample_item("2", "Fizik dersi", "2026-12-23", "13:00", ""),
        ];
        let (_, acts) = try_deterministic_delete("yarınki matematik dersini sil", &[], &items, today).unwrap();
        assert_eq!(acts.len(), 1);
        assert_eq!(acts[0]["itemId"], "1");
    }

    #[test]
    fn explicit_memories_skip_questions_and_report_related() {
        let mut prof = UserAiProfile::default();
        assert!(!extract_explicit_memories("Her gün kaç saat çalışmalıyım?", &mut prof));
        assert!(prof.memories.is_empty());

        assert!(extract_explicit_memories("Unutma: sabah 9'dan önce toplantı istemiyorum", &mut prof));
        let out = upsert_memory_detailed(&mut prof, "preference", "Sabah 8'de toplantı yapabilirim", "tool");
        assert!(out.saved);
        assert!(!out.related.is_empty());
    }

    #[test]
    fn vault_markdown_preserves_obsidian_subheadings() {
        let sample = format!(
            "# Aurora AI\n\n## Kişisel Hafıza\n- Test\n\n{MANUAL_NOTES_HEADER}\n> Bu bölüm senin...\n\nCuma akşamları boş kalsın.\n\n## Sınav Kurallarım\n- Gece 23 sonrası çalışma yok.\n"
        );
        let extracted = extract_manual_notes_from_md(&sample);
        assert!(extracted.contains("## Sınav Kurallarım"));
        assert!(extracted.contains("Gece 23 sonrası çalışma yok."));
    }

    #[test]
    fn tool_execution_validates_past_auto_slots_and_preserves_content_on_reschedule() {
        let mut prof = UserAiProfile::default();
        let mut proposed = Vec::new();
        let settings = UserSettings::default();
        let today = NaiveDate::from_ymd_opt(2026, 12, 22).unwrap();
        let now = today.and_hms_opt(12, 0, 0).unwrap();
        let existing = vec![
            sample_item("it_1", "Sunum", "2026-12-25", "13:00", "Çok önemli sunum notları"),
        ];

        // Past date rejected inside tool
        let bad = execute_local_tool(
            "propose_add_event",
            &json!({"title": "Geçmiş", "date": "2026-12-20", "time": "10:00"}),
            &existing, &settings, &mut prof, &mut proposed, today, now,
        );
        assert_eq!(bad["ok"], false);

        // Auto free-slot avoids 13:00-14:00 busy block on 2026-12-25 during "öğleden sonra"
        let good = execute_local_tool(
            "propose_add_event",
            &json!({"title": "Odak", "date": "2026-12-25", "timeHint": "öğleden sonra", "durationMin": 60}),
            &existing, &settings, &mut prof, &mut proposed, today, now,
        );
        assert_eq!(good["ok"], true);
        assert_eq!(good["autoPickedSlot"], true);
        assert_eq!(good["time"], "14:00");

        // Reschedule emits atomic op: "update" preserving content
        let resched = execute_local_tool(
            "propose_reschedule",
            &json!({"itemId": "it_1", "newDate": "2026-12-26", "newTime": "15:00"}),
            &existing, &settings, &mut prof, &mut proposed, today, now,
        );
        assert_eq!(resched["ok"], true);
        let upd = proposed.last().unwrap();
        assert_eq!(upd["op"], "update");
        assert_eq!(upd["itemId"], "it_1");
        assert_eq!(upd["content"], "Çok önemli sunum notları");
    }

    #[test]
    fn conditional_rag_skips_short_greetings() {
        assert!(!should_run_rag("merhaba"));
        assert!(!should_run_rag("teşekkürler"));
        assert!(should_run_rag("geçen ayki proje notlarımda ne yazıyordu?"));
    }
}

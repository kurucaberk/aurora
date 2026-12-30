use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const DEFAULT_MODEL: &str = "nvidia/nemotron-3.5-super-vl-120b-a12b";
pub const DEFAULT_GITHUB_REPO: &str = "kurucaberk/aurora";
pub const MAX_VISION_IMAGES: usize = 5;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    #[serde(rename = "type", default = "default_note_type")]
    pub item_type: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub date: String,
    #[serde(default)]
    pub time: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default = "default_source")]
    pub source: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default)]
    pub priority: i32,
    #[serde(default)]
    pub completed: bool,
    #[serde(default)]
    pub short_label: String,
    #[serde(default = "default_duration")]
    pub duration_min: i32,
}

fn default_note_type() -> String { "note".to_string() }
fn default_source() -> String { "manual".to_string() }
fn default_duration() -> i32 { 60 }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserSettings {
    #[serde(default)]
    pub name: String,
    #[serde(default = "default_role")]
    pub role: String,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub role_config: Value,
    #[serde(default)]
    pub nvidia_api_key: String,
    #[serde(default = "default_model")]
    pub nvidia_model: String,
    #[serde(default)]
    pub ai_personal_instructions: String,
    #[serde(default = "default_tone")]
    pub ai_tone: String,
    #[serde(default = "default_true")]
    pub ai_auto_organize: bool,
    #[serde(default = "default_true")]
    pub ai_ambient_enabled: bool,
    #[serde(default)]
    pub ai_key_verified: bool,
    #[serde(default)]
    pub has_api_key: bool,
    #[serde(default = "default_last_view")]
    pub last_view: String,
}

fn default_role() -> String { "student".to_string() }
fn default_theme() -> String { "system".to_string() }
fn default_model() -> String { DEFAULT_MODEL.to_string() }
fn default_tone() -> String { "balanced".to_string() }
fn default_true() -> bool { true }
fn default_last_view() -> String { "home".to_string() }

impl Default for UserSettings {
    fn default() -> Self {
        Self {
            name: String::new(),
            role: default_role(),
            theme: default_theme(),
            role_config: Value::Object(Map::new()),
            nvidia_api_key: String::new(),
            nvidia_model: default_model(),
            ai_personal_instructions: String::new(),
            ai_tone: default_tone(),
            ai_auto_organize: true,
            ai_ambient_enabled: true,
            ai_key_verified: false,
            has_api_key: false,
            last_view: default_last_view(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DrawerItem {
    pub id: String,
    #[serde(default = "default_drawer_cat")]
    pub category: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub domain: String,
    #[serde(default)]
    pub platform: String,
    #[serde(default)]
    pub image_file: String,
    #[serde(default)]
    pub created_date: String,
    #[serde(default)]
    pub created_time: String,
    #[serde(default)]
    pub created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_time: Option<String>,
    #[serde(rename = "_autoTitlePending", skip_serializing_if = "Option::is_none")]
    pub auto_title_pending: Option<bool>,
}

fn default_drawer_cat() -> String { "text".to_string() }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSessionSummary {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub group_name: String,
    #[serde(default)]
    pub trashed: bool,
    pub message_count: i64,
    pub preview: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub role: String,
    pub content: String,
    pub actions: Vec<Value>,
    pub images_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSessionDetail {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    pub messages: Vec<ChatMessage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FocusStats {
    #[serde(default)]
    pub date: String,
    #[serde(default)]
    pub minutes: i32,
    #[serde(default)]
    pub sessions: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedFile {
    pub id: String,
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopConfig {
    #[serde(default)]
    pub always_on_top: bool,
    #[serde(default = "default_true")]
    pub close_to_tray: bool,
    #[serde(default = "default_true")]
    pub notify_enabled: bool,
    #[serde(default = "default_true")]
    pub auto_backup: bool,
    #[serde(default)]
    pub mini_mode: bool,
    #[serde(default = "default_true")]
    pub clipboard_watch: bool,
    #[serde(default = "default_true")]
    pub eco_sleep_on_blur: bool,
    #[serde(default = "default_opacity")]
    pub opacity: i32,
    #[serde(default = "default_true")]
    pub auto_update_check: bool,
    #[serde(default)]
    pub window_size_customized: bool,
    #[serde(default = "default_win_w")]
    pub window_width: u32,
    #[serde(default = "default_win_h")]
    pub window_height: u32,
    #[serde(default = "default_repo")]
    pub github_repo: String,
    #[serde(default)]
    pub last_installed_version: String,
    #[serde(default)]
    pub v2_cleanup_reviewed: bool,
    #[serde(default)]
    pub just_updated: bool,
    #[serde(default)]
    pub pinned_files: Vec<PinnedFile>,
    #[serde(default)]
    pub focus_stats: FocusStats,
    #[serde(default)]
    pub focus_credit: (String, i32),
}

fn default_opacity() -> i32 { 100 }
fn default_win_w() -> u32 { 1380 }
fn default_win_h() -> u32 { 920 }
fn default_repo() -> String { DEFAULT_GITHUB_REPO.to_string() }

impl Default for DesktopConfig {
    fn default() -> Self {
        Self {
            always_on_top: false,
            close_to_tray: true,
            notify_enabled: true,
            auto_backup: true,
            mini_mode: false,
            clipboard_watch: true,
            eco_sleep_on_blur: true,
            opacity: 100,
            auto_update_check: true,
            window_size_customized: false,
            window_width: 1440,
            window_height: 840,
            github_repo: default_repo(),
            last_installed_version: String::new(),
            v2_cleanup_reviewed: false,
            just_updated: false,
            pinned_files: Vec::new(),
            focus_stats: FocusStats::default(),
            focus_credit: Default::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FullState {
    pub user_settings: UserSettings,
    pub items: Vec<Item>,
    pub habit_profile: Map<String, Value>,
    pub daily_ai_cache: Option<Value>,
    pub drawer_items: Vec<DrawerItem>,
}

pub fn utc_now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn normalize_priority(v: i64) -> i32 {
    match v {
        0..=3 => v as i32,
        _ => 0,
    }
}

pub fn normalize_duration(v: i64) -> i32 {
    v.clamp(15, 960) as i32
}

pub fn normalize_date(raw: &str) -> String {
    let s = raw.trim();
    let Some(slice) = s.get(..10) else { return String::new() };
    if chrono::NaiveDate::parse_from_str(slice, "%Y-%m-%d").is_ok() {
        slice.to_string()
    } else {
        String::new()
    }
}

pub fn normalize_time(raw: &str) -> String {
    let s = raw.trim().replace('.', ":");
    let mut parts = s.split(':');
    let (Some(h_str), Some(m_str), None) = (parts.next(), parts.next(), parts.next()) else {
        return String::new();
    };
    let (Ok(h), Ok(m)) = (h_str.parse::<u32>(), m_str.parse::<u32>()) else {
        return String::new();
    };
    if h <= 23 && m <= 59 {
        format!("{h:02}:{m:02}")
    } else {
        String::new()
    }
}

pub fn tr_fold(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            'I' | 'ı' | 'İ' | 'i' => out.push('i'),
            'Ğ' | 'ğ' => out.push('g'),
            'Ü' | 'ü' => out.push('u'),
            'Ş' | 'ş' => out.push('s'),
            'Ö' | 'ö' => out.push('o'),
            'Ç' | 'ç' => out.push('c'),
            '\u{0307}' => {}
            other => {
                for lc in other.to_lowercase() {
                    out.push(lc);
                }
            }
        }
    }
    out
}

#[test]
fn date_prefix_does_not_split_utf8() {
    assert_eq!(normalize_date("2026-12-01T08:15:00"), "2026-12-01");
    assert_eq!(normalize_date("2026-12-0ş"), "");
    assert_eq!(normalize_date("2025-02-29"), "");
}

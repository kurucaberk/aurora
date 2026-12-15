use crate::models::{normalize_date, normalize_time, utc_now_iso, DrawerItem};
use crate::paths::{atomic_write_bytes, atomic_write_text, AppPaths};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use chrono::Local;
use regex::Regex;
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;
use std::sync::Mutex;

const PLATFORM_MAP: &[(&str, &str)] = &[
    ("instagram.com", "Instagram"),
    ("instagr.am", "Instagram"),
    ("youtube.com", "YouTube"),
    ("youtu.be", "YouTube"),
    ("x.com", "X (Twitter)"),
    ("twitter.com", "X (Twitter)"),
    ("tiktok.com", "TikTok"),
    ("reddit.com", "Reddit"),
    ("linkedin.com", "LinkedIn"),
    ("github.com", "GitHub"),
    ("open.spotify.com", "Spotify"),
    ("pinterest.com", "Pinterest"),
    ("medium.com", "Medium"),
    ("eksisozluk.com", "Ekşi Sözlük"),
    ("sahibinden.com", "Sahibinden"),
    ("trendyol.com", "Trendyol"),
    ("hepsiburada.com", "Hepsiburada"),
    ("amazon.com", "Amazon"),
    ("wikipedia.org", "Wikipedia"),
    ("notion.so", "Notion"),
    ("figma.com", "Figma"),
    ("discord.com", "Discord"),
    ("t.me", "Telegram"),
    ("wa.me", "WhatsApp"),
];

pub struct DrawerStore {
    paths: AppPaths,
    lock: Mutex<()>,
}

impl DrawerStore {
    pub fn new(paths: AppPaths) -> Self {
        Self {
            paths,
            lock: Mutex::new(()),
        }
    }

    pub fn list(&self) -> Vec<DrawerItem> {
        let _g = self.lock.lock().unwrap();
        self.load_unlocked()
    }

    fn load_unlocked(&self) -> Vec<DrawerItem> {
        let Ok(raw) = fs::read_to_string(&self.paths.drawer_index_file) else {
            return Vec::new();
        };
        let mut items = serde_json::from_str::<Vec<DrawerItem>>(&raw).unwrap_or_default();
        items.sort_by(|a, b| {
            (&b.created_at, &b.created_date, &b.created_time)
                .cmp(&(&a.created_at, &a.created_date, &a.created_time))
        });
        items
    }

    fn save_unlocked(&self, items: &[DrawerItem]) -> Result<(), String> {
        let json = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
        atomic_write_text(&self.paths.drawer_index_file, &json).map_err(|e| e.to_string())?;
        self.export_markdown(items);
        Ok(())
    }

    pub fn export_markdown(&self, items: &[DrawerItem]) {
        let sections = [
            ("link", "Linkler.md", "# Çekmece — Kaydedilen Linkler"),
            ("image", "Gorseller.md", "# Çekmece — Kaydedilen Görseller"),
            ("text", "Metinler.md", "# Çekmece — Kaydedilen Metinler"),
        ];
        for (cat, fname, heading) in sections {
            let mut by_date: BTreeMap<String, Vec<&DrawerItem>> = BTreeMap::new();
            for it in items.iter().filter(|x| x.category == cat) {
                let d = if it.created_date.is_empty() {
                    "Tarihsiz".to_string()
                } else {
                    it.created_date.clone()
                };
                by_date.entry(d).or_default().push(it);
            }
            let mut lines = vec![heading.to_string(), String::new()];
            if by_date.is_empty() {
                lines.push("_Henüz kayıt yok._".to_string());
            } else {
                for (d, list) in by_date.into_iter().rev() {
                    lines.push(format!("## {d}"));
                    lines.push(String::new());
                    for it in list {
                        let t = &it.created_time;
                        let title = it.title.trim();
                        if cat == "link" {
                            let plat = if it.platform.is_empty() { "Web" } else { &it.platform };
                            lines.push(format!("- **{t}** [{title}]({}) `{plat}`", it.url));
                            if !it.note.trim().is_empty() {
                                lines.push(format!("  - {}", it.note.trim()));
                            }
                        } else if cat == "image" {
                            lines.push(format!("- **{t}** **{title}**"));
                            if !it.image_file.is_empty() {
                                lines.push(format!("  ![[Gorseller/{}]]", it.image_file));
                            }
                            if !it.note.trim().is_empty() {
                                lines.push(format!("  - {}", it.note.trim()));
                            }
                        } else {
                            lines.push(format!("- **{t}** **{title}**"));
                            if !it.content.trim().is_empty() && it.content.trim() != title {
                                for cl in it.content.trim().lines() {
                                    lines.push(format!("  > {cl}"));
                                }
                            }
                            if !it.note.trim().is_empty() {
                                lines.push(format!("  - _Not: {}_", it.note.trim()));
                            }
                        }
                    }
                    lines.push(String::new());
                }
            }
            let _ = atomic_write_text(&self.paths.drawer_dir.join(fname), &lines.join("\n"));
        }
    }

    pub fn add(&self, payload: &Value) -> Result<DrawerItem, String> {
        let _ = self.paths.ensure_structure();
        let now = Local::now();
        let created_date = {
            let d = normalize_date(payload.get("createdDate").and_then(|v| v.as_str()).unwrap_or(""));
            if d.is_empty() { now.format("%Y-%m-%d").to_string() } else { d }
        };
        let created_time = {
            let t = normalize_time(payload.get("createdTime").and_then(|v| v.as_str()).unwrap_or(""));
            if t.is_empty() { now.format("%H:%M").to_string() } else { t }
        };
        let created_at = utc_now_iso();
        let item_id = format!(
            "drw_{}_{:04x}",
            chrono::Utc::now().timestamp_millis(),
            chrono::Utc::now().timestamp_subsec_nanos() & 0xFFFF
        );

        let image_data_url = payload.get("imageDataUrl").and_then(|v| v.as_str()).unwrap_or("").trim();
        let raw_text = payload
            .get("text")
            .or_else(|| payload.get("content"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        let explicit_note = payload.get("note").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let explicit_title = payload.get("title").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();

        let item = if image_data_url.starts_with("data:image/") {
            let (_, b64_part) = image_data_url.split_once(',').ok_or("Geçersiz görsel verisi.")?;
            if b64_part.len() > 16_500_000 {
                return Err("Görsel boyutu 12 MB sınırını aşıyor.".to_string());
            }
            let img_bytes = B64.decode(b64_part.trim()).map_err(|_| "Geçersiz görsel verisi.")?;
            if img_bytes.len() > 12 * 1024 * 1024 {
                return Err("Görsel boyutu 12 MB sınırını aşıyor.".to_string());
            }
            let ext = detect_image_ext(&img_bytes)
                .ok_or("Desteklenmeyen görsel biçimi (PNG, JPEG, WebP veya GIF olmalı).")?;
            let stamp = now.format("%Y-%m-%d_%H%M%S");
            let tail: String = item_id.chars().rev().take(4).collect::<String>().chars().rev().collect();
            let img_name = format!("gorsel_{stamp}_{tail}.{ext}");
            atomic_write_bytes(&self.paths.images_dir.join(&img_name), &img_bytes)
                .map_err(|e| e.to_string())?;
            let title = if !explicit_title.is_empty() {
                explicit_title
            } else if !raw_text.is_empty() {
                raw_text.chars().take(72).collect()
            } else {
                format!("Görsel ({created_time})")
            };
            DrawerItem {
                id: item_id,
                category: "image".to_string(),
                title,
                content: raw_text.to_string(),
                note: explicit_note,
                url: String::new(),
                domain: String::new(),
                platform: "Görsel".to_string(),
                image_file: img_name,
                created_date,
                created_time,
                created_at,
                updated_at: None,
                updated_date: None,
                updated_time: None,
                auto_title_pending: None,
            }
        } else if let Some(url_str) = extract_first_url(raw_text) {
            let full_url = if url_str.to_lowercase().starts_with("http://")
                || url_str.to_lowercase().starts_with("https://")
            {
                url_str.to_string()
            } else {
                format!("https://{url_str}")
            };
            let (domain, platform) = detect_platform(&full_url);
            let surrounding = raw_text.replace(&url_str, "").trim().to_string();
            let title = if !explicit_title.is_empty() {
                explicit_title.chars().take(110).collect()
            } else if !surrounding.is_empty() {
                surrounding.chars().take(110).collect()
            } else {
                format!("{platform} Bağlantısı")
            };
            let note = if !explicit_note.is_empty() {
                explicit_note
            } else if !explicit_title.is_empty() && !surrounding.is_empty() {
                surrounding
            } else {
                String::new()
            };
            DrawerItem {
                id: item_id,
                category: "link".to_string(),
                title,
                content: raw_text.to_string(),
                note,
                url: full_url,
                domain,
                platform,
                image_file: String::new(),
                created_date,
                created_time,
                created_at,
                updated_at: None,
                updated_date: None,
                updated_time: None,
                auto_title_pending: None,
            }
        } else {
            if raw_text.is_empty() && explicit_title.is_empty() {
                return Err("Eklenecek link, görsel veya metin boş olamaz".to_string());
            }
            let first_line = raw_text.lines().next().unwrap_or("Metin Kaydı").trim();
            let title = if !explicit_title.is_empty() {
                explicit_title
            } else {
                first_line.chars().take(76).collect()
            };
            DrawerItem {
                id: item_id,
                category: "text".to_string(),
                title,
                content: raw_text.to_string(),
                note: explicit_note,
                url: String::new(),
                domain: String::new(),
                platform: "Metin".to_string(),
                image_file: String::new(),
                created_date,
                created_time,
                created_at,
                updated_at: None,
                updated_date: None,
                updated_time: None,
                auto_title_pending: None,
            }
        };

        let _g = self.lock.lock().unwrap();
        let mut items = self.load_unlocked();
        items.insert(0, item.clone());
        self.save_unlocked(&items)?;
        Ok(item)
    }

    pub fn update(&self, id: &str, partial: &Value) -> Result<Option<DrawerItem>, String> {
        let now = Local::now();
        let _g = self.lock.lock().unwrap();
        let mut items = self.load_unlocked();
        let mut updated_out = None;
        for it in items.iter_mut() {
            if it.id == id {
                if let Some(t) = partial.get("title").and_then(|v| v.as_str()) {
                    let clean: String = t.trim().chars().take(120).collect();
                    if !clean.is_empty() {
                        it.title = clean;
                        it.auto_title_pending = None;
                    }
                }
                if let Some(n) = partial.get("note").and_then(|v| v.as_str()) {
                    it.note = n.trim().to_string();
                }
                if let Some(c) = partial.get("content").and_then(|v| v.as_str()) {
                    it.content = c.trim().to_string();
                }
                if let Some(cat) = partial.get("category").and_then(|v| v.as_str()) {
                    if matches!(cat, "link" | "image" | "text") {
                        it.category = cat.to_string();
                    }
                }
                it.updated_at = Some(utc_now_iso());
                it.updated_date = Some(now.format("%Y-%m-%d").to_string());
                it.updated_time = Some(now.format("%H:%M").to_string());
                updated_out = Some(it.clone());
                break;
            }
        }
        if updated_out.is_some() {
            self.save_unlocked(&items)?;
        }
        Ok(updated_out)
    }

    pub fn delete(&self, id: &str) -> Result<bool, String> {
        let _g = self.lock.lock().unwrap();
        let items = self.load_unlocked();
        let mut removed: Option<DrawerItem> = None;
        let mut kept = Vec::with_capacity(items.len());
        for it in items {
            if it.id == id {
                removed = Some(it);
            } else {
                kept.push(it);
            }
        }
        let Some(rem) = removed else { return Ok(false) };
        if !rem.image_file.is_empty() {
            if let Some(safe) = Path::new(&rem.image_file).file_name() {
                let _ = fs::remove_file(self.paths.images_dir.join(safe));
            }
        }
        self.save_unlocked(&kept)?;
        Ok(true)
    }

    pub fn read_image_bytes(&self, raw_name: &str) -> Option<(Vec<u8>, &'static str)> {
        let safe = Path::new(raw_name).file_name()?.to_str()?;
        if safe != raw_name || safe.contains("..") {
            return None;
        }
        let target = self.paths.images_dir.join(safe);
        let bytes = fs::read(&target).ok()?;
        let mime = match target.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase().as_str() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "webp" => "image/webp",
            "gif" => "image/gif",
            _ => "application/octet-stream",
        };
        Some((bytes, mime))
    }
}

fn detect_image_ext(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("gif")
    } else {
        None
    }
}

fn extract_first_url(text: &str) -> Option<String> {
    let re = Regex::new(r"(?i)(https?://[^\s<>]+|\bwww\.[^\s<>]+\.[a-z]{2,}[^\s<>]*)").ok()?;
    let m = re.find(text)?;
    Some(m.as_str().trim_end_matches(|c| matches!(c, '.' | ',' | ')' | ';' | '!' | '?' | '\'' | '"')).to_string())
}

fn detect_platform(url_str: &str) -> (String, String) {
    let host = url::Url::parse(url_str)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_lowercase()))
        .unwrap_or_default();
    let clean = host.strip_prefix("www.").unwrap_or(&host).to_string();
    for (needle, label) in PLATFORM_MAP {
        if clean.contains(needle) {
            return (clean, (*label).to_string());
        }
    }
    let display = if clean.is_empty() { "Web".to_string() } else { clean.clone() };
    (if clean.is_empty() { "web".to_string() } else { clean }, display)
}

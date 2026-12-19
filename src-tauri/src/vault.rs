use crate::db::Database;
use crate::models::{normalize_date, normalize_priority, normalize_time, utc_now_iso, Item};
use crate::paths::{atomic_write_text, AppPaths};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

fn safe_filename(name: &str, max_len: usize) -> String {
    let mut out = String::new();
    let mut prev_space = false;
    for ch in name.chars() {
        let invalid = matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || ch.is_control();
        let c = if invalid || ch.is_whitespace() { ' ' } else { ch };
        if c == ' ' {
            if !prev_space && !out.is_empty() {
                out.push(' ');
            }
            prev_space = true;
        } else {
            out.push(c);
            prev_space = false;
        }
    }
    let trimmed = out.trim().trim_matches('.');
    let truncated: String = trimmed.chars().take(max_len).collect();
    let final_name = truncated.trim().trim_matches('.');
    if final_name.is_empty() {
        "Kayit".to_string()
    } else {
        final_name.to_string()
    }
}

fn yaml_escape(val: &str) -> String {
    let s = val
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace(['\r', '\n'], " ");
    format!("\"{s}\"")
}

pub fn item_to_markdown(item: &Item) -> String {
    let tur = if item.item_type == "event" { "etkinlik" } else { "not" };
    let mut lines = vec![
        "---".to_string(),
        format!("id: {}", item.id),
        format!("tur: {tur}"),
        format!("baslik: {}", yaml_escape(&item.title)),
        format!("tarih: {}", item.date),
        format!("saat: {}", yaml_escape(&item.time)),
        format!("onem: {}", item.priority),
        format!("tamamlandi: {}", if item.completed { "true" } else { "false" }),
    ];
    if item.tags.is_empty() {
        lines.push("etiketler: []".to_string());
    } else {
        lines.push("etiketler:".to_string());
        for t in &item.tags {
            lines.push(format!("  - {}", yaml_escape(t)));
        }
    }
    let updated_at = if item.updated_at.is_empty() {
        utc_now_iso()
    } else {
        item.updated_at.clone()
    };
    lines.push(format!("guncellendi: {}", yaml_escape(&updated_at)));
    lines.push("---".to_string());
    lines.push(String::new());
    lines.push(format!("# {}", item.title.trim()));
    if !item.content.trim().is_empty() && item.content.trim() != item.title.trim() {
        lines.push(String::new());
        lines.push(item.content.trim().to_string());
    }
    lines.push(String::new());
    lines.join("\n")
}

// Match only a complete front-matter ID, never prefixes or text in the note.
// Aurora writes the ID on the second line. Ignore large or malformed headers.
fn owns_file(path: &Path, id: &str) -> bool {
    if id.is_empty() || !crate::cleanup::ordinary(path).is_some_and(|m| m.is_file()) {
        return false;
    }
    let Ok(file) = fs::File::open(path) else { return false };
    let mut lines = BufReader::with_capacity(1024, file.take(65536)).lines();
    let Some(Ok(first)) = lines.next() else { return false };
    if first.trim_start_matches('\u{feff}').trim() != "---" { return false; }
    let mut matched = false;
    for line in lines {
        let Ok(line) = line else { return false };
        if line.trim() == "---" { return matched; }
        if let Some((k,v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("id") {
                if matched || v.trim().trim_matches(['"', '\'']) != id { return false; }
                matched = true;
            }
        }
    }
    false
}

fn find_vault_file_by_id(paths: &AppPaths, item_id: &str) -> Option<PathBuf> {
    for folder in [&paths.events_dir, &paths.notes_dir] {
        let Ok(entries) = fs::read_dir(folder) else { continue };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().is_some_and(|s| s == "md") && owns_file(&p, item_id) {
                return Some(p);
            }
        }
    }
    None
}

pub fn sync_item_to_vault(paths: &AppPaths, item: &Item) -> Option<PathBuf> {
    paths.ensure_structure().ok()?;
    let old = find_vault_file_by_id(paths, &item.id);
    write_item(paths, item, old.as_deref())
}

fn write_item(paths: &AppPaths, item: &Item, old: Option<&Path>) -> Option<PathBuf> {
    let dir = if item.item_type == "event" { &paths.events_dir } else { &paths.notes_dir };
    if !crate::cleanup::directory(dir) { return None; }
    let prefix = if item.date.is_empty() { String::new() } else { format!("{} - ", item.date) };
    let base = safe_filename(&format!("{prefix}{}", item.title), 68);
    let mut target = dir.join(format!("{base}.md"));
    let md = item_to_markdown(item);
    // Keep the existing suffix convention. A suffix collision is not permission
    // to overwrite another note, even if the titles and last four digits match.
    let suffix = item.id.chars().rev().filter(|c| c.is_ascii_alphanumeric())
        .take(4).collect::<Vec<_>>().into_iter().rev().collect::<String>();
    let suffix = if suffix.is_empty() { "2" } else { &suffix };
    let mut counter = 0u32;
    loop {
        if !target.try_exists().ok()? { break; }
        if owns_file(&target, &item.id) {
            atomic_write_text(&target, &md).ok()?;
            // Two differently cased paths can identify the same Windows file.
            return Some(target);
        }
        counter += 1;
        let label = if counter == 1 { suffix.to_string() } else { format!("{suffix}-{counter}") };
        target = dir.join(format!("{base} ({label}).md"));
    }
    let mut tmp = tempfile::NamedTempFile::new_in(dir).ok()?;
    tmp.write_all(md.as_bytes()).ok()?;
    tmp.as_file().sync_all().ok()?;
    tmp.persist_noclobber(&target).ok()?;
    if let Some(previous) = old.filter(|path| owns_file(path, &item.id)) {
        let _ = fs::remove_file(previous);
    }
    Some(target)
}

pub fn remove_item_from_vault(paths: &AppPaths, item_id: &str) {
    if let Some(p) = find_vault_file_by_id(paths, item_id) {
        let _ = fs::remove_file(p);
    }
}

struct ParsedMd {
    id: String,
    item_type: String,
    title: String,
    content: String,
    date: String,
    time: String,
    tags: Vec<String>,
    priority: i32,
    completed: bool,
    mtime_secs: f64,
}

fn parse_markdown_file(md_path: &Path, default_type: &str) -> Option<ParsedMd> {
    let raw = fs::read_to_string(md_path).ok()?;
    let mtime_secs = fs::metadata(md_path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);

    let mut meta: HashMap<String, String> = HashMap::new();
    let mut tags: Vec<String> = Vec::new();
    let mut body = raw.as_str();

    let text = raw.trim_start_matches('\u{feff}');
    if let Some(rest) = text.strip_prefix("---\n").or_else(|| text.strip_prefix("---\r\n")) {
        let mut offset = 0;
        let end = rest.split_inclusive('\n').find(|line| {
            if line.trim() == "---" { return true; }
            offset += line.len();
            false
        });
        if let Some(delimiter) = end {
            let fm = &rest[..offset];
            body = rest[offset + delimiter.len()..].trim();
            let mut in_tags = false;
            for line in fm.lines() {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                if in_tags && trimmed.starts_with("- ") {
                    let t = trimmed[2..].trim().trim_matches('"').trim_matches('\'');
                    if !t.is_empty() {
                        tags.push(t.to_string());
                    }
                    continue;
                }
                if let Some((k, v)) = line.split_once(':') {
                    let kl = k.trim().to_lowercase();
                    let vl = v.trim();
                    in_tags = kl == "etiketler" && vl.is_empty();
                    if !in_tags && vl != "[]" {
                        meta.insert(kl, vl.trim_matches('"').trim_matches('\'').to_string());
                    }
                }
            }
        }
    }

    let body_lines: Vec<&str> = body.lines().collect();
    let (heading_title, body_text) = if let Some(first) = body_lines.first() {
        if let Some(h) = first.strip_prefix("# ") {
            (h.trim().to_string(), body_lines[1..].join("\n").trim().to_string())
        } else {
            (String::new(), body.trim().to_string())
        }
    } else {
        (String::new(), String::new())
    };

    let stem = md_path.file_stem().and_then(|s| s.to_str()).unwrap_or("Kayit").to_string();
    let title = meta
        .get("baslik")
        .filter(|s| !s.is_empty())
        .cloned()
        .or_else(|| if heading_title.is_empty() { None } else { Some(heading_title) })
        .unwrap_or(stem);

    let tur = meta.get("tur").map(|s| s.to_lowercase()).unwrap_or_default();
    let item_type = match tur.as_str() {
        "etkinlik" | "event" => "event".to_string(),
        "not" | "note" => "note".to_string(),
        _ => default_type.to_string(),
    };
    let done_str = meta.get("tamamlandi").map(|s| s.to_lowercase()).unwrap_or_default();
    let completed = matches!(done_str.as_str(), "true" | "1" | "evet" | "yes");
    let priority = normalize_priority(meta.get("onem").and_then(|s| s.parse::<i64>().ok()).unwrap_or(0));

    Some(ParsedMd {
        id: meta.get("id").cloned().unwrap_or_default(),
        item_type,
        title,
        content: body_text,
        date: normalize_date(meta.get("tarih").map(|s| s.as_str()).unwrap_or("")),
        time: normalize_time(meta.get("saat").map(|s| s.as_str()).unwrap_or("")),
        tags,
        priority,
        completed,
        mtime_secs,
    })
}

fn iso_to_epoch(iso: &str) -> f64 {
    chrono::DateTime::parse_from_rfc3339(iso)
        .map(|dt| dt.timestamp() as f64)
        .unwrap_or(0.0)
}

pub fn sync_vault_with_db(paths: &AppPaths, db: &Database) -> Value {
    let _ = paths.ensure_structure();
    let db_items: HashMap<String, Item> = db.list_items().into_iter().map(|i| (i.id.clone(), i)).collect();
    let mut seen_ids: HashSet<String> = HashSet::new();
    let mut exported = 0usize;
    let mut imported = 0usize;
    let mut updated_from_md = 0usize;

    for (folder, default_type) in [(&paths.events_dir, "event"), (&paths.notes_dir, "note")] {
        let Ok(entries) = fs::read_dir(folder) else { continue };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|s| s.to_str()) != Some("md") {
                continue;
            }
            let Some(parsed) = parse_markdown_file(&p, default_type) else {
                continue;
            };
            if !parsed.id.is_empty() {
                if let Some(db_it) = db_items.get(&parsed.id) {
                    seen_ids.insert(parsed.id.clone());
                    let db_ts = iso_to_epoch(&db_it.updated_at);
                    if parsed.mtime_secs > db_ts + 3.0 {
                        let patch = json!({
                            "type": parsed.item_type,
                            "title": parsed.title,
                            "content": parsed.content,
                            "date": parsed.date,
                            "time": parsed.time,
                            "tags": parsed.tags,
                            "priority": parsed.priority,
                            "completed": parsed.completed
                        });
                        if db.update_item(&parsed.id, &patch).is_ok() {
                            updated_from_md += 1;
                        }
                    }
                    continue;
                }
            }
            if parsed.id.is_empty() {
                let raw = json!({
                    "type": parsed.item_type,
                    "title": parsed.title,
                    "content": parsed.content,
                    "date": parsed.date,
                    "time": parsed.time,
                    "tags": parsed.tags,
                    "priority": parsed.priority,
                    "completed": parsed.completed,
                    "source": "vault"
                });
                if let Ok(new_it) = db.upsert_item(&raw, None) {
                    seen_ids.insert(new_it.id.clone());
                    let _ = atomic_write_text(&p, &item_to_markdown(&new_it));
                    imported += 1;
                }
            }
        }
    }

    for (id, item) in &db_items {
        // The scan above already established that this ID is missing.
        if !seen_ids.contains(id) && write_item(paths, item, None).is_some() {
            exported += 1;
        }
    }

    json!({
        "ok": true,
        "exported": exported,
        "imported": imported,
        "updatedFromVault": updated_from_md,
        "vaultDir": paths.vault_dir.to_string_lossy()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_title_and_suffix_do_not_overwrite_other_notes() {
        let tmp = tempfile::tempdir().unwrap();
        let paths = AppPaths::test_paths(tmp.path());
        paths.ensure_structure().unwrap();
        let plain = paths.notes_dir.join("Plan.md");
        fs::write(&plain, "# Plan\nid: a1234").unwrap();
        for id in ["a1234", "ab1234", "abc1234", "a12345"] {
            let item = crate::db::sanitize_item(&json!({"title":"Plan","content":id}), Some(id));
            let p = sync_item_to_vault(&paths,&item).unwrap();
            assert!(owns_file(&p, id));
            assert!(!owns_file(&p, "a"));
            assert_eq!(sync_item_to_vault(&paths,&item).unwrap(),p);
        }
        remove_item_from_vault(&paths,"a1234");
        assert!(find_vault_file_by_id(&paths,"a1234").is_none());
        for id in ["ab1234","abc1234","a12345"] {
            let p = find_vault_file_by_id(&paths,id).unwrap();
            assert_eq!(parse_markdown_file(&p,"note").unwrap().content,id);
        }
        assert_eq!(fs::read_to_string(plain).unwrap(),"# Plan\nid: a1234");
    }

    #[test]
    fn front_matter_ends_on_a_delimiter_line_only() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("Plan.md");
        fs::write(&p,"\u{feff}---\r\nid: note\r\nbaslik: A---B\r\n---\r\n# A---B\r\nMetin").unwrap();
        let parsed = parse_markdown_file(&p, "note").unwrap();
        assert_eq!(parsed.title, "A---B");
        assert_eq!(parsed.content, "Metin");
        assert!(owns_file(&p, "note"));
    }
}

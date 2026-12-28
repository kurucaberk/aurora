mod automation;
mod annual;
use crate::models::{
    normalize_date, normalize_duration, normalize_priority, normalize_time, tr_fold, utc_now_iso,
    ChatMessage, ChatSessionDetail, ChatSessionSummary, Item, UserSettings, DEFAULT_MODEL,
};
use crate::paths::AppPaths;
use crate::secrets::{is_masked_key, SecretStore};
use chrono::{Datelike, Local, NaiveDate, NaiveDateTime, TimeDelta};
use regex::Regex;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

pub struct Database {
    paths: AppPaths,
    conn: Mutex<Connection>,
}

impl Database {
    pub fn vault_dir(&self) -> &std::path::Path {
        &self.paths.vault_dir
    }

    pub fn open(paths: AppPaths, secrets: &SecretStore) -> Result<Self, String> {
        paths.ensure_structure().map_err(|e| e.to_string())?;
        let conn = Connection::open(&paths.db_path).map_err(|e| format!("SQLite açılamadı: {e}"))?;
        conn.busy_timeout(std::time::Duration::from_secs(10))
            .map_err(|e| e.to_string())?;
        conn.execute_batch(
            r#"
            PRAGMA journal_mode=WAL;
            PRAGMA synchronous=FULL;
            PRAGMA temp_store=MEMORY;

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

            CREATE TABLE IF NOT EXISTS routine_rules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                pattern TEXT NOT NULL,
                identity TEXT NOT NULL UNIQUE,
                enabled INTEGER NOT NULL DEFAULT 1,
                through TEXT NOT NULL DEFAULT '',
                report TEXT NOT NULL DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS chat_sessions (
                id TEXT PRIMARY KEY,
                title TEXT,
                created_at TEXT,
                updated_at TEXT
            );

            CREATE TABLE IF NOT EXISTS chat_organization (
                session_id TEXT PRIMARY KEY REFERENCES chat_sessions(id) ON DELETE CASCADE,
                group_name TEXT NOT NULL DEFAULT '',
                trashed INTEGER NOT NULL DEFAULT 0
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
            CREATE INDEX IF NOT EXISTS idx_items_annual ON items(date) WHERE source GLOB 'annual:*';
            CREATE INDEX IF NOT EXISTS idx_items_updated ON items(updated_at DESC);
            "#,
        )
        .map_err(|e| format!("SQLite şema hatası: {e}"))?;

        let existing_cols = table_columns(&conn, "items");
        if !existing_cols.contains("priority") {
            let _ = conn.execute("ALTER TABLE items ADD COLUMN priority INTEGER DEFAULT 0", []);
        }
        if !existing_cols.contains("completed") {
            let _ = conn.execute("ALTER TABLE items ADD COLUMN completed INTEGER DEFAULT 0", []);
        }
        if !existing_cols.contains("short_label") {
            let _ = conn.execute("ALTER TABLE items ADD COLUMN short_label TEXT DEFAULT ''", []);
        }
        if !existing_cols.contains("duration_min") {
            let _ = conn.execute("ALTER TABLE items ADD COLUMN duration_min INTEGER DEFAULT 60", []);
        }

        let defaults: [(&str, &str); 10] = [
            ("name", ""),
            ("role", "student"),
            ("theme", "system"),
            ("roleConfig", "{}"),
            ("nvidiaModel", DEFAULT_MODEL),
            ("aiPersonalInstructions", ""),
            ("aiTone", "balanced"),
            ("aiAutoOrganize", "1"),
            ("aiAmbientEnabled", "1"),
            ("lastView", "home"),
        ];
        for (k, v) in defaults {
            let _ = conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
                params![k, v],
            );
        }

        let legacy_sql_key: Option<String> = conn
            .query_row("SELECT value FROM settings WHERE key = 'nvidiaApiKey'", [], |r| r.get(0))
            .optional()
            .unwrap_or(None);
        if let Some(k) = legacy_sql_key {
            let trimmed = k.trim();
            if trimmed.is_empty() || is_masked_key(trimmed) || !secrets.get_api_key().is_empty()
                || secrets.set_api_key(trimmed).is_ok() {
                let _ = conn.execute("DELETE FROM settings WHERE key = 'nvidiaApiKey'", []);
            }
        }

        Ok(Self {
            paths,
            conn: Mutex::new(conn),
        })
    }

    // Calendar, theme and local inference need preferences only. Never hold the
    // SQLite lock while calling the OS credential store.
    pub fn preferences(&self) -> UserSettings {
        let conn = self.conn.lock().unwrap();
        let mut s = UserSettings::default();
        if let Ok(mut stmt) = conn.prepare_cached("SELECT key, value FROM settings WHERE key <> 'nvidiaApiKey'") {
            if let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
                for (k, v) in rows.flatten() {
                    match k.as_str() {
                        "name" => s.name = v,
                        "role" => s.role = v,
                        "theme" => s.theme = v,
                        "roleConfig" => {
                            s.role_config = serde_json::from_str(&v).unwrap_or_else(|_| json!({}));
                        }
                        "aiPersonalInstructions" => s.ai_personal_instructions = v,
                        "aiTone" => s.ai_tone = v,
                        "aiAutoOrganize" => {
                            let low = v.trim().to_lowercase();
                            s.ai_auto_organize = !matches!(low.as_str(), "false" | "0" | "no" | "off");
                        }
                        "aiAmbientEnabled" => {
                            let low = v.trim().to_lowercase();
                            s.ai_ambient_enabled = !matches!(low.as_str(), "false" | "0" | "no" | "off");
                        }
                        "lastView" => s.last_view = v,
                        _ => {}
                    }
                }
            }
        }
        s.nvidia_model = DEFAULT_MODEL.to_string();
        s
    }

    pub fn get_settings(&self, secrets: &SecretStore) -> UserSettings {
        let mut s = self.preferences();
        let (mask, verified) = secrets.masked_status();
        s.has_api_key = !mask.is_empty();
        s.ai_key_verified = verified;
        s.nvidia_api_key = mask;
        s
    }

    pub fn update_settings(&self, payload: &Map<String, Value>, secrets: &SecretStore) -> Result<(UserSettings, bool), String> {
        let mut updates: Vec<(String, String)> = Vec::new();
        let mut ai_profile_changed = false;
        let mut new_api_key: Option<String> = None;

        for (k, v) in payload {
            match k.as_str() {
                "name" | "role" | "theme" => {
                    if let Some(s) = v.as_str() {
                        if k == "role" {
                            ai_profile_changed = true;
                        }
                        updates.push((k.clone(), s.to_string()));
                    }
                }
                "roleConfig" => {
                    ai_profile_changed = true;
                    let json_s = if v.is_object() {
                        serde_json::to_string(v).unwrap_or_else(|_| "{}".to_string())
                    } else {
                        "{}".to_string()
                    };
                    updates.push((k.clone(), json_s));
                }
                "nvidiaApiKey" => {
                    if let Some(s) = v.as_str() {
                        new_api_key = Some(s.trim().to_string());
                    }
                }
                "aiPersonalInstructions" => {
                    ai_profile_changed = true;
                    let trimmed: String = v.as_str().unwrap_or("").trim().chars().take(500).collect();
                    updates.push((k.clone(), trimmed));
                }
                "aiTone" => {
                    ai_profile_changed = true;
                    let tone = v.as_str().unwrap_or("balanced").trim().to_lowercase();
                    let valid = match tone.as_str() {
                        "concise" | "motivating" | "formal" => tone,
                        _ => "balanced".to_string(),
                    };
                    updates.push((k.clone(), valid));
                }
                "aiAutoOrganize" | "aiAmbientEnabled" => {
                    let b = v.as_bool().unwrap_or(true);
                    updates.push((k.clone(), if b { "1" } else { "0" }.to_string()));
                }
                "lastView" => {
                    let lv = v.as_str().unwrap_or("home").trim().to_lowercase();
                    if matches!(
                        lv.as_str(),
                        "home" | "calendar" | "notes" | "holidays" | "vision" | "ai-profile" | "aurora-ai" | "settings"
                    ) {
                        updates.push((k.clone(), lv));
                    }
                }
                _ => {}
            }
        }
        updates.push(("nvidiaModel".to_string(), DEFAULT_MODEL.to_string()));

        let mut key_changed = false;
        if let Some(nk) = new_api_key {
            if !is_masked_key(&nk) {
                let changed = if nk.is_empty() {
                    !secrets.masked_status().0.is_empty()
                } else {
                    nk != secrets.passive_key()
                };
                if changed {
                    secrets.set_api_key(&nk)?;
                    secrets.set_verified_hash("");
                    key_changed = !nk.is_empty();
                }
            }
        }

        {
            let conn = self.conn.lock().unwrap();
            for (k, v) in &updates {
                conn.execute(
                    "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    params![k, v],
                )
                .map_err(|e| e.to_string())?;
            }
            if key_changed {
                let _ = conn.execute("DELETE FROM settings WHERE key = 'nvidiaApiKey'", []);
            }
            if ai_profile_changed {
                let today = Local::now().format("%Y-%m-%d").to_string();
                let _ = conn.execute(
                    "DELETE FROM ai_cache WHERE cache_date IN ('ambient_v4', ?1)",
                    params![today],
                );
            }
        }

        Ok((self.get_settings(secrets), key_changed))
    }

    fn query_items(&self, clause: &'static str, args: impl rusqlite::Params) -> Vec<Item> {
        let conn = self.conn.lock().unwrap();
        let sql = format!("SELECT id, type, title, content, date, time, tags, source, updated_at,
            priority, completed, short_label, COALESCE(duration_min, 60) FROM items {clause}");
        let Ok(mut stmt) = conn.prepare_cached(&sql) else { return Vec::new() };
        let Ok(rows) = stmt.query_map(args, row_to_item) else { return Vec::new() };
        rows.flatten().collect()
    }

    pub fn list_items(&self) -> Vec<Item> {
        self.query_items("ORDER BY updated_at DESC", [])
    }

    // Keep the same order as list_items, including ties. Conflict resolution can
    // require a past day plus four upcoming days without loading the gap.
    pub fn calendar_items(&self, start: &str, end: &str, extra: Option<&str>) -> Vec<Item> {
        let items = self.query_items(
            "WHERE date BETWEEN ?1 AND ?2 OR date = ?3 OR source GLOB 'annual:*'
             ORDER BY updated_at DESC, rowid ASC",
            params![start, end, extra],
        );
        let mut visible = Vec::with_capacity(items.len());
        for item in items {
            if item.source.starts_with("annual:") {
                annual::project(&item,start,end,extra,&mut visible);
            }
            let date = item.date.as_str();
            if (date >= start && date <= end) || Some(date) == extra { visible.push(item); }
        }
        visible
    }

    pub fn active_context(&self) -> Vec<Item> {
        self.query_items("WHERE COALESCE(completed, 0) = 0 ORDER BY updated_at DESC, rowid ASC LIMIT 28", [])
    }

    pub fn unscheduled_count(&self) -> usize {
        self.conn.lock().unwrap().query_row(
            "SELECT COUNT(*) FROM items WHERE (date = '' OR date IS NULL) AND COALESCE(completed, 0) = 0",
            [], |row| row.get(0),
        ).unwrap_or_default()
    }

    pub fn reminders_at(&self, date: &str, time: &str) -> Vec<(String, String)> {
        let conn = self.conn.lock().unwrap();
        let Ok(mut stmt) = conn.prepare_cached(
            "SELECT id, COALESCE(title, 'Başlıksız Kayıt'), COALESCE(source,'') FROM items
             WHERE date = ?1 AND time = ?2 AND COALESCE(completed, 0) = 0 ORDER BY rowid"
        ) else { return Vec::new() };
        let Ok(rows) = stmt.query_map(params![date, time], |r|
            Ok((r.get(0)?, annual::display_title(r.get(1)?, &r.get::<_,String>(2)?,date))))
            else { return Vec::new() };
        rows.flatten().collect()
    }

    pub fn item_exists(&self, id: &str) -> bool {
        self.conn.lock().unwrap().query_row(
            "SELECT EXISTS(SELECT 1 FROM items WHERE id = ?1)", [id], |r| r.get(0),
        ).unwrap_or(false)
    }

    pub fn get_item(&self, id: &str) -> Option<Item> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, COALESCE(duration_min, 60)
             FROM items WHERE id = ?1",
            params![id],
            row_to_item,
        )
        .optional()
        .ok()
        .flatten()
    }

    pub fn upsert_item(&self, raw: &Value, explicit_id: Option<&str>) -> Result<Item, String> {
        let item = local_enrich_item(sanitize_item(raw, explicit_id));
        let conn = self.conn.lock().unwrap();
        Self::write_item(&conn, &item)?;
        Ok(item)
    }

    pub fn create_week(&self, week: &Value) -> Result<Vec<Item>, String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let added = Self::insert_week(&tx, week)?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(added)
    }

    fn insert_week(tx: &Connection, week: &Value) -> Result<Vec<Item>, String> {
        let start = week_start(week).ok_or("Geçersiz hafta aralığı.")?;
        let title = week["title"].as_str().unwrap_or_default().trim();
        let folded = tr_fold(title);
        let mut added = Vec::new();
        {
            let mut query = tx.prepare(
                "SELECT title FROM items WHERE date=?1 AND type='event' AND COALESCE(time,'')=''"
            ).map_err(|e| e.to_string())?;
            for offset in 0..7 {
                let date = (start + TimeDelta::days(offset)).to_string();
                let existing = query.query_map([&date], |row| row.get::<_,String>(0))
                    .map_err(|e| e.to_string())?.collect::<Result<Vec<_>,_>>().map_err(|e| e.to_string())?;
                if existing.iter().any(|name| tr_fold(name.trim()) == folded) { continue; }
                let id: String = tx.query_row("SELECT 'item_' || lower(hex(randomblob(16)))", [], |r| r.get(0))
                    .map_err(|e| e.to_string())?;
                let item = sanitize_item(&json!({
                    "type":"event", "source":"ai-hub", "title":title, "shortLabel":title, "date":date
                }), Some(&id));
                Self::write_item(tx, &item)?;
                added.push(item);
            }
        }
        Ok(added)
    }

    fn write_item(conn: &Connection, item: &Item) -> Result<(), String> {
        let tags_json = serde_json::to_string(&item.tags).unwrap_or_else(|_| "[]".to_string());
        conn.execute(
            "INSERT OR REPLACE INTO items
             (id, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, duration_min)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                item.id,
                item.item_type,
                item.title,
                item.content,
                item.date,
                item.time,
                tags_json,
                item.source,
                item.updated_at,
                item.priority,
                if item.completed { 1 } else { 0 },
                item.short_label,
                item.duration_min
            ],
        )
        .map_err(|e| e.to_string())?;
        let today = Local::now().format("%Y-%m-%d").to_string();
        let _ = conn.execute("DELETE FROM ai_cache WHERE cache_date = ?1", params![today]);
        Ok(())
    }

    // AI move buttons can outlive their source item or the availability check.
    // Compare the original schedule and recheck overlaps before changing only its time.
    fn move_event(&self, id: &str, patch: &Value) -> Result<Item, String> {
        let date = normalize_date(patch["date"].as_str().unwrap_or(""));
        let time = normalize_time(patch["time"].as_str().unwrap_or(""));
        let start = NaiveDateTime::parse_from_str(&format!("{date} {time}"), "%Y-%m-%d %H:%M")
            .map_err(|_| "Tarih veya saat geçersiz.")?;
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut item = tx.query_row(
            "SELECT id,type,title,content,date,time,tags,source,updated_at,priority,completed,short_label,COALESCE(duration_min,60)
             FROM items WHERE id=?1", [id], row_to_item
        ).map_err(|_| "Kayıt bulunamadı.")?;
        let from = &patch["moveFrom"];
        if item.completed || item.item_type != "event" || from["date"] != item.date
            || from["time"] != item.time || from["updatedAt"] != item.updated_at {
            return Err("Kayıt değişti. Yeni bir öneri iste.".into());
        }
        if start <= Local::now().naive_local() {
            return Err("Bu saat geçti.".into());
        }
        let end = start + TimeDelta::minutes(i64::from(item.duration_min));
        let occupied: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM items WHERE id <> ?1
             AND date BETWEEN date(?2,'-1 day') AND date(?3)
             AND ((COALESCE(time,'')='' AND type='event' AND COALESCE(completed,0)=0
                   AND datetime(date) < datetime(?3) AND datetime(date,'+1 day') > datetime(?2))
               OR (time <> '' AND datetime(date || ' ' || time) < datetime(?3)
                   AND datetime(date || ' ' || time, '+' || COALESCE(duration_min,60) || ' minutes') > datetime(?2))))",
            params![id,start.to_string(),end.to_string()], |r| r.get(0)
        ).map_err(|e| e.to_string())?;
        if occupied { return Err("Bu saatte başka bir kaydın var.".into()); }
        item.date = date;
        item.time = time;
        item.updated_at = utc_now_iso();
        tx.execute("UPDATE items SET date=?1,time=?2,updated_at=?3 WHERE id=?4",
            params![item.date,item.time,item.updated_at,id]).map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM ai_cache WHERE cache_date IN (?1,'ambient_v4')",
            [Local::now().date_naive().to_string()]).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(item)
    }

    // The home card can be stale after an AI move or a calendar edit.
    // Only the completion flag belongs to the chain. Never rewrite other fields.
    fn complete_habit(&self, id: &str, expected: &Value) -> Result<Item, String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut item = tx.query_row(
            "SELECT id,type,title,content,date,time,tags,source,updated_at,priority,completed,short_label,COALESCE(duration_min,60)
             FROM items WHERE id=?1", [id], row_to_item
        ).optional().map_err(|e| e.to_string())?.ok_or("Etkinlik bulunamadı.")?;
        if item.item_type != "event" || expected["date"] != item.date || expected["title"] != item.title {
            return Err("Etkinlik değişti. Takvimi kontrol et.".into());
        }
        if !item.completed {
            item.updated_at = utc_now_iso();
            let count = tx.execute("UPDATE items SET completed = 1, updated_at = ?1 WHERE id = ?2",
                params![item.updated_at, id]).map_err(|e| e.to_string())?;
            if count != 1 { return Err("Etkinlik güncellenemedi.".into()); }
            tx.execute("DELETE FROM ai_cache WHERE cache_date IN (?1, 'ambient_v4')",
                [Local::now().date_naive().to_string()]).map_err(|e| e.to_string())?;
            item.completed = true;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(item)
    }

    pub fn update_item(&self, id: &str, partial: &Value) -> Result<Item, String> {
        if let Some(expected) = partial.get("completeHabit") { return self.complete_habit(id, expected); }
        if partial.get("moveFrom").is_some() { return self.move_event(id, partial); }
        let Some(existing) = self.get_item(id) else {
            return Err("Kayıt bulunamadı".to_string());
        };
        let mut merged = serde_json::to_value(&existing).unwrap_or_else(|_| json!({}));
        if let (Some(dst), Some(src)) = (merged.as_object_mut(), partial.as_object()) {
            for (k, v) in src {
                dst.insert(k.clone(), v.clone());
            }
            dst.insert("updatedAt".to_string(), Value::String(utc_now_iso()));
        }
        let item = sanitize_item(&merged, Some(id));
        let tags_json = serde_json::to_string(&item.tags).unwrap_or_else(|_| "[]".to_string());
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE items SET type=?1, title=?2, content=?3, date=?4, time=?5, tags=?6, source=?7,
             updated_at=?8, priority=?9, completed=?10, short_label=?11, duration_min=?12 WHERE id=?13",
            params![
                item.item_type,
                item.title,
                item.content,
                item.date,
                item.time,
                tags_json,
                item.source,
                item.updated_at,
                item.priority,
                if item.completed { 1 } else { 0 },
                item.short_label,
                item.duration_min,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        if existing.completed != item.completed {
            let today = Local::now().format("%Y-%m-%d").to_string();
            let _ = conn.execute("DELETE FROM ai_cache WHERE cache_date = ?1", params![today]);
        }
        Ok(item)
    }

    pub fn delete_item(&self, id: &str) -> Result<bool, String> {
        let conn = self.conn.lock().unwrap();
        let n = conn
            .execute("DELETE FROM items WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        if n > 0 {
            let today = Local::now().format("%Y-%m-%d").to_string();
            let _ = conn.execute("DELETE FROM ai_cache WHERE cache_date = ?1", params![today]);
        }
        Ok(n > 0)
    }

    pub fn update_item_enrichment(&self, id: &str, short_label: &str, tags: &[String], priority: i32) {
        let conn = self.conn.lock().unwrap();
        let tags_json = serde_json::to_string(tags).unwrap_or_else(|_| "[]".to_string());
        let _ = conn.execute(
            "UPDATE items SET short_label = ?1, tags = ?2, priority = ?3 WHERE id = ?4",
            params![short_label, tags_json, normalize_priority(priority as i64), id],
        );
    }

    pub fn get_habit_profile(&self) -> Map<String, Value> {
        let conn = self.conn.lock().unwrap();
        let mut map = Map::new();
        if let Ok(mut stmt) = conn.prepare("SELECT key, value FROM habit_profile") {
            if let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
                for (k, v) in rows.flatten() {
                    let parsed = serde_json::from_str::<Value>(&v).unwrap_or(Value::String(v));
                    map.insert(k, parsed);
                }
            }
        }
        map
    }

    pub fn update_habit_profile(&self, payload: &Map<String, Value>) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        for (k, v) in payload {
            let v_str = if v.is_string() {
                v.as_str().unwrap_or("").to_string()
            } else {
                serde_json::to_string(v).unwrap_or_default()
            };
            conn.execute(
                "INSERT INTO habit_profile (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![k, v_str],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn get_ai_cache(&self, key: &str) -> Option<Value> {
        let conn = self.conn.lock().unwrap();
        let raw: Option<String> = conn
            .query_row("SELECT payload FROM ai_cache WHERE cache_date = ?1", params![key], |r| r.get(0))
            .optional()
            .ok()
            .flatten();
        raw.and_then(|s| serde_json::from_str(&s).ok())
    }

    pub fn set_ai_cache(&self, key: &str, val: &Value) {
        let conn = self.conn.lock().unwrap();
        if let Ok(s) = serde_json::to_string(val) {
            let _ = conn.execute(
                "INSERT INTO ai_cache (cache_date, payload) VALUES (?1, ?2) ON CONFLICT(cache_date) DO UPDATE SET payload = excluded.payload",
                params![key, s],
            );
        }
    }

    pub fn list_chat_sessions(&self, limit: i64) -> Vec<ChatSessionSummary> {
        let conn = self.conn.lock().unwrap();
        let mut out = Vec::new();
        if let Ok(mut stmt) = conn.prepare(
            "SELECT s.id, s.title, s.created_at, s.updated_at,
                    (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id) AS cnt,
                    COALESCE((SELECT substr(content,1,90) FROM chat_messages m WHERE m.session_id = s.id ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1), '') AS prev,
                    COALESCE(o.group_name,''), COALESCE(o.trashed,0)
             FROM chat_sessions s LEFT JOIN chat_organization o ON o.session_id=s.id
             ORDER BY s.updated_at DESC LIMIT ?1",
        ) {
            if let Ok(rows) = stmt.query_map(params![limit], |r| {
                let prev_full: String = r.get(5)?;
                Ok(ChatSessionSummary {
                    id: r.get(0)?,
                    title: r.get::<_, Option<String>>(1)?.unwrap_or_else(|| "Yeni Sohbet".to_string()),
                    created_at: r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                    updated_at: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                    group_name: r.get(6)?,
                    trashed: r.get(7)?,
                    message_count: r.get(4)?,
                    preview: prev_full.chars().take(90).collect(),
                })
            }) {
                for row in rows.flatten() {
                    out.push(row);
                }
            }
        }
        out
    }

    pub fn create_chat_session(&self, title: &str) -> Result<ChatSessionSummary, String> {
        let now = utc_now_iso();
        let sid = format!(
            "chat_{}_{:06x}",
            chrono::Utc::now().timestamp_millis(),
            (chrono::Utc::now().timestamp_subsec_nanos() & 0xFFFFFF)
        );
        let clean: String = title.trim().chars().take(80).collect();
        let final_title = if clean.is_empty() { "Yeni Sohbet".to_string() } else { clean };
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?4)",
            params![sid, final_title, now, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(ChatSessionSummary {
            id: sid,
            title: final_title,
            created_at: now.clone(),
            updated_at: now,
            group_name: String::new(),
            trashed: false,
            message_count: 0,
            preview: String::new(),
        })
    }

    pub fn get_chat_session(&self, session_id: &str) -> Option<ChatSessionDetail> {
        let conn = self.conn.lock().unwrap();
        let srow: (String, String, String, String) = conn
            .query_row(
                "SELECT id, COALESCE(title, 'Yeni Sohbet'), COALESCE(created_at, ''), COALESCE(updated_at, '')
                 FROM chat_sessions WHERE id = ?1",
                params![session_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()
            .ok()
            .flatten()?;
        let mut messages = Vec::new();
        if let Ok(mut stmt) = conn.prepare(
            "SELECT id, role, COALESCE(content, ''), COALESCE(actions_json, '[]'), COALESCE(images_count, 0), COALESCE(created_at, '')
             FROM chat_messages WHERE session_id = ?1 ORDER BY created_at ASC, rowid ASC",
        ) {
            if let Ok(rows) = stmt.query_map(params![session_id], |r| {
                let acts_str: String = r.get(3)?;
                let acts = serde_json::from_str::<Vec<Value>>(&acts_str).unwrap_or_default();
                Ok(ChatMessage {
                    id: r.get(0)?,
                    role: r.get(1)?,
                    content: r.get(2)?,
                    actions: acts,
                    images_count: r.get(4)?,
                    created_at: r.get(5)?,
                })
            }) {
                for m in rows.flatten() {
                    messages.push(m);
                }
            }
        }
        Some(ChatSessionDetail {
            id: srow.0,
            title: srow.1,
            created_at: srow.2,
            updated_at: srow.3,
            messages,
        })
    }

    pub fn rename_chat_session(&self, session_id: &str, title: &str) -> Result<bool, String> {
        let clean: String = title.trim().chars().take(80).collect();
        if clean.is_empty() {
            return Err("Başlık boş olamaz".to_string());
        }
        let conn = self.conn.lock().unwrap();
        let n = conn
            .execute("UPDATE chat_sessions SET title = ?1 WHERE id = ?2", params![clean, session_id])
            .map_err(|e| e.to_string())?;
        Ok(n > 0)
    }

    // Only matching ids leave SQLite's owner. Never copy transcripts to the webview for filtering.
    pub fn search_chats(&self, query: &str, trash: bool) -> Result<Vec<String>,String> {
        let needle = tr_fold(query.trim());
        if needle.chars().count()<2 { return Ok(vec![]); }
        let conn = self.conn.lock().map_err(|_| "Veritabanı meşgul.")?;
        let mut stmt = conn.prepare("SELECT m.session_id,m.content FROM chat_messages m
            LEFT JOIN chat_organization o ON o.session_id=m.session_id
            WHERE COALESCE(o.trashed,0)=?1 ORDER BY m.session_id").map_err(|e| e.to_string())?;
        let mut matches = Vec::new();
        let mut rows = stmt.query([trash]).map_err(|e|e.to_string())?;
        while let Some(row) = rows.next().map_err(|e|e.to_string())? {
            let id: String = row.get(0).map_err(|e|e.to_string())?;
            if matches.last() == Some(&id) { continue; }
            if let Ok(body) = row.get::<_,String>(1) {
                if tr_fold(&body).contains(&needle) { matches.push(id); }
            }
        }
        Ok(matches)
    }

    pub fn organize_chats(&self, ids: &[String], op: &str, group: &str) -> Result<(), String> {
        let name = group.trim();
        if ids.is_empty() || name.chars().count() > 36 || name.chars().any(char::is_control) {
            return Err("Sohbetleri ve grup adını kontrol et.".into());
        }
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e|e.to_string())?;
        for id in ids {
            let trash: bool = tx.query_row("SELECT COALESCE(o.trashed,0) FROM chat_sessions s
                LEFT JOIN chat_organization o ON o.session_id=s.id WHERE s.id=?1",[id],|r| r.get(0))
                .map_err(|_|"Sohbet artık mevcut değil.")?;
            match op {
                "trash" | "restore" => {
                    tx.execute("INSERT INTO chat_organization(session_id,trashed) VALUES (?1,?2)
                        ON CONFLICT(session_id) DO UPDATE SET trashed=excluded.trashed",
                        params![id,op=="trash"]).map_err(|e|e.to_string())?;
                }
                "group" if !trash => {
                    tx.execute("INSERT INTO chat_organization(session_id,group_name) VALUES (?1,?2)
                        ON CONFLICT(session_id) DO UPDATE SET group_name=excluded.group_name",
                        params![id,name]).map_err(|e|e.to_string())?;
                }
                "purge" if trash => {
                    for sql in ["DELETE FROM chat_messages WHERE session_id=?1",
                                "DELETE FROM chat_organization WHERE session_id=?1",
                                "DELETE FROM chat_sessions WHERE id=?1"] {
                        tx.execute(sql, [id]).map_err(|e|e.to_string())?;
                    }
                }
                _ => return Err("Bu işlem seçili sohbetlere uygulanamaz.".into()),
            }
        }
        tx.commit().map_err(|e|e.to_string())
    }

    pub fn set_generated_title(&self, id: &str, expected: &str, title: &str) -> Result<bool,String> {
        // A user edit or trash operation while the model was running wins.
        let n = self.conn.lock().unwrap().execute("UPDATE chat_sessions SET title=?1 WHERE id=?2 AND title=?3
            AND NOT EXISTS(SELECT 1 FROM chat_organization WHERE session_id=?2 AND trashed=1)",
            params![title,id,expected]).map_err(|e|e.to_string())?;
        Ok(n > 0)
    }

    pub fn delete_chat_session(&self, session_id: &str) -> Result<bool, String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM chat_organization WHERE session_id = ?1", [session_id]).map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM chat_messages WHERE session_id = ?1", [session_id])
            .map_err(|e| e.to_string())?;
        let n = tx.execute("DELETE FROM chat_sessions WHERE id = ?1", [session_id])
            .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(n > 0)
    }

    pub fn append_chat_turn(
        &self,
        session_id: &str,
        user_text: &str,
        assistant_reply: &str,
        actions: &[Value],
        images_count: usize,
    ) -> Option<Value> {
        if session_id.trim().is_empty() {
            return None;
        }
        // A turn is one transaction. rowid is the tie-breaker for equal timestamps.
        let mut conn = self.conn.lock().ok()?;
        let tx = conn.transaction().ok()?;
        let meta = Self::write_turn(&tx, session_id, user_text, assistant_reply, actions, images_count)?;
        tx.commit().ok()?;
        Some(meta)
    }

    fn write_turn(tx: &Connection, session_id: &str, user_text: &str, assistant_reply: &str,
                  actions: &[Value], images_count: usize) -> Option<Value> {
        let acts_json = serde_json::to_string(actions).ok()?;
        let now = utc_now_iso();
        let token: String = tx.query_row("SELECT lower(hex(randomblob(16)))", [], |r| r.get(0)).ok()?;
        let existing_title: Option<String> = tx
            .query_row("SELECT COALESCE(title,'') FROM chat_sessions WHERE id = ?1", [session_id], |r| r.get(0))
            .optional().ok()?;

        let auto_title: String = user_text
            .lines()
            .next()
            .unwrap_or("")
            .trim()
            .chars()
            .take(52)
            .collect();
        let fallback_title = if auto_title.is_empty() {
            "Görsel Analizi".to_string()
        } else {
            auto_title
        };

        let title_out = existing_title
            .filter(|t| !t.is_empty() && t != "Yeni Sohbet")
            .unwrap_or(fallback_title);
        tx.execute(
            "INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)
             ON CONFLICT(id) DO UPDATE SET title=excluded.title, updated_at=excluded.updated_at",
            params![session_id, title_out, now],
        ).ok()?;
        tx.execute(
            "INSERT INTO chat_messages (id, session_id, role, content, actions_json, images_count, created_at)
             VALUES (?1, ?2, 'user', ?3, '[]', ?4, ?5),
                    (?6, ?2, 'assistant', ?7, ?8, 0, ?5)",
            params![format!("msg_{token}u"), session_id, user_text, images_count as i64, now,
                    format!("msg_{token}a"), assistant_reply, acts_json],
        ).ok()?;
        Some(json!({ "id": session_id, "title": title_out, "updatedAt": now }))
    }

    // Persist the result and both chat messages in the same transaction as the items.
    // Only locally recognized commands reach this method. Model proposals cannot issue receipts.
    pub fn calendar_turn(&self, session: &str, message: &str, plan: Option<&Value>)
        -> Result<(Value, Vec<Item>, Vec<String>), String>
    {
        if session.trim().is_empty() { return Err("Sohbet bulunamadı.".into()); }
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut added = Vec::new();
        let mut removed = Vec::new();
        let mut actions = Vec::new();
        // Resolve the user's request under the same lock as the write and undo receipt.
        let mut duration = 60;
        let mut explanation = String::new();
        let routine_plan;
        let plan = if plan.is_some_and(|p| p["op"] == "routine") {
            let now = Local::now().naive_local();
            let items = {
                let mut stmt = tx.prepare(
                    "SELECT id,type,title,content,date,time,tags,source,updated_at,priority,completed,short_label,COALESCE(duration_min,60)
                     FROM items WHERE date BETWEEN ?1 AND ?2"
                ).map_err(|e| e.to_string())?;
                let from = now.date() - TimeDelta::days(crate::routine::WINDOW);
                let through = now.date() + TimeDelta::days(1);
                let rows = stmt.query_map(params![from.to_string(), through.to_string()], row_to_item)
                    .map_err(|e| e.to_string())?;
                rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?
            };
            let instructions: String = tx.query_row(
                "SELECT value FROM settings WHERE key='aiPersonalInstructions'", [], |row| row.get(0)
            ).optional().map_err(|e| e.to_string())?.unwrap_or_default();
            match crate::routine::booking(message, &items, now, &instructions) {
                Ok(booking) => {
                    duration = booking.duration;
                    explanation = format!(" {}", booking.reason);
                    routine_plan = json!({"op":"addEvent","title":booking.title,
                        "date":booking.date.to_string(),"time":booking.time});
                    Some(&routine_plan)
                }
                Err(reason) => {
                    let meta = Self::write_turn(&tx, session, message, &reason, &[], 0)
                        .ok_or("Sohbet kaydedilemedi.")?;
                    tx.commit().map_err(|e| e.to_string())?;
                    return Ok((json!({"session":meta,"reply":reason,"actions":[],"added":[],"removed":[]}), added, removed));
                }
            }
        } else { plan };
        let reply = if plan.is_some_and(|p| p["op"] == "automation") {
            automation::command(&tx, message, Local::now().naive_local(), &mut added, &mut actions)
                .map_err(|e| e.to_string())?
        } else if let Some(plan) = plan.filter(|p| p["op"] == "annualPrompt") {
            let (kind, example) = match plan["kind"].as_str() {
                Some("birthday") => ("birthday","15 Mayıs 10:30 Annemin doğum günü"),
                Some("anniversary") => ("anniversary","12 Haziran 11:00 Evlilik yıl dönümümüz"),
                _ => ("reminder","3 Mart 09:00 Sigorta yenileme"),
            };
            let title = plan["title"].as_str().unwrap_or("").trim();
            let start = plan["startDate"].as_str().and_then(|s| NaiveDate::parse_from_str(s,"%Y-%m-%d").ok());
            let time = normalize_time(plan["time"].as_str().unwrap_or(""));
            if title.chars().count()>160 { return Err("Başlığı kısaltır mısın?".into()); }
            actions.push(json!({"op":"annualPrompt","kind":kind,"title":title,"time":time,
                "startDate":start.map(|d|d.to_string()),"allDay":plan["allDay"]==true,
                "yearlessLeap":plan["yearlessLeap"]==true,"askTime":plan["askTime"]==true}));
            match (start,title.is_empty()) {
                (Some(day),false) => format!("“{title}” için başlangıç tarihi {}. Hangi saatte hatırlatayım? “Tüm gün” de diyebilirsin.",day.format("%d.%m.%Y")),
                (Some(_),true) => "Hangi başlıkla kaydedeyim?".to_owned(),
                (None,false) => format!("“{title}” için başlangıç tarihi ne olsun?"),
                (None,true) => format!("Hangi tarihte, neyi hatırlatayım? Örneğin “{example}” yazabilirsin."),
            }
        } else if let Some(plan) = plan.filter(|p| p["op"] == "addEvent" || p["op"] == "annual") {
            let date = plan["date"].as_str().ok_or("Tarihi belirt.")?;
            let time = plan["time"].as_str().ok_or("Saati belirt.")?;
            let title = plan["title"].as_str().unwrap_or("").trim();
            let all_day = plan["op"] == "annual" && plan["allDay"] == true && time.is_empty();
            let clock = if all_day { "00:00" } else { time };
            let start = NaiveDateTime::parse_from_str(&format!("{date} {clock}"), "%Y-%m-%d %H:%M")
                .map_err(|_| "Tarih veya saat geçersiz.")?;
            let now = Local::now().naive_local();
            if title.is_empty() || title.chars().count() > 160 || start.date() < now.date() || (!all_day && start <= now) {
                return Err("Etkinliğin adını ve saatini kontrol et.".into());
            }
            let yearly = plan["op"] == "annual";
            let source = if yearly { annual::source(plan,start.date())? } else { "ai-hub".to_owned() };
            let exists: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM items WHERE type='event' AND date=?1 AND time=?2 AND title=?3
                 AND (?4='ai-hub' OR source=?4))",
                params![date,time,title,source], |r| r.get(0)).map_err(|e| e.to_string())?;
            if !exists {
                let id: String = tx.query_row("SELECT 'item_' || lower(hex(randomblob(16)))", [], |r| r.get(0))
                    .map_err(|e| e.to_string())?;
                let item = sanitize_item(&json!({"type":"event","date":date,"time":time,"title":title,"durationMin":duration,"source":source}), Some(&id));
                Self::write_item(&tx, &item)?;
                added.push(item);
            }
            actions.push(json!({"op":"savedEvent","title":title,"date":date,"time":time,"created":added}));
            if exists { format!("“{title}” bu saatte zaten takviminde.") }
            else if yearly {
                let name = annual::display_title(title.to_owned(), &source,date);
                let when = if all_day { "tüm gün".to_owned() } else { format!("saat {time}") };
                format!("“{name}” her yıl takviminde. Sıradaki tarih {} {when}.",start.format("%d.%m.%Y"))
            }
            else { format!("“{title}” etkinliğini {} saat {time} için ekledim.{explanation}", start.format("%d.%m.%Y")) }
        } else if let Some(week) = plan {
            added = Self::insert_week(&tx, week)?;
            // Whitelist fields. Never copy arbitrary model-supplied fields into a receipt.
            actions.push(json!({"op":"savedWeek", "date":week["date"], "endDate":week["endDate"],
                "title":week["title"], "created":added}));
            if added.is_empty() {
                "Bu hafta zaten işaretli. Yeni kayıt eklemedim.".to_owned()
            } else {
                format!("{} için takvime {} gün ekledim.", week["title"].as_str().unwrap_or_default(), added.len())
            }
        } else {
            let last: Option<String> = tx.query_row(
                "SELECT COALESCE(actions_json,'[]') FROM chat_messages
                 WHERE session_id=?1 AND role='assistant' ORDER BY rowid DESC LIMIT 1",
                [session], |r| r.get(0)).optional().map_err(|e| e.to_string())?;
            let previous: Value = serde_json::from_str(last.as_deref().unwrap_or("[]")).unwrap_or_default();
            let receipt = &previous[0];
            let automation = receipt["op"] == "savedAutomation";
            if automation {
                let id = receipt["ruleId"].as_i64().ok_or("Kural bulunamadı.")?;
                tx.execute("UPDATE routine_rules SET enabled=0 WHERE id=?1",[id]).map_err(|e| e.to_string())?;
            }
            if automation || receipt["op"] == "savedWeek" || receipt["op"] == "savedEvent" {
                if let Some(created) = receipt["created"].as_array() {
                    for snapshot in created.iter().take(7) {
                        let Some(id) = snapshot["id"].as_str() else {continue};
                        let current = tx.query_row(
                            "SELECT id,type,title,content,date,time,tags,source,updated_at,priority,completed,short_label,duration_min
                             FROM items WHERE id=?1 AND source=?2", params![id, if automation { "automation" } else {
                                 snapshot["source"].as_str().filter(|s| receipt["op"] == "savedEvent" && annual::is_annual(s)).unwrap_or("ai-hub")
                             }], row_to_item)
                            .optional().map_err(|e| e.to_string())?;
                        if current.is_some_and(|item| json!(item) == *snapshot) {
                            let n = tx.execute("DELETE FROM items WHERE id=?1", [id]).map_err(|e| e.to_string())?;
                            if n == 1 { removed.push(id.to_owned()); }
                        }
                    }
                }
            }
            if automation {
                format!("Otomasyonu durdurdum. Bu işlemle eklenen ve sonradan değiştirilmemiş {} kaydı kaldırdım.", removed.len())
            } else if removed.is_empty() {
                "Geri alabileceğim bir kayıt bulamadım. Hiçbir şeyi silmedim. Hangi kaydı kastediyorsun?".to_owned()
            } else {
                format!("Son eklediğim {} kaydı kaldırdım. Önceden var olan ve sonradan düzenlenen kayıtları korudum.", removed.len())
            }
        };
        if !added.is_empty() || !removed.is_empty() {
            tx.execute("DELETE FROM ai_cache WHERE cache_date IN (?1,'ambient_v4')",
                [Local::now().format("%Y-%m-%d").to_string()]).map_err(|e| e.to_string())?;
        }
        let meta = Self::write_turn(&tx, session, message, &reply, &actions, 0)
            .ok_or("Sohbet kaydedilemedi.")?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok((json!({"session":meta, "reply":reply, "actions":actions, "added":added, "removed":removed}), added, removed))
    }

    pub fn create_backup(&self, max_keep: usize) -> Result<PathBuf, String> {
        fs::create_dir_all(&self.paths.backup_dir).map_err(|e| e.to_string())?;
        let stamp = chrono::Utc::now().format("%Y-%m-%d_%H%M%S_%f").to_string();
        let dest = self.paths.backup_dir.join(format!("aurora-db-{stamp}.db"));
        let tmp = dest.with_extension("partial");
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        options.open(&tmp).map_err(|e| e.to_string())?;
        let publish = || -> Result<(), String> {
            let mut dst = Connection::open(&tmp).map_err(|e| e.to_string())?;
            {
                let conn = self.conn.lock().map_err(|_| "Veritabanı kilidi alınamadı".to_owned())?;
                let backup = rusqlite::backup::Backup::new(&conn, &mut dst).map_err(|e| e.to_string())?;
                backup.run_to_completion(256, std::time::Duration::from_millis(1), None)
                    .map_err(|e| e.to_string())?;
            }
            let check: String = dst.query_row("PRAGMA quick_check", [], |r| r.get(0))
                .map_err(|e| e.to_string())?;
            if check != "ok" { return Err("Yedek doğrulanamadı".into()); }
            dst.close().map_err(|(_, e)| e.to_string())?;
            fs::rename(&tmp, &dest).map_err(|e| e.to_string())
        };
        if let Err(error) = publish() {
            let _ = fs::remove_file(&tmp);
            return Err(error);
        }
        if let Ok(entries) = fs::read_dir(&self.paths.backup_dir) {
            let mut files: Vec<PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| {
                    p.file_name()
                        .and_then(|s| s.to_str())
                        .map(|n| n.starts_with("aurora-db-") && n.ends_with(".db"))
                        .unwrap_or(false)
                })
                .collect();
            files.sort_by(|a, b| {
                let ma = fs::metadata(a).and_then(|m| m.modified()).ok();
                let mb = fs::metadata(b).and_then(|m| m.modified()).ok();
                mb.cmp(&ma)
            });
            for old in files.into_iter().filter(|p| p != &dest).skip(max_keep.saturating_sub(1)) {
                let _ = fs::remove_file(old);
            }
        }
        Ok(dest)
    }

    pub fn export_json_string(&self, secrets: &SecretStore) -> String {
        let mut settings = self.get_settings(secrets);
        settings.nvidia_api_key.clear();
        let items = self.list_items();
        let payload = json!({
            "app": "Aurora",
            "version": 3,
            "exportedAt": utc_now_iso(),
            "userSettings": settings,
            "items": items
        });
        serde_json::to_string_pretty(&payload).unwrap_or_else(|_| "{}".to_string())
    }

    pub fn export_ics_string(&self) -> String {
        let items = self.list_items();
        build_ics_calendar(&items)
    }

    pub fn import_json(&self, body: &Value, secrets: &SecretStore) -> Result<(usize, usize), String> {
        let Some(obj) = body.as_object() else {
            return Err("Geçersiz yedek dosyası (JSON)".to_string());
        };
        if let Some(settings_val) = obj.get("userSettings").and_then(|v| v.as_object()) {
            let mut allowed = Map::new();
            for k in ["name", "role", "theme", "roleConfig"] {
                if let Some(v) = settings_val.get(k) {
                    allowed.insert(k.to_string(), v.clone());
                }
            }
            if !allowed.is_empty() {
                let _ = self.update_settings(&allowed, secrets);
            }
        }
        let mut imported = 0usize;
        if let Some(arr) = obj.get("items").and_then(|v| v.as_array()) {
            for raw in arr.iter().take(5000) {
                if raw.is_object() && self.upsert_item(raw, None).is_ok() {
                    imported += 1;
                }
            }
        }
        let total = self.conn.lock().unwrap()
            .query_row("SELECT COUNT(*) FROM items", [], |row| row.get::<_, usize>(0))
            .map_err(|e| e.to_string())?;
        Ok((imported, total))
    }

    pub fn import_ics(&self, ics_text: &str) -> Result<(usize, usize, usize), String> {
        let parsed = parse_ics_calendar(ics_text);
        if parsed.is_empty() {
            return Err("Dosyada geçerli takvim etkinliği (VEVENT) bulunamadı.".to_string());
        }
        let mut seen: HashSet<(String, String, String)> = self
            .list_items()
            .into_iter()
            .map(|it| (tr_fold(&it.title), it.date, it.time))
            .collect();
        let mut imported = 0usize;
        let mut skipped = 0usize;
        for ev in parsed.iter().take(5000) {
            let key = (tr_fold(&ev.title), ev.date.clone(), ev.time.clone());
            if seen.contains(&key) {
                skipped += 1;
                continue;
            }
            seen.insert(key);
            if let Ok(val) = serde_json::to_value(ev) {
                if self.upsert_item(&val, Some(&ev.id)).is_ok() {
                    imported += 1;
                }
            }
        }
        Ok((imported, skipped, parsed.len()))
    }
}

fn table_columns(conn: &Connection, table: &str) -> HashSet<String> {
    let mut set = HashSet::new();
    let sql = format!("PRAGMA table_info({table})");
    if let Ok(mut stmt) = conn.prepare(&sql) {
        if let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(1)) {
            for c in rows.flatten() {
                set.insert(c);
            }
        }
    }
    set
}

fn row_to_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<Item> {
    let tags_raw: String = row.get::<_, Option<String>>(6)?.unwrap_or_default();
    let tags = serde_json::from_str::<Vec<String>>(&tags_raw).unwrap_or_default();
    let completed_i: i64 = row.get::<_, Option<i64>>(10)?.unwrap_or(0);
    Ok(Item {
        id: row.get(0)?,
        item_type: row.get::<_, Option<String>>(1)?.unwrap_or_else(|| "note".to_string()),
        title: row.get::<_, Option<String>>(2)?.unwrap_or_else(|| "Başlıksız Kayıt".to_string()),
        content: row.get::<_, Option<String>>(3)?.unwrap_or_default(),
        date: row.get::<_, Option<String>>(4)?.unwrap_or_default(),
        time: row.get::<_, Option<String>>(5)?.unwrap_or_default(),
        tags,
        source: row.get::<_, Option<String>>(7)?.unwrap_or_else(|| "manual".to_string()),
        updated_at: row.get::<_, Option<String>>(8)?.unwrap_or_default(),
        priority: normalize_priority(row.get::<_, Option<i64>>(9)?.unwrap_or(0)),
        completed: completed_i != 0,
        short_label: row.get::<_, Option<String>>(11)?.unwrap_or_default().trim().to_string(),
        duration_min: normalize_duration(row.get::<_, Option<i64>>(12)?.unwrap_or(60)),
    })
}

// Never expand untrusted chat actions into an arbitrary range.
pub fn week_start(week: &Value) -> Option<NaiveDate> {
    if week["op"] != "addWeek" || !week["time"].as_str().unwrap_or("").is_empty() { return None; }
    let title = week["title"].as_str()?.trim();
    if title.is_empty() || title.chars().count() > 100 { return None; }
    let start = NaiveDate::parse_from_str(week["date"].as_str()?, "%Y-%m-%d").ok()?;
    let end = start.checked_add_signed(TimeDelta::days(6))?;
    (start.weekday() == chrono::Weekday::Mon && start.to_string() == week["date"].as_str()?
        && end.to_string() == week["endDate"].as_str()?).then_some(start)
}

pub fn sanitize_item(raw: &Value, explicit_id: Option<&str>) -> Item {
    let content = raw.get("content").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let mut title = raw.get("title").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    if title.is_empty() {
        let first: String = content.lines().next().unwrap_or("").trim().chars().take(60).collect();
        title = if first.is_empty() { "Başlıksız Kayıt".to_string() } else { first };
    }

    let tags: Vec<String> = match raw.get("tags") {
        Some(Value::Array(arr)) => arr
            .iter()
            .filter_map(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect(),
        Some(Value::String(s)) => s
            .split(',')
            .map(|x| x.trim().to_string())
            .filter(|x| !x.is_empty())
            .collect(),
        _ => Vec::new(),
    };

    let id = explicit_id
        .map(|s| s.to_string())
        .or_else(|| raw.get("id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).map(|s| s.to_string()))
        .unwrap_or_else(|| {
            format!(
                "item_{}_{:04x}",
                chrono::Utc::now().timestamp_millis(),
                chrono::Utc::now().timestamp_subsec_nanos() & 0xFFFF
            )
        });

    let item_type = match raw.get("type").and_then(|v| v.as_str()) {
        Some("event") => "event".to_string(),
        _ => "note".to_string(),
    };

    let source = raw
        .get("source")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("manual")
        .to_string();

    let updated_at = raw
        .get("updatedAt")
        .or_else(|| raw.get("updated_at"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(utc_now_iso);

    let priority = normalize_priority(raw.get("priority").and_then(|v| v.as_i64()).unwrap_or(0));
    let completed = raw.get("completed").and_then(|v| v.as_bool()).unwrap_or(false);
    let short_label: String = raw
        .get("shortLabel")
        .or_else(|| raw.get("short_label"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .chars()
        .take(18)
        .collect();
    let duration_min = normalize_duration(
        raw.get("durationMin")
            .or_else(|| raw.get("duration_min"))
            .and_then(|v| v.as_i64())
            .unwrap_or(60),
    );

    Item {
        id,
        item_type,
        title,
        content,
        date: normalize_date(raw.get("date").and_then(|v| v.as_str()).unwrap_or("")),
        time: normalize_time(raw.get("time").and_then(|v| v.as_str()).unwrap_or("")),
        tags,
        source,
        updated_at,
        priority,
        completed,
        short_label,
        duration_min,
    }
}

pub fn local_enrich_item(mut item: Item) -> Item {
    let blob = tr_fold(&format!("{} {}", item.title, item.content));
    let rules: [(&str, &str, &str, i32); 18] = [
        ("vize", "Vize", "sınav", 3),
        ("final", "Final", "sınav", 3),
        ("sinav", "Sınav", "sınav", 3),
        ("ucus", "Uçuş", "bilet", 3),
        ("bilet", "Bilet", "bilet", 3),
        ("otel", "Otel", "otel", 3),
        ("toplanti", "Toplantı", "toplantı", 2),
        ("randevu", "Randevu", "randevu", 3),
        ("doktor", "Doktor", "sağlık", 3),
        ("disci", "Dişçi", "sağlık", 3),
        ("sunum", "Sunum", "proje", 2),
        ("proje", "Proje", "proje", 2),
        ("odev", "Ödev", "ders", 2),
        ("teslim", "Teslim", "teslim", 3),
        ("spor", "Spor", "spor", 1),
        ("kargo", "Kargo", "kişisel", 1),
        ("tatil", "Tatil", "tatil", 1),
        ("ders", "Ders", "ders", 2),
    ];

    let mut matched: Option<(&str, &str, i32)> = None;
    for (kw, lbl, tag, prio) in rules {
        if blob.contains(kw) {
            matched = Some((lbl, tag, prio));
            break;
        }
    }

    if item.short_label.trim().is_empty() {
        if let Some((lbl, _, _)) = matched {
            item.short_label = lbl.to_string();
        } else if let Some(first_word) = item.title.split_whitespace().next() {
            item.short_label = first_word.chars().take(13).collect();
        }
    }
    if item.tags.is_empty() {
        if let Some((_, tag, _)) = matched {
            item.tags.push(tag.to_string());
        }
    }
    if item.priority == 0 && !item.date.is_empty() {
        if let Some((_, _, prio)) = matched {
            if prio >= 3 {
                item.priority = prio;
            }
        }
    }
    item
}

fn ics_escape(text: &str) -> String {
    text.replace('\\', "\\\\")
        .replace(';', "\\;")
        .replace(',', "\\,")
        .replace("\r\n", "\\n")
        .replace('\n', "\\n")
}

pub fn build_ics_calendar(items: &[Item]) -> String {
    let dtstamp = chrono::Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
    let mut lines = vec![
        "BEGIN:VCALENDAR".to_string(),
        "VERSION:2.0".to_string(),
        "PRODID:-//Aurora Planner//TR".to_string(),
        "CALSCALE:GREGORIAN".to_string(),
        "X-WR-CALNAME:Aurora Kisisel Planlama".to_string(),
    ];

    for it in items {
        if it.date.is_empty() {
            continue;
        }
        let Ok(d_start) = NaiveDate::parse_from_str(&it.date, "%Y-%m-%d") else {
            continue;
        };
        let uid: String = it
            .id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-'))
            .collect();
        lines.push("BEGIN:VEVENT".to_string());
        lines.push(format!("UID:{uid}@aurora.local"));
        lines.push(format!("DTSTAMP:{dtstamp}"));

        if !it.time.is_empty() {
            if let Ok(dt_s) = NaiveDateTime::parse_from_str(&format!("{} {}", it.date, it.time), "%Y-%m-%d %H:%M") {
                let dt_e = dt_s + TimeDelta::minutes(it.duration_min as i64);
                lines.push(format!("DTSTART:{}", dt_s.format("%Y%m%dT%H%M%S")));
                lines.push(format!("DTEND:{}", dt_e.format("%Y%m%dT%H%M%S")));
            }
        } else {
            let d_end = d_start + TimeDelta::days(1);
            lines.push(format!("DTSTART;VALUE=DATE:{}", d_start.format("%Y%m%d")));
            lines.push(format!("DTEND;VALUE=DATE:{}", d_end.format("%Y%m%d")));
        }

        if annual::is_annual(&it.source) {
            lines.push(if it.source.ends_with(":leap") {
                "RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1"
            } else { "RRULE:FREQ=YEARLY" }.to_owned());
        }
        lines.push(format!("SUMMARY:{}", ics_escape(&it.title)));
        if !it.content.is_empty() && it.content != it.title {
            lines.push(format!("DESCRIPTION:{}", ics_escape(&it.content)));
        }
        if !it.tags.is_empty() {
            let cats: Vec<String> = it.tags.iter().map(|t| ics_escape(t)).collect();
            lines.push(format!("CATEGORIES:{}", cats.join(",")));
        }
        if it.priority > 0 {
            let p = match it.priority {
                3 => 1,
                2 => 5,
                _ => 9,
            };
            lines.push(format!("PRIORITY:{p}"));
        }
        lines.push(format!("STATUS:{}", if it.completed { "COMPLETED" } else { "CONFIRMED" }));
        lines.push("END:VEVENT".to_string());
    }

    lines.push("END:VCALENDAR".to_string());
    lines.join("\r\n") + "\r\n"
}

fn ics_unescape(s: &str) -> String {
    s.replace("\\n", "\n")
        .replace("\\N", "\n")
        .replace("\\,", ",")
        .replace("\\;", ";")
        .replace("\\\\", "\\")
        .trim()
        .to_string()
}

pub fn parse_ics_calendar(ics_text: &str) -> Vec<Item> {
    if !ics_text.to_uppercase().contains("BEGIN:VEVENT") {
        return Vec::new();
    }
    let unfold_re = Regex::new(r"\r?\n[ \t]").unwrap();
    let unfolded = unfold_re.replace_all(ics_text, "");
    let dt_re = Regex::new(r"^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?").unwrap();

    let mut out = Vec::new();
    let mut cur: Option<std::collections::HashMap<String, String>> = None;

    for raw_line in unfolded.lines() {
        let s = raw_line.trim();
        if s.is_empty() {
            continue;
        }
        let up = s.to_uppercase();
        if up == "BEGIN:VEVENT" {
            cur = Some(std::collections::HashMap::new());
            continue;
        }
        if up == "END:VEVENT" {
            if let Some(map) = cur.take() {
                if let Some(ds_raw) = map.get("DTSTART") {
                    if let Some(caps) = dt_re.captures(ds_raw) {
                        let date = format!("{}-{}-{}", &caps[1], &caps[2], &caps[3]);
                        let time = match (caps.get(4), caps.get(5)) {
                            (Some(h), Some(m)) => format!("{}:{}", h.as_str(), m.as_str()),
                            _ => String::new(),
                        };
                        let title = map
                            .get("SUMMARY")
                            .map(|x| ics_unescape(x))
                            .filter(|x| !x.is_empty())
                            .unwrap_or_else(|| "İçe Aktarılan Etkinlik".to_string());
                        let content = map.get("DESCRIPTION").map(|x| ics_unescape(x)).unwrap_or_default();
                        let completed = map
                            .get("STATUS")
                            .map(|x| x.to_uppercase() == "COMPLETED")
                            .unwrap_or(false);
                        let id = format!(
                            "ics_{}_{:04x}",
                            chrono::Utc::now().timestamp_millis(),
                            out.len()
                        );
                        out.push(Item {
                            id,
                            item_type: "event".to_string(),
                            title: title.chars().take(100).collect(),
                            content: content.chars().take(2000).collect(),
                            date,
                            time,
                            tags: vec!["plan".to_string()],
                            source: "ics-import".to_string(),
                            updated_at: utc_now_iso(),
                            priority: 0,
                            completed,
                            short_label: String::new(),
                            duration_min: 60,
                        });
                    }
                }
            }
            continue;
        }
        if let Some(map) = cur.as_mut() {
            if let Some((k, v)) = s.split_once(':') {
                let base_k = k.split(';').next().unwrap_or("").trim().to_uppercase();
                if matches!(
                    base_k.as_str(),
                    "SUMMARY" | "DESCRIPTION" | "DTSTART" | "DTEND" | "CATEGORIES" | "PRIORITY" | "STATUS"
                ) {
                    map.insert(base_k, v.trim().to_string());
                }
            }
        }
    }
    out
}

#[test]
fn backup_is_readable_and_retention_is_bounded() {
    let dir = tempfile::tempdir().unwrap();
    let mut paths = AppPaths::test_paths(dir.path());
    paths.backup_dir = dir.path().to_owned();
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch("CREATE TABLE sample(n INTEGER); INSERT INTO sample VALUES(42);").unwrap();
    let db = Database { paths, conn: Mutex::new(conn) };
    for _ in 0..3 {
        let path = db.create_backup(2).unwrap();
        let saved = Connection::open(path).unwrap();
        let n: i64 = saved.query_row("SELECT n FROM sample", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 42);
    }
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let paths = AppPaths::test_paths(dir.path());
        let secrets = SecretStore::new(paths.clone());
        let db = Database::open(paths, &secrets).unwrap();
        (dir, db)
    }

    #[test]
    fn habit_completion_checks_identity_preserves_edits_and_rolls_back() {
        let (_dir, db) = setup();
        let base = json!({"title":"Koşu","date":"2030-01-01","time":"17:15","type":"event","durationMin":45});
        db.upsert_item(&base, Some("run")).unwrap();
        let patch = json!({"completeHabit":{"title":"Koşu","date":"2030-01-01"}});
        db.update_item("run", &json!({"date":"2030-01-02"})).unwrap();
        assert!(db.update_item("run", &patch).is_err());
        db.update_item("run", &json!({"date":"2030-01-01","content":"Yeni parkur"})).unwrap();
        db.conn.lock().unwrap().execute_batch(
            "CREATE TRIGGER block_chain BEFORE UPDATE OF completed ON items
             BEGIN SELECT RAISE(ABORT,'write failed'); END;"
        ).unwrap();
        assert!(db.update_item("run", &patch).is_err());
        assert!(!db.get_item("run").unwrap().completed);
        db.conn.lock().unwrap().execute_batch("DROP TRIGGER block_chain").unwrap();
        let saved = db.update_item("run", &patch).unwrap();
        assert!(saved.completed);
        assert_eq!(saved.content, "Yeni parkur");
        assert_eq!(saved.time, "17:15");
        assert_eq!(saved.duration_min, 45);
        assert_eq!(db.update_item("run", &patch).unwrap().updated_at, saved.updated_at);
        assert_eq!(db.list_items().len(), 1);
    }

    #[test]
    fn week_is_atomic_and_preserves_individual_plans() {
        let (_dir,db) = setup();
        let week = json!({"op":"addWeek","date":"2026-12-28","endDate":"2027-01-03","title":"Final haftası"});
        let mut bad = week.clone();
        bad["endDate"] = json!("2027-01-04");
        assert!(db.create_week(&bad).is_err());
        db.upsert_item(&json!({"type":"event","title":"Final haftası","date":"2026-12-28"}),Some("first")).unwrap();
        db.upsert_item(&json!({"type":"event","title":"Final haftası","date":"2026-12-30","time":"10:00"}),Some("exam")).unwrap();
        db.conn.lock().unwrap().execute_batch(
            "CREATE TRIGGER fail_midweek BEFORE INSERT ON items WHEN NEW.date='2026-12-31'
             BEGIN SELECT RAISE(ABORT,'write failed'); END;"
        ).unwrap();
        assert!(db.create_week(&week).is_err());
        assert_eq!(db.list_items().len(),2);
        db.conn.lock().unwrap().execute_batch("DROP TRIGGER fail_midweek").unwrap();
        let added = db.create_week(&week).unwrap();
        assert_eq!(added.len(),6);
        assert_eq!(added.last().unwrap().date, "2027-01-03");
        assert!(db.create_week(&week).unwrap().is_empty());
        assert_eq!(db.list_items().len(),8);
        assert!(db.item_exists("first") && db.item_exists("exam"));
    }

    #[test]
    fn approved_moves_keep_identity_and_recheck_time_and_source() {
        let (_dir, db) = setup();
        let event = db.upsert_item(&json!({"title":"Prova","date":"2099-04-01","time":"10:00",
            "type":"event","durationMin":90,"content":"Taslak","tags":["proje"]}),Some("event")).unwrap();
        db.upsert_item(&json!({"title":"Ders","date":"2099-04-02","time":"11:00","type":"event"}),Some("class")).unwrap();
        let mut patch = json!({"moveFrom":{"date":event.date,"time":event.time,"updatedAt":event.updated_at},
            "date":"2099-04-02","time":"10:00"});
        assert!(db.update_item("event",&patch).is_err());
        assert_eq!(db.get_item("event").unwrap().date, event.date);
        patch["time"] = json!("12:00");
        let moved = db.update_item("event",&patch).unwrap();
        assert_eq!(moved.id,event.id);
        assert_eq!(moved.content,event.content);
        assert_eq!(moved.tags,event.tags);
        assert_eq!(moved.duration_min,90);
        assert_eq!(moved.date,"2099-04-02");
        assert!(db.update_item("event",&patch).is_err());
        assert_eq!(db.list_items().len(),2);
    }

    #[test]
    fn automation_preview_rollover_and_undo_preserve_user_edits() {
        let (_dir, db) = setup();
        let now = Local::now().naive_local();
        let tomorrow = (now.date()+TimeDelta::days(1)).to_string();
        db.upsert_item(&json!({"title":"Ders","date":tomorrow,"time":"18:00","type":"event"}),Some("class")).unwrap();
        let plan = json!({"op":"automation"});
        let turn = |text| db.calendar_turn("a",text,Some(&plan)).unwrap();
        let create = "Otomasyon kur: Her gün 18.30 45 dk Koşu";
        assert!(turn("Otomasyon önizle: Her gün 18.30 45 dk Koşu").1.is_empty());
        assert!(turn("Otomasyon kur: Her gün 18.30 45 dk Koşu?").1.is_empty());
        assert!(db.run_automations(now).unwrap().is_empty());
        let (_,added,_) = turn(create);
        assert!((5..=6).contains(&added.len()));
        assert!(added.iter().all(|i| i.date != tomorrow));
        db.update_item(&added[0].id,&json!({"title":"Korunacak"})).unwrap();
        let removed = db.calendar_turn("a","geri al",None).unwrap().2;
        assert_eq!(removed.len(),added.len()-1);
        assert!(db.item_exists(&added[0].id));
        assert!(db.run_automations(now+TimeDelta::days(1)).unwrap().is_empty());
        assert!(turn(create).1.is_empty());
        turn("Otomasyon 1 devam ettir");
        let next = now+TimeDelta::days(1);
        let rolled = db.run_automations(next).unwrap();
        assert_eq!(rolled.len(),1);
        db.delete_item(&rolled[0].id).unwrap();
        assert!(db.run_automations(next).unwrap().is_empty());
        turn("Otomasyon 1 durdur");
        assert!(db.run_automations(next+TimeDelta::days(1)).unwrap().is_empty());
    }

    #[test]
    fn explicit_routine_is_read_from_current_settings_even_without_history() {
        let (_dir, db) = setup();
        db.conn.lock().unwrap().execute(
            "INSERT OR REPLACE INTO settings (key,value) VALUES ('aiPersonalInstructions',?1)",
            ["Her gün 18.30 45 dk Koşu"]).unwrap();
        let plan = json!({"op":"routine"});
        let (_, added, _) = db.calendar_turn("new", "Yarın koşu rutinimi ekle", Some(&plan)).unwrap();
        assert_eq!(added.len(), 1);
        assert_eq!(added[0].time, "18:30");
        assert_eq!(added[0].duration_min, 45);
        assert_eq!(db.calendar_turn("new", "Geri al", None).unwrap().2.len(), 1);
    }

    #[test]
    fn routine_is_recomputed_inside_the_transaction_and_undo_is_scoped() {
        let (_dir, db) = setup();
        let day = Local::now().date_naive() + TimeDelta::days(1);
        for i in 1..=3 {
            let date = day - TimeDelta::days(i * 7);
            db.upsert_item(&json!({"type":"event","title":"Koşu","date":date.to_string(),
                "time":"18:30","durationMin":45,"completed":true}), Some(&format!("run-{i}"))).unwrap();
        }
        let plan = json!({"op":"routine","title":"Untrusted","time":"06:00"});
        let message = "Yarın koşu rutinimi ekle";
        let (_, added, _) = db.calendar_turn("r", message, Some(&plan)).unwrap();
        assert_eq!(added.len(), 1);
        assert_eq!(added[0].title, "Koşu");
        assert_eq!(added[0].duration_min, 45);
        assert_eq!(added[0].time, "18:30");
        assert_eq!(db.calendar_turn("r", "geri al", None).unwrap().2, vec![added[0].id.clone()]);
        db.upsert_item(&json!({"type":"event","title":"Ders","date":day.to_string(),
            "time":"18:30","durationMin":30}), Some("class")).unwrap();
        assert!(db.calendar_turn("r", message, Some(&plan)).unwrap().1.is_empty());
        let shift = "Yarın koşu rutinimi uygun saate ekle";
        let (_, shifted, _) = db.calendar_turn("r", shift, Some(&plan)).unwrap();
        assert_eq!(shifted[0].time, "19:00");
        assert!(db.calendar_turn("r", shift, Some(&plan)).unwrap().1.is_empty());
        assert_eq!(db.list_items().len(), 5);
    }

    #[test]
    fn anniversary_keeps_origin_across_chat_and_years() {
        let (_dir,db) = setup();
        let mut plan = json!({"op":"annualPrompt","kind":"anniversary","title":"Ford Son Binişim",
            "startDate":"2026-12-26","askTime":true});
        let (reply,items,_) = db.calendar_turn("s","düne yıl dönümü oluştur",Some(&plan)).unwrap();
        assert!(items.is_empty());
        assert_eq!(reply["actions"][0]["title"],plan["title"]);
        assert_eq!(reply["actions"][0]["startDate"],plan["startDate"]);
        plan["op"] = json!("annual");
        plan["date"] = json!("2099-12-26");
        plan["time"] = json!("12:00");
        let (_,items,_) = db.calendar_turn("s","saat 12.00",Some(&plan)).unwrap();
        assert_eq!(items[0].source,"annual:anniversary:2026");
        assert_eq!(db.reminders_at("2099-12-26","12:00")[0].1,"Ford Son Binişim · 73. senesi");
        let dates = db.calendar_items("2025-12-26","2028-12-26",Some("2100-12-26"));
        assert_eq!(dates.iter().map(|i|i.date.as_str()).collect::<Vec<_>>(),
            ["2026-12-26","2027-12-26","2028-12-26","2100-12-26"]);
        assert!(dates.iter().all(|i| i.id == items[0].id));
        assert_eq!(db.calendar_turn("s","geri al",None).unwrap().2.len(),1);
        plan["time"] = json!("");
        plan["allDay"] = json!(true);
        let (_,items,_) = db.calendar_turn("s","tüm gün",Some(&plan)).unwrap();
        assert_eq!(items[0].time,"");
        assert!(db.reminders_at("2099-12-26","00:00").is_empty());
    }

    #[test]
    fn annual_reminders_roll_once_keep_identity_and_restore_leap_day() {
        let (_dir,db) = setup();
        let prompt = json!({"op":"annualPrompt","kind":"anniversary"});
        let (reply,items,_) = db.calendar_turn("s","yıl dönümü eklemek istiyorum",Some(&prompt)).unwrap();
        assert!(items.is_empty());
        assert_eq!(reply["actions"][0]["op"], "annualPrompt");
        let plan = json!({"op":"annual","kind":"birthday","date":"2096-02-29","time":"10:30","title":"Ece"});
        let (_,items,_) = db.calendar_turn("s","ekle",Some(&plan)).unwrap();
        assert_eq!(items.len(),1);
        assert!(build_ics_calendar(&items).contains("RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1"));
        assert_eq!(db.calendar_turn("s","geri al",None).unwrap().2.len(),1);
        let (_,items,_) = db.calendar_turn("s","ekle",Some(&plan)).unwrap();
        assert!(db.calendar_turn("s","ekle",Some(&plan)).unwrap().1.is_empty());
        db.update_item(&items[0].id, &json!({"completed":true})).unwrap();
        let at = |year| NaiveDate::from_ymd_opt(year,1,1).unwrap().and_hms_opt(0,0,0).unwrap();
        let future = db.calendar_items("2100-02-27","2100-03-01",None);
        assert_eq!(future.len(),1);
        assert_eq!(future[0].date,"2100-02-28");
        assert!(!future[0].completed);
        assert_eq!(db.get_item(&items[0].id).unwrap().date,"2096-02-29");
        let next = db.run_automations(at(2100)).unwrap();
        assert_eq!(next[0].id,items[0].id);
        assert_eq!(next[0].date,"2100-02-28");
        assert!(!next[0].completed);
        assert!(db.run_automations(at(2100)).unwrap().is_empty());
        assert_eq!(db.reminders_at("2100-02-28","10:30").len(),1);
        assert_eq!(db.run_automations(at(2104)).unwrap()[0].date,"2104-02-29");
        assert_eq!(db.list_items().len(),1);
    }

    #[test]
    fn explicit_event_is_reversible() {
        let (_dir,db) = setup();
        let plan = json!({"op":"addEvent","date":"2099-02-20","time":"14:30","title":"Toplantı"});
        assert_eq!(db.calendar_turn("s","ekle",Some(&plan)).unwrap().1.len(),1);
        assert_eq!(db.calendar_turn("s","sil",None).unwrap().2.len(),1);
        assert!(db.list_items().is_empty());
    }

    #[test]
    fn chat_week_commit_and_scoped_undo() {
        let (_dir, db) = setup();
        let week = json!({"op":"addWeek","date":"2026-12-28","endDate":"2027-01-03","title":"Final haftası"});
        db.upsert_item(&json!({"type":"event","title":"Final haftası","date":"2026-12-28"}),Some("manual")).unwrap();
        db.conn.lock().unwrap().execute_batch("CREATE TRIGGER bad_chat BEFORE INSERT ON chat_messages
            BEGIN SELECT RAISE(ABORT,'failed'); END;").unwrap();
        assert!(db.calendar_turn("a","ekle",Some(&week)).is_err());
        assert_eq!(db.list_items().len(),1);
        db.conn.lock().unwrap().execute_batch("DROP TRIGGER bad_chat").unwrap();
        let (_, added, _) = db.calendar_turn("a","ekle",Some(&week)).unwrap();
        assert_eq!(added.len(),6);
        assert!(db.calendar_turn("b","sil",None).unwrap().2.is_empty());
        db.update_item(&added[0].id,&json!({"title":"Değişti"})).unwrap();
        assert_eq!(db.calendar_turn("a","hepsini kaldır",None).unwrap().2.len(),5);
        assert!(db.item_exists("manual") && db.item_exists(&added[0].id));
        assert!(db.calendar_turn("a","hepsini kaldır",None).unwrap().2.is_empty());
        assert_eq!(db.list_items().len(),2);
    }

    #[test]
    fn chat_groups_survive_trash_restore_and_partial_failures() {
        let (_dir, db) = setup();
        let ids = vec!["one".to_string(), "two".to_string()];
        for id in &ids { db.append_chat_turn(id, "Soru", "Yanıt", &[], 0).unwrap(); }
        db.organize_chats(&ids, "group", "Okul").unwrap();
        assert!(db.organize_chats(&ids,"purge","").is_err());
        db.organize_chats(&ids, "trash", "").unwrap();
        assert!(db.list_chat_sessions(-1).iter().all(|s| s.trashed));
        assert!(db.search_chats("soru",false).unwrap().is_empty());
        assert_eq!(db.search_chats("SORU",true).unwrap().len(),2);
        assert!(!db.set_generated_title("one","Soru","Taslak").unwrap());
        db.organize_chats(&ids,"restore","").unwrap();
        assert!(db.list_chat_sessions(-1).iter().all(|s| !s.trashed && s.group_name=="Okul"));
        assert_eq!(db.get_chat_session("one").unwrap().messages.len(),2);
        assert!(db.set_generated_title("one","Soru","Başlık").unwrap());
        assert!(!db.set_generated_title("one","Soru","Geç başlık").unwrap());
        db.organize_chats(&ids[..1],"trash","").unwrap();
        assert!(db.organize_chats(&ids,"purge","").is_err());
        assert_eq!(db.get_chat_session("one").unwrap().messages.len(),2);
        db.organize_chats(&ids[..1],"purge","").unwrap();
        assert!(db.get_chat_session("one").is_none());
    }

    #[test]
    fn chat_turns_are_ordered_and_roll_back_together() {
        let (_dir, db) = setup();
        db.conn.lock().unwrap().execute_batch(
            "CREATE TRIGGER fail_reply BEFORE INSERT ON chat_messages WHEN NEW.role='assistant'
             BEGIN SELECT RAISE(ABORT,'simulate write error'); END;"
        ).unwrap();
        assert!(db.append_chat_turn("s", "first", "reply", &[], 0).is_none());
        assert!(db.get_chat_session("s").is_none());
        db.conn.lock().unwrap().execute_batch("DROP TRIGGER fail_reply").unwrap();
        for i in 0..20 {
            db.append_chat_turn("s", "question", &i.to_string(), &[], 0).unwrap();
        }
        let detail = db.get_chat_session("s").unwrap();
        assert_eq!(detail.messages.len(), 40);
        for (i, pair) in detail.messages.chunks_exact(2).enumerate() {
            assert_eq!(pair[0].role, "user");
            assert_eq!(pair[1].role, "assistant");
            assert_eq!(pair[1].content, i.to_string());
        }
        assert_eq!(db.list_chat_sessions(1)[0].preview, "19");
        assert!(db.delete_chat_session("s").unwrap());
        assert!(db.get_chat_session("s").is_none());
    }

    #[test]
    fn bounded_calendar_and_ai_queries_match_full_history() {
        use crate::schedule::{analyze_day_schedule, week_bounds};
        let (_dir, db) = setup();
        {
            let conn = db.conn.lock().unwrap();
            conn.execute_batch("WITH RECURSIVE counter(n) AS (
                SELECT 1 UNION ALL SELECT n+1 FROM counter WHERE n < 5000
            ) INSERT INTO items(id,title,date,updated_at,completed)
              SELECT 'old-'||n, 'note', CASE WHEN n%2=0 THEN '' ELSE '2018-05-10' END,
                     '2018-05-10', n%5=0 FROM counter").unwrap();
        }
        for (id, date, time, done) in [
            ("Final A","2030-01-06","09:00",false),
            ("Vize B","2029-12-31","11:00",false),
            ("Morning","2030-01-01","10:00",false),
            ("Archive","2030-01-01","10:00",true),
            ("Lunch","2030-01-01","",false),
        ] {
            db.upsert_item(&json!({"title":id,"date":date,"time":time,"completed":done,
                "updatedAt":"2029-12-01T00:00:00Z"}), Some(id)).unwrap();
        }
        let full = db.list_items();
        let (start,end) = week_bounds("2030-01-01");
        assert_eq!((&*start, &*end), ("2029-12-31","2030-01-06"));
        let week = db.calendar_items(&start,&end,None);
        assert_eq!(week.len(), 5);
        let settings = db.preferences();
        assert_eq!(analyze_day_schedule("2030-01-01",&full,&settings),
                   analyze_day_schedule("2030-01-01",&week,&settings));
        assert_eq!(db.calendar_items("2030-01-06","2030-01-09",Some("2030-01-01")).len(),4);
        assert_eq!(db.reminders_at("2030-01-01","10:00"), vec![("Morning".to_string(),"Morning".to_string())]);
        assert_eq!(db.unscheduled_count(), 2000);
        let ids = db.active_context().into_iter().map(|i| i.id).collect::<Vec<_>>();
        assert_eq!(ids,full.iter().filter(|i| !i.completed).take(28).map(|i| i.id.clone()).collect::<Vec<_>>());
        assert!(db.item_exists("Lunch"));
        assert!(!db.item_exists("missing"));
    }
}

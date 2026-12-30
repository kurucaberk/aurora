use crate::models::{
    DesktopConfig, FocusStats, FullState, PinnedFile, APP_VERSION, DEFAULT_MODEL,
    MAX_VISION_IMAGES,
};
use crate::paths::atomic_write_text;
use crate::platform;
use crate::schedule::{self, analyze_day_schedule, find_best_free_slot, suggest_conflict_resolutions};
use crate::updater::{self, normalize_github_repo};
use crate::vault;
use crate::AppState;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use chrono::Local;
use serde_json::{json, Map, Value};
use std::fs;
use std::path::Path;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, Size, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
pub fn get_state(state: State<'_, AppState>) -> FullState {
    let today = Local::now().format("%Y-%m-%d").to_string();
    FullState {
        user_settings: state.db.get_settings(&state.secrets),
        items: state.db.list_items(),
        habit_profile: state.db.get_habit_profile(),
        daily_ai_cache: state.db.get_ai_cache(&today),
        drawer_items: state.drawer.list(),
    }
}

#[tauri::command]
pub fn update_settings(payload: Map<String, Value>, state: State<'_, AppState>) -> Result<Value, String> {
    let (settings, _key_changed) = state.db.update_settings(&payload, &state.secrets)?;
    Ok(json!({ "userSettings": settings }))
}

#[tauri::command]
pub fn create_item(item: Value, state: State<'_, AppState>) -> Result<Value, String> {
    let saved = state.db.upsert_item(&item, None)?;
    let _ = vault::sync_item_to_vault(&state.paths, &saved);
    Ok(json!({ "item": saved }))
}

#[tauri::command]
pub fn create_week(week: Value, state: State<'_, AppState>) -> Result<Value, String> {
    let items = state.db.create_week(&week)?;
    for item in &items {
        let _ = vault::sync_item_to_vault(&state.paths, item);
    }
    Ok(json!({ "items": items }))
}

#[tauri::command]
pub fn update_item(id: String, item: Value, state: State<'_, AppState>) -> Result<Value, String> {
    let updated = state.db.update_item(&id, &item)?;
    let _ = vault::sync_item_to_vault(&state.paths, &updated);
    Ok(json!({ "item": updated }))
}

#[tauri::command]
pub fn delete_item(id: String, state: State<'_, AppState>) -> Result<Value, String> {
    let deleted = state.db.delete_item(&id)?;
    if deleted {
        vault::remove_item_from_vault(&state.paths, &id);
    }
    Ok(json!({ "deleted": deleted, "id": id }))
}

#[tauri::command]
pub fn update_habit_profile(profile: Map<String, Value>, state: State<'_, AppState>) -> Result<Value, String> {
    state.db.update_habit_profile(&profile)?;
    Ok(json!({ "ok": true, "habitProfile": state.db.get_habit_profile() }))
}

#[tauri::command]
pub fn list_drawer_items(state: State<'_, AppState>) -> Value {
    json!({ "items": state.drawer.list() })
}

#[tauri::command]
pub fn create_drawer_item(payload: Value, state: State<'_, AppState>) -> Result<Value, String> {
    let item = state.drawer.add(&payload)?;
    Ok(json!({ "item": item }))
}

#[tauri::command]
pub fn update_drawer_item(id: String, payload: Value, state: State<'_, AppState>) -> Result<Value, String> {
    match state.drawer.update(&id, &payload)? {
        Some(it) => Ok(json!({ "item": it })),
        None => Err("Kayıt bulunamadı".to_string()),
    }
}

#[tauri::command]
pub fn delete_drawer_item(id: String, state: State<'_, AppState>) -> Result<Value, String> {
    let ok = state.drawer.delete(&id)?;
    Ok(json!({ "deleted": ok, "id": id }))
}

#[tauri::command]
pub fn read_vault_image_data_url(filename: String, state: State<'_, AppState>) -> Result<String, String> {
    let (bytes, mime) = state
        .drawer
        .read_image_bytes(&filename)
        .ok_or_else(|| "Görsel bulunamadı".to_string())?;
    Ok(format!("data:{mime};base64,{}", B64.encode(&bytes)))
}

#[tauri::command]
pub fn get_schedule_day(date: String, state: State<'_, AppState>) -> Value {
    let (start, end) = schedule::week_bounds(&date);
    let items = state.db.calendar_items(&start, &end, None);
    let settings = state.db.preferences();
    analyze_day_schedule(&date, &items, &settings)
}

#[tauri::command]
pub fn auto_slot_schedule(payload: Value, state: State<'_, AppState>) -> Value {
    let duration_min = payload["durationMin"].as_i64().unwrap_or(60) as i32;
    let date = payload["date"].as_str().unwrap_or("");
    let priority = payload["priority"].as_i64().unwrap_or(0) as i32;
    let exclude_id = payload["excludeId"].as_str().unwrap_or("");
    let (start, end) = schedule::slot_bounds(date);
    let items = state.db.calendar_items(&start, &end, None);
    let settings = state.db.preferences();
    find_best_free_slot(duration_min, date, &items, &settings, priority, exclude_id)
}

#[tauri::command]
pub fn resolve_schedule_conflicts(date: String, state: State<'_, AppState>) -> Value {
    let (start, end) = schedule::slot_bounds(&date);
    let selected = crate::models::normalize_date(&date);
    let items = state.db.calendar_items(&start, &end, Some(&selected));
    let settings = state.db.preferences();
    suggest_conflict_resolutions(&date, items, &settings)
}

#[tauri::command]
pub fn import_json(data: Value, state: State<'_, AppState>) -> Result<Value, String> {
    let (imported, total) = state.db.import_json(&data, &state.secrets)?;
    let _ = vault::sync_vault_with_db(&state.paths, &state.db);
    Ok(json!({ "ok": true, "importedItems": imported, "totalItems": total }))
}

#[tauri::command]
pub fn import_ics(ics_text: String, state: State<'_, AppState>) -> Result<Value, String> {
    let (imported, skipped, total_parsed) = state.db.import_ics(&ics_text)?;
    let _ = vault::sync_vault_with_db(&state.paths, &state.db);
    Ok(json!({ "ok": true, "imported": imported, "skipped": skipped, "totalParsed": total_parsed }))
}

#[tauri::command]
pub fn export_file(kind: String, app: AppHandle, state: State<'_, AppState>) -> Value {
    let is_ics = kind.to_lowercase() == "ics";
    let today = Local::now().format("%Y-%m-%d").to_string();
    let default_name = if is_ics {
        format!("aurora-takvim-{today}.ics")
    } else {
        format!("aurora-yedek-{today}.json")
    };
    let (filter_name, ext) = if is_ics {
        ("iCalendar Dosyası", "ics")
    } else {
        ("JSON Yedek", "json")
    };

    let chosen = app
        .dialog()
        .file()
        .set_file_name(&default_name)
        .add_filter(filter_name, &[ext])
        .blocking_save_file();

    let Some(file_path) = chosen.and_then(|fp| fp.into_path().ok()) else {
        return json!({ "ok": false, "cancelled": true });
    };

    let content = if is_ics {
        state.db.export_ics_string()
    } else {
        state.db.export_json_string(&state.secrets)
    };

    match atomic_write_text(&file_path, &content) {
        Ok(_) => json!({
            "ok": true,
            "filename": file_path.file_name().and_then(|s| s.to_str()).unwrap_or(&default_name),
            "path": file_path.to_string_lossy()
        }),
        Err(e) => json!({ "ok": false, "error": e.to_string() }),
    }
}

#[tauri::command]
pub async fn ai_get_daily(force: bool, state: State<'_, AppState>) -> Result<Value, String> {
    Ok(state.ai.get_daily(force, &state.db, &state.secrets).await)
}

#[tauri::command]
pub async fn ai_get_ambient(force: bool, state: State<'_, AppState>) -> Result<Value, String> {
    Ok(state.ai.get_ambient(force, &state.db, &state.secrets).await)
}

#[tauri::command]
pub fn ai_get_status(state: State<'_, AppState>) -> Value {
    let s = state.db.get_settings(&state.secrets);
    json!({
        "ok": true,
        "hasKey": s.has_api_key,
        "verified": s.ai_key_verified,
        "model": DEFAULT_MODEL,
        "maxVisionImages": MAX_VISION_IMAGES,
        "aiPersonalInstructions": s.ai_personal_instructions,
        "aiTone": s.ai_tone,
        "aiAutoOrganize": s.ai_auto_organize,
        "aiAmbientEnabled": s.ai_ambient_enabled
    })
}

// Scope cancellation to one foreground request. Dropping its future stops
// the network wait. Synchronous calendar writes never enter this registry.
type Operations = std::sync::Mutex<std::collections::HashMap<String, tokio::sync::oneshot::Sender<()>>>;
fn operations() -> &'static Operations {
    static OPS: std::sync::OnceLock<Operations> = std::sync::OnceLock::new();
    OPS.get_or_init(Default::default)
}
struct OperationGuard(String);
impl Drop for OperationGuard {
    fn drop(&mut self) {
        if let Ok(mut ops) = operations().lock() { ops.remove(&self.0); }
    }
}
#[tauri::command]
pub fn cancel_operation(id: String) {
    if let Ok(mut ops) = operations().lock() {
        if let Some(stop) = ops.remove(&id) { let _ = stop.send(()); }
    }
}
async fn cancellable<F: std::future::Future<Output=Value>>(payload: &Value, work: F) -> Result<Value,String> {
    use std::future::Future;
    use std::task::Poll;
    let Some(id) = payload["operationId"].as_str() else { return Ok(work.await) };
    if id.len()>80 || id.is_empty() {return Err("Invalid operation".into())}
    let (tx, mut rx) = tokio::sync::oneshot::channel();
    {
        let mut ops = operations().lock().map_err(|_|"Operation registry busy".to_string())?;
        if ops.contains_key(id) { return Err("Duplicate operation".into()) }
        ops.insert(id.to_string(),tx);
    }
    let _guard = OperationGuard(id.to_string());
    let mut work = std::pin::pin!(work);
    std::future::poll_fn(move |cx| {
        if std::pin::Pin::new(&mut rx).poll(cx).is_ready() {
            return Poll::Ready(Err("Operation cancelled".to_string()));
        }
        work.as_mut().poll(cx).map(Ok)
    }).await
}

#[tauri::command]
pub async fn ai_test(payload: Value, state: State<'_, AppState>) -> Result<Value, String> {
    let raw_key = payload["nvidiaApiKey"].as_str().unwrap_or("");
    cancellable(&payload, state.ai.test_connection(raw_key, &state.secrets)).await
}

#[tauri::command]
pub async fn ai_plan(payload: Value, state: State<'_, AppState>) -> Result<Value, String> {
    cancellable(&payload, state.ai.plan_prompt(&payload, &state.db, &state.secrets)).await
}

#[tauri::command]
pub async fn ai_chat(payload: Value, app: AppHandle, state: State<'_, AppState>) -> Result<Value, String> {
    let week = payload.get("calendarPlan").filter(|plan| !plan.is_null());
    let undo = payload["undoLast"].as_bool() == Some(true);
    let has_images = payload["imageDataUrls"].as_array().is_some_and(|list| !list.is_empty());
    if !has_images && week.is_none() && !undo {
        let message = payload["message"].as_str().unwrap_or("").trim();
        let session = payload["sessionId"].as_str().unwrap_or("");
        if let Some(response) = crate::assistant::route(message, payload.get("localResults"), &state.db, session) {
            return Ok(response);
        }
    }
    if !has_images && (week.is_some() || undo) {
        let session = payload["sessionId"].as_str().unwrap_or("");
        let message = payload["message"].as_str().unwrap_or("");
        if message.trim().is_empty() || (week.is_some() && undo) {
            return Err("Tek bir takvim işlemi seç.".into());
        }
        let (response, added, removed) = state.db.calendar_turn(session, message, week)?;
        for item in added {
            let _ = vault::sync_item_to_vault(&state.paths, &item);
        }
        for id in removed {
            vault::remove_item_from_vault(&state.paths, &id);
        }
        return Ok(response);
    }
    cancellable(&payload, state.ai.chat_reply(&payload, &state.db, &state.secrets, Some(&app))).await
}

#[tauri::command]
pub async fn ai_vision(payload: Value, state: State<'_, AppState>) -> Result<Value, String> {
    cancellable(&payload, state.ai.analyze_vision(&payload, &state.db, &state.secrets)).await
}

#[tauri::command]
pub async fn ai_parse_quick(payload: Value, state: State<'_, AppState>) -> Result<Value, String> {
    cancellable(&payload, state.ai.parse_quick(&payload, &state.secrets)).await
}

#[tauri::command]
pub async fn ai_organize(state: State<'_, AppState>) -> Result<Value, String> {
    Ok(state.ai.organize_items(&state.db).await)
}

#[tauri::command]
pub async fn ai_polish(payload: Value, state: State<'_, AppState>) -> Result<Value, String> {
    cancellable(&payload, state.ai.polish_item(&payload, &state.db, &state.secrets)).await
}

#[tauri::command]
pub async fn ai_optimize_prompt(payload: Value, state: State<'_, AppState>) -> Result<Value, String> {
    cancellable(&payload, state.ai.optimize_prompt(&payload, &state.secrets)).await
}

#[tauri::command]
pub fn list_chat_sessions(state: State<'_, AppState>) -> Value {
    json!({ "ok": true, "sessions": state.db.list_chat_sessions(-1) })
}

#[tauri::command]
pub async fn search_chats(query: String, trash: bool, state: State<'_, AppState>) -> Result<Vec<String>,String> {
    state.db.search_chats(&query,trash)
}

#[tauri::command]
pub fn organize_chats(ids: Vec<String>, op: String, group: String, state: State<'_, AppState>) -> Result<Value,String> {
    state.db.organize_chats(&ids,&op,&group)?;
    Ok(json!({"ok":true}))
}

#[tauri::command]
pub async fn generate_chat_title(id: String, expected: String, state: State<'_, AppState>) -> Result<Value,String> {
    let session = state.db.get_chat_session(&id).ok_or("Sohbet bulunamadı.")?;
    if session.title != expected { return Ok(json!({"ok":false})); }
    let first = session.messages.iter().find(|m| m.role=="user").ok_or("İlk mesaj bulunamadı.")?;
    let title = state.ai.chat_title(&first.content,&state.secrets).await;
    let ok = state.db.set_generated_title(&id,&expected,&title)?;
    Ok(json!({"ok":ok, "title":title}))
}

#[tauri::command]
pub fn create_chat_session(title: String, state: State<'_, AppState>) -> Result<Value, String> {
    let s = state.db.create_chat_session(&title)?;
    Ok(json!({ "ok": true, "session": s }))
}

#[tauri::command]
pub fn get_chat_session(id: String, state: State<'_, AppState>) -> Value {
    match state.db.get_chat_session(&id) {
        Some(s) => json!({ "ok": true, "session": s }),
        None => json!({ "ok": false, "error": "Sohbet bulunamadı" }),
    }
}

#[tauri::command]
pub fn rename_chat_session(id: String, title: String, state: State<'_, AppState>) -> Result<Value, String> {
    let ok = state.db.rename_chat_session(&id, &title)?;
    Ok(json!({ "ok": ok, "id": id, "title": title }))
}

#[tauri::command]
pub fn delete_chat_session(id: String, state: State<'_, AppState>) -> Result<Value, String> {
    let ok = state.db.delete_chat_session(&id)?;
    Ok(json!({ "ok": ok, "deleted": ok, "id": id }))
}

#[tauri::command]
pub fn desktop_minimize(app: AppHandle) -> bool {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
        return true;
    }
    false
}

#[tauri::command]
pub fn desktop_toggle_maximize(app: AppHandle) -> bool {
    if let Some(w) = app.get_webview_window("main") {
        let is_max = w.is_maximized().unwrap_or(false);
        let next = !is_max;
        if next {
            let _ = w.maximize();
        } else {
            let _ = w.unmaximize();
        }
        let _ = app.emit("aurora:sync-max", next);
        return next;
    }
    false
}

#[tauri::command]
pub fn desktop_start_drag(app: AppHandle) -> bool {
    if let Some(w) = app.get_webview_window("main") {
        return w.start_dragging().is_ok();
    }
    false
}

#[tauri::command]
pub fn desktop_start_resize(edge: String, app: AppHandle) -> bool {
    if let Some(w) = app.get_webview_window("main") {
        let w_clone = w.clone();
        let edge_clone = edge;
        return w
            .run_on_main_thread(move || {
                let _ = platform::start_edge_resize(&w_clone, &edge_clone);
            })
            .is_ok();
    }
    false
}

#[tauri::command]
pub fn desktop_close_window(app: AppHandle, state: State<'_, AppState>) -> bool {
    let close_to_tray = state.config.lock().unwrap().close_to_tray;
    if close_to_tray {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.hide();
        }
        let _ = app.emit("aurora:sleep-state", true);
    } else {
        app.exit(0);
    }
    true
}

#[tauri::command]
pub fn desktop_quit_app(app: AppHandle) -> bool {
    app.exit(0);
    true
}

#[tauri::command]
pub fn desktop_toggle_on_top(app: AppHandle, state: State<'_, AppState>) -> bool {
    let next = {
        let mut cfg = state.config.lock().unwrap();
        cfg.always_on_top = !cfg.always_on_top;
        state.paths.save_desktop_config(&cfg);
        cfg.always_on_top
    };
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_always_on_top(next);
    }
    let _ = app.emit("aurora:sync-pin", next);
    next
}

#[tauri::command]
pub fn desktop_toggle_mini_mode(app: AppHandle, state: State<'_, AppState>) -> bool {
    let (next, restore_w, restore_h) = {
        let mut cfg = state.config.lock().unwrap();
        cfg.mini_mode = !cfg.mini_mode;
        state.paths.save_desktop_config(&cfg);
        (cfg.mini_mode, cfg.window_width.max(960), cfg.window_height.max(680))
    };
    if let Some(w) = app.get_webview_window("main") {
        if next {
            let _ = w.unmaximize();
            let _ = w.set_size(Size::Logical(LogicalSize::new(430.0, 680.0)));
            let _ = w.set_always_on_top(true);
        } else {
            let _ = w.set_size(Size::Logical(LogicalSize::new(restore_w as f64, restore_h as f64)));
            let keep_top = state.config.lock().unwrap().always_on_top;
            let _ = w.set_always_on_top(keep_top);
        }
    }
    let _ = app.emit("aurora:sync-mini", next);
    next
}

#[tauri::command]
pub fn desktop_set_opacity(pct: i32, app: AppHandle, state: State<'_, AppState>) -> i32 {
    let clamped = pct.clamp(65, 100);
    {
        let mut cfg = state.config.lock().unwrap();
        cfg.opacity = clamped;
        state.paths.save_desktop_config(&cfg);
    }
    if let Some(w) = app.get_webview_window("main") {
        platform::set_window_opacity(&w, clamped);
    }
    clamped
}

#[tauri::command]
pub fn desktop_set_titlebar_theme(theme: String, app: AppHandle) -> bool {
    let is_dark = theme.trim().eq_ignore_ascii_case("dark");
    if let Some(w) = app.get_webview_window("main") {
        #[cfg(target_os = "macos")]
        if theme == "system" {
            return w.set_theme(None).is_ok();
        }
        platform::apply_window_theme(&w, is_dark);
    }
    true
}

#[tauri::command]
pub fn desktop_notify_app_ready(app: AppHandle, state: State<'_, AppState>) -> bool {
    if let Some(w) = app.get_webview_window("main") {
        // Match original monitor-proportional sizing so calendar cells stay square on any DPI
        let (customized, cfg_w, cfg_h, op) = {
            let cfg = state.config.lock().unwrap();
            (cfg.window_size_customized, cfg.window_width, cfg.window_height, cfg.opacity)
        };
        if let Ok(Some(mon)) = w.current_monitor().or_else(|_| w.primary_monitor()) {
            let scale = mon.scale_factor().max(1.0);
            let work = mon.work_area();
            let work_w = (work.size.width as f64) / scale;
            let work_h = (work.size.height as f64) / scale;
            let target_w = if customized {
                (cfg_w as f64).min(work_w - 20.0).max(900.0)
            } else {
                (work_w * 0.75).clamp(1280.0, 1440.0).min(work_w - 24.0).max(900.0)
            };
            let target_h = if customized {
                (cfg_h as f64).min(work_h - 16.0).max(640.0)
            } else {
                (work_h * 0.80).clamp(760.0, 860.0).min(work_h - 24.0).max(640.0)
            };
            let _ = w.set_size(Size::Logical(LogicalSize::new(target_w.round(), target_h.round())));
            let _ = w.center();
        }

        let s = state.db.preferences();
        if s.theme == "system" {
            #[cfg(target_os = "macos")]
            let _ = w.set_theme(None);
            #[cfg(windows)]
            platform::apply_window_theme(&w, matches!(w.theme(), Ok(tauri::Theme::Dark)));
        } else {
            platform::apply_window_theme(&w, s.theme.eq_ignore_ascii_case("dark"));
        }
        if op < 100 {
            platform::set_window_opacity(&w, op);
        }
        #[cfg(target_os = "macos")]
        if std::env::args_os().skip(1).any(|arg| arg == "--minimized") {
            // LaunchAgent starts silently. A subsequent Dock click uses Reopen.
            crate::cleanup::after_ready(state.paths.clone(), app.clone());
            return true;
        }
        if w.show().is_ok() {
            let _ = w.set_focus();
            #[cfg(target_os = "macos")]
            platform::bring_forward(&w);
            #[cfg(target_os = "macos")]
            crate::macos_update::window_ready();
            crate::cleanup::after_ready(state.paths.clone(), app.clone());
        }
    }
    true
}

#[tauri::command]
pub fn desktop_get_status(app: AppHandle, state: State<'_, AppState>) -> Value {
    let cfg: DesktopConfig = state.config.lock().unwrap().clone();
    let today = Local::now().format("%Y-%m-%d").to_string();
    let fstats = if cfg.focus_stats.date == today {
        cfg.focus_stats
    } else {
        FocusStats { date: today, minutes: 0, sessions: 0 }
    };
    let is_max = app
        .get_webview_window("main")
        .and_then(|w| w.is_maximized().ok())
        .unwrap_or(false);

    json!({
        "isDesktop": true,
        "platform": platform::platform_name(),
        "hasNativeTitlebar": cfg!(target_os = "macos"),
        "hasAeroSnap": cfg!(windows),
        "hasClipboardHistory": cfg!(windows),
        "screenPermissionGranted": platform::has_screen_capture_permission(),
        "version": APP_VERSION,
        "alwaysOnTop": cfg.always_on_top,
        "miniMode": cfg.mini_mode,
        "isMaximized": is_max,
        "closeToTray": cfg.close_to_tray,
        "notifyEnabled": cfg.notify_enabled,
        "autoBackup": cfg.auto_backup,
        "clipboardWatch": cfg.clipboard_watch,
        "ecoSleepOnBlur": cfg.eco_sleep_on_blur,
        "autoUpdateCheck": cfg.auto_update_check,
        "opacity": cfg.opacity,
        "autoStart": platform::get_autostart_enabled(),
        "hasTray": true,
        "githubRepo": cfg.github_repo,
        "isFrozen": !cfg!(debug_assertions),
        "dataDir": state.paths.data_dir.to_string_lossy(),
        "vaultDir": state.paths.vault_dir.to_string_lossy(),
        "dbPath": state.paths.db_path.to_string_lossy(),
        "upToDateOnBoot": false,
        "focusStats": fstats,
        "pinnedFiles": cfg.pinned_files
    })
}

#[tauri::command]
pub fn desktop_set_pref(key: String, value: Value, app: AppHandle, state: State<'_, AppState>) -> Value {
    match key.as_str() {
        "autoStart" => {
            let want = value.as_bool().unwrap_or(false);
            let ok = platform::set_autostart_enabled(want);
            json!({ "ok": ok, "value": platform::get_autostart_enabled() })
        }
        "alwaysOnTop" => {
            let want = value.as_bool().unwrap_or(false);
            {
                let mut cfg = state.config.lock().unwrap();
                cfg.always_on_top = want;
                state.paths.save_desktop_config(&cfg);
            }
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_always_on_top(want);
            }
            let _ = app.emit("aurora:sync-pin", want);
            json!({ "ok": true, "value": want })
        }
        "miniMode" => {
            let want = value.as_bool().unwrap_or(false);
            let cur = state.config.lock().unwrap().mini_mode;
            let final_v = if cur != want {
                desktop_toggle_mini_mode(app, state)
            } else {
                cur
            };
            json!({ "ok": true, "value": final_v })
        }
        "opacity" => {
            let v = desktop_set_opacity(value.as_i64().unwrap_or(100) as i32, app, state);
            json!({ "ok": true, "value": v })
        }
        "githubRepo" => {
            let raw = value.as_str().unwrap_or("").trim();
            let norm = if raw.is_empty() { String::new() } else { normalize_github_repo(raw) };
            if !raw.is_empty() && norm.is_empty() {
                return json!({ "ok": false, "error": "Geçersiz GitHub repo formatı (örn: kullaniciadi/aurora)" });
            }
            let mut cfg = state.config.lock().unwrap();
            cfg.github_repo = norm.clone();
            state.paths.save_desktop_config(&cfg);
            json!({ "ok": true, "value": norm })
        }
        "closeToTray" | "notifyEnabled" | "autoBackup" | "clipboardWatch" | "ecoSleepOnBlur" | "autoUpdateCheck" => {
            let want = value.as_bool().unwrap_or(false);
            let mut cfg = state.config.lock().unwrap();
            match key.as_str() {
                "closeToTray" => cfg.close_to_tray = want,
                "notifyEnabled" => cfg.notify_enabled = want,
                "autoBackup" => cfg.auto_backup = want,
                "clipboardWatch" => cfg.clipboard_watch = want,
                "ecoSleepOnBlur" => cfg.eco_sleep_on_blur = want,
                "autoUpdateCheck" => {
                    cfg.auto_update_check = want;
                    #[cfg(windows)]
                    if !want { crate::installed_update::cancel_automatic(); }
                    #[cfg(target_os = "macos")]
                    if !want { crate::macos_update::cancel_automatic(); }
                },
                _ => {}
            }
            state.paths.save_desktop_config(&cfg);
            json!({ "ok": true, "value": want })
        }
        _ => json!({ "ok": false }),
    }
}

#[tauri::command]
pub fn desktop_record_focus_minutes(minutes: i32, session: String, state: State<'_, AppState>) -> FocusStats {
    let today = Local::now().format("%Y-%m-%d").to_string();
    let mut cfg = state.config.lock().unwrap();
    if cfg.focus_stats.date != today {
        cfg.focus_stats = FocusStats { date: today, minutes: 0, sessions: 0 };
        cfg.focus_credit = Default::default();
    }
    if session.is_empty() || session.len() > 64 { return cfg.focus_stats.clone(); }
    let previous = if cfg.focus_credit.0 == session { cfg.focus_credit.1 } else { 0 };
    let now = minutes.clamp(0, 60);
    if now != previous {
        cfg.focus_stats.minutes += now - previous;
        cfg.focus_stats.sessions += (now > 0) as i32 - (previous > 0) as i32;
        cfg.focus_credit = (session, now);
    }
    state.paths.save_desktop_config(&cfg);
    cfg.focus_stats.clone()
}

#[tauri::command]
pub fn desktop_get_scratchpad(state: State<'_, AppState>) -> String {
    fs::read_to_string(&state.paths.scratchpad_file).unwrap_or_default()
}

#[tauri::command]
pub fn desktop_save_scratchpad(text: String, state: State<'_, AppState>) -> bool {
    atomic_write_text(&state.paths.scratchpad_file, &text).is_ok()
}

#[tauri::command]
pub fn desktop_read_clipboard_smart() -> Value {
    platform::read_clipboard_smart()
}

#[tauri::command]
pub fn desktop_open_clipboard_history() -> Value {
    json!({ "ok": platform::open_clipboard_history() })
}

#[tauri::command]
pub fn desktop_open_external_url(url: String, app: AppHandle) -> bool {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return false;
    }
    app.opener().open_url(trimmed, None::<&str>).is_ok()
}

#[tauri::command]
pub fn desktop_open_vault_folder(app: AppHandle, state: State<'_, AppState>) -> bool {
    let _ = state.paths.ensure_structure();
    app.opener()
        .open_path(state.paths.vault_dir.to_string_lossy(), None::<&str>)
        .is_ok()
}

#[tauri::command]
pub fn desktop_open_vault_image(filename: String, app: AppHandle, state: State<'_, AppState>) -> bool {
    let Some(safe) = Path::new(&filename).file_name().and_then(|s| s.to_str()) else {
        return false;
    };
    let target = state.paths.images_dir.join(safe);
    if !target.exists() {
        return false;
    }
    app.opener()
        .open_path(target.to_string_lossy(), None::<&str>)
        .is_ok()
}

#[tauri::command]
pub fn desktop_sync_vault_now(state: State<'_, AppState>) -> Value {
    vault::sync_vault_with_db(&state.paths, &state.db)
}

#[tauri::command]
pub fn desktop_pick_pinned_item(kind: String, app: AppHandle, state: State<'_, AppState>) -> Value {
    let picked = if kind == "folder" {
        app.dialog().file().blocking_pick_folder()
    } else {
        app.dialog().file().blocking_pick_file()
    };
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else {
        return json!({ "ok": false, "cancelled": true });
    };
    let path_str = path.to_string_lossy().to_string();
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&path_str)
        .to_string();
    let is_dir = path.is_dir();

    let mut cfg = state.config.lock().unwrap();
    if !cfg.pinned_files.iter().any(|p| p.path.eq_ignore_ascii_case(&path_str)) {
        cfg.pinned_files.push(PinnedFile {
            id: format!("pin_{}", chrono::Utc::now().timestamp_millis()),
            name,
            path: path_str,
            is_dir,
        });
        state.paths.save_desktop_config(&cfg);
    }
    json!({ "ok": true, "pinnedFiles": cfg.pinned_files })
}

#[tauri::command]
pub fn desktop_remove_pinned_item(id: String, state: State<'_, AppState>) -> Value {
    let mut cfg = state.config.lock().unwrap();
    cfg.pinned_files.retain(|p| p.id != id);
    state.paths.save_desktop_config(&cfg);
    json!({ "ok": true, "pinnedFiles": cfg.pinned_files })
}

#[tauri::command]
pub fn desktop_open_local_path(path: String, app: AppHandle) -> Value {
    let p = Path::new(&path);
    if !p.exists() {
        return json!({ "ok": false, "error": "Dosya veya klasör bulunamadı." });
    }
    match app.opener().open_path(&path, None::<&str>) {
        Ok(_) => json!({ "ok": true }),
        Err(e) => json!({ "ok": false, "error": e.to_string() }),
    }
}

#[tauri::command]
pub async fn desktop_backup_now(state: State<'_, AppState>) -> Result<Value, String> {
    let db = state.db.clone();
    let result = tauri::async_runtime::spawn_blocking(move || db.create_backup(7))
        .await.map_err(|e| e.to_string()).and_then(|r| r);
    Ok(match result {
        Ok(p) => json!({
            "ok": true,
            "filename": p.file_name().and_then(|s| s.to_str()).unwrap_or("backup.db"),
            "path": p.to_string_lossy()
        }),
        Err(e) => json!({ "ok": false, "error": e }),
    })
}

#[tauri::command]
pub fn desktop_capture_screen(app: AppHandle) -> Value {
    // Check macOS Screen Recording permission BEFORE hiding the window
    if !platform::has_screen_capture_permission() {
        let err_msg = match platform::capture_primary_screen_png_data_url() {
            Err(e) => e.trim_start_matches("PERMISSION_REQUIRED:").to_string(),
            Ok(data_url) => return json!({ "ok": true, "dataUrl": data_url }),
        };
        return json!({
            "ok": false,
            "permissionRequired": true,
            "error": err_msg
        });
    }

    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
    std::thread::sleep(std::time::Duration::from_millis(240));
    let res = platform::capture_primary_screen_png_data_url();
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.set_focus();
    }
    match res {
        Ok(data_url) => json!({ "ok": true, "dataUrl": data_url }),
        Err(e) => {
            if let Some(msg) = e.strip_prefix("PERMISSION_REQUIRED:") {
                json!({ "ok": false, "permissionRequired": true, "error": msg })
            } else {
                json!({ "ok": false, "error": e })
            }
        }
    }
}

#[tauri::command]
pub fn desktop_open_screen_permission_settings() -> bool {
    platform::open_screen_capture_settings()
}

#[tauri::command]
pub fn desktop_capture_clipboard_image() -> Value {
    match platform::capture_clipboard_image_data_url() {
        Ok(data_url) => json!({ "ok": true, "dataUrl": data_url }),
        Err(e) => json!({ "ok": false, "error": e }),
    }
}

#[tauri::command]
pub async fn desktop_send_notification(title: String, message: String, app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    if !state.config.lock().unwrap_or_else(|e| e.into_inner()).notify_enabled {
        return Ok(false);
    }
    tauri::async_runtime::spawn_blocking(move ||
        crate::platform::send_native_notification(&app, &title, &message)
    ).await.map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn desktop_check_updates(repo_override: String, state: State<'_, AppState>) -> Result<Value, String> {
    let configured = state.config.lock().unwrap().github_repo.clone();
    let info = updater::check_for_updates(&repo_override, &configured).await;
    if let Some(cu) = info["checksumUrl"].as_str() {
        *state.last_checksum_url.lock().unwrap() = cu.to_string();
    }
    Ok(info)
}

#[tauri::command]
pub async fn desktop_prepare_update(
    download_url: String,
    asset_name: String,
    automatic: bool,
    relaunch: Option<bool>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let want_relaunch = relaunch.unwrap_or(false);
    // Start the monotonic transfer clock after redirects and manifest checks.
    // WebView event delivery can be delayed or batched by the window manager.
    let started = std::sync::OnceLock::new();
    let progress = |percent: u8, received: u64| {
        let elapsed = started.get_or_init(std::time::Instant::now).elapsed();
        let _ = app.emit("aurora:update-progress", json!({
            "percent": percent, "received": received, "elapsedMs": elapsed.as_secs_f64() * 1000.0
        }));
    };
    #[cfg(windows)]
    {
        if download_url.is_empty() && crate::installed_update::set_relaunch(want_relaunch) {
            return Ok(json!({"ok":true, "pending":true, "relaunch":want_relaunch}));
        }
        let sums = state.last_checksum_url.lock().unwrap().clone();
        crate::installed_update::prepare(&download_url, &asset_name, &sums, automatic, want_relaunch, &state, &progress).await?;
        Ok(json!({"ok":true, "pending":true, "relaunch":want_relaunch}))
    }
    #[cfg(target_os = "macos")]
    {
        if download_url.is_empty() && crate::macos_update::set_relaunch(want_relaunch) {
            return Ok(json!({"ok":true, "pending":true, "relaunch":want_relaunch}));
        }
        let sums = state.last_checksum_url.lock().unwrap().clone();
        crate::macos_update::prepare(&download_url, &asset_name, &sums, automatic, want_relaunch, &state, &progress).await?;
        Ok(json!({"ok":true, "pending":true, "relaunch":want_relaunch}))
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = (download_url, asset_name, automatic, want_relaunch, state);
        Err("Bu platformda otomatik kurulum desteklenmiyor.".into())
    }
}

#[tauri::command]
pub async fn desktop_apply_update(
    download_url: String,
    asset_name: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let checksum_url = state.last_checksum_url.lock().unwrap().clone();
    let res = updater::apply_update(&download_url, &asset_name, &checksum_url).await;
    if res["restarting"].as_bool().unwrap_or(false) {
        let app_clone = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(450));
            app_clone.exit(0);
        });
    }
    Ok(res)
}

#[tauri::command]
pub async fn desktop_download_update(download_url:String,asset_name:String,reveal:bool,app:AppHandle,state:State<'_,AppState>) -> Result<Value,String> {
    let sums=state.last_checksum_url.lock().unwrap().clone();
    let dir=app.path().download_dir().map_err(|e|e.to_string())?;
    let file=updater::download_release(&download_url,&asset_name,&sums,&dir).await?;
    if reveal { app.opener().open_path(dir.to_string_lossy().to_string(),None::<&str>).map_err(|e|e.to_string())?; }
    Ok(json!({"ok":true,"file":file}))
}

// Resolve a closed set of public data files. No user data, cookies or provider
// credentials leave the device. Validate cached and downloaded bytes alike.
#[tauri::command]
pub async fn region_pack(id: String, cached: Option<String>) -> Result<String, String> {
    use sha2::{Digest, Sha256};
    let annual = id.starts_with("annual:");
    let id = id.strip_prefix("annual:").unwrap_or(&id);
    if annual && (id == "en" || cached.is_some()) { return Err("Invalid supplement".into()); }
    let expected = match id {
        "TR" => "22b88fc4c3ab25810b41c055cc98af0f3274c29994b8d65224a64571011e963f",
        "US" => "0e4f4fff441e0cf46a71f796fee0d97a6fca423658622d2aa075e3cba2c2dd5a",
        "DE" => "5654bed871253f8eafd085a123bdbd82212047bf2be84c85794fe64408304abd",
        "DE-BE" => "618bd19dbd6a9bfe45af5a1c8baeab75985200bdeee2279dc7ff48d5325c9de1",
        "DE-BY" => "a7ca20f3b2303c0a394f73e430703ba99b9d42b90fb0f89398ce882b2f2b884c",
        "GB-EAW" => "e56384993d54c30d484114be415c38638502134023d6198cbb5e605cf6291c52",
        "FR" => "6b22154f267e6003fd260440abe43b98a044ac0bd8d8be636acea6e1fb5f6580",
        "ES" => "0ba2eed52d9efb349669bbbd35aa2e79e47603bfd8d1cec9f287f8f6a8356c0c",
        "IT" => "3ca55236a7ea03efb7de59412ea7343ad47ebd0b7b28c96bd1671344f8ada1c9",
        "NL" => "c05937d548a96ac88942ee9978e9997f44e4501fe33d70ef2fb35d65261eb7bd",
        "BE" => "b29c6da07e410fc14d4849accf4dd107d12c496878115b3b404c2eefbb21b117",
        "AT" => "e79fe720677aff7aef7b0d26440ec72c89bdecb49a2c690876e067d1eff88f07",
        "PT" => "e117e39d057e0e229ef0fb8b01f9ca14fbdb0343502bf85542e3dfb1d4fc2b8c",
        "PL" => "c1ac935fdbf6bfea009b6115242e4e9bb58ea4a5f865fefc044a980d05c9e27c",
        "IE" => "eb3c8b9c1df79fc125455ea835df884d5732626c83dfb06c6d1f25b78c86b4d2",
        "SE" => "50cd09f4e0b9488d41740df951b45904b93d66d552e73d5ab468502a55a70ac3",
        "FI" => "90a425544b642042207f71aad908e3628850985f2975c8367f1fbfb083eea427",
        "NO" => "0d7445a49a46925c281c2b8b26e7157f8c5792a8704ebc4ea7c81af6df4389b3",
        "DK" => "33a2093925a545993ae315765ee31f5ecc34d3c0fb3c57e21f3b5456333e72f8",
        "GR" => "4dd032ea024d02b49db266f594555d88b4a49972bc884983ba664e37d58a900f",
        "CA" => "f2481684b429af41bd4d89c19b85013fc4bce04b33ab1f732cb7a45b451baa79",
        "BR" => "8149377b5a5ae1f855c89c2059e4efd57f1c242a93bb8fb767e27fd88763a332",
        "MX" => "6df08fc4d9be0ad5a20e31509a2efda7115e1d08d5b6cfff69057c0591ce4d14",
        "AR" => "ef63b86073a06b0c899cf30d7704a6a7556861251b4a2ec2d7c62eb6b0b188ab",
        "AU" => "9f67ccd50e4b35ed7c1f2c2ff85b42f8dfc8f843d348b2e75994c0e20b947c07",
        "NZ" => "1135eafffe9ad769a42a29b6b0921e806e4211c3c9fc42750fe56be14ae390d4",
        "JP" => "27954f1319daedf59ff7f52a542079bd791ab1c0c99c5c4dae6ad7542d12e35e",
        "KR" => "0b38a136480d5070ad6cb3f1a6286c2c1eafabbecafe225967285ac162a4b601",
        "SG" => "56c8eb52e458abda68c19649b89839f5f85aabdf39e94b6cb4dc19bcac38a171",
        "IN" => "b2a904f8677874dd1017fe73c0d8e7dddd9ebaa165dda6c338ac5df155ab1e72",
        "ID" => "5119bdabb64891c9ad2b6419e5ddf89b9549f7e9f522b4f02683f7341eda83f3",
        "PH" => "0f2480483fc1c3941c6b5ec95f2f738c267429cacbc13dcd156d3b5a5554e626",
        "ZA" => "a800a471e08ad5bc69adf800b4cef68a0925812f5135a9ae731b6d4394ba4b08",
        "CN" => "5633d7bf4c8e70e4eff9bbdb348a4f58ab5c78719e1447f3eee029fac891fd71",
        "AE" => "6d4e059753ace8f6f610a04c0c3479fa4dd22c0ac8fa62943ed4bb23757b0923",
        "AZ" => "c2b5ffd38bf3134c103966171649e84fe796b750e4f57c950f5c53e19ad491b3",
        "GB-SCT" => "84d800063469b11e67901addc7779d0d463c71bfd4b4edc8bbf4e3a44efda03d",
        "GB-NIR" => "08435b7ee415303514db41db51f260d7606461966c3b6e5bdd78c55fe481366a",
        "en" => "a6442a35dc7b5325c79ddf0ef7a67e4d5fcdfa8971bfe12f0ab33b3e6359df50",
        _ => return Err("Unknown regional package".into()),
    };
    let raw = match cached {
        Some(data) => data,
        None => {
            let client = reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .timeout(std::time::Duration::from_secs(15))
                .build().map_err(|e| e.to_string())?;
            let url = if annual {
                format!("https://raw.githubusercontent.com/kurucaberk/aurora-web/main/packs/annual/{id}.json")
            } else { format!("https://kurucaberk.github.io/aurora-web/packs/v1/{id}.json") };
            let mut response = client.get(url).send().await.and_then(|r| r.error_for_status())
                .map_err(|e| e.to_string())?;
            let mut bytes = Vec::new();
            while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
                if bytes.len() + chunk.len() > 120_000 { return Err("Package too large".into()); }
                bytes.extend_from_slice(&chunk);
            }
            String::from_utf8(bytes).map_err(|e| e.to_string())?
        }
    };
    if raw.len() > 120_000 || (!annual && format!("{:x}", Sha256::digest(raw.as_bytes())) != expected) {
        return Err("Invalid regional package".into());
    }
    Ok(raw)
}

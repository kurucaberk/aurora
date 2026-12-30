mod maintenance;
mod cleanup;
#[cfg(any(windows, test))]
mod legacy_project;
mod ai;
mod assistant;
mod guide;
mod ambient;
mod commands;
mod db;
mod drawer;
mod models;
mod paths;
mod platform;
mod routine;
mod schedule;
mod secrets;
mod updater;
#[cfg(windows)]
mod installed_update;
#[cfg(target_os = "macos")]
mod macos_update;
mod vault;

use crate::ai::AiClient;
use crate::db::Database;
use crate::drawer::DrawerStore;
use crate::models::DesktopConfig;
use crate::paths::AppPaths;
use crate::secrets::SecretStore;
use chrono::Local;
use regex::Regex;
use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use tauri::http::Response;
use tauri::menu::{Menu, MenuItem};
#[cfg(not(target_os = "macos"))]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

pub struct AppState {
    pub paths: AppPaths,
    pub secrets: Arc<SecretStore>,
    pub db: Arc<Database>,
    pub drawer: Arc<DrawerStore>,
    pub ai: Arc<AiClient>,
    pub config: Arc<Mutex<DesktopConfig>>,
    pub last_checksum_url: Mutex<String>,
}

fn show_and_focus(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        #[cfg(target_os = "macos")]
        platform::bring_forward(&w);
    }
    let _ = app.emit("aurora:sleep-state", false);
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    let (quick_lbl, drawer_lbl) = ("Hızlı Plan Ekle (⌘⌥N)", "Karalamayi Aç (⌘⌥D)");
    #[cfg(not(target_os = "macos"))]
    let (quick_lbl, drawer_lbl) = ("Hızlı Plan Ekle (Ctrl+Alt+N)", "Karalamayi Aç (Ctrl+Alt+D)");

    let show_i = MenuItem::with_id(app, "show", "Aurora'yı Göster", true, None::<&str>)?;
    let quick_i = MenuItem::with_id(app, "quick", quick_lbl, true, None::<&str>)?;
    let drawer_i = MenuItem::with_id(app, "drawer", drawer_lbl, true, None::<&str>)?;
    let vault_i = MenuItem::with_id(app, "vault", "AuroraKasa Klasörünü Aç", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_i, &quick_i, &drawer_i, &vault_i, &quit_i])?;

    let mut builder = TrayIconBuilder::with_id("aurora-tray")
        .tooltip("Aurora — Kişisel Planlama")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_and_focus(app),
            "quick" => {
                show_and_focus(app);
                let _ = app.emit("aurora:quick-capture", ());
            }
            "drawer" => {
                show_and_focus(app);
                let _ = app.emit("aurora:open-drawer", ());
            }
            "vault" => {
                let state = app.state::<AppState>();
                let _ = tauri_plugin_opener::OpenerExt::opener(app)
                    .open_path(state.paths.vault_dir.to_string_lossy(), None::<&str>);
            }
            "quit" => app.exit(0),
            _ => {}
        });

    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_and_focus(tray.app_handle());
            }
        });
    }

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    let _ = builder.build(app)?;
    Ok(())
}

fn setup_global_shortcuts(app: &tauri::App) {
    let gs = app.global_shortcut();
    // macOS: Cmd+Option+A/N/S/D | Windows: Ctrl+Alt+A/N/S/D
    for combo in [
        "CommandOrControl+Alt+A",
        "CommandOrControl+Alt+N",
        "CommandOrControl+Alt+S",
        "CommandOrControl+Alt+D",
    ] {
        let _ = gs.register(combo);
    }
}

fn spawn_background_services(
    app: AppHandle,
    db: Arc<Database>,
    config: Arc<Mutex<DesktopConfig>>,
) {
    let db_bk = db.clone();
    let cfg_bk = config.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(4));
        if cfg_bk.lock().unwrap().auto_backup {
            let _ = db_bk.create_backup(7);
        }
    });

    let app_cb = app.clone();
    let cfg_cb = config.clone();
    std::thread::spawn(move || {
        let date_re = Regex::new(
            r"(?i)(?:\b\d{1,2}[./]\d{1,2}[./]20\d{2}\b|\b20\d{2}-\d{1,2}-\d{1,2}\b|\b(?:yarın|yarin|bugün|bugun|haftaya)\b|\b(?:[01]?\d|2[0-3]):[0-5]\d\b|https?://(?:[\w.-]*zoom\.us|meet\.google\.com|teams\.microsoft\.com)/\S+)",
        )
        .unwrap();
        let mut last_clip = platform::get_clipboard_text();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(2200));
            if !cfg_cb.lock().unwrap().clipboard_watch {
                continue;
            }
            let cur = platform::get_clipboard_text();
            let trimmed = cur.trim();
            if trimmed.len() >= 6 && trimmed.len() <= 260 && cur != last_clip {
                last_clip = cur.clone();
                if date_re.is_match(trimmed) {
                    let _ = app_cb.emit("aurora:smart-clipboard", trimmed.to_string());
                }
            }
        }
    });

    let app_rem = app;
    let db_rem = db;
    let cfg_rem = config;
    std::thread::spawn(move || {
        let mut notified: HashSet<(String, String)> = HashSet::new();
        let mut notified_date = String::new();
        let mut checked_day = None;
        loop {
            std::thread::sleep(std::time::Duration::from_secs(15));
            let clock = Local::now().naive_local();
            if checked_day != Some(clock.date()) {
                if let Ok(added) = db_rem.run_automations(clock) {
                    checked_day = Some(clock.date());
                    if !added.is_empty() {
                        let state = app_rem.state::<AppState>();
                        for item in &added { let _ = vault::sync_item_to_vault(&state.paths, item); }
                        let _ = app_rem.emit("aurora:scheduled", added.len());
                    }
                }
            }
            if !cfg_rem.lock().unwrap_or_else(|e| e.into_inner()).notify_enabled {
                continue;
            }
            let now = Local::now();
            let today = now.format("%Y-%m-%d").to_string();
            if notified_date != today {
                notified.clear();
                notified_date = today;
            }
            // Check current minute + 2-minute catch-up window so macOS App Nap or brief sleep never skips a reminder.
            for offset in 0..=2_i64 {
                let target = now - chrono::TimeDelta::minutes(offset);
                if target.format("%Y-%m-%d").to_string() != notified_date {
                    continue;
                }
                let check_hm = target.format("%H:%M").to_string();
                for (id, title) in db_rem.reminders_at(&notified_date, &check_hm) {
                    if notified.insert((id, check_hm.clone())) {
                        let body = format!("{check_hm} — {title}");
                        let _ = crate::platform::send_native_notification(&app_rem, "Aurora Hatırlatma", &body);
                        let _ = app_rem.emit("aurora:reminder", serde_json::json!({
                            "title": "Aurora Hatırlatma",
                            "body": body,
                        }));
                    }
                }
            }
        }
    });
}

pub fn run() {
    let paths = AppPaths::resolve();
    let secrets = Arc::new(SecretStore::new(paths.clone()));
    // Database::open initializes the vault before opening SQLite. Do not retry in a
    // different directory if macOS denies access to the user's existing documents.
    let db = match Database::open(paths.clone(), &secrets) {
        Ok(db) => Arc::new(db),
        Err(error) => {
            eprintln!("AuroraKasa açılamadı: {error}");
            #[cfg(target_os = "macos")]
            platform::show_vault_error();
            return;
        }
    };
    let drawer = Arc::new(DrawerStore::new(paths.clone()));
    let ai = Arc::new(AiClient::new());
    let config = Arc::new(Mutex::new(paths.load_desktop_config()));

    let _ = vault::sync_vault_with_db(&paths, &db);
    if let Ok(added) = db.run_automations(Local::now().naive_local()) {
        for item in added { let _ = vault::sync_item_to_vault(&paths, &item); }
    }

    let drawer_proto = drawer.clone();
    let db_bg = db.clone();
    let cfg_bg = config.clone();
    let cfg_evt = config.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_and_focus(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    let s = shortcut.to_string().to_lowercase();
                    if s.contains("keya") || s.ends_with("+a") {
                        if let Some(w) = app.get_webview_window("main") {
                            if w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) {
                                let _ = w.hide();
                                let _ = app.emit("aurora:sleep-state", true);
                            } else {
                                show_and_focus(app);
                            }
                        }
                    } else if s.contains("keyn") || s.ends_with("+n") {
                        show_and_focus(app);
                        let _ = app.emit("aurora:quick-capture", ());
                    } else if s.contains("keyd") || s.ends_with("+d") {
                        show_and_focus(app);
                        let _ = app.emit("aurora:open-drawer", ());
                    } else if s.contains("keys") || s.ends_with("+s") {
                        let app_c = app.clone();
                        std::thread::spawn(move || {
                            match platform::capture_primary_screen_png_data_url() {
                                Ok(data_url) => {
                                    show_and_focus(&app_c);
                                    let _ = app_c.emit("aurora:captured-screen", data_url);
                                }
                                Err(e) if e.starts_with("PERMISSION_REQUIRED:") => {
                                    show_and_focus(&app_c);
                                    let msg = e.trim_start_matches("PERMISSION_REQUIRED:").to_string();
                                    let _ = app_c.emit("aurora:screen-permission-needed", msg);
                                }
                                Err(_) => {}
                            }
                        });
                    }
                })
                .build(),
        )
        .register_uri_scheme_protocol("aurora-vault", move |_ctx, request| {
            let path = request.uri().path();
            let filename = path.trim_start_matches('/').trim_start_matches("image/");
            let decoded = url::form_urlencoded::parse(format!("f={filename}").as_bytes())
                .next()
                .map(|(_, v)| v.into_owned())
                .unwrap_or_else(|| filename.to_string());
            if let Some((bytes, mime)) = drawer_proto.read_image_bytes(&decoded) {
                Response::builder()
                    .status(200)
                    .header("Content-Type", mime)
                    .header("Cache-Control", "max-age=3600")
                    .body(bytes)
                    .unwrap()
            } else {
                Response::builder().status(404).body(Vec::new()).unwrap()
            }
        })
        .manage(AppState {
            paths,
            secrets,
            db,
            drawer,
            ai,
            config,
            last_checksum_url: Mutex::new(String::new()),
        })
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_decorations(true);
            }
            #[cfg(windows)]
            installed_update::after_start();
            #[cfg(target_os = "macos")]
            macos_update::after_start();
            let _ = setup_tray(app);
            setup_global_shortcuts(app);
            spawn_background_services(app.handle().clone(), db_bg, cfg_bg);
            Ok(())
        })
        .on_window_event(move |window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                if cfg_evt.lock().unwrap().close_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                    let _ = window.app_handle().emit("aurora:sleep-state", true);
                }
            }
            WindowEvent::Focused(focused) => {
                if cfg_evt.lock().unwrap().eco_sleep_on_blur {
                    let _ = window.app_handle().emit("aurora:sleep-state", !*focused);
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_state,
            commands::update_settings,
            commands::create_item,
            commands::create_week,
            commands::update_item,
            commands::delete_item,
            commands::update_habit_profile,
            commands::list_drawer_items,
            commands::create_drawer_item,
            commands::update_drawer_item,
            commands::delete_drawer_item,
            commands::read_vault_image_data_url,
            commands::get_schedule_day,
            commands::auto_slot_schedule,
            commands::resolve_schedule_conflicts,
            commands::import_json,
            commands::import_ics,
            commands::export_file,
            ambient::ambient_recording,
            commands::ai_get_daily,
            commands::region_pack,
            commands::ai_get_ambient,
            commands::ai_get_status,
            commands::cancel_operation,
            commands::ai_test,
            commands::ai_plan,
            commands::ai_chat,
            commands::ai_vision,
            commands::ai_parse_quick,
            commands::ai_organize,
            commands::ai_polish,
            commands::ai_optimize_prompt,
            commands::list_chat_sessions,
            commands::search_chats,
            commands::organize_chats,
            commands::generate_chat_title,
            commands::create_chat_session,
            commands::get_chat_session,
            commands::rename_chat_session,
            commands::delete_chat_session,
            commands::desktop_minimize,
            commands::desktop_toggle_maximize,
            commands::desktop_start_drag,
            commands::desktop_start_resize,
            commands::desktop_close_window,
            commands::desktop_quit_app,
            commands::desktop_toggle_on_top,
            commands::desktop_toggle_mini_mode,
            commands::desktop_set_opacity,
            commands::desktop_set_titlebar_theme,
            commands::desktop_notify_app_ready,
            commands::desktop_get_status,
            commands::desktop_set_pref,
            commands::desktop_record_focus_minutes,
            commands::desktop_get_scratchpad,
            commands::desktop_save_scratchpad,
            commands::desktop_read_clipboard_smart,
            commands::desktop_open_clipboard_history,
            commands::desktop_open_external_url,
            commands::desktop_open_vault_folder,
            commands::desktop_open_vault_image,
            commands::desktop_sync_vault_now,
            commands::desktop_pick_pinned_item,
            commands::desktop_remove_pinned_item,
            commands::desktop_open_local_path,
            commands::desktop_backup_now,
            commands::desktop_capture_screen,
            commands::desktop_open_screen_permission_settings,
            commands::desktop_capture_clipboard_image,
            commands::desktop_send_notification,
            commands::desktop_check_updates,
            commands::desktop_apply_update,
            commands::desktop_prepare_update,
            commands::desktop_download_update,
            maintenance::desktop_uninstall,
        ])
        .build(tauri::generate_context!())
        .expect("Aurora Tauri uygulaması başlatılamadı")
        .run(|app, event| {
            #[cfg(windows)]
            if matches!(&event, tauri::RunEvent::Exit) {
                let enabled = app.state::<AppState>().config.lock().unwrap().auto_update_check;
                let _ = installed_update::on_exit(enabled);
            }
            #[cfg(target_os = "macos")]
            if matches!(&event, tauri::RunEvent::Exit) {
                let enabled = app.state::<AppState>().config.lock().unwrap().auto_update_check;
                let _ = macos_update::on_exit(enabled);
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                // Dock clicks must also raise an already visible but obscured window.
                show_and_focus(app);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}

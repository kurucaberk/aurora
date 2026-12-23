use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::*;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use macos::*;

#[cfg(not(any(windows, target_os = "macos")))]
mod fallback {
    use tauri::WebviewWindow;

    pub fn platform_name() -> &'static str { "linux" }
    pub fn dpapi_unprotect_b64(_b64: &str) -> Option<String> { None }
    pub fn apply_window_theme(_window: &WebviewWindow, _is_dark: bool) {}
    pub fn set_window_opacity(_window: &WebviewWindow, _pct: i32) {}
    pub fn start_edge_resize(_window: &WebviewWindow, _edge: &str) -> bool { false }
    pub fn get_autostart_enabled() -> bool { false }
    pub fn set_autostart_enabled(_enabled: bool) -> bool { false }
    pub fn open_clipboard_history() -> bool { false }
    pub fn ensure_notification_aumid() {}
    pub fn has_screen_capture_permission() -> bool { true }
    pub fn open_screen_capture_settings() -> bool { false }
    pub fn capture_primary_screen_png_data_url() -> Result<String, String> {
        Err("Ekran yakalama bu platformda desteklenmiyor.".to_string())
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
pub use fallback::*;

/// Shared RGBA -> PNG data URL encoder (used by both Windows GDI and cross-platform clipboard).
pub fn encode_rgba_png_data_url(width: u32, height: u32, rgba: &[u8]) -> Result<String, String> {
    let mut buf = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut buf, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
        writer.write_image_data(rgba).map_err(|e| e.to_string())?;
    }
    Ok(format!("data:image/png;base64,{}", B64.encode(&buf)))
}

pub fn get_clipboard_text() -> String {
    arboard::Clipboard::new()
        .ok()
        .and_then(|mut cb| cb.get_text().ok())
        .unwrap_or_default()
}

pub fn capture_clipboard_image_data_url() -> Result<String, String> {
    let mut cb = arboard::Clipboard::new().map_err(|e| format!("Pano açılamadı: {e}"))?;
    let img = cb.get_image().map_err(|_| "Panoda görsel bulunamadı".to_string())?;
    encode_rgba_png_data_url(img.width as u32, img.height as u32, img.bytes.as_ref())
}

pub fn read_clipboard_smart() -> Value {
    if let Ok(data_url) = capture_clipboard_image_data_url() {
        return json!({ "ok": true, "kind": "image", "imageDataUrl": data_url });
    }
    let text = get_clipboard_text().trim().to_string();
    if !text.is_empty() {
        return json!({ "ok": true, "kind": "text", "text": text });
    }
    json!({ "ok": false, "error": "Pano boş" })
}

/// Sends a native OS notification.
/// On macOS, requests notification permission if not yet granted and falls back
/// to `/usr/bin/osascript` (using `on run argv` so special characters are safe)
/// when ad-hoc signed bundles or pending permissions prevent UNUserNotificationCenter delivery.
pub fn send_native_notification(app: &tauri::AppHandle, title: &str, body: &str) -> bool {
    use tauri_plugin_notification::NotificationExt;

    #[cfg(target_os = "macos")]
    {
        let granted = app
            .notification()
            .permission_state()
            .map(|s| format!("{s:?}").eq_ignore_ascii_case("granted"))
            .unwrap_or(false);
        if !granted {
            let _ = app.notification().request_permission();
        }
        let ok = app
            .notification()
            .builder()
            .title(title)
            .body(body)
            .sound("Ping")
            .show()
            .is_ok();
        if granted && ok {
            return true;
        }
        return std::process::Command::new("/usr/bin/osascript")
            .args([
                "-e",
                "on run argv\n  display notification (item 2 of argv) with title (item 1 of argv) sound name \"Ping\"\nend run",
                "--",
                title,
                body,
            ])
            .status()
            .map(|s| s.success())
            .unwrap_or(ok);
    }

    #[cfg(not(target_os = "macos"))]
    {
        ensure_notification_aumid();
        let mut builder = app.notification().builder().title(title).body(body);
        #[cfg(target_os = "windows")]
        {
            builder = builder.sound("Default");
        }
        builder.show().is_ok()
    }
}

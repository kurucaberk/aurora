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

/// Call on a worker thread. macOS asks for permission asynchronously.
pub fn send_native_notification(app: &tauri::AppHandle, title: &str, body: &str) -> bool {
    #[cfg(target_os = "macos")]
    {
        use std::ffi::{c_char, CString};
        extern "C" {
            fn aurora_notify(title: *const c_char, body: *const c_char) -> i32;
        }
        let _ = app;
        let (Ok(title), Ok(body)) = (CString::new(title), CString::new(body)) else {
            return false;
        };
        // SAFETY: both strings live through the call; the native side copies
        // them into NSStrings before scheduling any asynchronous work.
        unsafe { aurora_notify(title.as_ptr(), body.as_ptr()) == 1 }
    }

    #[cfg(not(target_os = "macos"))]
    {
        use tauri_plugin_notification::NotificationExt;
        ensure_notification_aumid();
        let mut builder = app.notification().builder().title(title).body(body);
        #[cfg(target_os = "windows")]
        {
            builder = builder.sound("Default");
        }
        builder.show().is_ok()
    }
}

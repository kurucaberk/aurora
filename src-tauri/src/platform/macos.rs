use base64::{engine::general_purpose::STANDARD as B64, Engine};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use tauri::{Theme, WebviewWindow};

const LAUNCH_AGENT_LABEL: &str = "com.kurucaberk.aurora";
const SCREEN_PERM_URL: &str =
    "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture";

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

pub fn bring_forward(window: &WebviewWindow) {
    let main = window.clone();
    let _ = window.run_on_main_thread(move || {
        extern "C" {
            fn aurora_bring_forward(window: *mut std::ffi::c_void);
        }
        if let Ok(native) = main.ns_window() {
            // The main window is alive for the duration of this main-thread call.
            unsafe { aurora_bring_forward(native) };
        }
    });
}

pub fn platform_name() -> &'static str {
    "macos"
}

/// DPAPI is Windows-only; macOS stores secrets natively in Apple Keychain via `keyring`.
pub fn dpapi_unprotect_b64(_b64: &str) -> Option<String> {
    None
}

/// Sync macOS native window appearance (Light / Dark) without DWM.
pub fn apply_window_theme(window: &WebviewWindow, is_dark: bool) {
    let theme = if is_dark { Theme::Dark } else { Theme::Light };
    let _ = window.set_theme(Some(theme));
}

/// Window transparency (Ghost Mode) is a Windows layered-window feature; no-op on macOS.
pub fn set_window_opacity(_window: &WebviewWindow, _pct: i32) {}

/// macOS uses native window borders and traffic-light buttons; custom edge resize is unused.
pub fn start_edge_resize(_window: &WebviewWindow, _edge: &str) -> bool {
    false
}

fn launch_agent_path() -> Option<PathBuf> {
    let home = std::env::var("HOME").ok()?;
    Some(
        PathBuf::from(home)
            .join("Library")
            .join("LaunchAgents")
            .join(format!("{LAUNCH_AGENT_LABEL}.plist")),
    )
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

pub fn clear_own_login_item(exe: &std::path::Path) {
    let Some(plist) = launch_agent_path() else { return };
    let expected = format!("<string>{}</string>", xml_escape(&exe.to_string_lossy()));
    if fs::read_to_string(&plist).is_ok_and(|s| s.contains(&expected)) {
        let _ = fs::remove_file(plist);
    }
}

pub fn get_autostart_enabled() -> bool {
    launch_agent_path().map(|p| p.exists()).unwrap_or(false)
}

pub fn set_autostart_enabled(enabled: bool) -> bool {
    let Some(plist_path) = launch_agent_path() else {
        return false;
    };
    if !enabled {
        return !plist_path.exists() || fs::remove_file(&plist_path).is_ok();
    }

    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    if let Some(parent) = plist_path.parent() {
        if fs::create_dir_all(parent).is_err() {
            return false;
        }
    }
    let exe_escaped = xml_escape(&exe.to_string_lossy());
    let plist = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>{LAUNCH_AGENT_LABEL}</string>
    <key>ProgramArguments</key>
    <array>
        <string>{exe_escaped}</string>
        <string>--minimized</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <false/>
</dict>
</plist>
"#
    );
    fs::write(&plist_path, plist).is_ok()
}

/// macOS has no Win+V clipboard history overlay; frontend falls back to normal clipboard paste.
pub fn open_clipboard_history() -> bool {
    false
}

pub fn has_screen_capture_permission() -> bool {
    unsafe { CGPreflightScreenCaptureAccess() }
}

pub fn open_screen_capture_settings() -> bool {
    Command::new("open")
        .arg(SCREEN_PERM_URL)
        .spawn()
        .is_ok()
}

/// Capture primary display on macOS using built-in `/usr/sbin/screencapture`.
/// Checks Screen Recording permission first and triggers macOS permission prompt if missing.
pub fn capture_primary_screen_png_data_url() -> Result<String, String> {
    if !has_screen_capture_permission() {
        unsafe {
            let _ = CGRequestScreenCaptureAccess();
        }
        return Err(
            "PERMISSION_REQUIRED:Ekran tarama için macOS Ekran Kaydı izni gerekiyor. \
             Sistem Ayarları → Gizlilik ve Güvenlik → Ekran Kaydı bölümünden Aurora'ya izin verip uygulamayı yeniden başlatın."
                .to_string(),
        );
    }

    let tmp_path = std::env::temp_dir().join(format!(
        "aurora-cap-{}-{}.png",
        std::process::id(),
        chrono::Utc::now().timestamp_millis()
    ));

    let status = Command::new("/usr/sbin/screencapture")
        .args(["-x", "-t", "png"])
        .arg(&tmp_path)
        .status()
        .map_err(|e| format!("Ekran yakalama başlatılamadı: {e}"))?;

    if !status.success() || !tmp_path.exists() {
        let _ = fs::remove_file(&tmp_path);
        return Err("Ekran görüntüsü alınamadı.".to_string());
    }

    let bytes = fs::read(&tmp_path).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("Ekran görüntüsü okunamadı: {e}")
    })?;
    let _ = fs::remove_file(&tmp_path);

    if bytes.is_empty() {
        return Err("Boş ekran görüntüsü döndü.".to_string());
    }
    Ok(format!("data:image/png;base64,{}", B64.encode(&bytes)))
}


/// The webview does not exist yet. Standard Additions needs no access to Finder.
pub fn show_vault_error() {
    let _ = Command::new("/usr/bin/osascript")
        .arg("-e")
        .arg(r#"display alert "AuroraKasa açılamadı" message "Belgeler/AuroraKasa klasörünün erişilebilir olduğunu kontrol edin. Sistem Ayarları → Gizlilik ve Güvenlik → Dosyalar ve Klasörler bölümünde Aurora için Belgeler erişimini kontrol edip uygulamayı yeniden açın. Sorun sürerse kasayı silmeden destek alın." as warning"#)
        .status();
}

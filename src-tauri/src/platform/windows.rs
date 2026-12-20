use super::encode_rgba_png_data_url;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::ptr::{null, null_mut};
use tauri::WebviewWindow;
use windows_sys::Win32::Foundation::{LocalFree, HWND};
use windows_sys::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
    DWMWCP_ROUND,
};
use windows_sys::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, SRCCOPY,
};
use windows_sys::Win32::Security::Cryptography::{
    CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
    HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_SZ,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    ReleaseCapture, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
    VK_LWIN,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetSystemMetrics, GetWindowLongPtrW, PostMessageW, SetLayeredWindowAttributes,
    SetWindowLongPtrW, GWL_EXSTYLE, HTBOTTOM, HTBOTTOMLEFT, HTBOTTOMRIGHT, HTLEFT, HTRIGHT, HTTOP,
    HTTOPLEFT, HTTOPRIGHT, LWA_ALPHA, SM_CXSCREEN, SM_CYSCREEN, WM_NCLBUTTONDOWN, WS_EX_LAYERED,
};

pub fn platform_name() -> &'static str {
    "windows"
}

fn to_wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

fn extract_hwnd(window: &WebviewWindow) -> Option<HWND> {
    let handle = window.window_handle().ok()?;
    match handle.as_raw() {
        RawWindowHandle::Win32(h) => Some(h.hwnd.get() as isize as HWND),
        _ => None,
    }
}

pub fn dpapi_unprotect_b64(b64: &str) -> Option<String> {
    let mut enc = B64.decode(b64.trim()).ok()?;
    if enc.is_empty() {
        return None;
    }
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: enc.len() as u32,
        pbData: enc.as_mut_ptr(),
    };
    let mut out_blob = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };

    unsafe {
        let ok = CryptUnprotectData(
            &in_blob,
            null_mut(),
            null(),
            null_mut(),
            null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        );
        if ok == 0 || out_blob.pbData.is_null() {
            return None;
        }
        let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
        let text = String::from_utf8_lossy(slice).trim().to_string();
        LocalFree(out_blob.pbData as _);
        if text.is_empty() { None } else { Some(text) }
    }
}

pub fn apply_window_theme(window: &WebviewWindow, is_dark: bool) {
    let Some(hwnd) = extract_hwnd(window) else { return };
    let dark_val: i32 = if is_dark { 1 } else { 0 };
    let corner_pref: u32 = DWMWCP_ROUND as u32;
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE as u32,
            &dark_val as *const _ as *const _,
            std::mem::size_of::<i32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            &corner_pref as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
    }
}

pub fn set_window_opacity(window: &WebviewWindow, pct: i32) {
    let Some(hwnd) = extract_hwnd(window) else { return };
    let clamped = pct.clamp(65, 100);
    let alpha = ((clamped as f32 / 100.0) * 255.0).round() as u8;
    unsafe {
        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        if clamped < 100 {
            if (ex_style & (WS_EX_LAYERED as isize)) == 0 {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex_style | (WS_EX_LAYERED as isize));
            }
            SetLayeredWindowAttributes(hwnd, 0, alpha, LWA_ALPHA);
        } else if (ex_style & (WS_EX_LAYERED as isize)) != 0 {
            SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex_style & !(WS_EX_LAYERED as isize));
        }
    }
}

pub fn start_edge_resize(window: &WebviewWindow, edge: &str) -> bool {
    let ht = match edge {
        "n" => HTTOP,
        "s" => HTBOTTOM,
        "e" => HTRIGHT,
        "w" => HTLEFT,
        "nw" => HTTOPLEFT,
        "ne" => HTTOPRIGHT,
        "sw" => HTBOTTOMLEFT,
        "se" => HTBOTTOMRIGHT,
        _ => return false,
    };
    let Some(hwnd) = extract_hwnd(window) else {
        return false;
    };
    unsafe {
        let _ = ReleaseCapture();
        PostMessageW(hwnd, WM_NCLBUTTONDOWN, ht as usize, 0) != 0
    }
}

/// Read the installer's per-user registration for a custom target directory.
pub fn installed_location() -> Option<std::path::PathBuf> {
    use std::os::windows::ffi::OsStringExt;
    let subkey = to_wide(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\com.kurucaberk.aurora_is1");
    let name = to_wide("InstallLocation");
    let mut key: HKEY = null_mut();
    let mut buf = vec![0u16; 32768];
    let mut size = (buf.len() * 2) as u32;
    let mut kind = 0u32;
    unsafe {
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_READ, &mut key) != 0 {
            return None;
        }
        let status = RegQueryValueExW(key, name.as_ptr(), null(), &mut kind,
                                      buf.as_mut_ptr().cast(), &mut size);
        RegCloseKey(key);
        if status != 0 || kind != REG_SZ || size % 2 != 0 { return None; }
    }
    buf.truncate(size as usize / 2);
    if buf.last() == Some(&0) { buf.pop(); }
    Some(std::path::PathBuf::from(std::ffi::OsString::from_wide(&buf)))
}

const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE_NAME: &str = "AuroraPlanner";

pub fn get_autostart_enabled() -> bool {
    let subkey = to_wide(RUN_SUBKEY);
    let val_name = to_wide(RUN_VALUE_NAME);
    let mut hkey: HKEY = null_mut();
    unsafe {
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_READ, &mut hkey) != 0 {
            return false;
        }
        let mut size: u32 = 0;
        let exists = RegQueryValueExW(hkey, val_name.as_ptr(), null(), null_mut(), null_mut(), &mut size) == 0;
        RegCloseKey(hkey);
        exists
    }
}

pub fn set_autostart_enabled(enabled: bool) -> bool {
    let subkey = to_wide(RUN_SUBKEY);
    let val_name = to_wide(RUN_VALUE_NAME);
    let mut hkey: HKEY = null_mut();
    unsafe {
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_WRITE, &mut hkey) != 0 {
            return false;
        }
        let ok = if enabled {
            if let Ok(exe) = std::env::current_exe() {
                let cmd = format!("\"{}\" --minimized", exe.to_string_lossy());
                let wide = to_wide(&cmd);
                let byte_len = (wide.len() * 2) as u32;
                RegSetValueExW(
                    hkey,
                    val_name.as_ptr(),
                    0,
                    REG_SZ,
                    wide.as_ptr() as *const u8,
                    byte_len,
                ) == 0
            } else {
                false
            }
        } else {
            let res = RegDeleteValueW(hkey, val_name.as_ptr());
            res == 0 || res == 2
        };
        RegCloseKey(hkey);
        ok
    }
}

pub fn open_clipboard_history() -> bool {
    let make_key = |vk: u16, flags: u32| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    let vk_v: u16 = 0x56;
    let inputs = [
        make_key(VK_LWIN, 0),
        make_key(vk_v, 0),
        make_key(vk_v, KEYEVENTF_KEYUP),
        make_key(VK_LWIN, KEYEVENTF_KEYUP),
    ];
    unsafe {
        let sent = SendInput(
            inputs.len() as u32,
            inputs.as_ptr(),
            std::mem::size_of::<INPUT>() as i32,
        );
        sent == inputs.len() as u32
    }
}

pub fn has_screen_capture_permission() -> bool {
    true
}

pub fn open_screen_capture_settings() -> bool {
    false
}

pub fn capture_primary_screen_png_data_url() -> Result<String, String> {
    unsafe {
        let w = GetSystemMetrics(SM_CXSCREEN);
        let h = GetSystemMetrics(SM_CYSCREEN);
        if w <= 0 || h <= 0 {
            return Err("Ekran boyutu okunamadı".to_string());
        }
        let hdc_screen = GetDC(null_mut());
        if hdc_screen.is_null() {
            return Err("Ekran DC açılamadı".to_string());
        }
        let hdc_mem = CreateCompatibleDC(hdc_screen);
        let hbmp = CreateCompatibleBitmap(hdc_screen, w, h);
        let old = SelectObject(hdc_mem, hbmp);
        let blt_ok = BitBlt(hdc_mem, 0, 0, w, h, hdc_screen, 0, 0, SRCCOPY);

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [std::mem::zeroed()],
        };

        let mut pixels = vec![0u8; (w as usize) * (h as usize) * 4];
        let lines = if blt_ok != 0 {
            GetDIBits(
                hdc_mem,
                hbmp,
                0,
                h as u32,
                pixels.as_mut_ptr() as *mut _,
                &mut bmi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        SelectObject(hdc_mem, old);
        DeleteObject(hbmp);
        DeleteDC(hdc_mem);
        ReleaseDC(null_mut(), hdc_screen);

        if lines == 0 {
            return Err("Ekran görüntüsü alınamadı".to_string());
        }

        for px in pixels.chunks_exact_mut(4) {
            px.swap(0, 2);
            px[3] = 255;
        }
        encode_rgba_png_data_url(w as u32, h as u32, &pixels)
    }
}

/// Ensure HKCU AppUserModelId registration so Windows 10/11 displays native Toast notifications
/// even before Start Menu shortcut cache refreshes.
pub fn ensure_notification_aumid() {
    unsafe {
        let subkey = to_wide("Software\\Classes\\AppUserModelId\\com.kurucaberk.aurora");
        let mut hkey: HKEY = null_mut();
        let status = RegCreateKeyExW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            0,
            null(),
            0,
            KEY_WRITE,
            null(),
            &mut hkey,
            null_mut(),
        );
        if status != 0 || hkey.is_null() {
            return;
        }
        let name = to_wide("DisplayName");
        let val = to_wide("Aurora");
        let _ = RegSetValueExW(
            hkey,
            name.as_ptr(),
            0,
            REG_SZ,
            val.as_ptr() as *const u8,
            (val.len() * 2) as u32,
        );
        RegCloseKey(hkey);
    }
}

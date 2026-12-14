"""
Aurora Windows Desktop Shell (PyWebView + Edge WebView2).
Handles frameless Win32 drag/snap/resize, taskbar minimize toggle, system tray,
global hotkeys, smart clipboard detection, DPAPI-backed vault integration, and GitHub auto-updates.
"""

from __future__ import annotations

import base64
import ctypes
import hashlib
import io
import json
import os
import queue
import re
import secrets
import sys
import threading
import time
import subprocess
import urllib.error
import urllib.request
from urllib.parse import urlparse
import zipfile
import webbrowser
from datetime import datetime
from pathlib import Path

os.environ["AURORA_DESKTOP_MODE"] = "1"

import webview  # type: ignore

try:
    from PIL import Image, ImageDraw, ImageGrab  # type: ignore
except ImportError:
    Image = None
    ImageDraw = None
    ImageGrab = None

try:
    import pystray  # type: ignore
except ImportError:
    pystray = None

if sys.platform == "win32":
    import winreg
    import winsound
else:
    winreg = None
    winsound = None

import server

APP_VERSION = "2.7.4"
# Default release repository for desktop auto-updates
DEFAULT_GITHUB_REPO = "kurucaberk/aurora"
RUN_REG_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"
RUN_REG_NAME = "AuroraPlanner"
LEGACY_CONFIG_FILE = server.DATA_DIR / "desktop_config.json"
LEGACY_PORT_LOCK_FILE = server.DATA_DIR / ".aurora_desktop.port"
PORT_LOCK_FILE = server.VAULT_META_DIR / ".aurora_desktop.port"
CONFIG_FILE = server.VAULT_META_DIR / "desktop_config.json"

DEFAULT_DESKTOP_CONFIG = {
    "alwaysOnTop": False,
    "closeToTray": True,
    "notifyEnabled": True,
    "autoBackup": True,
    "miniMode": False,
    "clipboardWatch": True,
    "ecoSleepOnBlur": True,
    "opacity": 100,
    "autoUpdateCheck": False,
    "windowSizeCustomized": False,
    "windowWidth": 1380,
    "windowHeight": 960,
    "githubRepo": DEFAULT_GITHUB_REPO,
    "lastInstalledVersion": "",
    "justUpdated": False,
    "pinnedFiles": [],
    "focusStats": {"date": "", "minutes": 0, "sessions": 0},
}

# Win32 hotkey constants
WM_HOTKEY = 0x0312
MOD_ALT = 0x0001
MOD_CONTROL = 0x0002
MOD_NOREPEAT = 0x4000
HOTKEY_TOGGLE = 1  # Ctrl + Alt + A
HOTKEY_QUICK = 2   # Ctrl + Alt + N
HOTKEY_VISION = 3  # Ctrl + Alt + S
HOTKEY_DRAWER = 4  # Ctrl + Alt + D

CLIPBOARD_DATE_RE = re.compile(
    r"(?:\b\d{1,2}[./]\d{1,2}[./]20\d{2}\b|"
    r"\b20\d{2}-\d{1,2}-\d{1,2}\b|"
    r"\b\d{1,2}\s+(?:ocak|şubat|subat|mart|nisan|mayıs|mayis|haziran|temmuz|ağustos|agustos|eylül|eylul|ekim|kasım|kasim|aralık|aralik)\b|"
    r"\b(?:yarın|yarin|bugün|bugun|öbür\s+gün|obur\s+gun|haftaya|gelecek\s+hafta)\b|"
    r"\bsaat\s+\d{1,2}(?:[:.]\d{2})?\b|"
    r"\b(?:[01]?\d|2[0-3]):[0-5]\d\b|"
    r"https?://(?:[\w.-]*zoom\.us|meet\.google\.com|teams\.microsoft\.com)/\S+)",
    re.IGNORECASE,
)


def load_desktop_config() -> dict:
    cfg = json.loads(json.dumps(DEFAULT_DESKTOP_CONFIG))
    server.VAULT_META_DIR.mkdir(parents=True, exist_ok=True)
    if not CONFIG_FILE.exists() and LEGACY_CONFIG_FILE.exists():
        try:
            CONFIG_FILE.write_text(LEGACY_CONFIG_FILE.read_text(encoding="utf-8"), encoding="utf-8")
            LEGACY_CONFIG_FILE.unlink()
        except OSError:
            pass
    if CONFIG_FILE.exists():
        try:
            raw = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                cfg.update(raw)
        except (OSError, json.JSONDecodeError):
            pass
    if not isinstance(cfg.get("pinnedFiles"), list):
        cfg["pinnedFiles"] = []
    if not isinstance(cfg.get("focusStats"), dict):
        cfg["focusStats"] = {"date": "", "minutes": 0, "sessions": 0}
    if not str(cfg.get("githubRepo") or "").strip() and DEFAULT_GITHUB_REPO:
        cfg["githubRepo"] = DEFAULT_GITHUB_REPO
    return cfg


def save_desktop_config(cfg: dict) -> None:
    try:
        server._atomic_write_json(CONFIG_FILE, cfg)
    except OSError:
        pass


def get_autostart_enabled() -> bool:
    if not winreg:
        return False
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_REG_PATH, 0, winreg.KEY_READ) as key:
            val, _ = winreg.QueryValueEx(key, RUN_REG_NAME)
            return bool(val)
    except OSError:
        return False




def get_windows_system_is_dark() -> bool:
    """Read Windows AppsUseLightTheme registry value; returns True when dark."""
    if not winreg:
        return False
    try:
        key_path = r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_READ) as key:
            val, _ = winreg.QueryValueEx(key, "AppsUseLightTheme")
            return int(val) == 0
    except OSError:
        return False


def resolve_theme_is_dark(theme: str | None) -> bool:
    t = str(theme or "").strip().lower()
    if t == "dark":
        return True
    if t == "system":
        return get_windows_system_is_dark()
    return False


def set_autostart_enabled(enabled: bool) -> bool:
    if not winreg:
        return False
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_REG_PATH, 0, winreg.KEY_SET_VALUE) as key:
            if enabled:
                if getattr(sys, "frozen", False):
                    cmd = f'"{Path(sys.executable).resolve()}"'
                else:
                    pyw = Path(sys.executable).with_name("pythonw.exe")
                    runner = pyw if pyw.exists() else Path(sys.executable)
                    cmd = f'"{runner}" "{Path(__file__).resolve()}"'
                winreg.SetValueEx(key, RUN_REG_NAME, 0, winreg.REG_SZ, cmd)
            else:
                try:
                    winreg.DeleteValue(key, RUN_REG_NAME)
                except FileNotFoundError:
                    pass
        return True
    except OSError:
        return False


def try_wakeup_existing_instance() -> bool:
    """Signal an already-running Aurora instance to focus its window."""
    if not PORT_LOCK_FILE.exists():
        return False
    try:
        raw_lock = PORT_LOCK_FILE.read_text(encoding="utf-8").strip()
        port_part, _, wk_tok = raw_lock.partition(":")
        port = int(port_part.strip())
        headers = {"Content-Type": "application/json"}
        if wk_tok.strip():
            headers["X-Aurora-Wakeup"] = wk_tok.strip()
        req = urllib.request.Request(
            f"http://{server.HOST}:{port}/api/desktop/wakeup",
            data=b"{}",
            headers=headers,
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=1.2) as resp:
            return resp.status == 200
    except Exception:
        return False


def write_port_lock(port: int, wakeup_token: str = "") -> None:
    try:
        payload = f"{int(port)}:{wakeup_token}" if wakeup_token else str(int(port))
        server._atomic_write_text(PORT_LOCK_FILE, payload)
        if LEGACY_PORT_LOCK_FILE.exists():
            LEGACY_PORT_LOCK_FILE.unlink()
    except OSError:
        pass


def clear_port_lock() -> None:
    for p in (PORT_LOCK_FILE, LEGACY_PORT_LOCK_FILE):
        try:
            if p.exists():
                p.unlink()
        except OSError:
            pass


def run_daily_auto_backup_if_needed() -> None:
    today_prefix = f"aurora-db-{datetime.now().strftime('%Y-%m-%d')}"
    if server.BACKUP_DIR.exists():
        if any(p.name.startswith(today_prefix) for p in server.BACKUP_DIR.glob("aurora-db-*.db")):
            return
    try:
        server.create_sqlite_backup(max_keep=7)
    except Exception:
        pass


# Win32 structures & 64-bit safe helpers
class _WIN_POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


class _WIN_RECT(ctypes.Structure):
    _fields_ = [
        ("left", ctypes.c_long),
        ("top", ctypes.c_long),
        ("right", ctypes.c_long),
        ("bottom", ctypes.c_long),
    ]


class _MONITORINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", ctypes.c_uint),
        ("rcMonitor", _WIN_RECT),
        ("rcWork", _WIN_RECT),
        ("dwFlags", ctypes.c_uint),
    ]


class _PROCESS_MEMORY_COUNTERS(ctypes.Structure):
    _fields_ = [
        ("cb", ctypes.c_uint),
        ("PageFaultCount", ctypes.c_uint),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
    ]


def _find_window_hwnd(title_hint: str = "Aurora") -> int | None:
    if sys.platform != "win32":
        return None
    try:
        user32 = ctypes.windll.user32
        user32.FindWindowW.argtypes = [ctypes.c_wchar_p, ctypes.c_wchar_p]
        user32.FindWindowW.restype = ctypes.c_void_p
        hwnd = user32.FindWindowW(None, title_hint)
        if hwnd:
            return int(hwnd)
        target_pid = os.getpid()
        found = []

        user32.GetWindowThreadProcessId.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_ulong)]
        user32.GetWindowThreadProcessId.restype = ctypes.c_ulong
        user32.IsWindowVisible.argtypes = [ctypes.c_void_p]
        user32.IsWindowVisible.restype = ctypes.c_bool

        @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
        def enum_cb(h, _):
            pid = ctypes.c_ulong()
            user32.GetWindowThreadProcessId(ctypes.c_void_p(h), ctypes.byref(pid))
            if pid.value == target_pid and user32.IsWindowVisible(ctypes.c_void_p(h)):
                found.append(int(h))
            return True

        user32.EnumWindows(enum_cb, 0)
        return found[0] if found else None
    except Exception:
        return None


def _get_window_dpi(hwnd: int) -> int:
    if sys.platform != "win32":
        return 96
    try:
        fn = ctypes.windll.user32.GetDpiForWindow
        fn.argtypes = [ctypes.c_void_p]
        fn.restype = ctypes.c_uint
        dpi = int(fn(ctypes.c_void_p(hwnd)))
        return dpi if dpi >= 96 else 96
    except Exception:
        return 96


def _get_system_dpi() -> int:
    if sys.platform != "win32":
        return 96
    try:
        fn = ctypes.windll.user32.GetDpiForSystem
        fn.restype = ctypes.c_uint
        dpi = int(fn())
        return dpi if dpi >= 96 else 96
    except Exception:
        return 96


def _compute_default_window_geometry(hwnd: int | None = None) -> tuple[int, int, int, int, int, int]:
    """Compute monitor-proportional default window size and centered work-area coordinates."""
    wl, wt, wr, wb = _get_monitor_work_area(hwnd=hwnd)
    work_w = max(800, wr - wl)
    work_h = max(600, wb - wt)
    dpi = _get_window_dpi(hwnd) if hwnd else _get_system_dpi()
    scale = dpi / 96.0
    work_w_log = work_w / scale
    work_h_log = work_h / scale

    log_w = max(1180, min(1440, int(round(work_w_log * 0.73))))
    log_h = max(840, min(1000, int(round(work_h_log * 0.94))))
    if log_w > int(work_w_log - 28):
        log_w = max(900, int(work_w_log - 28))
    if log_h > int(work_h_log - 18):
        log_h = max(640, int(work_h_log - 18))

    phys_w = min(work_w - 20, int(round(log_w * scale)))
    phys_h = min(work_h - 12, int(round(log_h * scale)))
    phys_x = wl + max(8, (work_w - phys_w) // 2)
    phys_y = wt + max(8, (work_h - phys_h) // 2)
    return log_w, log_h, phys_x, phys_y, phys_w, phys_h


_TR_MONTHS_LIST = [
    "", "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
]


def _format_release_date_tr(iso_str: str) -> str:
    """Format a GitHub UTC ISO timestamp into a localized Turkish date string."""
    raw = str(iso_str or "").strip()
    if not raw:
        return ""
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone()
        return f"{dt.day} {_TR_MONTHS_LIST[dt.month]} {dt.year}"
    except Exception:
        m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", raw)
        if m:
            y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
            if 1 <= mo <= 12:
                return f"{d} {_TR_MONTHS_LIST[mo]} {y}"
        return raw[:10]


def _clean_release_notes(raw_notes: str) -> str:
    """Strip auto-generated changelog links and raw Markdown syntax from release notes."""
    text = str(raw_notes or "").strip()
    if not text:
        return ""
    cleaned_lines = []
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if re.match(r"^\*{0,2}\s*full\s+changelog\s*\*{0,2}\s*:", s, re.IGNORECASE):
            continue
        if re.match(r"^#{1,4}\s*what'?s\s+changed\s*$", s, re.IGNORECASE):
            continue
        s = re.sub(r"^#{1,4}\s*", "", s)
        s = re.sub(r"\*\*([^*]+)\*\*", r"\1", s)
        s = re.sub(r"`([^`]+)`", r"\1", s)
        s = re.sub(r"\s+in\s+https?://github\.com/\S+$", "", s)
        if s:
            cleaned_lines.append(s)
    return "\n".join(cleaned_lines)[:1200]


def _get_monitor_work_area(hwnd: int | None = None, pt: _WIN_POINT | None = None) -> tuple[int, int, int, int]:
    """Return the active monitor work area (excluding taskbar) as (left, top, right, bottom)."""
    if sys.platform != "win32":
        return (0, 0, 1440, 900)
    try:
        user32 = ctypes.windll.user32
        MONITOR_DEFAULTTONEAREST = 2
        hmon = None
        if pt is not None:
            user32.MonitorFromPoint.argtypes = [_WIN_POINT, ctypes.c_uint]
            user32.MonitorFromPoint.restype = ctypes.c_void_p
            hmon = user32.MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST)
        if not hmon and hwnd:
            user32.MonitorFromWindow.argtypes = [ctypes.c_void_p, ctypes.c_uint]
            user32.MonitorFromWindow.restype = ctypes.c_void_p
            hmon = user32.MonitorFromWindow(ctypes.c_void_p(hwnd), MONITOR_DEFAULTTONEAREST)
        if hmon:
            mi = _MONITORINFO()
            mi.cbSize = ctypes.sizeof(_MONITORINFO)
            user32.GetMonitorInfoW.argtypes = [ctypes.c_void_p, ctypes.POINTER(_MONITORINFO)]
            user32.GetMonitorInfoW.restype = ctypes.c_bool
            if user32.GetMonitorInfoW(ctypes.c_void_p(hmon), ctypes.byref(mi)):
                w = mi.rcWork
                return (int(w.left), int(w.top), int(w.right), int(w.bottom))
        user32.GetSystemMetrics.argtypes = [ctypes.c_int]
        user32.GetSystemMetrics.restype = ctypes.c_int
        sw = int(user32.GetSystemMetrics(0))
        sh = int(user32.GetSystemMetrics(1))
        return (0, 0, sw, max(400, sh - 44))
    except Exception:
        return (0, 0, 1440, 860)


def _set_window_pos(hwnd: int, x: int, y: int, w: int, h: int) -> None:
    if sys.platform != "win32" or not hwnd:
        return
    try:
        user32 = ctypes.windll.user32
        user32.SetWindowPos.argtypes = [
            ctypes.c_void_p, ctypes.c_void_p,
            ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_uint,
        ]
        user32.SetWindowPos.restype = ctypes.c_bool
        SWP_FLAGS = 0x0004 | 0x0010  # SWP_NOZORDER | SWP_NOACTIVATE
        user32.SetWindowPos(ctypes.c_void_p(hwnd), None, int(x), int(y), int(w), int(h), SWP_FLAGS)
    except Exception:
        pass


def _get_window_rect(hwnd: int) -> tuple[int, int, int, int] | None:
    if sys.platform != "win32" or not hwnd:
        return None
    try:
        user32 = ctypes.windll.user32
        user32.GetWindowRect.argtypes = [ctypes.c_void_p, ctypes.POINTER(_WIN_RECT)]
        user32.GetWindowRect.restype = ctypes.c_bool
        rect = _WIN_RECT()
        if user32.GetWindowRect(ctypes.c_void_p(hwnd), ctypes.byref(rect)):
            return (int(rect.left), int(rect.top), int(rect.right), int(rect.bottom))
    except Exception:
        pass
    return None


def _set_window_opacity_win32(hwnd: int, pct: int) -> None:
    if sys.platform != "win32" or not hwnd:
        return
    pct = max(55, min(100, int(pct)))
    alpha = int(round((pct / 100.0) * 255))
    try:
        user32 = ctypes.windll.user32
        GWL_EXSTYLE = -20
        WS_EX_LAYERED = 0x00080000
        LWA_ALPHA = 0x00000002

        user32.GetWindowLongW.argtypes = [ctypes.c_void_p, ctypes.c_int]
        user32.GetWindowLongW.restype = ctypes.c_long
        user32.SetWindowLongW.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_long]
        user32.SetWindowLongW.restype = ctypes.c_long
        user32.SetLayeredWindowAttributes.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_ubyte, ctypes.c_uint]
        user32.SetLayeredWindowAttributes.restype = ctypes.c_bool

        hwnd_p = ctypes.c_void_p(hwnd)
        ex_style = user32.GetWindowLongW(hwnd_p, GWL_EXSTYLE)
        if not (ex_style & WS_EX_LAYERED):
            user32.SetWindowLongW(hwnd_p, GWL_EXSTYLE, ex_style | WS_EX_LAYERED)
        user32.SetLayeredWindowAttributes(hwnd_p, 0, alpha, LWA_ALPHA)
    except Exception:
        pass


def get_process_memory_mb() -> float:
    """Return current process WorkingSetSize in megabytes."""
    if sys.platform != "win32":
        return 0.0
    try:
        kernel32 = ctypes.windll.kernel32
        psapi = ctypes.windll.psapi
        kernel32.GetCurrentProcess.restype = ctypes.c_void_p
        psapi.GetProcessMemoryInfo.argtypes = [
            ctypes.c_void_p,
            ctypes.POINTER(_PROCESS_MEMORY_COUNTERS),
            ctypes.c_uint,
        ]
        psapi.GetProcessMemoryInfo.restype = ctypes.c_bool
        pmc = _PROCESS_MEMORY_COUNTERS()
        pmc.cb = ctypes.sizeof(_PROCESS_MEMORY_COUNTERS)
        if psapi.GetProcessMemoryInfo(kernel32.GetCurrentProcess(), ctypes.byref(pmc), pmc.cb):
            return round(pmc.WorkingSetSize / (1024 * 1024), 1)
    except Exception:
        pass
    return 0.0


def trim_process_memory() -> float:
    """Trim process working set and run a passive SQLite WAL checkpoint."""
    if sys.platform == "win32":
        try:
            kernel32 = ctypes.windll.kernel32
            kernel32.GetCurrentProcess.restype = ctypes.c_void_p
            kernel32.SetProcessWorkingSetSize.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_size_t]
            kernel32.SetProcessWorkingSetSize.restype = ctypes.c_bool
            kernel32.SetProcessWorkingSetSize(kernel32.GetCurrentProcess(), ctypes.c_size_t(-1), ctypes.c_size_t(-1))
        except Exception:
            pass
    try:
        with server.get_conn() as conn:
            conn.execute("PRAGMA wal_checkpoint(PASSIVE);")
    except Exception:
        pass
    return get_process_memory_mb()


def read_clipboard_text_win32() -> str:
    """Read Unicode plain text from the Windows clipboard via Win32 API."""
    if sys.platform != "win32":
        return ""
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    CF_UNICODETEXT = 13

    user32.OpenClipboard.argtypes = [ctypes.c_void_p]
    user32.OpenClipboard.restype = ctypes.c_bool
    user32.IsClipboardFormatAvailable.argtypes = [ctypes.c_uint]
    user32.IsClipboardFormatAvailable.restype = ctypes.c_bool
    user32.GetClipboardData.argtypes = [ctypes.c_uint]
    user32.GetClipboardData.restype = ctypes.c_void_p
    user32.CloseClipboard.restype = ctypes.c_bool
    kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalUnlock.restype = ctypes.c_bool

    if not user32.IsClipboardFormatAvailable(CF_UNICODETEXT):
        return ""
    if not user32.OpenClipboard(None):
        return ""
    try:
        handle = user32.GetClipboardData(CF_UNICODETEXT)
        if not handle:
            return ""
        ptr = kernel32.GlobalLock(ctypes.c_void_p(handle))
        if not ptr:
            return ""
        try:
            text = ctypes.wstring_at(ptr)
            return str(text or "").strip()
        finally:
            kernel32.GlobalUnlock(ctypes.c_void_p(handle))
    except Exception:
        return ""
    finally:
        user32.CloseClipboard()




class _MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", ctypes.c_int32),
        ("dy", ctypes.c_int32),
        ("mouseData", ctypes.c_uint32),
        ("dwFlags", ctypes.c_uint32),
        ("time", ctypes.c_uint32),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class _KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", ctypes.c_uint16),
        ("wScan", ctypes.c_uint16),
        ("dwFlags", ctypes.c_uint32),
        ("time", ctypes.c_uint32),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class _HARDWAREINPUT(ctypes.Structure):
    _fields_ = [
        ("uMsg", ctypes.c_uint32),
        ("wParamL", ctypes.c_uint16),
        ("wParamH", ctypes.c_uint16),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [
        ("mi", _MOUSEINPUT),
        ("ki", _KEYBDINPUT),
        ("hi", _HARDWAREINPUT),
    ]


class _INPUT(ctypes.Structure):
    _fields_ = [
        ("type", ctypes.c_uint32),
        ("union", _INPUT_UNION),
    ]


def trigger_win_v_clipboard_history() -> bool:
    """Trigger Windows Clipboard History (Win + V) using Win32 SendInput."""
    if sys.platform != "win32":
        return False
    try:
        user32 = ctypes.windll.user32
        INPUT_KEYBOARD = 1
        KEYEVENTF_KEYUP = 0x0002
        VK_LWIN = 0x5B
        VK_V = 0x56
        VK_CONTROL = 0x11
        VK_MENU = 0x12
        VK_SHIFT = 0x10

        user32.SendInput.argtypes = [ctypes.c_uint, ctypes.POINTER(_INPUT), ctypes.c_int]
        user32.SendInput.restype = ctypes.c_uint
        user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
        user32.GetAsyncKeyState.restype = ctypes.c_short

        def _kb(vk: int, flags: int = 0) -> _INPUT:
            inp = _INPUT()
            inp.type = INPUT_KEYBOARD
            inp.union.ki.wVk = vk
            inp.union.ki.wScan = 0
            inp.union.ki.dwFlags = flags
            inp.union.ki.time = 0
            inp.union.ki.dwExtraInfo = 0
            return inp

        events: list[_INPUT] = []
        # Release held modifier keys so Win+V registers cleanly
        for mod_vk in (VK_CONTROL, VK_MENU, VK_SHIFT):
            if (user32.GetAsyncKeyState(mod_vk) & 0x8000) != 0:
                events.append(_kb(mod_vk, KEYEVENTF_KEYUP))

        events.extend([
            _kb(VK_LWIN, 0),
            _kb(VK_V, 0),
            _kb(VK_V, KEYEVENTF_KEYUP),
            _kb(VK_LWIN, KEYEVENTF_KEYUP),
        ])

        arr = (_INPUT * len(events))(*events)
        sent = user32.SendInput(len(events), arr, ctypes.sizeof(_INPUT))
        if sent > 0:
            return True

        # Fallback: keybd_event
        user32.keybd_event.argtypes = [ctypes.c_ubyte, ctypes.c_ubyte, ctypes.c_uint32, ctypes.c_size_t]
        user32.keybd_event(VK_LWIN, 0, 0, 0)
        user32.keybd_event(VK_V, 0, 0, 0)
        user32.keybd_event(VK_V, 0, KEYEVENTF_KEYUP, 0)
        user32.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0)
        return True
    except Exception:
        return False


def normalize_github_repo(raw: str) -> str:
    """Normalize a GitHub repository URL or slug into owner/repo format."""
    s = str(raw or "").strip()
    if not s:
        return ""
    s = re.sub(r"^https?://(?:www\.)?github\.com/", "", s, flags=re.IGNORECASE)
    s = s.strip("/")
    if s.lower().endswith(".git"):
        s = s[:-4]
    parts = [p for p in s.split("/") if p]
    if len(parts) < 2:
        return ""
    candidate = f"{parts[0]}/{parts[1]}"
    if not re.match(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", candidate):
        return ""
    return candidate


def _is_trusted_github_url(url: str) -> bool:
    """Restrict updater downloads to official GitHub HTTPS domains."""
    try:
        p = urlparse(str(url or "").strip())
        if p.scheme != "https":
            return False
        host = (p.hostname or "").lower()
        return (
            host == "github.com"
            or host == "api.github.com"
            or host.endswith(".githubusercontent.com")
        )
    except Exception:
        return False


def _parse_version_tuple(ver_str: str) -> tuple[int, ...]:
    s = str(ver_str or "").strip().lstrip("vV")
    nums = re.findall(r"\d+", s.split("-", 1)[0])
    return tuple(int(n) for n in nums) if nums else (0,)


def is_newer_version(latest: str, current: str) -> bool:
    a = _parse_version_tuple(latest)
    b = _parse_version_tuple(current)
    max_len = max(len(a), len(b))
    a = a + (0,) * (max_len - len(a))
    b = b + (0,) * (max_len - len(b))
    return a > b


def compute_file_sha256(file_path: Path) -> str:
    """Compute lowercase SHA-256 hex digest of a file."""
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest().lower()


def _extract_sha256_from_text(text: str, asset_name: str = "") -> str:
    """Extract the expected SHA-256 hex digest for asset_name from checksum text."""
    if not text:
        return ""
    target = Path(asset_name).name.lower() if asset_name else ""
    lines = text.splitlines()
    # Prefer line-matched asset hash
    if target:
        for line in lines:
            if target in line.lower():
                m = re.search(r"\b([0-9a-fA-F]{64})\b", line)
                if m:
                    return m.group(1).lower()
    # Fallback to labeled or single-file checksum format
    m_labeled = re.search(r"sha-?256\s*[:=]\s*([0-9a-fA-F]{64})\b", text, re.IGNORECASE)
    if m_labeled:
        return m_labeled.group(1).lower()
    if len(lines) <= 3:
        m_plain = re.search(r"\b([0-9a-fA-F]{64})\b", text)
        if m_plain:
            return m_plain.group(1).lower()
    return ""


def apply_window_icon(title_hint: str = "Aurora") -> None:
    """Apply aurora-logo.ico to both taskbar and Alt+Tab window icon slots."""
    if sys.platform != "win32":
        return
    ico_path = server.RESOURCE_DIR / "aurora-logo.ico"
    if not ico_path.exists():
        return
    hwnd = _find_window_hwnd(title_hint)
    if not hwnd:
        return
    try:
        user32 = ctypes.windll.user32
        load_img = user32.LoadImageW
        load_img.argtypes = [
            ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_uint,
            ctypes.c_int, ctypes.c_int, ctypes.c_uint,
        ]
        load_img.restype = ctypes.c_void_p

        send_msg = user32.SendMessageW
        send_msg.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_void_p]
        send_msg.restype = ctypes.c_ssize_t

        IMAGE_ICON = 1
        LR_LOADFROMFILE = 0x0010
        WM_SETICON = 0x0080

        h_small = load_img(None, str(ico_path), IMAGE_ICON, 16, 16, LR_LOADFROMFILE)
        h_big = load_img(None, str(ico_path), IMAGE_ICON, 64, 64, LR_LOADFROMFILE)
        if h_small:
            send_msg(ctypes.c_void_p(hwnd), WM_SETICON, 0, ctypes.c_void_p(h_small))
        if h_big:
            send_msg(ctypes.c_void_p(hwnd), WM_SETICON, 1, ctypes.c_void_p(h_big))
    except Exception:
        pass


def enable_taskbar_minimize_toggle(hwnd: int | None = None, title_hint: str = "Aurora") -> None:
    """Add WS_MINIMIZEBOX | WS_SYSMENU to the frameless HWND so taskbar clicks toggle minimize."""
    if sys.platform != "win32":
        return
    target = hwnd or _find_window_hwnd(title_hint)
    if not target:
        return
    try:
        user32 = ctypes.windll.user32
        GWL_STYLE = -16
        WS_MINIMIZEBOX = 0x00020000
        WS_SYSMENU = 0x00080000
        SWP_FLAGS = 0x0001 | 0x0002 | 0x0004 | 0x0010 | 0x0020  # NOSIZE|NOMOVE|NOZORDER|NOACTIVATE|FRAMECHANGED

        user32.GetWindowLongW.argtypes = [ctypes.c_void_p, ctypes.c_int]
        user32.GetWindowLongW.restype = ctypes.c_long
        user32.SetWindowLongW.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_long]
        user32.SetWindowLongW.restype = ctypes.c_long
        user32.SetWindowPos.argtypes = [
            ctypes.c_void_p, ctypes.c_void_p,
            ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_uint,
        ]
        user32.SetWindowPos.restype = ctypes.c_bool

        hwnd_p = ctypes.c_void_p(target)
        cur_style = user32.GetWindowLongW(hwnd_p, GWL_STYLE)
        want_flags = WS_MINIMIZEBOX | WS_SYSMENU
        if (cur_style & want_flags) != want_flags:
            user32.SetWindowLongW(hwnd_p, GWL_STYLE, cur_style | want_flags)
            user32.SetWindowPos(hwnd_p, None, 0, 0, 0, 0, SWP_FLAGS)
    except Exception:
        pass


def apply_win11_dwm_style(is_dark: bool = True, title_hint: str = "Aurora") -> None:
    """Apply Windows 11 DWM rounded corners, dark mode, and border color."""
    if sys.platform != "win32":
        return
    hwnd = _find_window_hwnd(title_hint)
    if not hwnd:
        return
    try:
        dwmapi = ctypes.windll.dwmapi
        set_attr = dwmapi.DwmSetWindowAttribute
        set_attr.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_uint]
        set_attr.restype = ctypes.c_long
        hwnd_p = ctypes.c_void_p(hwnd)

        dark_val = ctypes.c_int(1 if is_dark else 0)
        set_attr(hwnd_p, 20, ctypes.byref(dark_val), ctypes.sizeof(dark_val))
        round_val = ctypes.c_int(2)
        set_attr(hwnd_p, 33, ctypes.byref(round_val), ctypes.sizeof(round_val))
        border_color = ctypes.c_uint(0x00453532 if is_dark else 0x00DFE6EA)
        set_attr(hwnd_p, 34, ctypes.byref(border_color), ctypes.sizeof(border_color))
    except Exception:
        pass


def load_tray_image():
    if Image is None:
        return None
    for candidate in (server.RESOURCE_DIR / "aurora-logo.ico", server.RESOURCE_DIR / "aurora-logo.png"):
        if candidate.exists():
            try:
                return Image.open(candidate).convert("RGBA").resize((64, 64))
            except Exception:
                pass
    img = Image.new("RGBA", (64, 64), (26, 27, 34, 255))
    if ImageDraw is not None:
        draw = ImageDraw.Draw(img)
        draw.ellipse((8, 8, 56, 56), fill=(179, 170, 238, 255))
        draw.ellipse((20, 20, 44, 44), fill=(26, 27, 34, 255))
    return img


class AuroraDesktopApp:
    def __init__(self) -> None:
        self.config = load_desktop_config()
        self.window = None
        self.http_server = None
        self.port = server.PORT
        self.desktop_token = ""
        self.wakeup_token = ""
        self.tray_icon = None
        self.is_maximized = False
        self.is_snapped = False
        self.is_hidden_to_tray = False
        self.quitting = False
        self._cleaned_up = False
        self._quit_lock = threading.Lock()
        self._window_revealed = False
        self._reveal_lock = threading.Lock()
        self._stop_event = threading.Event()
        self._saved_normal_rect: tuple[int, int, int, int] | None = None
        self._saved_normal_bounds = (
            int(self.config.get("windowWidth", 1340)),
            int(self.config.get("windowHeight", 840)),
        )
        self._notified_keys: set[str] = set()
        self._hotkey_thread_id: int | None = None
        self._resizing = False
        self._dragging = False
        self._last_clip_seq = 0
        self._last_clip_text = ""
        self._pending_update: dict | None = None
        self._updating = False
        self._js_queue: queue.Queue[str] = queue.Queue(maxsize=64)
        self._js_worker_started = False

        prev_ver = str(self.config.get("lastInstalledVersion") or "").strip()
        just_upd_flag = bool(self.config.get("justUpdated", False))
        self._up_to_date_on_boot = bool(
            just_upd_flag or (prev_ver and is_newer_version(APP_VERSION, prev_ver))
        )
        if just_upd_flag or prev_ver != APP_VERSION:
            self.config["justUpdated"] = False
            self.config["lastInstalledVersion"] = APP_VERSION
            save_desktop_config(self.config)

    # Window geometry, work-area maximize, and native drag/snap
    def _save_current_normal_rect(self, hwnd: int) -> None:
        if self.is_maximized or self.is_snapped:
            return
        rect = _get_window_rect(hwnd)
        if not rect:
            return
        w = rect[2] - rect[0]
        h = rect[3] - rect[1]
        if w > 450 and h > 450:
            self._saved_normal_rect = (rect[0], rect[1], w, h)
            dpi = _get_window_dpi(hwnd)
            scale = dpi / 96.0
            lw = max(560, int(round(w / scale)))
            lh = max(560, int(round(h / scale)))
            self._saved_normal_bounds = (lw, lh)
            self.config["windowWidth"] = lw
            self.config["windowHeight"] = lh
            save_desktop_config(self.config)

    def maximize_to_work_area(self) -> bool:
        """Maximize window to the active monitor work area without overlapping the taskbar."""
        hwnd = _find_window_hwnd("Aurora")
        if not hwnd:
            if self.window:
                self.window.maximize()
                self.is_maximized = True
            return True
        if self.config.get("miniMode"):
            self.config["miniMode"] = False
            save_desktop_config(self.config)
            self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.syncMiniState(false);")
        self._save_current_normal_rect(hwnd)
        wl, wt, wr, wb = _get_monitor_work_area(hwnd=hwnd)
        _set_window_pos(hwnd, wl, wt, wr - wl, wb - wt)
        self.is_maximized = True
        self.is_snapped = False
        self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.syncMaxState(true);")
        return True

    def restore_from_maximize(self) -> bool:
        hwnd = _find_window_hwnd("Aurora")
        if not hwnd:
            if self.window:
                self.window.restore()
            self.is_maximized = False
            self.is_snapped = False
            return False
        wl, wt, wr, wb = _get_monitor_work_area(hwnd=hwnd)
        if self._saved_normal_rect:
            rx, ry, rw, rh = self._saved_normal_rect
        else:
            dpi = _get_window_dpi(hwnd)
            scale = dpi / 96.0
            rw = min(wr - wl - 40, int(round(self._saved_normal_bounds[0] * scale)))
            rh = min(wb - wt - 40, int(round(self._saved_normal_bounds[1] * scale)))
            rx = wl + max(16, (wr - wl - rw) // 2)
            ry = wt + max(16, (wb - wt - rh) // 2)
        _set_window_pos(hwnd, rx, ry, rw, rh)
        self.is_maximized = False
        self.is_snapped = False
        self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.syncMaxState(false);")
        return False

    def toggle_maximize(self) -> bool:
        if self.config.get("miniMode"):
            self.set_mini_mode(False)
            return False
        if self.is_maximized:
            return self.restore_from_maximize()
        return self.maximize_to_work_area()

    def start_window_drag(self) -> bool:
        """Native Win32 drag loop supporting drag-to-restore from maximized and top/left/right Aero Snap."""
        if sys.platform != "win32" or self._dragging or self._resizing:
            return False
        hwnd = _find_window_hwnd("Aurora")
        if not hwnd:
            return False

        self._dragging = True

        def _drag_worker():
            user32 = ctypes.windll.user32
            user32.GetCursorPos.argtypes = [ctypes.POINTER(_WIN_POINT)]
            user32.GetCursorPos.restype = ctypes.c_bool
            user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
            user32.GetAsyncKeyState.restype = ctypes.c_short

            start_pt = _WIN_POINT()
            start_rect = _get_window_rect(hwnd)
            if not user32.GetCursorPos(ctypes.byref(start_pt)) or not start_rect:
                self._dragging = False
                return

            was_max = self.is_maximized
            was_snapped = self.is_snapped
            win_left, win_top, win_right, win_bottom = start_rect
            win_w = win_right - win_left
            win_h = win_bottom - win_top
            offset_x = start_pt.x - win_left
            offset_y = start_pt.y - win_top

            moved_past_threshold = False
            cur_pt = _WIN_POINT()
            last_pos = (win_left, win_top)
            snap_zone = ""

            try:
                while (user32.GetAsyncKeyState(0x01) & 0x8000) != 0 and not self.quitting:
                    if not user32.GetCursorPos(ctypes.byref(cur_pt)):
                        break
                    dx = cur_pt.x - start_pt.x
                    dy = cur_pt.y - start_pt.y

                    if not moved_past_threshold:
                        if abs(dx) < 6 and abs(dy) < 6:
                            time.sleep(0.006)
                            continue
                        moved_past_threshold = True
                        if was_max or was_snapped:
                            ratio_x = max(0.08, min(0.92, offset_x / max(1, win_w)))
                            dpi = _get_window_dpi(hwnd)
                            scale = dpi / 96.0
                            if self._saved_normal_rect:
                                rw, rh = self._saved_normal_rect[2], self._saved_normal_rect[3]
                            else:
                                rw = int(round(self._saved_normal_bounds[0] * scale))
                                rh = int(round(self._saved_normal_bounds[1] * scale))
                            win_w, win_h = rw, rh
                            offset_x = int(round(ratio_x * win_w))
                            offset_y = min(max(10, offset_y), int(round(36 * scale)))
                            self.is_maximized = False
                            self.is_snapped = False
                            self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.syncMaxState(false);")

                    new_left = cur_pt.x - offset_x
                    new_top = cur_pt.y - offset_y
                    if (new_left, new_top) != last_pos:
                        _set_window_pos(hwnd, new_left, new_top, win_w, win_h)
                        last_pos = (new_left, new_top)

                    wl, wt, wr, wb = _get_monitor_work_area(hwnd=hwnd, pt=cur_pt)
                    next_snap = ""
                    if cur_pt.y <= wt + 6:
                        next_snap = "top"
                    elif cur_pt.x <= wl + 8:
                        next_snap = "left"
                    elif cur_pt.x >= wr - 8:
                        next_snap = "right"
                    if next_snap != snap_zone:
                        snap_zone = next_snap
                        self.eval_js_safe(
                            f"window.AuroraDesktop && window.AuroraDesktop.showSnapHint({json.dumps(snap_zone)});"
                        )

                    time.sleep(0.008)

                self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.showSnapHint('');")
                if moved_past_threshold and snap_zone:
                    wl, wt, wr, wb = _get_monitor_work_area(hwnd=hwnd, pt=cur_pt)
                    work_w = wr - wl
                    work_h = wb - wt
                    if snap_zone == "top":
                        self._saved_normal_rect = (last_pos[0], last_pos[1], win_w, win_h)
                        _set_window_pos(hwnd, wl, wt, work_w, work_h)
                        self.is_maximized = True
                        self.is_snapped = False
                        self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.syncMaxState(true);")
                    elif snap_zone == "left":
                        self._saved_normal_rect = (last_pos[0], last_pos[1], win_w, win_h)
                        _set_window_pos(hwnd, wl, wt, work_w // 2, work_h)
                        self.is_maximized = False
                        self.is_snapped = True
                    elif snap_zone == "right":
                        self._saved_normal_rect = (last_pos[0], last_pos[1], win_w, win_h)
                        _set_window_pos(hwnd, wl + work_w // 2, wt, work_w - (work_w // 2), work_h)
                        self.is_maximized = False
                        self.is_snapped = True
                elif moved_past_threshold and not self.is_maximized and not self.is_snapped:
                    self._save_current_normal_rect(hwnd)
            finally:
                self._dragging = False

        threading.Thread(target=_drag_worker, name="AuroraDrag", daemon=True).start()
        return True

    def show_window(self) -> None:
        if not self.window:
            return
        try:
            with self._reveal_lock:
                self._window_revealed = True
            self.window.show()
            try:
                self.window.restore()
            except Exception:
                pass
            self.is_hidden_to_tray = False
            enable_taskbar_minimize_toggle(title_hint="Aurora")
            self._bring_to_front()
            self._sync_theme_dwm()
            self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.setSleepState(false);")
        except Exception:
            pass

    def reveal_window_ready(self) -> bool:
        """Reveal the hidden frameless window once initial HTML and theme have painted."""
        if not self.window or self.quitting:
            return False
        with self._reveal_lock:
            if self._window_revealed:
                return True
            self._window_revealed = True
        try:
            hwnd = _find_window_hwnd("Aurora")
            if hwnd and not self.config.get("miniMode", False) and not self.is_maximized and not self.is_snapped:
                wl, wt, wr, wb = _get_monitor_work_area(hwnd=hwnd)
                if not self.config.get("windowSizeCustomized", False):
                    _, _, px, py, pw, ph = _compute_default_window_geometry(hwnd=hwnd)
                    _set_window_pos(hwnd, px, py, pw, ph)
                else:
                    dpi = _get_window_dpi(hwnd)
                    scale = dpi / 96.0
                    pw = min(wr - wl - 20, int(round(int(self.config.get("windowWidth", 1380)) * scale)))
                    ph = min(wb - wt - 16, int(round(int(self.config.get("windowHeight", 960)) * scale)))
                    px = wl + max(8, (wr - wl - pw) // 2)
                    py = wt + max(8, (wb - wt - ph) // 2)
                    _set_window_pos(hwnd, px, py, pw, ph)
            enable_taskbar_minimize_toggle(hwnd=hwnd, title_hint="Aurora")
            self._sync_theme_dwm()
            apply_window_icon("Aurora")
            saved_opacity = int(self.config.get("opacity", 100))
            if saved_opacity < 100 and hwnd:
                _set_window_opacity_win32(hwnd, saved_opacity)
            self.window.show()
            self._bring_to_front()
        except Exception:
            pass
        return True

    def hide_to_tray(self) -> None:
        if not self.window:
            return
        if self.tray_icon is None:
            self.quit_app()
            return
        try:
            self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.setSleepState(true);")
            self.window.hide()
            self.is_hidden_to_tray = True
            threading.Thread(target=trim_process_memory, daemon=True).start()
        except Exception:
            pass

    def toggle_visibility(self) -> None:
        if self.is_hidden_to_tray:
            self.show_window()
        else:
            self.hide_to_tray()

    def _bring_to_front(self) -> None:
        if sys.platform != "win32":
            return
        hwnd = _find_window_hwnd("Aurora")
        if not hwnd:
            return
        try:
            user32 = ctypes.windll.user32
            user32.ShowWindow.argtypes = [ctypes.c_void_p, ctypes.c_int]
            user32.ShowWindow.restype = ctypes.c_bool
            user32.BringWindowToTop.argtypes = [ctypes.c_void_p]
            user32.BringWindowToTop.restype = ctypes.c_bool
            user32.SetForegroundWindow.argtypes = [ctypes.c_void_p]
            user32.SetForegroundWindow.restype = ctypes.c_bool
            user32.SetWindowPos.argtypes = [
                ctypes.c_void_p, ctypes.c_void_p,
                ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_uint,
            ]
            user32.SetWindowPos.restype = ctypes.c_bool

            hwnd_p = ctypes.c_void_p(hwnd)
            user32.ShowWindow(hwnd_p, 9)  # SW_RESTORE
            if not self.config.get("alwaysOnTop", False):
                # Brief TOPMOST toggle to bypass Windows foreground lock
                SWP_NOMOVE_NOSIZE = 0x0001 | 0x0002
                user32.SetWindowPos(hwnd_p, ctypes.c_void_p(-1), 0, 0, 0, 0, SWP_NOMOVE_NOSIZE)
                user32.SetWindowPos(hwnd_p, ctypes.c_void_p(-2), 0, 0, 0, 0, SWP_NOMOVE_NOSIZE)
            user32.BringWindowToTop(hwnd_p)
            user32.SetForegroundWindow(hwnd_p)
        except Exception:
            pass

    def _sync_theme_dwm(self, theme: str | None = None) -> None:
        if theme is None:
            try:
                settings = server.get_user_settings_from_db()
                theme = settings.get("theme", "light")
            except Exception:
                theme = "dark"
        apply_win11_dwm_style(is_dark=resolve_theme_is_dark(theme), title_hint="Aurora")

    def notify(self, title: str, message: str, play_sound: bool = True) -> None:
        if not self.config.get("notifyEnabled", True):
            return
        if self.tray_icon is not None:
            try:
                # pystray.notify() plays the native OS notification chime
                self.tray_icon.notify(message[:240], title[:64])
                return
            except Exception:
                pass
        if play_sound and winsound is not None:
            try:
                winsound.MessageBeep(winsound.MB_ICONASTERISK)
            except Exception:
                pass

    def _ensure_js_worker(self) -> None:
        if self._js_worker_started:
            return
        self._js_worker_started = True

        def _worker():
            while not self.quitting:
                try:
                    code = self._js_queue.get(timeout=0.5)
                except queue.Empty:
                    continue
                if not self.window or self.quitting:
                    break
                try:
                    self.window.evaluate_js(code)
                except Exception:
                    pass

        threading.Thread(target=_worker, name="AuroraEvalJS", daemon=True).start()

    def eval_js_safe(self, code: str) -> None:
        if not self.window or self.quitting or not code:
            return
        self._ensure_js_worker()
        try:
            self._js_queue.put_nowait(code)
        except queue.Full:
            # Drop stale oldest message under burst load to avoid stalling UI callbacks
            try:
                self._js_queue.get_nowait()
                self._js_queue.put_nowait(code)
            except Exception:
                pass

    def trigger_quick_capture(self) -> None:
        self.show_window()
        time.sleep(0.08)
        self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.onGlobalQuickCapture();")

    def trigger_open_drawer(self) -> None:
        self.show_window()
        time.sleep(0.08)
        self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.onGlobalOpenDrawer();")

    def capture_screen_for_vision(self) -> dict:
        if ImageGrab is None or Image is None:
            return {"ok": False, "error": "Pillow (ImageGrab) kurulu değil."}
        was_hidden = self.is_hidden_to_tray
        try:
            if self.window and not was_hidden:
                self.window.hide()
                time.sleep(0.28)
            shot = ImageGrab.grab(all_screens=False)
            max_dim = 1600
            if shot.width > max_dim or shot.height > max_dim:
                shot.thumbnail((max_dim, max_dim))
            buf = io.BytesIO()
            shot.convert("RGB").save(buf, format="JPEG", quality=86)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            data_url = f"data:image/jpeg;base64,{b64}"
        except Exception as e:
            return {"ok": False, "error": f"Ekran görüntüsü alınamadı: {e}"}
        finally:
            if self.window:
                self.show_window()
        return {"ok": True, "dataUrl": data_url}

    def capture_clipboard_image_for_vision(self) -> dict:
        """Read an image or image file path from the Windows clipboard as a JPEG data URL."""
        if ImageGrab is None or Image is None:
            return {"ok": False, "error": "Pillow (ImageGrab) kurulu değil."}
        try:
            clip = ImageGrab.grabclipboard()
            if isinstance(clip, list) and clip:
                p = Path(clip[0])
                if p.exists() and p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp", ".bmp"):
                    clip = Image.open(p)
                else:
                    return {"ok": False, "error": "Panoda geçerli bir görsel bulunamadı."}
            if not isinstance(clip, Image.Image):
                return {"ok": False, "error": "Panoda ekran görüntüsü yok."}
            max_dim = 1600
            if clip.width > max_dim or clip.height > max_dim:
                clip.thumbnail((max_dim, max_dim))
            buf = io.BytesIO()
            clip.convert("RGB").save(buf, format="JPEG", quality=86)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            return {"ok": True, "dataUrl": f"data:image/jpeg;base64,{b64}"}
        except Exception as e:
            return {"ok": False, "error": f"Pano görseli okunamadı: {e}"}

    def open_windows_clipboard_history(self) -> dict:
        """Open Windows Clipboard History (Win + V) asynchronously."""
        if sys.platform != "win32":
            return {"ok": False, "error": "Windows Pano Geçmişi yalnızca Windows'ta desteklenir."}

        def _fire():
            time.sleep(0.06)
            trigger_win_v_clipboard_history()

        threading.Thread(target=_fire, name="AuroraWinV", daemon=True).start()
        return {"ok": True}

    def _attach_webview2_permission_guard(self) -> None:
        """Auto-allow localhost permission requests inside WebView2 to suppress raw IP prompts."""
        if sys.platform != "win32" or not self.window:
            return
        try:
            native = getattr(self.window, "native", None)
            wv = getattr(native, "webview", None) if native is not None else None
            core = getattr(wv, "CoreWebView2", None) if wv is not None else None
            if core is None:
                return

            def _on_perm(_sender, args):
                try:
                    uri = str(getattr(args, "Uri", "") or "")
                    if uri.startswith(f"http://{server.HOST}:") or uri.startswith("http://localhost:"):
                        # CoreWebView2PermissionState.Allow == 1
                        perm_enum = type(args.State)
                        args.State = perm_enum.Allow if hasattr(perm_enum, "Allow") else 1
                except Exception:
                    pass

            core.PermissionRequested += _on_perm
        except Exception:
            pass

    def check_for_updates(self, repo_override: str = "") -> dict:
        """Query GitHub Releases API for the latest release metadata and assets."""
        raw_repo = str(repo_override or "").strip() or DEFAULT_GITHUB_REPO or str(self.config.get("githubRepo") or "").strip()
        repo = normalize_github_repo(raw_repo)
        if not repo:
            return {
                "ok": False,
                "error": "Geçerli bir GitHub reposu girin (örn: kullaniciadi/aurora).",
                "currentVersion": APP_VERSION,
            }

        if repo != self.config.get("githubRepo"):
            self.config["githubRepo"] = repo
            save_desktop_config(self.config)

        api_url = f"https://api.github.com/repos/{repo}/releases/latest"
        req = urllib.request.Request(
            api_url,
            headers={
                "User-Agent": f"Aurora-Desktop/{APP_VERSION}",
                "Accept": "application/vnd.github+json",
            },
        )

        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return {
                    "ok": False,
                    "repo": repo,
                    "currentVersion": APP_VERSION,
                    "error": f"'{repo}' reposunda yayınlanmış bir Release bulunamadı (veya repo gizli/bulunamadı).",
                }
            if e.code == 403:
                return {
                    "ok": False,
                    "repo": repo,
                    "currentVersion": APP_VERSION,
                    "error": "GitHub API hız sınırına ulaşıldı. Birkaç dakika sonra tekrar deneyin.",
                }
            return {
                "ok": False,
                "repo": repo,
                "currentVersion": APP_VERSION,
                "error": f"GitHub API hatası: HTTP {e.code}",
            }
        except Exception as e:
            return {
                "ok": False,
                "repo": repo,
                "currentVersion": APP_VERSION,
                "error": f"GitHub'a bağlanılamadı: {e}",
            }

        tag = str(data.get("tag_name") or "").strip()
        latest_ver = tag.lstrip("vV") or "0.0.0"
        has_update = is_newer_version(latest_ver, APP_VERSION)

        assets = data.get("assets") if isinstance(data.get("assets"), list) else []
        chosen_asset = None
        # Asset priority: Aurora*.exe -> any .exe -> .zip
        for a in assets:
            nm = str(a.get("name") or "").lower()
            if nm.endswith(".exe") and "aurora" in nm:
                chosen_asset = a
                break
        if not chosen_asset:
            for a in assets:
                nm = str(a.get("name") or "").lower()
                if nm.endswith(".exe"):
                    chosen_asset = a
                    break
        if not chosen_asset:
            for a in assets:
                nm = str(a.get("name") or "").lower()
                if nm.endswith(".zip"):
                    chosen_asset = a
                    break

        download_url = str(chosen_asset.get("browser_download_url") or "") if chosen_asset else ""
        asset_name = str(chosen_asset.get("name") or "") if chosen_asset else ""
        asset_size = int(chosen_asset.get("size") or 0) if chosen_asset else 0

        checksum_asset = None
        for a in assets:
            nm = str(a.get("name") or "").lower()
            if nm.endswith(".sha256") or "sha256" in nm:
                checksum_asset = a
                break
        checksum_url = str(checksum_asset.get("browser_download_url") or "") if checksum_asset else ""
        notes_raw = str(data.get("body") or "").strip()
        expected_sha256 = _extract_sha256_from_text(notes_raw, asset_name)

        published_iso = str(data.get("published_at") or "").strip()
        info = {
            "ok": True,
            "repo": repo,
            "currentVersion": APP_VERSION,
            "latestVersion": latest_ver,
            "tagName": tag,
            "hasUpdate": has_update,
            "releaseName": str(data.get("name") or tag or latest_ver).strip(),
            "notes": _clean_release_notes(notes_raw),
            "publishedAt": _format_release_date_tr(published_iso),
            "publishedAtIso": published_iso,
            "htmlUrl": str(data.get("html_url") or f"https://github.com/{repo}/releases"),
            "downloadUrl": download_url,
            "assetName": asset_name,
            "assetSizeMb": round(asset_size / (1024 * 1024), 1) if asset_size else 0,
            "checksumUrl": checksum_url,
            "expectedSha256": expected_sha256,
            "isFrozen": bool(getattr(sys, "frozen", False)),
        }
        self._pending_update = info
        return info

    def apply_update(self, download_url: str = "", asset_name: str = "") -> dict:
        """Download, verify SHA-256, stage, and apply a GitHub release update."""
        pending = self._pending_update or {}
        url = str(download_url or pending.get("downloadUrl") or "").strip()
        name = str(asset_name or pending.get("assetName") or "Aurora.exe").strip()

        configured_repo = normalize_github_repo(DEFAULT_GITHUB_REPO or str(self.config.get("githubRepo") or ""))
        if not _is_trusted_github_url(url):
            return {"ok": False, "error": "Güvenlik nedeniyle yalnızca resmi GitHub sürüm bağlantılarından indirme yapılabilir."}
        parsed_dl = urlparse(url)
        if configured_repo and parsed_dl.hostname == "github.com":
            if not parsed_dl.path.lower().startswith(f"/{configured_repo.lower()}/"):
                return {"ok": False, "error": "İndirme bağlantısı yetkili Aurora deposuyla eşleşmiyor."}

        if self._updating:
            return {"ok": False, "error": "Güncelleme zaten indiriliyor..."}
        self._updating = True

        update_dir = server.VAULT_META_DIR / "_update"
        update_dir.mkdir(parents=True, exist_ok=True)
        raw_path = update_dir / Path(name).name
        new_exe_path = update_dir / "Aurora_new.exe"
        downloaded_sha256 = ""
        checksum_verified = False

        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": f"Aurora-Desktop/{APP_VERSION}"},
            )
            max_download_bytes = 250 * 1024 * 1024
            total_read = 0
            with urllib.request.urlopen(req, timeout=180) as resp:
                with open(raw_path, "wb") as out:
                    while True:
                        chunk = resp.read(65536)
                        if not chunk:
                            break
                        total_read += len(chunk)
                        if total_read > max_download_bytes:
                            raise ValueError("Güncelleme dosyası izin verilen maksimum boyutu aşıyor.")
                        out.write(chunk)

            downloaded_sha256 = compute_file_sha256(raw_path)

            # Verify integrity against release SHA-256 checksum when provided
            expected_sha = str(pending.get("expectedSha256") or "").strip().lower()
            checksum_url = str(pending.get("checksumUrl") or "").strip()
            if not expected_sha and _is_trusted_github_url(checksum_url):
                try:
                    c_req = urllib.request.Request(checksum_url, headers={"User-Agent": f"Aurora-Desktop/{APP_VERSION}"})
                    with urllib.request.urlopen(c_req, timeout=15) as c_resp:
                        c_text = c_resp.read(65536).decode("utf-8", errors="ignore")
                    expected_sha = _extract_sha256_from_text(c_text, name)
                except Exception:
                    pass

            if expected_sha:
                if downloaded_sha256 != expected_sha:
                    try:
                        raw_path.unlink()
                    except OSError:
                        pass
                    self._updating = False
                    return {
                        "ok": False,
                        "error": "İndirilen dosyanın bütünlüğü doğrulanamadı; güvenlik için güncelleme iptal edildi.",
                    }
                checksum_verified = True

            if raw_path.suffix.lower() == ".zip":
                extracted = False
                with zipfile.ZipFile(raw_path, "r") as zf:
                    exe_infos = [
                        zi for zi in zf.infolist()
                        if zi.filename.lower().endswith(".exe") and not zi.is_dir() and ".." not in Path(zi.filename).parts
                    ]
                    exe_infos.sort(key=lambda zi: (0 if "aurora" in Path(zi.filename).name.lower() else 1, len(zi.filename)))
                    if exe_infos:
                        chosen_zi = exe_infos[0]
                        if chosen_zi.file_size > 250 * 1024 * 1024:
                            raise ValueError("Arşivdeki yürütülebilir dosya boyut sınırını aşıyor.")
                        with zf.open(chosen_zi) as src_f, open(new_exe_path, "wb") as dst_f:
                            written = 0
                            while True:
                                buf_chunk = src_f.read(65536)
                                if not buf_chunk:
                                    break
                                written += len(buf_chunk)
                                if written > 250 * 1024 * 1024:
                                    raise ValueError("Arşiv açma boyut sınırı aşıldı.")
                                dst_f.write(buf_chunk)
                        extracted = True
                try:
                    raw_path.unlink()
                except OSError:
                    pass
                if not extracted:
                    self._updating = False; return {"ok": False, "error": "İndirilen ZIP arşivinin içinde .exe dosyası bulunamadı."}
            else:
                if raw_path != new_exe_path:
                    if new_exe_path.exists():
                        new_exe_path.unlink()
                    raw_path.replace(new_exe_path)

            if not new_exe_path.exists() or new_exe_path.stat().st_size < 100_000:
                self._updating = False; return {"ok": False, "error": "İndirilen güncelleme dosyası bozuk veya eksik görünüyor."}

            with open(new_exe_path, "rb") as f_chk:
                if f_chk.read(2) != b"MZ":
                    self._updating = False; return {"ok": False, "error": "İndirilen dosya geçerli bir Windows çalıştırılabilir (.exe) dosyası değil."}
        except Exception as e:
            self._updating = False
            return {"ok": False, "error": f"Güncelleme indirilemedi: {e}"}

        # In non-frozen dev mode, save alongside DATA_DIR instead of replacing python.exe
        if not getattr(sys, "frozen", False):
            self._updating = False
            dev_target = server.DATA_DIR / "Aurora_latest.exe"
            try:
                if dev_target.exists():
                    dev_target.unlink()
                new_exe_path.replace(dev_target)
            except OSError:
                dev_target = new_exe_path
            return {
                "ok": True,
                "devMode": True,
                "savedPath": str(dev_target),
                "message": f"Geliştirme modundasınız; yeni sürüm {dev_target.name} olarak indirildi. Paketlenmiş Aurora.exe'de otomatik uygulanır.",
            }

        # Frozen binary: swap executable via hidden PowerShell updater and relaunch
        target_exe = Path(sys.executable).resolve()
        backup_exe = update_dir / "Aurora_prev.exe.bak"
        ps1_path = update_dir / "apply_update.ps1"
        pid = os.getpid()

        def _ps_quote(val: str) -> str:
            return "'" + str(val).replace("'", "''") + "'"

        ps1_script = (
            "$ErrorActionPreference = 'SilentlyContinue'\n"
            f"$pidToWait = {pid}\n"
            f"$src = {_ps_quote(str(new_exe_path))}\n"
            f"$dst = {_ps_quote(str(target_exe))}\n"
            f"$bak = {_ps_quote(str(backup_exe))}\n"
            f"$updDir = {_ps_quote(str(update_dir))}\n"
            "try { Wait-Process -Id $pidToWait -Timeout 10 -ErrorAction SilentlyContinue } catch {}\n"
            "Start-Sleep -Milliseconds 900\n"
            "$replaced = $false\n"
            "for ($i = 0; $i -lt 25; $i++) {\n"
            "    try {\n"
            "        if (Test-Path -LiteralPath $dst) { Copy-Item -LiteralPath $dst -Destination $bak -Force }\n"
            "        Move-Item -LiteralPath $src -Destination $dst -Force\n"
            "        $replaced = $true\n"
            "        break\n"
            "    } catch {\n"
            "        Start-Sleep -Milliseconds 400\n"
            "    }\n"
            "}\n"
            "if (-not $replaced) {\n"
            "    if (Test-Path -LiteralPath $bak) { Copy-Item -LiteralPath $bak -Destination $dst -Force }\n"
            "    exit 1\n"
            "}\n"
            "if (Test-Path -LiteralPath $bak) { Remove-Item -LiteralPath $bak -Force }\n"
            "Get-ChildItem Env: | Where-Object { $_.Name -match '^(_PYI_|_MEIPASS|PYTHON)' } | Remove-Item -ErrorAction SilentlyContinue\n"
            "Start-Process -FilePath $dst -WorkingDirectory (Split-Path -Parent $dst)\n"
            "Start-Sleep -Seconds 2\n"
            "Remove-Item -LiteralPath $updDir -Recurse -Force\n"
        )
        self.config["justUpdated"] = True
        save_desktop_config(self.config)
        ps1_path.write_text(ps1_script, encoding="utf-8")

        # Strip PyInstaller onefile env vars so the relaunched process unpacks cleanly
        
        clean_env = {
            k: v for k, v in os.environ.items()
            if not k.upper().startswith(("_PYI_", "_MEIPASS", "PYTHON"))
        }
        meipass = str(getattr(sys, "_MEIPASS", "") or "")
        if meipass:
            meipass_norm = os.path.normcase(os.path.normpath(meipass))
            for pk in list(clean_env.keys()):
                if pk.upper() == "PATH":
                    clean_env[pk] = os.pathsep.join(
                        p for p in clean_env[pk].split(os.pathsep)
                        if os.path.normcase(os.path.normpath(p)) != meipass_norm
                    )

        si = subprocess.STARTUPINFO()
        si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        si.wShowWindow = 0  # SW_HIDE
        subprocess.Popen(
            [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle", "Hidden",
                "-ExecutionPolicy", "Bypass",
                "-File", str(ps1_path),
            ],
            env=clean_env,
            creationflags=0x08000000,  # CREATE_NO_WINDOW
            startupinfo=si,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            close_fds=True,
        )

        def _delayed_exit():
            time.sleep(0.45)
            self._cleanup_resources()
            os._exit(0)

        threading.Thread(target=_delayed_exit, name="AuroraUpdateQuit", daemon=True).start()
        verify_note = " (doğrulandı)" if checksum_verified else ""
        return {
            "ok": True,
            "restarting": True,
            "sha256": downloaded_sha256,
            "checksumVerified": checksum_verified,
            "message": f"Güncelleme indirildi{verify_note}, Aurora yeniden başlatılıyor...",
        }

    def read_clipboard_smart(self) -> dict:
        """Return clipboard image if present, otherwise plain clipboard text."""
        img_res = self.capture_clipboard_image_for_vision()
        if img_res.get("ok") and img_res.get("dataUrl"):
            return {"ok": True, "kind": "image", "imageDataUrl": img_res["dataUrl"]}
        text = read_clipboard_text_win32()
        if text:
            return {"ok": True, "kind": "text", "text": text}
        return {"ok": False, "error": "Panoda kopyalanmış metin, link veya görsel bulunamadı."}

    def trigger_global_vision_capture(self) -> None:
        res = self.capture_screen_for_vision()
        if res.get("ok") and res.get("dataUrl"):
            encoded = json.dumps(res["dataUrl"])
            self.eval_js_safe(f"window.AuroraDesktop && window.AuroraDesktop.receiveCapturedScreen({encoded});")

    def set_always_on_top(self, enabled: bool) -> bool:
        self.config["alwaysOnTop"] = bool(enabled)
        save_desktop_config(self.config)
        if self.window:
            try:
                self.window.on_top = bool(enabled)
            except Exception:
                pass
        return bool(enabled)

    def set_opacity(self, pct: int) -> int:
        pct = max(65, min(100, int(pct)))
        self.config["opacity"] = pct
        save_desktop_config(self.config)
        hwnd = _find_window_hwnd("Aurora")
        if hwnd:
            _set_window_opacity_win32(hwnd, pct)
        return pct

    def start_edge_resize(self, edge: str) -> bool:
        """Smooth 8-edge Win32 resize loop for frameless windows."""
        if sys.platform != "win32" or self._resizing or self.is_maximized:
            return False
        edge = str(edge or "").lower()
        if edge not in ("n", "s", "e", "w", "ne", "nw", "se", "sw"):
            return False

        hwnd = _find_window_hwnd("Aurora")
        if not hwnd:
            return False

        self._resizing = True

        def _resize_worker():
            user32 = ctypes.windll.user32
            user32.GetCursorPos.argtypes = [ctypes.POINTER(_WIN_POINT)]
            user32.GetCursorPos.restype = ctypes.c_bool
            user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
            user32.GetAsyncKeyState.restype = ctypes.c_short

            start_pt = _WIN_POINT()
            rect_tuple = _get_window_rect(hwnd)
            if not user32.GetCursorPos(ctypes.byref(start_pt)) or not rect_tuple:
                self._resizing = False
                self.eval_js_safe("document.documentElement.classList.remove('is-resizing-window');")
                return

            s_left, s_top, s_right, s_bottom = rect_tuple
            dpi = _get_window_dpi(hwnd)
            scale = dpi / 96.0
            min_w = int(round(380 * scale))
            min_h = int(round(560 * scale))

            last_geom = (s_left, s_top, s_right - s_left, s_bottom - s_top)
            cur_pt = _WIN_POINT()

            try:
                while (user32.GetAsyncKeyState(0x01) & 0x8000) != 0 and not self.quitting:
                    if not user32.GetCursorPos(ctypes.byref(cur_pt)):
                        break
                    dx = cur_pt.x - start_pt.x
                    dy = cur_pt.y - start_pt.y

                    left, top, right, bottom = s_left, s_top, s_right, s_bottom
                    if "e" in edge:
                        right = max(left + min_w, s_right + dx)
                    if "s" in edge:
                        bottom = max(top + min_h, s_bottom + dy)
                    if "w" in edge:
                        left = min(right - min_w, s_left + dx)
                    if "n" in edge:
                        top = min(bottom - min_h, s_top + dy)

                    nw = right - left
                    nh = bottom - top
                    geom = (left, top, nw, nh)
                    if geom != last_geom:
                        _set_window_pos(hwnd, left, top, nw, nh)
                        last_geom = geom

                    time.sleep(0.008)
            finally:
                self._resizing = False
                self.is_snapped = False
                self.eval_js_safe("document.documentElement.classList.remove('is-resizing-window');")
                final_w = max(380, int(round(last_geom[2] / scale)))
                final_h = max(560, int(round(last_geom[3] / scale)))
                if final_w > 520:
                    self._saved_normal_rect = last_geom
                    self._saved_normal_bounds = (final_w, final_h)
                    self.config["windowWidth"] = final_w
                    self.config["windowHeight"] = final_h
                    self.config["windowSizeCustomized"] = True
                    if self.config.get("miniMode"):
                        self.config["miniMode"] = False
                        self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.syncMiniState(false);")
                    save_desktop_config(self.config)

        threading.Thread(target=_resize_worker, name="AuroraResize", daemon=True).start()
        return True

    def set_mini_mode(self, enabled: bool) -> bool:
        want_mini = bool(enabled)
        self.config["miniMode"] = want_mini
        save_desktop_config(self.config)
        hwnd = _find_window_hwnd("Aurora")
        if self.window:
            try:
                if want_mini:
                    if self.is_maximized:
                        self.is_maximized = False
                        self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.syncMaxState(false);")
                    elif hwnd:
                        self._save_current_normal_rect(hwnd)
                    self.is_snapped = False
                    if hwnd:
                        dpi = _get_window_dpi(hwnd)
                        scale = dpi / 96.0
                        wl, wt, wr, wb = _get_monitor_work_area(hwnd=hwnd)
                        mw = int(round(412 * scale))
                        mh = min(wb - wt - 32, int(round(700 * scale)))
                        _set_window_pos(hwnd, wr - mw - 16, wt + max(16, (wb - wt - mh) // 2), mw, mh)
                    else:
                        self.window.resize(412, 700)
                    self.set_always_on_top(True)
                else:
                    if hwnd:
                        self.restore_from_maximize()
                    else:
                        w, h = self._saved_normal_bounds
                        self.window.resize(max(980, w), max(660, h))
            except Exception:
                pass
        self.eval_js_safe(f"window.AuroraDesktop && window.AuroraDesktop.syncMiniState({str(want_mini).lower()});")
        return want_mini

    def _stop_background_services(self) -> None:
        self._stop_event.set()
        if sys.platform == "win32" and self._hotkey_thread_id:
            hk_tid = int(self._hotkey_thread_id)
            self._hotkey_thread_id = None
            try:
                user32 = ctypes.windll.user32
                user32.PostThreadMessageW.argtypes = [ctypes.c_uint, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t]
                user32.PostThreadMessageW.restype = ctypes.c_bool
                user32.PostThreadMessageW(hk_tid, 0x0012, 0, 0)
            except Exception:
                pass
        if self.tray_icon is not None:
            icon = self.tray_icon
            self.tray_icon = None
            try:
                icon.visible = False
            except Exception:
                pass
            try:
                icon.stop()
            except Exception:
                pass

    def _cleanup_resources(self) -> None:
        with self._quit_lock:
            if self._cleaned_up:
                return
            self._cleaned_up = True
            self.quitting = True

        self._stop_background_services()

        if self.http_server is not None:
            srv = self.http_server
            self.http_server = None
            def _stop_http():
                try:
                    srv.shutdown()
                    srv.server_close()
                except Exception:
                    pass
            t = threading.Thread(target=_stop_http, name="AuroraHttpShutdown", daemon=True)
            t.start()
            t.join(timeout=0.5)

        try:
            with server.get_conn() as conn:
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
        except Exception:
            pass
        clear_port_lock()

    def quit_app(self, destroy_window: bool = True) -> None:
        with self._quit_lock:
            if self.quitting:
                return
            self.quitting = True

        self._stop_event.set()
        # Tear down tray icon and hotkey loop off the UI thread
        threading.Thread(target=self._stop_background_services, name="AuroraStopBg", daemon=True).start()

        if destroy_window:
            win = self.window
            def _destroy_and_exit():
                time.sleep(0.06)
                if win:
                    try:
                        win.destroy()
                    except Exception:
                        pass
                time.sleep(0.35)
                self._cleanup_resources()
                os._exit(0)
            threading.Thread(target=_destroy_and_exit, name="AuroraDestroyWin", daemon=True).start()

    # Background daemon loops (memory guardian, tray, reminders, clipboard, hotkeys)
    def _start_auto_memory_guardian_thread(self) -> None:
        """Trim process working set periodically or when RAM exceeds 180 MB."""
        def worker():
            last_periodic_trim = time.monotonic()
            while not self._stop_event.wait(90):
                try:
                    now_m = time.monotonic()
                    ram_mb = get_process_memory_mb()
                    periodic_due = (now_m - last_periodic_trim) >= 900
                    high_ram = ram_mb >= 180.0
                    if high_ram or periodic_due:
                        trim_process_memory()
                        last_periodic_trim = now_m
                except Exception:
                    pass

        threading.Thread(target=worker, name="AuroraMemGuardian", daemon=True).start()

    def trigger_tray_update_check(self) -> None:
        """Check for updates from the tray menu and surface the update modal when available."""
        if self._updating:
            return
        info = self.check_for_updates("")
        if not info or not info.get("ok"):
            err = (info or {}).get("error") or "Güncelleme kontrol edilemedi."
            self.notify("Güncelleme Kontrolü • Aurora", err, play_sound=False)
            return
        if info.get("hasUpdate") and info.get("downloadUrl"):
            self.show_window()
            time.sleep(0.12)
            encoded = json.dumps(info, ensure_ascii=False)
            self.eval_js_safe(f"window.AuroraDesktop && window.AuroraDesktop.showUpdatePopup({encoded});")
        else:
            msg = f"Aurora güncel (v{APP_VERSION})."
            self.notify("Güncelsiniz • Aurora", msg, play_sound=False)
            self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.setUpToDate && window.AuroraDesktop.setUpToDate();")
            if not self.is_hidden_to_tray:
                self.eval_js_safe(f"typeof Toast !== 'undefined' && Toast.show({json.dumps(msg)});")

    def _start_tray_thread(self) -> None:
        if pystray is None or Image is None:
            return
        icon_img = load_tray_image()
        if icon_img is None:
            return

        menu = pystray.Menu(
            pystray.MenuItem("Aurora'yı Aç", lambda *_: self.show_window(), default=True),
            pystray.MenuItem("Hızlı Plan Ekle", lambda *_: threading.Thread(target=self.trigger_quick_capture, daemon=True).start()),
            pystray.MenuItem("Çekmece", lambda *_: threading.Thread(target=self.trigger_open_drawer, daemon=True).start()),
            pystray.MenuItem("Ekranı Tara → Görsel AI", lambda *_: threading.Thread(target=self.trigger_global_vision_capture, daemon=True).start()),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem(
                "Her Zaman Üstte",
                lambda *_: (
                    self.set_always_on_top(not self.config.get("alwaysOnTop", False)),
                    self.eval_js_safe(f"window.AuroraDesktop && window.AuroraDesktop.syncPinState({str(bool(self.config.get('alwaysOnTop'))).lower()});"),
                ),
                checked=lambda _: bool(self.config.get("alwaysOnTop")),
            ),
            pystray.MenuItem(
                "Mini Mod",
                lambda *_: self.set_mini_mode(not self.config.get("miniMode", False)),
                checked=lambda _: bool(self.config.get("miniMode")),
            ),
            pystray.MenuItem("AuroraKasa Klasörünü Aç", lambda *_: os.startfile(str(server.VAULT_DIR)) if sys.platform == "win32" else None),
            pystray.MenuItem("Güncelleştirmeleri Denetle", lambda *_: threading.Thread(target=self.trigger_tray_update_check, daemon=True).start()),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Aurora'dan Çık", lambda *_: self.quit_app()),
        )
        self.tray_icon = pystray.Icon("AuroraPlanner", icon_img, "Aurora — Kişisel Planlama", menu)
        threading.Thread(target=self.tray_icon.run, name="AuroraTray", daemon=True).start()

    def _start_reminder_thread(self) -> None:
        def worker():
            while not self._stop_event.wait(30):
                if not self.config.get("notifyEnabled", True):
                    continue
                try:
                    now = datetime.now()
                    today_str = now.strftime("%Y-%m-%d")
                    if len(self._notified_keys) > 64:
                        self._notified_keys = {k for k in self._notified_keys if f":{today_str}:" in k}
                    now_mins = now.hour * 60 + now.minute
                    rows = server.get_today_pending_timed_items()
                    for r in rows:
                        t_str = (r["time"] or "").strip()
                        if len(t_str) != 5 or ":" not in t_str:
                            continue
                        hh, mm = map(int, t_str.split(":"))
                        diff = (hh * 60 + mm) - now_mins
                        item_id = r["id"]
                        title = r["title"] or "Plan"
                        if 13 <= diff <= 15:
                            key = f"{item_id}:{today_str}:{t_str}:15m"
                            if key not in self._notified_keys:
                                self._notified_keys.add(key)
                                self.notify("15 Dakika Kaldı • Aurora", f"{t_str} — {title}")
                        elif -1 <= diff <= 0:
                            key = f"{item_id}:{today_str}:{t_str}:now"
                            if key not in self._notified_keys:
                                self._notified_keys.add(key)
                                self.notify("Zamanı Geldi • Aurora", f"{t_str} — {title}")
                except Exception:
                    pass

        threading.Thread(target=worker, name="AuroraReminders", daemon=True).start()

    def _start_clipboard_watcher_thread(self) -> None:
        """Poll Win32 clipboard sequence number to detect schedule-like text with near-zero CPU."""
        if sys.platform != "win32":
            return

        def worker():
            user32 = ctypes.windll.user32
            user32.GetClipboardSequenceNumber.restype = ctypes.c_uint
            self._last_clip_seq = int(user32.GetClipboardSequenceNumber())

            while not self._stop_event.wait(2.4):
                if not self.config.get("clipboardWatch", True):
                    continue
                try:
                    seq = int(user32.GetClipboardSequenceNumber())
                    if seq == self._last_clip_seq:
                        continue
                    self._last_clip_seq = seq
                    text = read_clipboard_text_win32()
                    if not text or len(text) < 5 or len(text) > 260:
                        continue
                    if text == self._last_clip_text:
                        continue
                    if text.count("\n") > 3:
                        continue
                    if CLIPBOARD_DATE_RE.search(text):
                        self._last_clip_text = text
                        clean = " ".join(text.split())
                        self.eval_js_safe(
                            f"window.AuroraDesktop && window.AuroraDesktop.onSmartClipboard({json.dumps(clean)});"
                        )
                except Exception:
                    pass

        threading.Thread(target=worker, name="AuroraClipboard", daemon=True).start()

    def _start_global_hotkeys_thread(self) -> None:
        if sys.platform != "win32":
            return

        def hotkey_loop():
            user32 = ctypes.windll.user32
            kernel32 = ctypes.windll.kernel32
            kernel32.GetCurrentThreadId.restype = ctypes.c_uint
            user32.RegisterHotKey.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_uint, ctypes.c_uint]
            user32.RegisterHotKey.restype = ctypes.c_bool
            user32.UnregisterHotKey.argtypes = [ctypes.c_void_p, ctypes.c_int]
            user32.UnregisterHotKey.restype = ctypes.c_bool

            self._hotkey_thread_id = int(kernel32.GetCurrentThreadId())

            mods = MOD_CONTROL | MOD_ALT | MOD_NOREPEAT
            user32.RegisterHotKey(None, HOTKEY_TOGGLE, mods, 0x41)  # Ctrl+Alt+A
            user32.RegisterHotKey(None, HOTKEY_QUICK, mods, 0x4E)   # Ctrl+Alt+N
            user32.RegisterHotKey(None, HOTKEY_VISION, mods, 0x53)  # Ctrl+Alt+S
            user32.RegisterHotKey(None, HOTKEY_DRAWER, mods, 0x44)  # Ctrl+Alt+D

            class MSG(ctypes.Structure):
                _fields_ = [
                    ("hwnd", ctypes.c_void_p),
                    ("message", ctypes.c_uint),
                    ("wParam", ctypes.c_size_t),
                    ("lParam", ctypes.c_ssize_t),
                    ("time", ctypes.c_uint),
                    ("pt_x", ctypes.c_long),
                    ("pt_y", ctypes.c_long),
                ]

            user32.GetMessageW.argtypes = [ctypes.POINTER(MSG), ctypes.c_void_p, ctypes.c_uint, ctypes.c_uint]
            user32.GetMessageW.restype = ctypes.c_int

            msg = MSG()
            try:
                while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                    if msg.message == WM_HOTKEY:
                        if msg.wParam == HOTKEY_TOGGLE:
                            self.toggle_visibility()
                        elif msg.wParam == HOTKEY_QUICK:
                            threading.Thread(target=self.trigger_quick_capture, daemon=True).start()
                        elif msg.wParam == HOTKEY_DRAWER:
                            threading.Thread(target=self.trigger_open_drawer, daemon=True).start()
                        elif msg.wParam == HOTKEY_VISION:
                            threading.Thread(target=self.trigger_global_vision_capture, daemon=True).start()
            finally:
                for hk_id in (HOTKEY_TOGGLE, HOTKEY_QUICK, HOTKEY_VISION, HOTKEY_DRAWER):
                    user32.UnregisterHotKey(None, hk_id)

        threading.Thread(target=hotkey_loop, name="AuroraHotkeys", daemon=True).start()

    # PyWebView JS-to-Python bridge API
    def build_js_api(self):
        app = self

        class DesktopApi:
            def minimize(self):
                if app.window:
                    app.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.setSleepState(true);")
                    app.window.minimize()
                    threading.Thread(target=trim_process_memory, daemon=True).start()
                return True

            def toggle_maximize(self):
                return app.toggle_maximize()

            def start_drag(self):
                return app.start_window_drag()

            def start_resize(self, edge: str):
                return app.start_edge_resize(edge)

            def close_window(self):
                if app.config.get("closeToTray", True) and app.tray_icon is not None:
                    app.hide_to_tray()
                    return "tray"
                app.quit_app()
                return "quit"

            def quit_app(self):
                app.quit_app()
                return True

            def toggle_on_top(self):
                return app.set_always_on_top(not app.config.get("alwaysOnTop", False))

            def toggle_mini_mode(self):
                return app.set_mini_mode(not app.config.get("miniMode", False))

            def set_opacity(self, pct: int):
                return app.set_opacity(pct)

            def get_desktop_status(self):
                today_str = datetime.now().strftime("%Y-%m-%d")
                fstats = app.config.get("focusStats") or {}
                if fstats.get("date") != today_str:
                    fstats = {"date": today_str, "minutes": 0, "sessions": 0}
                return {
                    "isDesktop": True,
                    "version": APP_VERSION,
                    "alwaysOnTop": bool(app.config.get("alwaysOnTop", False)),
                    "miniMode": bool(app.config.get("miniMode", False)),
                    "isMaximized": bool(app.is_maximized),
                    "closeToTray": bool(app.config.get("closeToTray", True)),
                    "notifyEnabled": bool(app.config.get("notifyEnabled", True)),
                    "autoBackup": bool(app.config.get("autoBackup", True)),
                    "clipboardWatch": bool(app.config.get("clipboardWatch", True)),
                    "ecoSleepOnBlur": bool(app.config.get("ecoSleepOnBlur", True)),
                    "autoUpdateCheck": bool(app.config.get("autoUpdateCheck", False)),
                    "opacity": int(app.config.get("opacity", 100)),
                    "autoStart": get_autostart_enabled(),
                    "hasTray": app.tray_icon is not None,
                    "githubRepo": str(app.config.get("githubRepo") or DEFAULT_GITHUB_REPO or ""),
                    "isFrozen": bool(getattr(sys, "frozen", False)),
                    "dataDir": str(server.DATA_DIR),
                    "vaultDir": str(server.VAULT_DIR),
                    "dbPath": str(server.DB_PATH),
                    "port": app.port,
                    "upToDateOnBoot": bool(app._up_to_date_on_boot),
                    "focusStats": fstats,
                    "pinnedFiles": app.config.get("pinnedFiles", []),
                }

            def set_desktop_pref(self, key: str, value):
                if key == "autoStart":
                    ok = set_autostart_enabled(bool(value))
                    return {"ok": ok, "value": get_autostart_enabled()}
                if key == "alwaysOnTop":
                    return {"ok": True, "value": app.set_always_on_top(bool(value))}
                if key == "miniMode":
                    return {"ok": True, "value": app.set_mini_mode(bool(value))}
                if key == "opacity":
                    return {"ok": True, "value": app.set_opacity(int(value))}
                if key == "githubRepo":
                    raw_val = str(value or "").strip()
                    norm = normalize_github_repo(raw_val) if raw_val else ""
                    if raw_val and not norm:
                        return {"ok": False, "error": "Geçersiz GitHub repo formatı (örn: kullaniciadi/aurora)"}
                    app.config["githubRepo"] = norm
                    save_desktop_config(app.config)
                    return {"ok": True, "value": norm}
                if key in ("closeToTray", "notifyEnabled", "autoBackup", "clipboardWatch", "ecoSleepOnBlur", "autoUpdateCheck"):
                    app.config[key] = bool(value)
                    save_desktop_config(app.config)
                    return {"ok": True, "value": bool(value)}
                return {"ok": False}

            def record_focus_minutes(self, minutes: int):
                today_str = datetime.now().strftime("%Y-%m-%d")
                fstats = app.config.get("focusStats") or {}
                if fstats.get("date") != today_str:
                    fstats = {"date": today_str, "minutes": 0, "sessions": 0}
                fstats["minutes"] = int(fstats.get("minutes", 0)) + max(1, int(minutes))
                fstats["sessions"] = int(fstats.get("sessions", 0)) + 1
                app.config["focusStats"] = fstats
                save_desktop_config(app.config)
                return fstats

            # Vault scratchpad
            def get_scratchpad(self):
                try:
                    server.ensure_vault_structure()
                    return server.SCRATCHPAD_VAULT_FILE.read_text(encoding="utf-8") if server.SCRATCHPAD_VAULT_FILE.exists() else ""
                except OSError:
                    return ""

            def save_scratchpad(self, text: str):
                try:
                    server.ensure_vault_structure()
                    server.SCRATCHPAD_VAULT_FILE.write_text(str(text or ""), encoding="utf-8")
                    return True
                except OSError:
                    return False

            # Clipboard, external links, vault, and update actions
            def read_clipboard_smart(self):
                return app.read_clipboard_smart()

            def open_windows_clipboard_history(self):
                return app.open_windows_clipboard_history()

            def check_for_updates(self, repo_override: str = ""):
                return app.check_for_updates(repo_override)

            def apply_update(self, download_url: str = "", asset_name: str = ""):
                return app.apply_update(download_url, asset_name)

            def open_external_url(self, url: str):
                u = str(url or "").strip()
                parsed_u = urlparse(u)
                if parsed_u.scheme not in ("http", "https") or not parsed_u.netloc or any(c in u for c in ("\r", "\n", "\x00")):
                    return {"ok": False, "error": "Yalnızca geçerli http/https bağlantıları açılabilir."}
                try:
                    webbrowser.open(u)
                    return {"ok": True}
                except Exception:
                    return {"ok": False, "error": "Bağlantı tarayıcıda açılamadı."}

            def open_vault_folder(self):
                try:
                    server.ensure_vault_structure()
                    if sys.platform == "win32":
                        os.startfile(str(server.VAULT_DIR))
                    return {"ok": True}
                except Exception as e:
                    return {"ok": False, "error": str(e)}

            def open_vault_image(self, filename: str):
                try:
                    safe = Path(str(filename or "")).name
                    target = server.VAULT_IMAGES_DIR / safe
                    if not safe or not target.exists():
                        return {"ok": False, "error": "Görsel dosyası bulunamadı."}
                    if sys.platform == "win32":
                        os.startfile(str(target))
                    return {"ok": True}
                except Exception as e:
                    return {"ok": False, "error": str(e)}

            def sync_vault_now(self):
                try:
                    return server.sync_vault_with_db()
                except Exception as e:
                    return {"ok": False, "error": str(e)}

            # Pinned local file/folder shortcuts
            def pick_pinned_item(self, kind: str = "file"):
                if not app.window:
                    return {"ok": False, "error": "Pencere hazır değil"}
                try:
                    if kind == "folder":
                        dlg = getattr(webview, "FOLDER_DIALOG", None)
                        if dlg is None and hasattr(webview, "FileDialog"):
                            dlg = webview.FileDialog.FOLDER
                    else:
                        dlg = getattr(webview, "OPEN_DIALOG", None)
                        if dlg is None and hasattr(webview, "FileDialog"):
                            dlg = webview.FileDialog.OPEN
                    chosen = app.window.create_file_dialog(dlg, directory=str(Path.home()))
                    if not chosen:
                        return {"ok": False, "cancelled": True}
                    raw_path = chosen[0] if isinstance(chosen, (list, tuple)) else chosen
                    p = Path(raw_path)
                    entry = {
                        "id": f"pin_{int(time.time() * 1000)}",
                        "name": p.name or str(p),
                        "path": str(p),
                        "isDir": p.is_dir(),
                    }
                    pinned = [x for x in app.config.get("pinnedFiles", []) if x.get("path") != str(p)]
                    pinned.insert(0, entry)
                    app.config["pinnedFiles"] = pinned[:20]
                    save_desktop_config(app.config)
                    return {"ok": True, "item": entry, "pinnedFiles": app.config["pinnedFiles"]}
                except Exception as e:
                    return {"ok": False, "error": str(e)}

            def remove_pinned_item(self, item_id: str):
                pinned = [x for x in app.config.get("pinnedFiles", []) if x.get("id") != item_id]
                app.config["pinnedFiles"] = pinned
                save_desktop_config(app.config)
                return {"ok": True, "pinnedFiles": pinned}

            def open_local_path(self, path_str: str):
                raw = str(path_str or "").strip()
                if not raw or raw.startswith("\\\\"):
                    return {"ok": False, "error": "Geçersiz dosya yolu."}
                allowed_paths = {
                    os.path.normcase(os.path.normpath(str(x.get("path") or "")))
                    for x in app.config.get("pinnedFiles", [])
                    if isinstance(x, dict) and x.get("path")
                }
                norm_req = os.path.normcase(os.path.normpath(raw))
                if norm_req not in allowed_paths:
                    return {"ok": False, "error": "Yalnızca sabitlenmiş dosya veya klasörler açılabilir."}
                try:
                    p = Path(raw).resolve()
                    if not p.exists():
                        return {"ok": False, "error": "Dosya veya klasör bulunamadı."}
                    if sys.platform == "win32":
                        os.startfile(str(p))
                    return {"ok": True}
                except Exception:
                    return {"ok": False, "error": "Dosya veya klasör açılamadı."}

            def open_data_folder(self):
                return self.open_vault_folder()

            def backup_now(self):
                try:
                    dest = server.create_sqlite_backup(max_keep=10)
                    if dest:
                        return {"ok": True, "filename": dest.name, "path": str(dest)}
                    return {"ok": False, "error": "Veritabanı henüz oluşturulmadı."}
                except Exception as e:
                    return {"ok": False, "error": str(e)}

            def export_file(self, kind: str = "json"):
                if not app.window:
                    return {"ok": False, "error": "Pencere hazır değil"}
                today = datetime.now().strftime("%Y-%m-%d")
                if kind == "ics":
                    default_name = f"aurora-takvim-{today}.ics"
                    file_types = ("iCalendar Dosyası (*.ics)",)
                    payload = server.get_export_ics_bytes()
                else:
                    default_name = f"aurora-yedek-{today}.json"
                    file_types = ("JSON Yedek Dosyası (*.json)",)
                    payload = server.get_export_json_bytes(include_key=False)

                try:
                    save_dialog = getattr(webview, "SAVE_DIALOG", None)
                    if save_dialog is None and hasattr(webview, "FileDialog"):
                        save_dialog = webview.FileDialog.SAVE
                    chosen = app.window.create_file_dialog(
                        save_dialog,
                        directory=str(server.VAULT_DIR),
                        save_filename=default_name,
                        file_types=file_types,
                    )
                    if not chosen:
                        return {"ok": False, "cancelled": True}
                    target = Path(chosen[0] if isinstance(chosen, (list, tuple)) else chosen)
                    target.write_bytes(payload)
                    return {"ok": True, "path": str(target), "filename": target.name}
                except Exception as e:
                    return {"ok": False, "error": str(e)}

            def capture_screen_for_vision(self):
                return app.capture_screen_for_vision()

            def capture_clipboard_image(self):
                return app.capture_clipboard_image_for_vision()

            def send_notification(self, title: str, message: str):
                app.notify(str(title or "Aurora"), str(message or ""))
                return True

            def set_titlebar_theme(self, theme: str):
                app._sync_theme_dwm(theme)
                return True

            def notify_app_ready(self):
                return app.reveal_window_ready()

        return DesktopApi()

    def run(self) -> None:
        if try_wakeup_existing_instance():
            return

        self.desktop_token = secrets.token_hex(16)
        self.wakeup_token = secrets.token_hex(12)
        self.http_server, self.port = server.start_embedded_server(
            preferred_port=server.PORT,
            desktop_mode=True,
            wakeup_callback=self.show_window,
            desktop_token=self.desktop_token,
            wakeup_token=self.wakeup_token,
        )
        write_port_lock(self.port, self.wakeup_token)

        # Defer backup and vault sync to background threads to keep cold start fast
        if self.config.get("autoBackup", True):
            threading.Thread(target=run_daily_auto_backup_if_needed, name="AuroraAutoBackup", daemon=True).start()
        threading.Thread(target=server.sync_vault_with_db, name="AuroraVaultSync", daemon=True).start()

        user_settings = server.get_user_settings_from_db()
        saved_theme = user_settings.get("theme", "light")
        is_dark = resolve_theme_is_dark(saved_theme)
        bg_hex = "#1A1B22" if is_dark else "#FAF8F5"

        start_mini = bool(self.config.get("miniMode", False))
        if start_mini:
            init_w, init_h = 412, 700
        elif self.config.get("windowSizeCustomized", False):
            init_w = int(self.config.get("windowWidth", 1380))
            init_h = int(self.config.get("windowHeight", 960))
        else:
            init_w, init_h, _, _, _, _ = _compute_default_window_geometry()

        self.window = webview.create_window(
            title="Aurora",
            url=f"http://{server.HOST}:{self.port}/?desktop={self.desktop_token}",
            js_api=self.build_js_api(),
            width=init_w,
            height=init_h,
            min_size=(380, 560),
            resizable=True,
            frameless=True,
            hidden=True,
            easy_drag=False,
            on_top=bool(self.config.get("alwaysOnTop", False)),
            background_color=bg_hex,
        )

        def on_closing():
            # Frameless close button calls hide_to_tray(); on_closing handles Alt+F4 / OS shutdown
            
            
            self.quit_app(destroy_window=False)
            return True

        self.window.events.closing += on_closing

        if hasattr(self.window.events, "minimized"):
            def on_minimized():
                self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.setSleepState(true);")
                threading.Thread(target=trim_process_memory, daemon=True).start()
            self.window.events.minimized += on_minimized

        if hasattr(self.window.events, "restored"):
            def on_restored():
                self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.setSleepState(false);")
            self.window.events.restored += on_restored

        def on_loaded():
            enable_taskbar_minimize_toggle(title_hint="Aurora")
            self._sync_theme_dwm(saved_theme)
            apply_window_icon("Aurora")
            self._attach_webview2_permission_guard()
            saved_opacity = int(self.config.get("opacity", 100))
            if saved_opacity < 100:
                hwnd = _find_window_hwnd("Aurora")
                if hwnd:
                    _set_window_opacity_win32(hwnd, saved_opacity)
            if start_mini:
                self.eval_js_safe("window.AuroraDesktop && window.AuroraDesktop.syncMiniState(true);")
            # Fallback timer guarantees window visibility if JS ready signal is delayed
            threading.Timer(1.4, self.reveal_window_ready).start()

        self.window.events.loaded += on_loaded

        self._start_tray_thread()
        self._start_reminder_thread()
        self._start_clipboard_watcher_thread()
        self._start_global_hotkeys_thread()
        self._start_auto_memory_guardian_thread()

        gui_backend = "edgechromium" if sys.platform == "win32" else None
        try:
            webview.start(gui=gui_backend, debug=False)
        finally:
            self._cleanup_resources()
            os._exit(0)


def main() -> None:
    app = AuroraDesktopApp()
    app.run()


if __name__ == "__main__":
    main()

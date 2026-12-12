<p align="center">
  <img src="aurora-logo.png" alt="Aurora Logo" width="96" />
</p>

<h1 align="center">Aurora</h1>

<p align="center">
  <strong>An AI-powered, local-first, Obsidian-compatible personal planner for Windows and Web.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v2.4.0-8E84D8?style=flat-square" alt="Version" />
  <img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20Web-2DD4BF?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT License" />
</p>

---

## ✨ Key Features

* **Local & Obsidian-Compatible Vault (`AuroraKasa/`):** Events, notes, drawer archives, and scratchpad notes are stored as plain Markdown (`.md`) files—open the folder directly in Obsidian with two-way sync.
* **Smart Drawer (`Link` • `Image` • `Text`):** Paste via `Ctrl+V`, drag-and-drop, or Windows Clipboard History (`Win+V`). Content is automatically categorized, grouped by date, and searchable by keywords or `#tags`.
* **AI & Vision Assistant:** Natural-language date/time parsing, daily suggestions, chat assistant, and Vision AI to turn tickets or schedules into calendar events *(works offline in fallback mode without an API key)*.
* **Focus Studio:** Task-linked Pomodoro timer, 4 offline procedural WebAudio ambient sounds *(Rain, Wind, Cafe, Pulse)*, and a fullscreen **Zen Focus** overlay.
* **Native Windows Experience:** Frameless window with 8-way edge resize, drag-down unmaximize, **Aero Snap**, window opacity *(Ghost Mode)*, Mini Mode, system tray, and automatic background sleep/memory optimization.
* **Secure Auto-Updater:** Checks GitHub Releases for new versions and verifies downloads with **SHA-256** integrity checks before updating.

---

## 🚀 Installation & Usage

### 1. Standalone Windows `.exe` (Recommended — No Python Required)
1. Download the latest **`Aurora.exe`** from the **[Releases](https://github.com/kurucaberk/aurora/releases)** page.
2. Place it inside an empty folder (e.g., `Aurora\`) and double-click to launch.
3. Your `AuroraKasa/` vault is created automatically on first run.

### 2. Run from Source (Web or Build `.exe`)
```bash
# Web mode (opens at http://localhost:8000)
python server.py

# Build standalone Windows .exe (installs dependencies automatically)
build_exe.bat

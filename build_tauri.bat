@echo off
chcp 65001 >nul
setlocal

where cargo >nul 2>&1
if errorlevel 1 (
    echo [HATA] Rust/Cargo bulunamadi! https://rustup.rs adresinden kurun.
    pause
    exit /b 1
)

echo [1/2] Aurora (Rust + Tauri 2) Release derleniyor...
cargo build --release --manifest-path src-tauri\Cargo.toml
if errorlevel 1 (
    echo [HATA] Cargo derlemesi basarisiz!
    pause
    exit /b 1
)

echo [2/2] Aurora kurulumu hazirlaniyor...
"%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" installer.iss
if errorlevel 1 exit /b 1
echo Kurulum hazir: dist\Aurora.exe

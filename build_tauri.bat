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

echo [2/2] Kurulumsuz Aurora.exe ve SHA256SUMS.txt hazirlaniyor...
if not exist "dist" mkdir dist
copy /Y "src-tauri\target\release\Aurora.exe" "dist\Aurora.exe" >nul

powershell -NoProfile -Command "$h=(Get-FileHash 'dist\Aurora.exe' -Algorithm SHA256).Hash.ToLower(); \"$h  Aurora.exe\" | Set-Content -Encoding ascii 'dist\SHA256SUMS.txt'"

echo.
echo TAMAMLANDI! Kurulumsuz uygulamaniz hazir: dist\Aurora.exe
type dist\SHA256SUMS.txt
explorer dist
pause

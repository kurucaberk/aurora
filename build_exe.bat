@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

where python >nul 2>&1
if errorlevel 1 (
    echo [HATA] Python bulunamadi! Python 3.10+ kurulu ve PATH'te olmali.
    pause
    exit /b 1
)

echo [1/4] Derleme ortami (.venv_build) hazirlaniyor...
if not exist ".venv_build" python -m venv .venv_build
call ".venv_build\Scripts\activate.bat"

echo [2/4] Paketler kuruluyor (pywebview, pyinstaller, pystray, pillow)...
python -m pip install --upgrade pip >nul
pip install --quiet pywebview pyinstaller pystray pillow
if errorlevel 1 (
    echo [HATA] Paket kurulumu basarisiz.
    pause
    exit /b 1
)

echo [3/4] Ikon (aurora-logo.ico) kontrol ediliyor...
set ICON_ARG=
if not exist "aurora-logo.ico" (
    if exist "aurora-logo.png" (
        python -c "from PIL import Image; Image.open('aurora-logo.png').convert('RGBA').save('aurora-logo.ico', format='ICO', sizes=[(256,256),(128,128),(64,64),(48,48),(32,32),(16,16)])"
    )
)
if exist "aurora-logo.ico" set ICON_ARG=--icon=aurora-logo.ico

echo [4/4] Aurora.exe derleniyor...
set DATA_ARGS=
for %%F in (index.html style.css seasonal.css desktop.css app.js ai.js holidays.js picker.js seasonal.js desktop.js aurora-logo.png aurora-logo.ico) do (
    if exist "%%F" set DATA_ARGS=!DATA_ARGS! --add-data "%%F;."
)

pyinstaller --noconfirm --clean --windowed --onefile --name "Aurora" %ICON_ARG% !DATA_ARGS! --hidden-import=pystray._win32 --hidden-import=PIL._tkinter_finder desktop_app.py
if errorlevel 1 (
    echo [HATA] PyInstaller derlemesi basarisiz!
    pause
    exit /b 1
)

if exist "planner.db" if not exist "dist\planner.db" copy /Y "planner.db" "dist\planner.db" >nul
if exist "build" rmdir /s /q "build"
if exist "Aurora.spec" del /q "Aurora.spec"
echo.
echo TAMAMLANDI! Uygulamaniz hazir: dist\Aurora.exe
explorer dist
pause
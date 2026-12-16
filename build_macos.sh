#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

if ! command -v cargo >/dev/null 2>&1; then
  echo "[HATA] Rust/Cargo bulunamadı! https://rustup.rs adresinden kurun."
  exit 1
fi

if ! cargo tauri --version >/dev/null 2>&1; then
  echo "[1/5] tauri-cli kuruluyor..."
  cargo install tauri-cli --version "^2" --locked
fi

echo "[2/5] Universal macOS hedefleri kontrol ediliyor (arm64 + x86_64)..."
rustup target add aarch64-apple-darwin x86_64-apple-darwin

echo "[3/5] macOS ikonu (icon.icns) hazırlanıyor..."
mkdir -p src-tauri/icons
if [ -f aurora-logo.png ]; then
  ICONSET="$(mktemp -d)/Aurora.iconset"
  mkdir -p "$ICONSET"
  for sz in 16 32 128 256 512; do
    sips -z "$sz" "$sz" aurora-logo.png --out "$ICONSET/icon_${sz}x${sz}.png" >/dev/null
    sz2=$((sz * 2))
    sips -z "$sz2" "$sz2" aurora-logo.png --out "$ICONSET/icon_${sz}x${sz}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET" -o src-tauri/icons/icon.icns
  cp -f aurora-logo.png src-tauri/icons/icon.png
  rm -rf "$(dirname "$ICONSET")"
fi

echo "[4/5] Universal macOS .dmg derleniyor..."
mkdir -p dist-desktop
cp -R ui desktop dist-desktop/
cp desktop/index.html aurora-logo.png aurora-logo.ico dist-desktop/
test -s dist-desktop/ui/api/tauri-adapter.js
cargo tauri build \
  --target universal-apple-darwin \
  --config src-tauri/tauri.macos.conf.json \
  --bundles dmg

echo "[5/5] Çıktı dist/ klasörüne kopyalanıyor ve SHA-256 üretiliyor..."
mkdir -p dist
DMG_SRC="$(find src-tauri/target/universal-apple-darwin/release/bundle/dmg -maxdepth 1 -name '*.dmg' | head -n 1)"
if [ -z "$DMG_SRC" ]; then
  echo "[HATA] .dmg dosyası üretilemedi!"
  exit 1
fi

DMG_DST="dist/Aurora-universal.dmg"
cp -f "$DMG_SRC" "$DMG_DST"
shasum -a 256 "$DMG_DST" | awk '{print $1 "  Aurora-universal.dmg"}' > dist/SHA256SUMS-macos.txt

echo ""
echo "TAMAMLANDI! Universal macOS imajı hazır: $DMG_DST"
cat dist/SHA256SUMS-macos.txt

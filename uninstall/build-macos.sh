#!/bin/bash
set -euo pipefail
out="$1/Contents"
mkdir -p "$out/MacOS"
cat > "$out/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.kurucaberk.aurora.uninstall</string>
<key>CFBundleExecutable</key><string>UninstallAurora</string>
<key>CFBundleName</key><string>Uninstall Aurora</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>12.0</string>
</dict></plist>
PLIST
for arch in arm64 x86_64; do
  xcrun swiftc -O -target "$arch-apple-macosx12.0" uninstall/Uninstall-Aurora.swift -o "$RUNNER_TEMP/uninstall-$arch"
done
lipo -create "$RUNNER_TEMP/uninstall-arm64" "$RUNNER_TEMP/uninstall-x86_64" -output "$out/MacOS/UninstallAurora"
lipo "$out/MacOS/UninstallAurora" -verify_arch x86_64 arm64
codesign --force --sign - "$1"

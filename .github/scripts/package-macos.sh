#!/usr/bin/env bash
set -euo pipefail
umask 077
tmp="$(mktemp -d "$RUNNER_TEMP/aurora.XXXXXXXX")"
cleanup() {
  rm -rf "$tmp"
}
trap cleanup EXIT
mkdir -p dist "$tmp/image"
app="$tmp/image/Aurora.app"
dmg=dist/Aurora-universal.dmg
ditto src-tauri/target/universal-apple-darwin/release/bundle/macos/Aurora.app "$app"
ln -s /Applications "$tmp/image/Applications"
binary="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Contents/Info.plist")"
lipo "$app/Contents/MacOS/$binary" -verify_arch x86_64 arm64

chmod 755 "$tmp/image"
chmod -R a+rX "$app"
# Apple Silicon needs local code integrity. No developer certificate or network service.
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict "$app"
hdiutil create -volname Aurora -srcfolder "$tmp/image" -format UDZO -fs HFS+ "$dmg"
hdiutil verify "$dmg"

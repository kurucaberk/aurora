#!/usr/bin/env bash
set -euo pipefail
umask 077
tmp="$(mktemp -d "$RUNNER_TEMP/aurora.XXXXXXXX")"
keychain="$tmp/aurora.keychain-db"
cleanup() {
  security delete-keychain "$keychain" 2>/dev/null || true
  rm -rf "$tmp"
}
trap cleanup EXIT
mkdir -p dist "$tmp/image"
app="$tmp/image/Aurora.app"
uninstaller="$tmp/image/Uninstall Aurora.app"
bash uninstall/build-macos.sh "$uninstaller"
dmg=dist/Aurora-universal.dmg
ditto src-tauri/target/universal-apple-darwin/release/bundle/macos/Aurora.app "$app"
ln -s /Applications "$tmp/image/Applications"
binary="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Contents/Info.plist")"
lipo "$app/Contents/MacOS/$binary" -verify_arch x86_64 arm64

sign() {
  codesign --force --timestamp --keychain "$keychain" --sign "$APPLE_SIGNING_IDENTITY" "$@"
}
notarize() {
  xcrun notarytool submit "$1" --apple-id "$APPLE_ID" --password "$APPLE_PASSWORD" \
    --team-id "$APPLE_TEAM_ID" --wait --timeout 30m --output-format json > "$tmp/result.json"
  python3 -c 'import json,sys
result=json.load(open(sys.argv[1]))
if result.get("status") != "Accepted": sys.exit("Notarization failed: "+str(result.get("id")))' "$tmp/result.json"
  xcrun stapler staple "$2"
  xcrun stapler validate "$2"
}

chmod 755 "$tmp/image"
chmod -R a+rX "$uninstaller" "$app"
case "$SIGN_MODE" in
  apple)
    password="$(openssl rand -hex 32)"
    security create-keychain -p "$password" "$keychain"
    security unlock-keychain -p "$password" "$keychain"
    security set-keychain-settings -lut 7200 "$keychain"
    printf '%s' "$APPLE_CERTIFICATE" | base64 -D > "$tmp/cert.p12"
    security import "$tmp/cert.p12" -k "$keychain" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
    security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
    sign --options runtime "$uninstaller"
    codesign --verify --deep --strict "$uninstaller"
    ditto -c -k --keepParent "$uninstaller" "$tmp/uninstall.zip"
    notarize "$tmp/uninstall.zip" "$uninstaller"
    spctl --assess --type execute "$uninstaller"
    sign --options runtime "$app"
    codesign --verify --deep --strict "$app"
    ditto -c -k --keepParent "$app" "$tmp/Aurora.zip"
    notarize "$tmp/Aurora.zip" "$app"
    spctl --assess --type execute "$app"
    ;;
  unsigned) ;;
  *) exit 1 ;;
esac
hdiutil create -volname Aurora -srcfolder "$tmp/image" -format UDZO -fs HFS+ "$dmg"
if [[ "$SIGN_MODE" == apple ]]; then
  sign "$dmg"
  codesign --verify --strict "$dmg"
  notarize "$dmg" "$dmg"
fi
hdiutil verify "$dmg"

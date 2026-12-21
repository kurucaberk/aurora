#!/bin/sh
set -eu
umask 077
DMG="$AURORA_DMG"
APP="$AURORA_APP"
PID="$AURORA_PID"
RELAUNCH="$AURORA_RELAUNCH"
WORK=''
MNT=''
SIGNAL=''
DONE=0

report_error() {
  /usr/bin/osascript -e 'display alert "Aurora güncellemesi tamamlanamadı" message "Aurora’yı Uygulamalar klasöründen açın. macOS açılışı engellediyse Gizlilik ve Güvenlik bölümündeki uyarıyı kontrol edin. AuroraKasa değiştirilmedi." as warning' || :
}

cleanup() {
  if [ -n "$MNT" ]; then
    /usr/bin/hdiutil detach "$MNT" >/dev/null 2>&1 || :
    /bin/rmdir "$MNT" 2>/dev/null || :
  fi
  if [ -n "$SIGNAL" ]; then
    /bin/rm -f "$SIGNAL/ready"
    /bin/rmdir "$SIGNAL" 2>/dev/null || :
  fi
  if [ -n "$WORK" ]; then
    # Never delete an unconfirmed backup or a bundle placed here by another process.
    if [ -d "$WORK/previous" ] && [ ! -e "$APP" ] && [ ! -L "$APP" ]; then
      /bin/mv "$WORK/previous" "$APP" || :
    fi
    /bin/rm -rf "$WORK/staged.app"
    /bin/rmdir "$WORK" 2>/dev/null || :
  fi
  if [ "$DONE" != 1 ]; then report_error; fi
}
trap cleanup EXIT
i=0
while kill -0 "$PID" 2>/dev/null; do
  i=$((i + 1))
  [ "$i" -ge 150 ] && exit 1
  sleep 0.2
done

MNT="$(/usr/bin/mktemp -d /tmp/aurora-upd-XXXXXXXX)"
/usr/bin/hdiutil attach -nobrowse -readonly -mountpoint "$MNT" "$DMG" >/dev/null
SRC="$MNT/Aurora.app"
[ -d "$SRC" ] && [ ! -L "$SRC" ] || exit 1
WORK="$(/usr/bin/mktemp -d "${APP%/*}/.aurora-update.XXXXXXXX")"
STAGED="$WORK/staged.app"
/usr/bin/ditto "$SRC" "$STAGED"
PLIST="$STAGED/Contents/Info.plist"
[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$PLIST")" = com.kurucaberk.aurora ]
[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$PLIST")" = Aurora ]
[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$PLIST")" = "$AURORA_VERSION" ]
[ -x "$STAGED/Contents/MacOS/Aurora" ]
/usr/bin/codesign --verify --strict "$STAGED"
/usr/bin/hdiutil detach "$MNT" >/dev/null
/bin/rmdir "$MNT" 2>/dev/null || :
MNT=''

if [ "$RELAUNCH" = 1 ]; then
  SIGNAL="$(/usr/bin/mktemp -d "${DMG%/*}/launch.XXXXXXXX")"
fi
[ -d "$APP" ] && [ ! -L "$APP" ] || exit 1
/bin/mv "$APP" "$WORK/previous"
/bin/mv "$STAGED" "$APP"
if [ "$RELAUNCH" = 1 ]; then
  # Launch the installed path through LaunchServices, never the mounted copy.
  if ! /usr/bin/open -n "$APP" --args "--aurora-launch=${SIGNAL##*/}"; then
    /bin/mv "$APP" "$STAGED"
    exit 1
  fi
  i=0
  while [ ! -f "$SIGNAL/ready" ]; do
    i=$((i + 1))
    if [ "$i" -ge 240 ] && [ "$((i % 20))" -eq 0 ]; then
      # Allow time for a permission dialog. Only roll back if the process
      # is definitely gone (pgrep 1, not a failure of the probe itself).
      status=0
      /usr/bin/pgrep -x Aurora >/dev/null || status=$?
      if [ "$status" = 1 ]; then
        /bin/mv "$APP" "$STAGED"
        exit 1
      fi
      # Preserve both copies if macOS is still waiting after five minutes.
      [ "$i" -ge 1200 ] && exit 1
    fi
    sleep 0.25
  done
fi
DONE=1
/bin/rm -rf "$WORK/previous"
/bin/rm -f "$DMG" || :

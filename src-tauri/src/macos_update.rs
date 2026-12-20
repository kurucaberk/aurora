//! Verified macOS update staging, atomic bundle swap, cache cleanup, and optional relaunch.
use crate::{cleanup, models::{APP_VERSION, DEFAULT_GITHUB_REPO}, updater};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

const INVALID: &str = "Resmî macOS paketi doğrulanamadı. Kurulum yapılmadı.";
const MAX_SIZE: u64 = 120_000_000;
static FETCH: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static PENDING: Mutex<Option<Package>> = Mutex::new(None);
static UNINSTALL: AtomicBool = AtomicBool::new(false);

const MACOS_APPLY_SH: &str = r#"#!/bin/sh
set -eu
DMG="$AURORA_DMG"
APP="$AURORA_APP"
PID="$AURORA_PID"
RELAUNCH="${AURORA_RELAUNCH:-0}"

i=0
while kill -0 "$PID" 2>/dev/null; do
  i=$((i + 1))
  [ "$i" -ge 150 ] && exit 1
  sleep 0.2
done

MNT="$(/usr/bin/mktemp -d /tmp/aurora-upd-XXXXXX)"
cleanup_mnt() {
  /usr/bin/hdiutil detach "$MNT" -force >/dev/null 2>&1 || true
  /bin/rmdir "$MNT" >/dev/null 2>&1 || true
}
trap cleanup_mnt EXIT

/usr/bin/hdiutil attach -nobrowse -readonly -mountpoint "$MNT" "$DMG" >/dev/null 2>&1
SRC="$MNT/Aurora.app"
[ -d "$SRC" ] || exit 1
BID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$SRC/Contents/Info.plist" 2>/dev/null || true)"
[ "$BID" = "com.kurucaberk.aurora" ] || exit 1

BAK="${APP}.old.$$"
/bin/rm -rf "$BAK"
/bin/mv "$APP" "$BAK"
if /usr/bin/ditto "$SRC" "$APP"; then
  /bin/rm -rf "$BAK"
else
  /bin/rm -rf "$APP" || true
  /bin/mv "$BAK" "$APP" || true
  exit 1
fi

cleanup_mnt
trap - EXIT
/bin/rm -f "$DMG" >/dev/null 2>&1 || true

if [ "$RELAUNCH" = "1" ]; then
  /usr/bin/open -a "$APP" >/dev/null 2>&1 || true
fi
"#;

struct Package {
    digest: String,
    size: u64,
    automatic: bool,
    relaunch: bool,
}

fn installed_bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    if !exe.is_absolute()
        || exe.starts_with("/Volumes")
        || exe.components().any(|c| c.as_os_str() == "AppTranslocation")
        || !exe.ends_with("Aurora.app/Contents/MacOS/Aurora")
    {
        return None;
    }
    let bundle = exe.parent()?.parent()?.parent()?.to_owned();
    if !cleanup::directory(&bundle) {
        return None;
    }
    let id = Command::new("/usr/libexec/PlistBuddy")
        .args(["-c", "Print :CFBundleIdentifier"])
        .arg(bundle.join("Contents/Info.plist"))
        .output()
        .ok()?;
    if !id.status.success()
        || String::from_utf8_lossy(&id.stdout).trim() != "com.kurucaberk.aurora"
    {
        return None;
    }
    // Confirm parent directory is writable by current user before promising automatic swap.
    let parent = bundle.parent()?;
    let probe = tempfile::NamedTempFile::new_in(parent).ok()?;
    drop(probe);
    Some(bundle)
}

fn cache(create: bool) -> Option<PathBuf> {
    let home = std::env::var_os("HOME")?;
    let root = PathBuf::from(home).join("Library/Caches");
    if !cleanup::directory(&root) {
        return None;
    }
    let dir = root.join("com.kurucaberk.aurora.updates");
    if create && !dir.exists() {
        fs::create_dir(&dir).ok()?;
    }
    cleanup::directory(&dir).then_some(dir)
}

fn prune(dir: &Path, keep: Option<&str>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(hash) = name
            .to_str()
            .and_then(|s| s.strip_prefix("update-"))
            .and_then(|s| s.strip_suffix(".dmg"))
        else {
            continue;
        };
        if hash.len() == 64
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
            && Some(hash) != keep
        {
            cleanup::verified_remove(&entry.path(), hash);
        }
    }
}

pub fn after_start() {
    if let Some(dir) = cache(false) {
        tauri::async_runtime::spawn(async move {
            let _lock = FETCH.lock().await;
            let keep = PENDING.lock().unwrap().as_ref().map(|p| p.digest.clone());
            prune(&dir, keep.as_deref());
        });
    }
}

fn package(
    release: &Value,
    tag: &str,
    url: &str,
    automatic: bool,
    relaunch: bool,
) -> Option<Package> {
    let bot = "github-actions[bot]";
    if release["tag_name"] != tag
        || release["draft"] != false
        || release["prerelease"] != false
        || release["author"]["login"] != bot
    {
        return None;
    }
    let asset = release["assets"]
        .as_array()?
        .iter()
        .find(|a| a["name"] == "Aurora-universal.dmg")?;
    if asset["state"] != "uploaded"
        || asset["browser_download_url"] != url
        || asset["uploader"]["login"] != bot
    {
        return None;
    }
    let digest = asset["digest"].as_str()?.strip_prefix("sha256:")?;
    let size = asset["size"].as_u64()?;
    if digest.len() != 64
        || !digest.bytes().all(|c| c.is_ascii_hexdigit())
        || !(1..=MAX_SIZE).contains(&size)
    {
        return None;
    }
    Some(Package {
        digest: digest.to_ascii_lowercase(),
        size,
        automatic,
        relaunch,
    })
}

pub async fn prepare(
    url: &str,
    asset: &str,
    sums: &str,
    automatic: bool,
    relaunch: bool,
    state: &crate::AppState,
    progress: &(dyn Fn(u8, u64) + Sync),
) -> Result<(), String> {
    let _lock = FETCH.lock().await;
    let tag = sums.split('/').rev().nth(1).ok_or(INVALID)?;
    if !updater::matches_release(url, asset, sums) || !updater::is_newer_version(tag, APP_VERSION) {
        return Err(INVALID.into());
    }
    if installed_bundle().is_none() {
        return Err(
            "Otomatik güncelleme için Aurora.app Uygulamalar klasöründen çalıştırılmalıdır."
                .into(),
        );
    }
    let enabled = || {
        !UNINSTALL.load(Ordering::SeqCst)
            && (!automatic || state.config.lock().unwrap().auto_update_check)
    };
    if !enabled() {
        return Err("Otomatik güncelleme kapalı.".into());
    }
    let client = reqwest::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(20))
        .user_agent(format!("Aurora-Desktop/{APP_VERSION}"))
        .build()
        .map_err(|_| INVALID)?;
    let response = client
        .get(format!(
            "https://api.github.com/repos/{DEFAULT_GITHUB_REPO}/releases/tags/{tag}"
        ))
        .send()
        .await
        .map_err(|_| "GitHub bağlantısı kurulamadı.")?;
    if !response.status().is_success() {
        return Err(INVALID.into());
    }
    let release = response.json::<Value>().await.map_err(|_| INVALID)?;
    let next = package(&release, tag, url, automatic, relaunch).ok_or(INVALID)?;
    let dir = cache(true).ok_or("Güncelleme önbelleği açılamadı.")?;
    updater::fetch_release(url, asset, sums, &dir, Some((&next.digest, next.size)), progress).await?;
    if !enabled() {
        return Err("Güncelleme iptal edildi.".into());
    }
    prune(&dir, Some(&next.digest));
    *PENDING.lock().unwrap() = Some(next);
    Ok(())
}

pub fn set_relaunch(relaunch: bool) -> bool {
    let mut pending = PENDING.lock().unwrap();
    if let Some(p) = pending.as_mut() {
        p.relaunch = relaunch;
        return true;
    }
    false
}

pub fn cancel_automatic() {
    let mut pending = PENDING.lock().unwrap();
    if pending.as_ref().is_some_and(|p| p.automatic) {
        *pending = None;
    }
}

pub fn uninstalling() {
    UNINSTALL.store(true, Ordering::SeqCst);
    PENDING.lock().unwrap().take();
}

fn verify_dmg(path: &Path, package: &Package) -> bool {
    if !cleanup::ordinary(path).is_some_and(|m| m.is_file() && m.len() == package.size) {
        return false;
    }
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    let mut hash = Sha256::new();
    io::copy(&mut file, &mut hash).ok() == Some(package.size)
        && hex::encode(hash.finalize()) == package.digest
}

pub fn on_exit(auto_enabled: bool) -> Option<()> {
    let next = PENDING.lock().ok()?.take()?;
    if (next.automatic && !auto_enabled) || UNINSTALL.load(Ordering::SeqCst) {
        return None;
    }
    let bundle = installed_bundle()?;
    let path = cache(false)?.join(format!("update-{}.dmg", next.digest));
    if !verify_dmg(&path, &next) {
        return None;
    }
    Command::new("/bin/sh")
        .args(["-c", MACOS_APPLY_SH])
        .env("AURORA_DMG", &path)
        .env("AURORA_APP", &bundle)
        .env("AURORA_PID", std::process::id().to_string())
        .env("AURORA_RELAUNCH", if next.relaunch { "1" } else { "0" })
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_completed_macos_automation_releases_are_eligible() {
        let bot = "github-actions[bot]";
        let r = json!({
            "author": {"login": bot},
            "tag_name": "v4.0.0",
            "draft": false,
            "prerelease": false,
            "assets": [{
                "name": "Aurora-universal.dmg",
                "uploader": {"login": bot},
                "state": "uploaded",
                "browser_download_url": "url",
                "size": 14,
                "digest": format!("sha256:{}", "ab".repeat(32))
            }]
        });
        assert!(package(&r, "v4.0.0", "url", true, true).is_some());
        for field in [
            "/author/login",
            "/tag_name",
            "/draft",
            "/prerelease",
            "/assets/0/uploader/login",
            "/assets/0/digest",
            "/assets/0/browser_download_url",
            "/assets/0/size",
            "/assets/0/state",
        ] {
            let mut changed = r.clone();
            *changed.pointer_mut(field).unwrap() = Value::Null;
            assert!(package(&changed, "v4.0.0", "url", true, false).is_none(), "{field}");
        }
    }
}

#[cfg(test)]
#[path = "update_smoke.rs"]
mod update_smoke;

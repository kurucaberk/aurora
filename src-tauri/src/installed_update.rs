//! Per-user Inno Setup updates. A cached file alone never authorizes execution.
use crate::{cleanup, models::{APP_VERSION, DEFAULT_GITHUB_REPO}, updater};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{fs, io, os::windows::fs::OpenOptionsExt, path::{Path, PathBuf}, process::Command,
          sync::{Mutex, atomic::{AtomicBool, Ordering}}};

const INVALID: &str = "Resmî Windows paketi doğrulanamadı. Kurulum yapılmadı.";
const MAX_SIZE: u64 = 100_000_000;
static FETCH: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static PENDING: Mutex<Option<Package>> = Mutex::new(None);
static UNINSTALL: AtomicBool = AtomicBool::new(false);

struct Package {
    digest: String,
    size: u64,
    automatic: bool,
    relaunch: bool,
}

fn installed_dir() -> Option<PathBuf> {
    let local = PathBuf::from(std::env::var_os("LOCALAPPDATA")?);
    let programs = local.join("Programs");
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.to_owned();
    if dir == programs.join("Aurora") {
        if !cleanup::directory(&programs) { return None; }
    } else {
        let registered = crate::platform::installed_location()?;
        if !registered.is_absolute() || !cleanup::directory(&registered)
            || registered.canonicalize().ok()? != dir.canonicalize().ok()? { return None; }
    }
    if !local.is_absolute() || !cleanup::directory(&local) || !dir.is_absolute()
        || !cleanup::directory(&dir) || exe != dir.join("Aurora.exe")
        || !["Aurora.exe", "unins000.exe", "vault.path"].iter().all(|p|
             cleanup::ordinary(&dir.join(p)).is_some_and(|m| m.is_file())) {
        return None;
    }
    Some(dir)
}

fn cache(create: bool) -> Option<PathBuf> {
    let root = PathBuf::from(std::env::var_os("LOCALAPPDATA")?);
    if !root.is_absolute() || !cleanup::directory(&root) { return None; }
    let dir = root.join("com.kurucaberk.aurora.updates");
    if create && !dir.exists() { fs::create_dir(&dir).ok()?; }
    cleanup::directory(&dir).then_some(dir)
}

fn prune(dir: &Path, keep: Option<&str>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(hash) = name.to_str().and_then(|s| s.strip_prefix("setup-"))
            .and_then(|s| s.strip_suffix(".exe")) else { continue };
        if hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_hexdigit()) && Some(hash) != keep {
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

// Pin the release and uploader independently of the URLs supplied by the webview.
// This is GitHub release integrity, not a Windows publisher certificate.
fn package(release: &Value, tag: &str, url: &str, automatic: bool, relaunch: bool) -> Option<Package> {
    let bot = "github-actions[bot]";
    if release["tag_name"] != tag || release["draft"] != false || release["prerelease"] != false
        || release["author"]["login"] != bot { return None; }
    let asset = release["assets"].as_array()?.iter().find(|a| a["name"] == "Aurora.exe")?;
    if asset["state"] != "uploaded" || asset["browser_download_url"] != url
        || asset["uploader"]["login"] != bot { return None; }
    let digest = asset["digest"].as_str()?.strip_prefix("sha256:")?;
    let size = asset["size"].as_u64()?;
    if digest.len() != 64 || !digest.bytes().all(|c| c.is_ascii_hexdigit())
        || !(1..=MAX_SIZE).contains(&size) { return None; }
    Some(Package { digest: digest.to_ascii_lowercase(), size, automatic, relaunch })
}

pub async fn prepare(url: &str, asset: &str, sums: &str, automatic: bool, relaunch: bool,
                     state: &crate::AppState, progress: &(dyn Fn(u8, u64) + Sync)) -> Result<(), String> {
    let _lock = FETCH.lock().await;
    let tag = sums.split('/').rev().nth(1).ok_or(INVALID)?;
    if !updater::matches_release(url, asset, sums) || !updater::is_newer_version(tag, APP_VERSION) {
        return Err(INVALID.into());
    }
    if installed_dir().is_none() {
        return Err("Otomatik güncelleme için kurulum sihirbazıyla yüklenen Aurora’yı aç.".into());
    }
    let enabled = || !UNINSTALL.load(Ordering::SeqCst)
        && (!automatic || state.config.lock().unwrap().auto_update_check);
    if !enabled() { return Err("Otomatik güncelleme kapalı.".into()); }
    let client = reqwest::Client::builder().https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(20))
        .user_agent(format!("Aurora-Desktop/{APP_VERSION}")).build().map_err(|_| INVALID)?;
    let response = client.get(format!("https://api.github.com/repos/{DEFAULT_GITHUB_REPO}/releases/tags/{tag}"))
        .send().await.map_err(|_| "GitHub bağlantısı kurulamadı.")?;
    if !response.status().is_success() { return Err(INVALID.into()); }
    let release = response.json::<Value>().await.map_err(|_| INVALID)?;
    let next = package(&release, tag, url, automatic, relaunch).ok_or(INVALID)?;
    let dir = cache(true).ok_or("Güncelleme klasörü açılamadı.")?;
    updater::fetch_release(url, asset, sums, &dir, Some((&next.digest, next.size)), progress).await?;
    if !enabled() { return Err("Güncelleme iptal edildi.".into()); }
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
    if pending.as_ref().is_some_and(|p| p.automatic) { *pending = None; }
}

pub fn uninstalling() {
    UNINSTALL.store(true, Ordering::SeqCst);
    PENDING.lock().unwrap().take();
}

fn verified_handle(path: &Path, package: &Package) -> Option<fs::File> {
    if !cleanup::ordinary(path).is_some_and(|m| m.is_file() && m.len() == package.size) {
        return None;
    }
    // FILE_SHARE_READ only. Keep the handle across CreateProcess.
    let mut file = fs::OpenOptions::new().read(true).share_mode(1).open(path).ok()?;
    let mut hash = Sha256::new();
    if io::copy(&mut file, &mut hash).ok()? != package.size
        || hex::encode(hash.finalize()) != package.digest { return None; }
    Some(file)
}

pub fn on_exit(auto_enabled: bool) -> Option<()> {
    let next = PENDING.lock().ok()?.take()?;
    if (next.automatic && !auto_enabled) || UNINSTALL.load(Ordering::SeqCst) { return None; }
    let dir = installed_dir()?;
    let path = cache(false)?.join(format!("setup-{}.exe", next.digest));
    let _guard = verified_handle(&path, &next)?;
    let mut cmd = Command::new(path);
    cmd.current_dir(&dir)
        .args(["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CLOSEAPPLICATIONS", "/SP-"])
        .arg(format!("/DIR={}", dir.display()));
    if next.relaunch {
        cmd.arg("/RELAUNCH=1");
    }
    cmd.spawn().ok()?;
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_completed_automation_releases_are_eligible() {
        let bot = "github-actions[bot]";
        let r = json!({"author":{"login":bot},"tag_name":"v4.0.0","draft":false,"prerelease":false,
            "assets":[{"name":"Aurora.exe","uploader":{"login":bot},"state":"uploaded",
            "browser_download_url":"url","size":14,"digest":format!("sha256:{}", "ab".repeat(32))}]});
        let eligible = |v: &Value| package(v, "v4.0.0", "url", true, true).is_some();
        assert!(eligible(&r));
        for field in ["/author/login","/tag_name","/draft","/prerelease","/assets/0/uploader/login",
                      "/assets/0/digest","/assets/0/browser_download_url","/assets/0/size","/assets/0/state"] {
            let mut changed = r.clone();
            *changed.pointer_mut(field).unwrap() = Value::Null;
            assert!(!eligible(&changed), "{field}");
        }
    }

    #[test]
    fn reject_replacement_and_clean_only_matching_cache_entries() {
        let dir = tempfile::tempdir().unwrap();
        let digest = hex::encode(Sha256::digest(b"next"));
        let path = dir.path().join(format!("setup-{digest}.exe"));
        let unrelated = dir.path().join("notes");
        fs::write(&unrelated, "mine").unwrap();
        fs::write(&path, "next").unwrap();
        let p = Package { digest, size: 4, automatic: true, relaunch: false };
        prune(dir.path(), Some(&p.digest));
        let guard = verified_handle(&path, &p).unwrap();
        assert!(fs::write(&path, "evil").is_err());
        drop(guard);
        fs::write(&path, "evil").unwrap();
        assert!(verified_handle(&path, &p).is_none());
        prune(dir.path(), None);
        assert!(path.exists());
        fs::write(&path, "next").unwrap();
        prune(dir.path(), None);
        assert!(!path.exists() && unrelated.exists());
    }
}

#[cfg(test)]
#[path = "update_smoke.rs"]
mod update_smoke;

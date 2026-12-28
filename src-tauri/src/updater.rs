use crate::models::{APP_VERSION, DEFAULT_GITHUB_REPO};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;

pub fn normalize_github_repo(raw: &str) -> String {
    let s = raw
        .trim()
        .trim_start_matches("https://github.com/")
        .trim_start_matches("http://github.com/")
        .trim_matches('/');
    let parts: Vec<&str> = s.split('/').filter(|p| !p.is_empty()).collect();
    if parts.len() == 2
        && parts[0].chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        && parts[1].chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    {
        format!("{}/{}", parts[0], parts[1])
    } else {
        String::new()
    }
}

fn parse_ver(v: &str) -> Vec<u32> {
    v.trim()
        .trim_start_matches(['v', 'V'])
        .split('.')
        .map(|p| {
            let digits: String = p.chars().take_while(|c| c.is_ascii_digit()).collect();
            digits.parse::<u32>().unwrap_or(0)
        })
        .collect()
}

pub fn is_newer_version(latest: &str, current: &str) -> bool {
    let mut a = parse_ver(latest);
    let mut b = parse_ver(current);
    let n = a.len().max(b.len());
    a.resize(n, 0);
    b.resize(n, 0);
    a > b
}

fn stable_tag(tag: &str) -> bool {
    let Some(version) = tag.strip_prefix('v') else { return false };
    version.split('.').count() == 3 && version.split('.').all(|n|
        n.bytes().all(|c| c.is_ascii_digit()) && n.parse::<u32>().is_ok())
}

#[cfg(any(windows,test))]
fn newest_windows(releases: &Value) -> Option<&Value> {
    let mut best = None;
    let mut latest = "0.0.0";
    for release in releases.as_array()? {
        let tag = release["tag_name"].as_str().unwrap_or("");
        if !stable_tag(tag) || !is_newer_version(tag,latest)
            || release["draft"] != false || release["prerelease"] != false { continue; }
        let Some(assets) = release["assets"].as_array() else { continue };
        if ["Aurora.exe","SHA256SUMS.txt"].iter().all(|name| assets.iter().any(|a| a["name"] == *name)) {
            best = Some(release);
            latest = tag;
        }
    }
    best
}

#[test]
fn separate_windows_channel_ignores_drafts_previews_and_incomplete_releases() {
    let assets = json!([{"name":"Aurora.exe"},{"name":"SHA256SUMS.txt"}]);
    let releases = json!([
        {"tag_name":"v3.2.1","draft":true,"prerelease":false,"assets":assets},
        {"tag_name":"v3.2.2","draft":false,"prerelease":true,"assets":assets},
        {"tag_name":"v3.2.0","draft":false,"prerelease":false,"assets":[]},
        {"tag_name":"v3.0.10","draft":false,"prerelease":false,"assets":assets},
        {"tag_name":"v3.0.9","draft":false,"prerelease":false,"assets":assets}
    ]);
    assert_eq!(newest_windows(&releases).unwrap()["tag_name"],"v3.0.10");
}

pub(crate) fn matches_release(download: &str, asset: &str, checksum: &str) -> bool {
    let Some(base) = checksum.strip_suffix("/SHA256SUMS.txt") else { return false };
    let Some(path) = base.strip_prefix("https://github.com/") else { return false };
    if !path.starts_with(&format!("{DEFAULT_GITHUB_REPO}/releases/download/")) { return false; }
    let parts: Vec<_> = path.split('/').collect();
    if parts.len() != 5 || parts[2] != "releases" || parts[3] != "download"
        || parts.iter().any(|s| s.is_empty() || matches!(*s, "." | "..")
            || !s.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_' | b'.'))) {
        return false;
    }
    if !stable_tag(parts[4]) { return false; }
    let expected = if cfg!(target_os = "macos") { "Aurora-universal.dmg" } else { "Aurora.exe" };
    asset == expected && download == format!("{base}/{expected}")
}

fn extract_sha256_for_asset(text: &str, asset_name: &str) -> String {
    let mut hash = None;
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        if let (Some(digest), Some(file)) = (parts.next(), parts.next()) {
            if file.strip_prefix('*').unwrap_or(file) != asset_name { continue; }
            if hash.is_some() || parts.next().is_some() || digest.len() != 64
                || !digest.bytes().all(|c| c.is_ascii_hexdigit()) {
                return String::new();
            }
            hash = Some(digest.to_ascii_lowercase());
        }
    }
    hash.unwrap_or_default()
}

#[test]
fn require_exact_package_and_version() {
    let base = "https://github.com/kurucaberk/aurora/releases/download/v3.1.0";
    let sum = format!("{base}/SHA256SUMS.txt");
    let asset = if cfg!(target_os = "macos") { "Aurora-universal.dmg" } else { "Aurora.exe" };
    assert!(matches_release(&format!("{base}/{asset}"), asset, &sum));
    assert!(!matches_release(&format!("{base}/{asset}"), asset, &sum.replace("3.1", "3.0")));
    assert!(!matches_release(&format!("{base}/Uninstall-Windows.exe"), "Uninstall-Windows.exe", &sum));
    let other = base.replace("kurucaberk","other");
    assert!(!matches_release(&format!("{other}/{asset}"), asset, &format!("{other}/SHA256SUMS.txt")));
    assert!(!stable_tag("v3.2.0-beta"));
    let hash = "ab".repeat(32);
    let entry = format!("{hash} *Aurora.exe");
    assert_eq!(extract_sha256_for_asset(&entry, "Aurora.exe"), hash);
    for bad in [hash.clone(), format!("{hash} Uninstall-Aurora.exe"), format!("{entry}\n{entry}")] {
        assert!(extract_sha256_for_asset(&bad, "Aurora.exe").is_empty());
    }
}

pub(crate) fn compute_sha256(path: &Path) -> Result<String, String> {
    let mut file = fs::File::open(path).map_err(|e| e.to_string())?;
    let mut hash = Sha256::new();
    std::io::copy(&mut file, &mut hash).map_err(|e| e.to_string())?;
    Ok(hex::encode(hash.finalize()))
}

const MAX_MANIFEST: usize = 65_536;
const MAX_PACKAGE: u64 = 100_000_000;

pub(crate) async fn manifest_hash(mut response: reqwest::Response, asset: &str) -> Result<String, String> {
    let invalid = "Geçersiz doğrulama dosyası.";
    if response.content_length().unwrap_or(0) > MAX_MANIFEST as u64 {
        return Err(invalid.into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| invalid)? {
        if chunk.len() > MAX_MANIFEST - bytes.len() { return Err(invalid.into()); }
        bytes.extend_from_slice(&chunk);
    }
    let text = std::str::from_utf8(&bytes).map_err(|_| invalid)?;
    let hash = extract_sha256_for_asset(text.trim_start_matches('\u{feff}'), asset);
    if hash.is_empty() { return Err("SHA-256 bilgisi bulunamadı.".into()); }
    Ok(hash)
}

// A failed or cancelled download drops the temporary file. Do not expose the
// final name until the complete stream matches the expected size and digest.
pub(crate) async fn stage_package(
    response: reqwest::Response, path: &Path, expected: &str, size: Option<u64>,
) -> Result<(), String> {
    stage_with_progress(response, path, expected, size, &|_, _| {}).await
}

async fn stage_with_progress(
    mut response: reqwest::Response, path: &Path, expected: &str, size: Option<u64>,
    progress: &(dyn Fn(u8, u64) + Sync),
) -> Result<(), String> {
    use tokio::io::{AsyncWriteExt, BufWriter};
    let invalid = "Dosya doğrulanamadı. İndirme iptal edildi.";
    let limit = size.unwrap_or(MAX_PACKAGE).min(MAX_PACKAGE);
    if limit == 0 || response.content_length().is_some_and(|len| len > limit) {
        return Err(invalid.into());
    }
    if path.try_exists().map_err(|e| e.to_string())? {
        if crate::cleanup::ordinary(path).is_some_and(|m| m.is_file() && m.len() <= limit
            && size.map_or(true, |s| m.len() == s))
            && compute_sha256(path).as_deref() == Ok(expected) { return Ok(()); }
        return Err("Geçici konumda başka bir dosya var. Dosya korundu.".into());
    }

    let dir = path.parent().ok_or("Güncelleme klasörü bulunamadı.")?;
    let (file, tmp) = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?.into_parts();
    let mut writer = BufWriter::with_capacity(64 * 1024, tokio::fs::File::from_std(file));
    let mut hash = Sha256::new();
    let mut count = 0u64;
    let mut reported = 0u64;
    let mut last_report = std::time::Instant::now();
    progress(0, 0);
    while let Some(chunk) = response.chunk().await.map_err(|err| {
        if err.is_timeout() { "İndirme durdu. Bağlantını kontrol edip tekrar dene." }
        else { "İndirme tamamlanamadı. Tekrar dene." }
    })? {
        if chunk.len() as u64 > limit - count { return Err(invalid.into()); }
        writer.write_all(&chunk).await.map_err(|e| e.to_string())?;
        hash.update(&chunk);
        count += chunk.len() as u64;
        if let Some(total) = size {
            // Limit IPC volume, but keep reporting slow transfers between percentages.
            // Only report 100 after digest verification and persistence.
            let percent = (count * 100 / total).min(99) as u8;
            if reported == 0 || count == total || last_report.elapsed().as_millis() >= 180 {
                progress(percent, count);
                last_report = std::time::Instant::now();
                reported = count;
            }
        }
    }
    if count == 0 || size.is_some_and(|s| count != s) || hex::encode(hash.finalize()) != expected {
        return Err(invalid.into());
    }
    writer.flush().await.map_err(|e| e.to_string())?;
    writer.get_ref().sync_all().await.map_err(|e| e.to_string())?;
    drop(writer);
    #[cfg(windows)]
    {
        let mut zone = tmp.as_os_str().to_os_string();
        zone.push(":Zone.Identifier");
        fs::write(std::path::PathBuf::from(zone), b"[ZoneTransfer]\r\nZoneId=3\r\n")
            .map_err(|e| e.to_string())?;
    }
    tmp.persist_noclobber(path).map_err(|e| e.error.to_string())?;
    progress(100, count);
    Ok(())
}

#[test]
fn streaming_checks_size_digest_and_preserves_unrecognized_files() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Aurora.update.new.exe");
    let body = vec![7u8; 150_000];
    let size = body.len() as u64;
    let hash = hex::encode(Sha256::digest(&body));
    let response = || reqwest::Response::from(tauri::http::Response::new(body.clone()));
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(async {
        assert!(manifest_hash(response(), "Aurora.exe").await.is_err());
        assert!(stage_package(response(), &path, "bad", None).await.is_err());
        for invalid in [0, size - 1, size + 1] {
            assert!(stage_package(response(), &path, &hash, Some(invalid)).await.is_err());
        }
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
        let events = std::sync::Mutex::new(Vec::new());
        let report = |n, bytes| events.lock().unwrap().push((n, bytes));
        assert!(stage_with_progress(response(), &path, "bad", Some(size), &report).await.is_err());
        assert!(!events.lock().unwrap().iter().any(|(n, _)| *n == 100));
        events.lock().unwrap().clear();
        stage_with_progress(response(), &path, &hash, Some(size), &report).await.unwrap();
        let values = events.into_inner().unwrap();
        assert_eq!(values.first(), Some(&(0, 0)));
        assert_eq!(values.last(), Some(&(100, size)));
        assert!(values.windows(2).all(|pair| pair[0].0 <= pair[1].0 && pair[0].1 <= pair[1].1));
        assert_eq!(compute_sha256(&path).unwrap(), hash);
        stage_package(response(), &path, &hash, Some(size)).await.unwrap();
        fs::write(&path, b"mine").unwrap();
        assert!(stage_package(response(), &path, &hash, None).await.is_err());
        assert_eq!(fs::read(&path).unwrap(), b"mine");
    });
}

// A hosted runner shares its anonymous GitHub API quota. Only the opt-in
// integrity test receives a read-only Actions token, never the installed app.
#[cfg(test)]
fn ci_release_endpoint(url: &str) -> bool {
    let prefix = format!("https://api.github.com/repos/{DEFAULT_GITHUB_REPO}/releases");
    url == format!("{prefix}?per_page=10")
        || url == format!("{prefix}/latest")
        || url.strip_prefix(&format!("{prefix}/tags/")).is_some_and(stable_tag)
}

#[cfg(test)]
pub(crate) fn ci_release_get(client: &reqwest::Client, url: &str) -> reqwest::RequestBuilder {
    let request = client.get(url);
    if ci_release_endpoint(url) {
        if let Ok(token) = std::env::var("AURORA_CI_RELEASE_TOKEN") {
            if !token.is_empty() { return request.bearer_auth(token); }
        }
    }
    request
}

#[test]
fn ci_auth_only_for_aurora_release_metadata() {
    let api = format!("https://api.github.com/repos/{DEFAULT_GITHUB_REPO}/releases");
    for suffix in ["?per_page=10", "/latest", "/tags/v3.5.9"] {
        assert!(ci_release_endpoint(&format!("{api}{suffix}")));
    }
    for url in [
        format!("{api}/download/v3.5.9/Aurora.exe"),
        format!("{api}/tags/v3.5.9/other"),
        format!("https://github.com/{DEFAULT_GITHUB_REPO}/releases/latest"),
        "https://api.github.com/repos/other/repo/releases/latest".to_string(),
    ] {
        assert!(!ci_release_endpoint(&url));
    }
}

pub async fn check_for_updates(repo_override: &str, configured_repo: &str) -> Value {
    let raw_repo = if !repo_override.trim().is_empty() {
        repo_override
    } else if !configured_repo.trim().is_empty() {
        configured_repo
    } else {
        DEFAULT_GITHUB_REPO
    };
    let repo = normalize_github_repo(raw_repo);
    if repo.is_empty() {
        return json!({
            "ok": false,
            "currentVersion": APP_VERSION,
            "error": "Geçersiz GitHub depo adı."
        });
    }

    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .user_agent(format!("Aurora-Desktop/{APP_VERSION}"))
        .build()
    {
        Ok(c) => c,
        Err(e) => return json!({ "ok": false, "currentVersion": APP_VERSION, "error": e.to_string() }),
    };

    #[cfg(windows)]
    let url = format!("https://api.github.com/repos/{repo}/releases?per_page=10");
    #[cfg(not(windows))]
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    #[cfg(test)]
    let request = ci_release_get(&client, &url);
    #[cfg(not(test))]
    let request = client.get(&url);
    let resp = match request.header("Accept", "application/vnd.github+json").send().await {
        Ok(r) => r,
        Err(e) => {
            return json!({
                "ok": false,
                "repo": repo,
                "currentVersion": APP_VERSION,
                "error": format!("GitHub'a bağlanılamadı: {e}")
            })
        }
    };

    if !resp.status().is_success() {
        return json!({
            "ok": false,
            "repo": repo,
            "currentVersion": APP_VERSION,
            "error": format!("GitHub API hatası: HTTP {}", resp.status().as_u16())
        });
    }

    let data: Value = match resp.json().await {
        Ok(v) => v,
        Err(e) => return json!({ "ok": false, "currentVersion": APP_VERSION, "error": e.to_string() }),
    };

    #[cfg(windows)]
    let Some(data) = newest_windows(&data) else {
        return json!({"ok":false, "error":"Doğrulanabilir Windows sürümü bulunamadı."});
    };
    let tag = data["tag_name"].as_str().unwrap_or("").trim().to_string();
    let latest_ver = tag.trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer_version(&latest_ver, APP_VERSION);
    let assets = data["assets"].as_array().cloned().unwrap_or_default();

    let chosen = assets
        .iter()
        .find(|a| {
            let nm = a["name"].as_str().unwrap_or("").to_lowercase();
            #[cfg(windows)]
            { nm == "aurora.exe" }
            #[cfg(target_os = "macos")]
            { nm == "aurora-universal.dmg" }
            #[cfg(not(any(windows, target_os = "macos")))]
            { nm.ends_with(".appimage") || nm.ends_with(".tar.gz") }
        });

    let download_url = chosen.and_then(|a| a["browser_download_url"].as_str()).unwrap_or("").to_string();
    let asset_name = chosen.and_then(|a| a["name"].as_str()).unwrap_or("").to_string();
    let asset_size = chosen.and_then(|a| a["size"].as_u64()).unwrap_or(0);

    let checksum_url = assets
        .iter()
        .find(|a| {
            let nm = a["name"].as_str().unwrap_or("").to_lowercase();
            nm == "sha256sums.txt"
        })
        .and_then(|a| a["browser_download_url"].as_str())
        .unwrap_or("")
        .to_string();

    json!({
        "ok": true,
        "repo": repo,
        "currentVersion": APP_VERSION,
        "latestVersion": latest_ver,
        "tagName": tag,
        "hasUpdate": has_update,
        "downloadUrl": download_url,
        "assetName": asset_name,
        "assetSize": asset_size,
        "checksumUrl": checksum_url,
        "htmlUrl": data["html_url"].as_str().unwrap_or(""),
        "notes": data["body"].as_str().unwrap_or("").trim(),
        "publishedAt": data["published_at"].as_str().unwrap_or("")
    })
}

pub async fn apply_update(download_url: &str, asset_name: &str, checksum_url: &str) -> Value {
    let tag = checksum_url.split('/').rev().nth(1).unwrap_or_default();
    if !is_newer_version(tag, APP_VERSION) {
        return json!({"ok":false, "error":"Yalnızca daha yeni bir sürüm yüklenebilir."});
    }
    if !matches_release(download_url, asset_name, checksum_url) {
        return json!({ "ok": false, "error": "Güvenilir olmayan güncelleme bağlantısı engellendi." });
    }

    #[cfg(not(target_os = "macos"))]
    let Ok(current_exe) = std::env::current_exe() else {
        return json!({ "ok": false, "error": "Mevcut uygulama yolu bulunamadı." });
    };
    #[cfg(not(target_os = "macos"))]
    let Some(exe_dir) = current_exe.parent() else {
        return json!({ "ok": false, "error": "Uygulama klasörü bulunamadı." });
    };

    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(180))
        .user_agent(format!("Aurora-Desktop/{APP_VERSION}"))
        .build()
    {
        Ok(c) => c,
        Err(e) => return json!({ "ok": false, "error": e.to_string() }),
    };

    let manifest = match client.get(checksum_url).send().await {
        Ok(r) if r.status().is_success() => r,
        _ => return json!({"ok":false, "error":"SHA-256 bilgisi doğrulanamadı. Güncelleme iptal edildi."}),
    };
    let expected_sha = match manifest_hash(manifest, asset_name).await {
        Ok(hash) => hash,
        Err(e) => return json!({"ok":false, "error":e}),
    };
    let resp = match client.get(download_url).send().await {
        Ok(r) if r.status().is_success() => r,
        Ok(r) => return json!({ "ok": false, "error": format!("İndirme hatası: HTTP {}", r.status().as_u16()) }),
        Err(e) => return json!({ "ok": false, "error": format!("İndirilemedi: {e}") }),
    };
    #[cfg(target_os = "macos")]
    let staged = {
        let Some(dir) = crate::cleanup::cache_dir() else {
            return json!({"ok":false, "error":"Güncelleme önbelleği açılamadı."});
        };
        dir.join("Aurora-universal.dmg")
    };
    #[cfg(not(target_os = "macos"))]
    let staged = exe_dir.join("Aurora.update.new.exe");

    if let Err(e) = stage_package(resp, &staged, &expected_sha, None).await {
        return json!({ "ok": false, "error": format!("Dosya yazılamadı: {e}") });
    }

    if !expected_sha.is_empty() {
        match compute_sha256(&staged) {
            Ok(actual) if actual == expected_sha => {}
            Ok(_) => {
                let _ = fs::remove_file(&staged);
                return json!({ "ok": false, "error": "SHA-256 doğrulaması başarısız! Güncelleme iptal edildi." });
            }
            Err(e) => {
                let _ = fs::remove_file(&staged);
                return json!({ "ok": false, "error": e });
            }
        }
    }

    #[cfg(windows)]
    {
        if let Err(reason) = crate::maintenance::windows_job(&current_exe, Some(&expected_sha)) {
            if compute_sha256(&staged).ok().as_ref() == Some(&expected_sha) {
                let _ = fs::remove_file(&staged);
            }
            return json!({"ok":false,"error":reason});
        }
        return json!({"ok":true,"restarting":true,"message":"İmza ve dosya doğrulandı. Aurora yeniden başlatılıyor."});
    }

    #[cfg(target_os = "macos")]
    {
        let Some(version) = checksum_url.split('/').rev().nth(1) else {
            return json!({"ok":false,"error":"Sürüm bulunamadı."});
        };
        if !std::process::Command::new("/usr/sbin/spctl")
            .args(["--assess","--type","open","--context","context:primary-signature"])
            .arg(&staged).status().is_ok_and(|s| s.success()) {
            let _ = fs::remove_file(&staged);
            return json!({"ok":false,"error":"macOS paket imzasını doğrulayamadı."});
        }
        let receipt = staged.with_file_name("pending.sha256");
        if let Err(e) = crate::paths::atomic_write_text(&receipt, &format!("{version} {expected_sha}")) {
            return json!({"ok":false,"error":e.to_string()});
        }
        if !std::process::Command::new("/usr/bin/open").arg(&staged).status().is_ok_and(|s| s.success()) {
            return json!({"ok":false,"error":"DMG açılamadı."});
        }
        return json!({
            "ok": true,
            "restarting": false,
            "message": format!("Doğrulanan .dmg açıldı ({}). Aurora’yı Uygulamalar klasörüne sürükleyin ve Değiştir’i seçin.", staged.to_string_lossy())
        });
    }

    #[cfg(not(any(windows, target_os = "macos")))]
    json!({
        "ok": true,
        "restarting": false,
        "message": format!("Yeni sürüm indirildi: {}", staged.to_string_lossy())
    })
}

#[test]
fn same_build_is_current() {
    assert!(!is_newer_version(&format!("v{APP_VERSION}"), APP_VERSION));
    assert!(is_newer_version("v3.1.3", "3.1.2"));
    assert!(crate::models::DesktopConfig::default().auto_update_check);
}

// Download only. A checksum is not a publisher signature; never run the installer here.
pub async fn download_release(url: &str, asset: &str, sums: &str, dir: &Path) -> Result<String,String> {
    fetch_release(url, asset, sums, dir, None, &|_, _| {}).await
}

pub(crate) async fn fetch_release(url: &str, asset: &str, sums: &str, dir: &Path,
                                  pinned: Option<(&str, u64)>, progress: &(dyn Fn(u8, u64) + Sync)) -> Result<String,String> {
    let tag = sums.split('/').rev().nth(1).unwrap_or_default();
    if !matches_release(url,asset,sums) || !is_newer_version(tag,APP_VERSION) {
        return Err("Bu sürüm indirilemez. Güncellemeleri tekrar denetle.".into());
    }
    // A slow, active transfer should outlive a stalled one.
    let client = reqwest::Client::builder().https_only(true)
        .connect_timeout(std::time::Duration::from_secs(20))
        .read_timeout(std::time::Duration::from_secs(90))
        .timeout(std::time::Duration::from_secs(600))
        .user_agent(format!("Aurora-Desktop/{APP_VERSION}")).build().map_err(|e|e.to_string())?;
    let fail = |_: reqwest::Error| "GitHub bağlantısı kurulamadı. Tekrar dene.".to_string();
    let manifest = client.get(sums).send().await.and_then(|r|r.error_for_status()).map_err(fail)?;
    let hash = manifest_hash(manifest, asset).await?;
    if pinned.is_some_and(|(digest, _)| digest != hash) {
        return Err("Paket ve yayın bilgileri eşleşmiyor.".into());
    }
    let valid_size = |size| (1..=MAX_PACKAGE).contains(&size)
        && pinned.map_or(true, |(_, expected)| size == expected);
    let name = if pinned.is_some() { if asset == "Aurora.exe" { format!("setup-{hash}.exe") } else { format!("update-{hash}.dmg") } } else if asset == "Aurora.exe" { format!("Aurora-{tag}-Setup.exe") } else { format!("Aurora-{tag}.dmg") };
    let dest = dir.join(&name);
    if let Some(meta) = crate::cleanup::ordinary(&dest) {
        if meta.is_file() && valid_size(meta.len()) && compute_sha256(&dest).as_deref()==Ok(hash.as_str()) {
            return Ok(name);
        }
        return Err("Aynı konumda farklı bir dosya var. Dosya korundu.".into());
    }
    let response = client.get(url).send().await.and_then(|r|r.error_for_status()).map_err(fail)?;
    stage_with_progress(response, &dest, &hash, pinned.map(|(_, size)| size), progress).await?;
    Ok(name)
}

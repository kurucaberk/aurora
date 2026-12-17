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

fn matches_release(download: &str, asset: &str, checksum: &str) -> bool {
    let Some(base) = checksum.strip_suffix("/SHA256SUMS.txt") else { return false };
    let Some(path) = base.strip_prefix("https://github.com/") else { return false };
    let parts: Vec<_> = path.split('/').collect();
    if parts.len() != 5 || parts[2] != "releases" || parts[3] != "download"
        || parts.iter().any(|s| s.is_empty() || matches!(*s, "." | "..")
            || !s.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_' | b'.'))) {
        return false;
    }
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
    let hash = "ab".repeat(32);
    let entry = format!("{hash} *Aurora.exe");
    assert_eq!(extract_sha256_for_asset(&entry, "Aurora.exe"), hash);
    for bad in [hash.clone(), format!("{hash} Uninstall-Aurora.exe"), format!("{entry}\n{entry}")] {
        assert!(extract_sha256_for_asset(&bad, "Aurora.exe").is_empty());
    }
}

fn compute_sha256(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let mut h = Sha256::new();
    h.update(&bytes);
    Ok(hex::encode(h.finalize()))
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

    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let resp = match client.get(&url).header("Accept", "application/vnd.github+json").send().await {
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

    let mut expected_sha = String::new();
    {
        if let Ok(r) = client.get(checksum_url).send().await {
            if r.status().is_success() {
                if let Ok(txt) = r.text().await {
                    expected_sha = extract_sha256_for_asset(&txt, asset_name);
                }
            }
        }
    }

    if expected_sha.len() != 64 || !expected_sha.bytes().all(|b| b.is_ascii_hexdigit()) {
        return json!({ "ok": false, "error": "SHA-256 bilgisi doğrulanamadı. Güncelleme iptal edildi." });
    }
    let resp = match client.get(download_url).send().await {
        Ok(r) if r.status().is_success() => r,
        Ok(r) => return json!({ "ok": false, "error": format!("İndirme hatası: HTTP {}", r.status().as_u16()) }),
        Err(e) => return json!({ "ok": false, "error": format!("İndirilemedi: {e}") }),
    };
    let bytes = match resp.bytes().await {
        Ok(b) => b,
        Err(e) => return json!({ "ok": false, "error": format!("İndirme tamamlanamadı: {e}") }),
    };

    if hex::encode(Sha256::digest(&bytes)) != expected_sha {
        return json!({ "ok": false, "error": "SHA-256 uyuşmuyor. Güncelleme iptal edildi." });
    }
    #[cfg(target_os = "macos")]
    let staged = {
        let Some(dir) = crate::cleanup::cache_dir() else {
            return json!({"ok":false, "error":"Güncelleme önbelleği açılamadı."});
        };
        dir.join("Aurora-universal.dmg")
    };
    #[cfg(not(target_os = "macos"))]
    let staged = exe_dir.join("Aurora.update.new.exe");

    if let Err(e) = crate::paths::atomic_write_bytes(&staged, &bytes) {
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
        let pid = std::process::id();
        let bat = exe_dir.join("_aurora_swap.bat");
        let cur_str = current_exe.to_string_lossy();
        let stg_str = staged.to_string_lossy();
        let script = format!(
            "@echo off\r\n\
             :wait\r\n\
             tasklist /FI \"PID eq {pid}\" 2>NUL | find /I \"{pid}\" >NUL\r\n\
             if not errorlevel 1 ( timeout /t 1 /nobreak >NUL & goto wait )\r\n\
             move /Y \"{stg_str}\" \"{cur_str}\" >NUL\r\n\
             start \"\" \"{cur_str}\"\r\n\
             del /F /Q \"%~f0\" >NUL 2>&1\r\n"
        );
        if fs::write(&bat, script).is_ok() {
            let _ = std::process::Command::new("cmd")
                .args(["/C", "start", "", "/MIN", &bat.to_string_lossy()])
                .spawn();
            return json!({
                "ok": true,
                "restarting": true,
                "message": "Güncelleme doğrulandı, Aurora yeniden başlatılıyor..."
            });
        }
    }

    #[cfg(target_os = "macos")]
    {
        let Some(version) = checksum_url.split('/').rev().nth(1) else {
            return json!({"ok":false,"error":"Sürüm bulunamadı."});
        };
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
            "message": format!("Doğrulanan .dmg açıldı ({}). Aurora'yı Uygulamalar klasörüne sürükleyin.", staged.to_string_lossy())
        });
    }

    #[cfg(not(target_os = "macos"))]
    json!({
        "ok": true,
        "restarting": false,
        "message": format!("Yeni sürüm indirildi: {}", staged.to_string_lossy())
    })
}

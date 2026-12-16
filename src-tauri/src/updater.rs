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

fn is_trusted_github_url(url_str: &str) -> bool {
    let Ok(u) = url::Url::parse(url_str) else {
        return false;
    };
    if u.scheme() != "https" {
        return false;
    }
    let host = u.host_str().unwrap_or("").to_lowercase();
    host == "github.com"
        || host.ends_with(".githubusercontent.com")
        || host == "api.github.com"
}

fn extract_sha256_for_asset(text: &str, asset_name: &str) -> String {
    let want = asset_name.to_lowercase();
    for line in text.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if let Some(first) = parts.first() {
            if first.len() == 64 && first.chars().all(|c| c.is_ascii_hexdigit()) {
                if want.is_empty()
                    || parts.len() == 1
                    || parts[1..].iter().any(|p| p.to_lowercase().contains(&want))
                {
                    return first.to_lowercase();
                }
            }
        }
    }
    String::new()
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
            { nm.ends_with(".exe") && nm.contains("aurora") && !nm.contains("setup") }
            #[cfg(target_os = "macos")]
            { nm.ends_with(".dmg") }
            #[cfg(not(any(windows, target_os = "macos")))]
            { nm.ends_with(".appimage") || nm.ends_with(".tar.gz") }
        })
        .or_else(|| assets.iter().find(|a| a["name"].as_str().unwrap_or("").to_lowercase().ends_with(".exe")));

    let download_url = chosen.and_then(|a| a["browser_download_url"].as_str()).unwrap_or("").to_string();
    let asset_name = chosen.and_then(|a| a["name"].as_str()).unwrap_or("").to_string();
    let asset_size = chosen.and_then(|a| a["size"].as_u64()).unwrap_or(0);

    let checksum_url = assets
        .iter()
        .find(|a| {
            let nm = a["name"].as_str().unwrap_or("").to_lowercase();
            nm.contains("sha256") || nm.ends_with(".sha256")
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
    if !is_trusted_github_url(download_url) {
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
    if !checksum_url.is_empty() && is_trusted_github_url(checksum_url) {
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

    #[cfg(target_os = "macos")]
    let staged = {
        let downloads = std::env::var("HOME")
            .map(|h| std::path::PathBuf::from(h).join("Downloads"))
            .unwrap_or_else(|_| std::env::temp_dir());
        let _ = fs::create_dir_all(&downloads);
        let safe_name = Path::new(asset_name)
            .file_name()
            .and_then(|s| s.to_str())
            .filter(|s| s.ends_with(".dmg"))
            .unwrap_or("Aurora-universal.dmg");
        downloads.join(safe_name)
    };
    #[cfg(not(target_os = "macos"))]
    let staged = exe_dir.join("Aurora.update.new.exe");

    if let Err(e) = fs::write(&staged, &bytes) {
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
        let _ = std::process::Command::new("open").arg(&staged).spawn();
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

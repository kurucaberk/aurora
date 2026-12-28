//! Exercise the native exit hook in a disposable copy of the test binary.
//! CI uses locally built fixtures only, never executes a downloaded program.
use super::*;
use std::{env, thread, time::Duration};

#[cfg(windows)]
fn fixture(root: &Path, package: &Path) -> PathBuf {
    let setup = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../dist/Aurora.exe");
    fs::copy(setup, package).unwrap();
    let dir = root.join("Programs/Aurora");
    assert!(Command::new(package).args(["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"])
        .arg(format!("/DIR={}", dir.display())).status().unwrap().success());
    fs::write(dir.join("vault.path"), root.join("AuroraKasa").to_str().unwrap()).unwrap();
    dir.join("Aurora.exe")
}

#[cfg(target_os = "macos")]
fn fixture(root: &Path, package: &Path) -> PathBuf {
    fs::create_dir_all(root.join("Library/Caches")).unwrap();
    let image = root.join("image");
    let applications = root.join("Applications");
    for folder in [&image, &applications] {
        let contents = folder.join("Aurora.app/Contents");
        fs::create_dir_all(contents.join("MacOS")).unwrap();
        fs::write(contents.join("Info.plist"), r#"<?xml version="1.0" encoding="UTF-8"?>
            <plist version="1.0"><dict>
            <key>CFBundleIdentifier</key><string>com.kurucaberk.aurora</string>
            <key>CFBundleExecutable</key><string>Aurora</string>
            <key>CFBundleShortVersionString</key><string>99.1.0</string>
            <key>CFBundlePackageType</key><string>APPL</string>
            </dict></plist>"#).unwrap();
    }
    let app = image.join("Aurora.app");
    let source = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/macos_update_fixture.m");
    assert!(Command::new("/usr/bin/clang").args(["-fobjc-arc", "-framework", "Cocoa"])
        .arg(source).arg("-o").arg(app.join("Contents/MacOS/Aurora")).status().unwrap().success());
    assert!(Command::new("/usr/bin/codesign").args(["--force","--sign","-","--timestamp=none"])
        .arg(&app).status().unwrap().success());
    assert!(Command::new("/usr/bin/hdiutil").args(["create","-quiet","-srcfolder"])
        .arg(image).args(["-format","UDZO","-fs","HFS+"]).arg(package).status().unwrap().success());
    applications.join("Aurora.app/Contents/MacOS/Aurora")
}

fn prepare_child(package_path: &Path) {
    let bytes = fs::read(package_path).unwrap();
    let digest = hex::encode(Sha256::digest(&bytes));
    let size = bytes.len() as u64;
    let asset = if cfg!(windows) { "Aurora.exe" } else { "Aurora-universal.dmg" };
    let tag = "v99.1.0";
    let base = format!("https://github.com/{DEFAULT_GITHUB_REPO}/releases/download/{tag}");
    let url = format!("{base}/{asset}");
    assert!(updater::matches_release(&url,asset,&format!("{base}/SHA256SUMS.txt")));
    assert!(updater::is_newer_version(tag, APP_VERSION));
    let bot = "github-actions[bot]";
    let release = serde_json::json!({
        "author":{"login":bot},"tag_name":tag,"draft":false,"prerelease":false,
        "assets":[{"name":asset,"uploader":{"login":bot},"state":"uploaded",
        "browser_download_url":url,"size":size,"digest":format!("sha256:{digest}")}]
    });
    let next = || package(&release,tag,&url,true,false).unwrap();
    let dir = cache(true).unwrap();
    let file = dir.join(if cfg!(windows) { format!("setup-{digest}.exe") }
                        else { format!("update-{digest}.dmg") });
    *PENDING.lock().unwrap() = Some(next());
    cancel_automatic();
    assert!(!set_relaunch(true));
    *PENDING.lock().unwrap() = Some(next());
    assert!(on_exit(false).is_none());
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(async {
        let r = reqwest::Response::from(tauri::http::Response::new(bytes));
        updater::stage_package(r, &file, &digest, Some(size)).await.unwrap();
    });
    *PENDING.lock().unwrap() = Some(next());
    assert!(set_relaunch(true));
    assert!(set_relaunch(false));
    #[cfg(target_os = "macos")]
    assert!(set_relaunch(true));
    assert!(on_exit(true).is_some(), "installer did not launch");
}

#[test]
#[ignore = "needs a disposable hosted runner and test-only installer"]
fn installed_auto_update() {
    assert_eq!(env::var("RUNNER_ENVIRONMENT").as_deref(),Ok("github-hosted"));
    #[cfg(target_os = "macos")]
    if env::var_os("AURORA_REMOVE_FIXTURE").is_some() {
        return crate::maintenance::remove_running_fixture();
    }
    let name = if cfg!(windows) { "test.exe" } else { "test.dmg" };
    if let Some(root) = env::var_os("AURORA_TEST_INSTALL") {
        let root = PathBuf::from(root);
        assert!(env::current_exe().unwrap().starts_with(&root));
        return prepare_child(&root.join(name));
    }
    let temp = tempfile::Builder::new().prefix("Aurora Test ").tempdir().unwrap();
    #[cfg(target_os = "macos")]
    let root = temp.path().canonicalize().unwrap();
    #[cfg(windows)]
    let root = temp.path().to_owned(); // Inno uses normal Win32 drive names.
    let exe = fixture(&root,&root.join(name));
    let vault = root.join("AuroraKasa");
    fs::create_dir_all(&vault).unwrap();
    fs::write(vault.join("plan.md"),"keep").unwrap();
    fs::copy(env::current_exe().unwrap(),&exe).unwrap();
    let mut cmd = Command::new(&exe);
    cmd.env("AURORA_TEST_INSTALL",&root)
        .env(if cfg!(windows) { "LOCALAPPDATA" } else { "HOME" }, &root);
    assert!(cmd.args(["--ignored","installed_auto_update","--nocapture"])
        .status().unwrap().success());
    #[cfg(target_os = "macos")]
    {
        let finished = || fs::read_to_string(root.join("window-shown")).as_deref().ok() == Some("shown")
            && !fs::read_dir(root.join("Applications")).unwrap().flatten()
                .any(|f| f.file_name().to_string_lossy().starts_with(".aurora-update."));
        for _ in 0..160 {
            if finished() { break; }
            thread::sleep(Duration::from_millis(250));
        }
        assert!(finished(), "LaunchServices did not open the new window and finish cleanup");
        assert_eq!(fs::read(&exe).unwrap(), fs::read(root.join("image/Aurora.app/Contents/MacOS/Aurora")).unwrap());
        eprintln!("AppKit foreground after update verified");
        assert!(Command::new("/usr/bin/open").args(["-n","-W"]).arg(root.join("Applications/Aurora.app"))
            .args(["--args","--test-cold"]).status().unwrap().success());
        assert_eq!(fs::read(root.join("cold-and-reopen")).unwrap(),b"active");
        eprintln!("AppKit foreground on cold start and reopen verified");
        check_rejected_launch(&root);
        // Exercise the same Trash API from inside the temporary installed bundle.
        // Never use the runner's home for login items or the developer's application.
        fs::write(root.join("fixture-only"),b"disposable").unwrap();
        fs::write(vault.join("backup.json"),b"keep-backup").unwrap();
        fs::copy(env::current_exe().unwrap(),&exe).unwrap();
        assert!(Command::new(&exe).env("HOME",&root).env("AURORA_REMOVE_FIXTURE",&root)
            .args(["--ignored","installed_auto_update","--nocapture"]).status().unwrap().success());
        assert!(!root.join("Applications/Aurora.app").exists());
        assert!(root.join("image/Aurora.app/Contents/MacOS/Aurora").is_file());
        assert_eq!(fs::read(vault.join("backup.json")).unwrap(),b"keep-backup");
        eprintln!("trash_fixture: app removed, own login item cleared, second copy, vault and backup preserved");
    }
    #[cfg(windows)]
    {
        for _ in 0..240 {
            if fs::read(&exe).ok().as_deref()==Some(b"next") { break; }
            thread::sleep(Duration::from_millis(250));
        }
        assert_eq!(fs::read_to_string(&exe).unwrap(),"next");
        assert_eq!(fs::read_to_string(exe.with_file_name("vault.path")).unwrap(),vault.to_str().unwrap());
        assert!(exe.with_file_name("unins000.exe").is_file());
    }
    assert_eq!(fs::read_to_string(vault.join("plan.md")).unwrap(),"keep");
}

#[cfg(target_os = "macos")]
fn check_rejected_launch(root: &Path) {
    let app = root.join("Applications/Aurora.app");
    fs::write(app.join("original-marker"), b"original").unwrap();
    let script = MACOS_APPLY_SH
        .replace("if ! /usr/bin/open -n", "echo open-attempted; if ! /usr/bin/false")
        .replace("then report_error; fi", "then echo launch-rejected; fi");
    let attempt = |script: &str, version: &str| Command::new("/bin/sh").args(["-c", script])
        .env("AURORA_APP", &app).env("AURORA_DMG",root.join("test.dmg"))
        .env("AURORA_PID","99999999").env("AURORA_VERSION",version)
        .env("AURORA_RELAUNCH","1").output().unwrap();
    let mismatch = attempt(&script, "99.1.1");
    assert!(!mismatch.status.success());
    assert!(!String::from_utf8_lossy(&mismatch.stdout).contains("open-attempted"));
    assert_eq!(fs::read(app.join("original-marker")).unwrap(), b"original");

    let output = attempt(&script, "99.1.0");
    assert!(!output.status.success());
    let log = String::from_utf8_lossy(&output.stdout);
    assert!(log.contains("open-attempted") && log.contains("launch-rejected"),
        "expected failed launch after staging, got {output:?}");
    assert_eq!(fs::read(app.join("original-marker")).unwrap(), b"original");

    // Simulate a live process awaiting approval at the first timeout, then a late ACK.
    let delayed = script.replace("/usr/bin/false", "/usr/bin/true")
        .replace("i=0\n  while [ ! -f", "i=239\n  while [ ! -f")
        .replace("/usr/bin/pgrep -x Aurora", "echo still-running; /usr/bin/true")
        .replace("sleep 0.25", "touch \"$SIGNAL/ready\"");
    let result = attempt(&delayed, "99.1.0");
    assert!(result.status.success(), "{result:?}");
    assert!(String::from_utf8_lossy(&result.stdout).contains("still-running"));
    assert!(!app.join("original-marker").exists());
}

// Opt-in network check. Never execute a remote release in the test runner.
#[test]
#[ignore = "contacts the public GitHub release API"]
fn published_update_integrity() {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(async {
        let info = updater::check_for_updates("",DEFAULT_GITHUB_REPO).await;
        assert_eq!(info["ok"],true,"{}",info["error"]);
        let tag = info["tagName"].as_str().unwrap();
        let name = info["assetName"].as_str().unwrap();
        let url = info["downloadUrl"].as_str().unwrap();
        let sums = info["checksumUrl"].as_str().unwrap();
        assert!(updater::matches_release(url,name,sums));
        assert_eq!(info["hasUpdate"],updater::is_newer_version(tag,APP_VERSION));
        let http = reqwest::Client::builder().https_only(true)
            .user_agent("Aurora-release-integrity-check").timeout(Duration::from_secs(90)).build().unwrap();
        let tag_url = format!("https://api.github.com/repos/{DEFAULT_GITHUB_REPO}/releases/tags/{tag}");
        let release: Value = updater::ci_release_get(&http, &tag_url)
            .send().await.unwrap().error_for_status().unwrap().json().await.unwrap();
        let next = package(&release,tag,url,true,false).unwrap();
        let manifest = http.get(sums).send().await.unwrap().error_for_status().unwrap();
        let digest = updater::manifest_hash(manifest,name).await.unwrap();
        assert_eq!(next.digest,digest);
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("test-only.bin");
        let response = http.get(url).send().await.unwrap().error_for_status().unwrap();
        updater::stage_package(response,&path,&digest,Some(next.size)).await.unwrap();
        assert_eq!(updater::compute_sha256(&path).unwrap(),digest);
        println!("Verified {tag} {name} ({} bytes), current {APP_VERSION}, hasUpdate={}",next.size,info["hasUpdate"]);
    });
}

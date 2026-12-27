// The UI can request removal of this installation only. It cannot pass a file path.
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

fn target(exe: &Path, mac: bool) -> Option<PathBuf> {
    if !exe.is_absolute() {
        return None;
    }
    if !mac {
        return exe
            .file_name()?
            .to_str()?
            .eq_ignore_ascii_case("Aurora.exe")
            .then(|| exe.to_owned());
    }
    if exe.starts_with("/Volumes")
        || exe
            .components()
            .any(|c| c.as_os_str() == "AppTranslocation")
        || !exe.ends_with("Aurora.app/Contents/MacOS/Aurora")
    {
        return None;
    }
    Some(exe.parent()?.parent()?.parent()?.to_owned())
}

#[cfg(windows)]
pub fn windows_job(exe: &Path, update_hash: Option<&str>) -> Result<(), String> {
    use std::{
        io::{BufRead, BufReader},
        os::windows::process::CommandExt,
        process::{Command, Stdio},
    };
    // No path interpolation, script files, execution policy changes or elevated privileges.
    let shell = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows yolu bulunamadı.")?)
        .join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let original = crate::updater::compute_sha256(exe)?;
    let mut child = Command::new(shell)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            include_str!("platform/maintenance.ps1"),
        ])
        .env("AURORA_RUNNING_EXE", exe)
        .env("AURORA_RUNNING_PID", std::process::id().to_string())
        .env("AURORA_RUNNING_HASH", original)
        .env(
            "AURORA_OPERATION",
            if update_hash.is_some() {
                "replace"
            } else {
                "uninstall"
            },
        )
        .env("AURORA_TARGET_HASH", update_hash.unwrap_or_default())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(0x08000000) // no empty console window for a GUI application
        .spawn()
        .map_err(|e| e.to_string())?;
    let mut line = String::new();
    let stream = child.stdout.take().ok_or("Windows işlemi başlatılamadı.")?;
    BufReader::new(stream)
        .read_line(&mut line)
        .map_err(|e| e.to_string())?;
    if line.trim() != "READY" {
        let _ = child.kill();
        let _ = child.wait();
        return Err("Dosya, izin veya yayıncı imzası doğrulanamadı. Aurora açık bırakıldı.".into());
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn remove_bundle(bundle: &Path, exe: &Path) -> Result<(), String> {
    // Recheck after the confirmation dialog, which may have been open for a while.
    if target(exe, true).as_deref() != Some(bundle)
        || !crate::cleanup::directory(bundle)
        || !crate::cleanup::directory(&bundle.join("Contents"))
        || !crate::cleanup::directory(&bundle.join("Contents/MacOS"))
        || !crate::cleanup::ordinary(exe).is_some_and(|m| m.is_file())
        || !crate::cleanup::ordinary(&bundle.join("Contents/Info.plist")).is_some_and(|m| m.is_file())
    {
        return Err("Uygulama konumu değişti. Aurora açık bırakıldı.".into());
    }
    use trash::macos::{DeleteMethod, TrashContextExtMacos};
    let id = std::process::Command::new("/usr/libexec/PlistBuddy")
        .args(["-c", "Print :CFBundleIdentifier"])
        .arg(bundle.join("Contents/Info.plist"))
        .output()
        .map_err(|e| e.to_string())?;
    if !id.status.success() || String::from_utf8_lossy(&id.stdout).trim() != "com.kurucaberk.aurora"
    {
        return Err("Aurora uygulama kimliği doğrulanamadı.".into());
    }
    let mut bin = trash::TrashContext::new();
    bin.set_delete_method(DeleteMethod::NsFileManager);
    bin.delete(bundle).map_err(|_| "Aurora Çöp Sepeti’ne taşınamadı. Uygulamayı taşıma iznini kontrol et. Aurora açık bırakıldı.".to_owned())?;
    crate::macos_update::uninstalling();
    crate::platform::clear_own_login_item(exe);
    Ok(())
}

fn removal_notice(paths: &crate::paths::AppPaths, app_path: &Path, installed_windows: bool) -> String {
    let action = if installed_windows {
        "Aurora kapanacak. Yüklü uygulamalar’da Aurora’yı seç. Kaldırıcı klasörün korunsun mu diye sorduğunda “Evet”i seç.".to_owned()
    } else {
        let destination = if cfg!(target_os = "macos") { "Çöp Sepeti’ne" } else { "Geri Dönüşüm Kutusu’na" };
        format!("Aurora kapanacak. Bu kopya {destination} taşınacak ve otomatik başlatma kaydı kaldırılacak.\n{}", app_path.display())
    };
    let storage = if cfg!(target_os = "macos") { "macOS Anahtar Zinciri" } else { "Windows Kimlik Bilgisi Yöneticisi" };
    let heading = if installed_windows { "Klasörü koruduğunda saklanacak veriler" } else { "Korunacak veriler" };
    format!("{action}\n\n{heading}\n{}\n\nEtkinlikler, notlar, çekmece ve karalamalar bu klasörde kalır. Ayarlar ve veritabanı gizli .aurora klasöründedir.\n\nYedeklerin\n{}\n\nKayıtlı API anahtarın varsa {storage} içinde “{}” adıyla saklanır.",
        paths.vault_dir.display(), paths.backup_dir.display(), crate::secrets::KEYRING_SERVICE)
}

#[tauri::command]
pub async fn desktop_uninstall(app: tauri::AppHandle, state: tauri::State<'_, crate::AppState>) -> Result<bool, String> {
    let paths = state.paths.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let path = target(&exe, cfg!(target_os="macos"))
            .ok_or(if cfg!(target_os="macos") {
                "Disk imajındaki kopya kaldırılamaz. Uygulamalar klasöründeki Aurora’yı aç."
            } else { "Yalnızca kurulu Aurora.exe kaldırılabilir." })?;
        let meta = fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
        if meta.is_symlink() || cfg!(debug_assertions) {
            return Err("Bağlantılar ve geliştirme kopyaları kaldırılamaz.".to_string());
        }
        let installed_windows = cfg!(windows) && exe.parent().is_some_and(|dir| dir.join("vault.path").is_file());
        let question = removal_notice(&paths, &path, installed_windows);
        let confirm = if installed_windows { "Yüklü uygulamaları aç" } else { "Kaldır" };
        if !app.dialog().message(question).title("Aurora kaldırılsın mı?")
            .buttons(MessageDialogButtons::OkCancelCustom(confirm.into(),"Vazgeç".into())).blocking_show() {
            return Ok(false);
        }
        #[cfg(windows)]
        if installed_windows {
            let root = std::env::var_os("SystemRoot").ok_or("Windows klasörü bulunamadı.")?;
            std::process::Command::new(PathBuf::from(root).join("explorer.exe"))
                .arg("ms-settings:appsfeatures").spawn().map_err(|e| e.to_string())?;
            crate::installed_update::uninstalling();
        } else {
            windows_job(&exe,None)?;
        }
        #[cfg(target_os="macos")]
        {
            remove_bundle(&path,&exe)?;
        }
        app.exit(0);
        Ok(true)
    }).await.map_err(|e| e.to_string())?
}

#[cfg(all(test, target_os = "macos"))]
pub(crate) fn remove_running_fixture() {
    assert_eq!(std::env::var("RUNNER_ENVIRONMENT").as_deref(), Ok("github-hosted"));
    let exe = std::env::current_exe().unwrap();
    let bundle = target(&exe, true).unwrap();
    let root = PathBuf::from(std::env::var_os("AURORA_REMOVE_FIXTURE").unwrap());
    assert!(root.starts_with(std::env::temp_dir().canonicalize().unwrap()));
    assert_eq!(bundle, root.join("Applications/Aurora.app"));
    assert_eq!(std::env::var_os("HOME").unwrap(), root.as_os_str());
    assert_eq!(fs::read(root.join("fixture-only")).unwrap(), b"disposable");
    let plist = bundle.join("Contents/Info.plist");
    let valid = fs::read(&plist).unwrap();
    fs::write(&plist, b"<plist version=\"1.0\"><dict><key>CFBundleIdentifier</key><string>example.other</string></dict></plist>").unwrap();
    assert!(remove_bundle(&bundle,&exe).is_err());
    assert!(exe.is_file());
    fs::write(plist, valid).unwrap();
    assert!(crate::platform::set_autostart_enabled(true));
    assert!(crate::platform::get_autostart_enabled());
    crate::platform::clear_own_login_item(&root.join("image/Aurora.app/Contents/MacOS/Aurora"));
    assert!(crate::platform::get_autostart_enabled(), "another copy cleared our login item");
    remove_bundle(&bundle,&exe).unwrap();
    assert!(!bundle.exists());
    assert!(!crate::platform::get_autostart_enabled());
}

#[test]
fn removal_notice_uses_active_vault_and_keeps_secrets_private() {
    let tmp = tempfile::tempdir().unwrap();
    let paths = crate::paths::AppPaths::test_paths(&tmp.path().join("Özel Konum"));
    let exe = tmp.path().join("Aurora.app");
    for windows_setup in [false,true] {
        let message = removal_notice(&paths,&exe,windows_setup);
        for path in [&paths.vault_dir, &paths.backup_dir] {
            assert!(message.contains(path.to_str().unwrap()));
        }
        assert!(message.contains(".aurora") && message.contains(crate::secrets::KEYRING_SERVICE));
        assert!(!message.contains("secrets.json"));
        assert_eq!(message.contains("“Evet”"),windows_setup);
        if cfg!(target_os = "macos") && !windows_setup {
            assert!(message.contains("Çöp Sepeti") && message.contains("Anahtar Zinciri"));
            assert!(!message.contains("Windows"));
        }
    }
}

#[test]
fn only_installed_targets_are_eligible() {
    let root = tempfile::tempdir().unwrap();
    let app = root.path().join("Aurora.app");
    assert_eq!(
        target(&app.join("Contents/MacOS/Aurora"), true),
        Some(app.clone())
    );
    assert_eq!(
        target(&root.path().join("Aurora.exe"), false),
        Some(root.path().join("Aurora.exe"))
    );
    assert!(target(&root.path().join("Something.exe"), false).is_none());
    assert!(target(&root.path().join("AuroraKasa/Contents/MacOS/Aurora"), true).is_none());
    assert!(target(
        &root
            .path()
            .join("AppTranslocation/Aurora.app/Contents/MacOS/Aurora"),
        true
    )
    .is_none());
    assert!(target(Path::new("Aurora.exe"), false).is_none());
    assert!(target(Path::new("/Volumes/Aurora/Aurora.app/Contents/MacOS/Aurora"), true).is_none());
}

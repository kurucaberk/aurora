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
    bin.delete(bundle).map_err(|e| e.to_string())?;
    crate::platform::clear_own_login_item(exe);
    Ok(())
}

#[tauri::command]
pub async fn desktop_uninstall(app: tauri::AppHandle) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let path = target(&exe, cfg!(target_os="macos"))
            .ok_or("Yalnızca kurulu Aurora.app veya Aurora.exe kaldırılabilir. Disk imajını kapatıp kurulu kopyayı açın.")?;
        let meta = fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
        if meta.is_symlink() || cfg!(debug_assertions) {
            return Err("Bağlantılar ve geliştirme kopyaları kaldırılamaz.".to_string());
        }
        #[cfg(windows)]
        if let Some(dir) = exe.parent() {
            if dir.join("vault.path").is_file() {
                let root = std::env::var_os("SystemRoot").ok_or("Windows klasörü bulunamadı.")?;
                std::process::Command::new(PathBuf::from(root).join("explorer.exe"))
                    .arg("ms-settings:appsfeatures").spawn().map_err(|e| e.to_string())?;
                crate::installed_update::uninstalling();
                app.exit(0);
                return Ok(true);
            }
        }
        let question = format!("{}\n\nAurora kapanacak ve bu kopya çöp kutusuna taşınacak. Bu kopyanın otomatik başlatma kaydı kaldırılacak. Planlar, notlar, yedekler ve kayıtlı API anahtarları korunacak.", path.display());
        if !app.dialog().message(question).title("Aurora kaldırılsın mı?")
            .buttons(MessageDialogButtons::OkCancelCustom("Kaldır".into(),"Vazgeç".into())).blocking_show() {
            return Ok(false);
        }
        #[cfg(windows)]
        windows_job(&exe,None)?;
        #[cfg(target_os="macos")]
        {
            crate::macos_update::uninstalling();
            remove_bundle(&path,&exe)?;
        }
        app.exit(0);
        Ok(true)
    }).await.map_err(|e| e.to_string())?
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
}

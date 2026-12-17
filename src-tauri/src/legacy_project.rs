// v2 Windows source distributions often left an entire Python project above dist/.
// Unlike update staging files, local development files always require an explicit choice.
use crate::cleanup::{directory, ordinary};
use sha2::{Digest, Sha256};
use std::{fs, path::{Path, PathBuf}};

fn same_source(file: &Path, kind: &str, hashes: &[&str]) -> bool {
    if !ordinary(file).is_some_and(|m| m.is_file() && m.len() < 2_000_000) { return false; }
    let Ok(bytes) = fs::read(file) else { return false };
    let digest = if kind == "txt" {
        let Ok(text) = std::str::from_utf8(&bytes) else { return false };
        Sha256::digest(text.replace("\r\n","\n").as_bytes())
    } else {
        Sha256::digest(&bytes)
    };
    hashes.contains(&hex::encode(digest).as_str())
}

fn virtual_env(dir: &Path) -> bool {
    if !directory(dir) || !directory(&dir.join("Scripts")) || !directory(&dir.join("Lib")) {
        return false;
    }
    let cfg = dir.join("pyvenv.cfg");
    if !ordinary(&cfg).is_some_and(|m| m.is_file() && m.len() < 8192)
        || !fs::read_to_string(cfg).is_ok_and(|s| s.lines().any(|l| l.starts_with("home = "))) {
        return false;
    }
    for name in ["python.exe","pyinstaller.exe"] {
        if !ordinary(&dir.join("Scripts").join(name)).is_some_and(|m| m.is_file()) { return false; }
    }
    let Ok(entries) = fs::read_dir(dir) else { return false };
    for entry in entries {
        let Ok(entry) = entry else { return false };
        if !matches!(entry.file_name().to_str(),Some("Scripts"|"Include"|"Lib"|"share"|"pyvenv.cfg"|".gitignore"))
            || ordinary(&entry.path()).is_none() { return false; }
    }
    true
}

fn candidates(root: &Path, manifest: &str) -> Vec<PathBuf> {
    if !directory(root) || !root.join(".git").try_exists().is_ok_and(|b| !b)
        || !root.join("desktop_app.py").is_file() || !root.join("server.py").is_file() {
        return vec![];
    }
    let mut known = std::collections::BTreeMap::new();
    for line in manifest.lines() {
        let cols: Vec<_> = line.split_whitespace().collect();
        if let [name, kind, sha] = cols.as_slice() {
            known.entry((*name,*kind)).or_insert_with(Vec::new).push(*sha);
        }
    }
    let mut result = Vec::new();
    for ((name,kind), hashes) in known {
        let path = root.join(name);
        if same_source(&path,kind,&hashes) { result.push(path); }
    }
    if !["desktop_app.py","server.py","build_exe.bat"].iter().all(|name| result.contains(&root.join(name))) {
        return vec![];
    }
    let cache = root.join("__pycache__");
    if directory(&cache) {
        if let Ok(entries) = fs::read_dir(&cache) {
            for entry in entries.flatten() {
                let name = entry.file_name();
                let Some(name) = name.to_str() else { continue };
                if ["server.cpython-","desktop_app.cpython-"].iter().any(|prefix|
                    name.strip_prefix(*prefix).and_then(|s| s.strip_suffix(".pyc"))
                        .is_some_and(|v| v.len() >= 2 && v.bytes().all(|c| c.is_ascii_digit())))
                    && ordinary(&entry.path()).is_some_and(|m| m.is_file()) {
                    result.push(entry.path());
                }
            }
        }
    }
    let env = root.join(".venv_build");
    if virtual_env(&env) { result.push(env); }
    result
}

#[cfg(windows)]
pub fn offer(app: tauri::AppHandle, app_dir: &Path) {
    use tauri::Manager;
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
    let state = app.state::<crate::AppState>();
    if state.config.lock().unwrap().v2_cleanup_reviewed { return; }
    let root = if app_dir.ends_with("dist") {
        let Some(parent) = app_dir.parent() else { return };
        parent
    } else { app_dir };
    const MANIFEST: &str = include_str!("v2-files.txt");
    let files = candidates(root, MANIFEST);
    if files.is_empty() { return; }
    let names = files.iter().map(|p| p.strip_prefix(root).unwrap_or(p).display().to_string())
        .collect::<Vec<_>>().join(", ");
    let prompt = format!("Eski Aurora 2 derleme dosyaları bulundu.\n{}\n\n{}\n\nListelenenler Geri Dönüşüm Kutusu’na taşınsın mı? Listede .venv_build varsa içindeki tüm Python paketleri de taşınır. dist ve AuroraKasa korunur. Bu klasörde hâlâ geliştirme yapıyorsanız dosyaları saklayın.",root.display(),names);
    let yes = app.dialog().message(prompt).title("Aurora 2 dosyalarını gözden geçir")
        .buttons(MessageDialogButtons::OkCancelCustom("Çöp kutusuna taşı".into(),"Sakla".into()))
        .blocking_show();
    if yes {
        // Check the exact list again after the dialog closes. No recursive delete fallback.
        if candidates(root, MANIFEST) != files || trash::delete_all(&files).is_err() {
            app.dialog().message("Temizlik tamamlanamadı. Değişen veya kullanımda olan dosyaları kontrol edin.").show(|_| {});
            return;
        }
        let cache = root.join("__pycache__");
        if directory(&cache) { let _ = fs::remove_dir(cache); }
    }
    let mut config = state.config.lock().unwrap();
    config.v2_cleanup_reviewed = true;
    state.paths.save_desktop_config(&config);
}

#[test]
fn review_protects_project_changes_and_user_data() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    let names = ["desktop_app.py","server.py","build_exe.bat","app.js"];
    let hash = hex::encode(Sha256::digest(b"example\n"));
    let mut manifest = String::new();
    for name in names {
        manifest.push_str(&format!("{name} txt {hash}\n"));
        fs::write(root.join(name), b"example\r\n").unwrap();
    }
    fs::write(root.join("app.js"), b"custom").unwrap();
    for d in ["AuroraKasa","dist","__pycache__",".venv_build"] { fs::create_dir(root.join(d)).unwrap(); }
    fs::write(root.join("dist/Aurora.exe"),b"live").unwrap();
    fs::write(root.join("__pycache__/other.pyc"),b"other").unwrap();
    fs::write(root.join("__pycache__/server.cpython-311.pyc"),b"cache").unwrap();
    let list = candidates(root,&manifest);
    assert_eq!(list.len(),4);
    assert!(list.contains(&root.join("__pycache__/server.cpython-311.pyc")));
    assert!(!list.contains(&root.join("app.js")));
    assert!(!list.contains(&root.join("dist")));
    assert!(!list.contains(&root.join("AuroraKasa")));
    assert!(!list.contains(&root.join(".venv_build")));
    fs::create_dir(root.join(".git")).unwrap();
    assert!(candidates(root,&manifest).is_empty());
}

// Never recurse or accept a deletion path from the network, UI or an update receipt.
use crate::{models::APP_VERSION, paths::AppPaths, updater::is_newer_version};
use sha2::{Digest, Sha256};
use std::{fs, io, path::Path};

const LEGACY: &str = include_str!("legacy-updates.txt");

pub(crate) fn ordinary(path: &Path) -> Option<fs::Metadata> {
    let meta = path.symlink_metadata().ok()?;
    if meta.is_symlink() { return None; }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 { return None; } // reparse point
    }
    Some(meta)
}

pub(crate) fn directory(path: &Path) -> bool {
    ordinary(path).is_some_and(|m| m.is_dir())
}

pub(crate) fn verified_remove(path: &Path, expected: &str) -> bool {
    let Some(before) = ordinary(path).filter(|m| m.is_file()) else { return false };
    if expected.len() != 64 || before.len() > 512 * 1024 * 1024 { return false; }
    let Ok(mut file) = fs::File::open(path) else { return false };
    let mut hash = Sha256::new();
    if io::copy(&mut file, &mut hash).is_err() || hex::encode(hash.finalize()) != expected {
        return false;
    }
    drop(file);
    let Some(after) = ordinary(path) else { return false };
    after.is_file() && after.len() == before.len() && after.modified().ok() == before.modified().ok()
        && fs::remove_file(path).is_ok()
}

fn old_package(path: &Path, package: &str, manifest: &str) -> bool {
    let Some(meta) = ordinary(path).filter(|m| m.is_file()) else { return false };
    manifest.lines().any(|line| {
        let cols: Vec<_> = line.split_whitespace().collect();
        cols.len() == 4 && cols[1] == package && cols[2].parse::<u64>().ok() == Some(meta.len())
            && is_newer_version(APP_VERSION, cols[0]) && verified_remove(path, cols[3])
    })
}

fn legacy_folder(dir: &Path, manifest: &str) {
    if !directory(dir) { return; }
    for name in ["Aurora_prev.exe.bak", "Aurora_new.exe", "Aurora.exe"] {
        old_package(&dir.join(name), "Aurora.exe", manifest);
    }
    let script = dir.join("apply_update.ps1");
    if ordinary(&script).is_some_and(|m| m.is_file() && m.len() < 8192) {
        if let Ok(src) = fs::read_to_string(&script) {
            let flat = src.replace("\r\n","\n");
            if flat.starts_with("$ErrorActionPreference = 'SilentlyContinue'\n$pidToWait = ")
                && flat.contains("Aurora_new.exe'\n$dst = ")
                && flat.contains("Aurora_prev.exe.bak'\n$updDir = ")
                && flat.ends_with("Remove-Item -LiteralPath $updDir -Recurse -Force\n") {
                let _ = verified_remove(&script, &hex::encode(Sha256::digest(src.as_bytes())));
            }
        }
    }
    let _ = fs::remove_dir(dir); // only succeeds when empty
}

fn known_downloads(dir: &Path, package: &str, current: &Path, manifest: &str) {
    if !directory(dir) { return; }
    let Some((stem, ext)) = package.rsplit_once('.') else { return };
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else { continue };
        let numbered = name.strip_prefix(stem).and_then(|s| s.strip_prefix(" ("))
            .and_then(|s| s.strip_suffix(ext)).and_then(|s| s.strip_suffix(")."))
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
        // Safari and Finder append a space and a number, without parentheses.
        let finder_copy = ext == "dmg" && name.strip_prefix(stem).and_then(|s| s.strip_prefix(' '))
            .and_then(|s| s.strip_suffix(".dmg")).is_some_and(|n| n.parse::<u32>().is_ok_and(|x| x > 0));
        if (name == package || numbered || finder_copy) && path != current && ordinary(&path).is_some() {
            old_package(&path, package, manifest);
        }
    }
}

#[cfg(target_os = "macos")]
pub fn cache_dir() -> Option<std::path::PathBuf> {
    let home = std::env::var_os("HOME")?;
    let root = std::path::PathBuf::from(home).join("Library/Caches");
    if !directory(&root) { return None; }
    let dir = root.join("com.kurucaberk.aurora.updates");
    if !dir.exists() { fs::create_dir(&dir).ok()?; }
    directory(&dir).then_some(dir)
}

#[cfg(any(target_os = "macos",test))]
fn clear_installed_image(dir: &Path, installed: &str) {
    let receipt = dir.join("pending.sha256");
    if !ordinary(&receipt).is_some_and(|m| m.is_file() && m.len() < 160) { return; }
    let Ok(text) = fs::read_to_string(&receipt) else { return };
    let Some((version, hash)) = text.split_once(' ') else { return };
    if !version.starts_with('v') || version[1..].split('.').count() != 3
        || !version[1..].split('.').all(|n| n.parse::<u32>().is_ok())
        || is_newer_version(version, installed) { return; }
    let dmg = dir.join("Aurora-universal.dmg");
    if !dmg.try_exists().unwrap_or(true) || verified_remove(&dmg, hash) {
        let _ = fs::remove_file(receipt);
    }
}

pub fn after_ready(paths: AppPaths, _app: tauri::AppHandle) {
    static START: std::sync::Once = std::sync::Once::new();
    START.call_once(move || {
        std::thread::spawn(move || {
            let Ok(exe) = std::env::current_exe() else { return };
            if directory(&paths.vault_dir) && directory(&paths.meta_dir) {
                legacy_folder(&paths.meta_dir.join("_update"), LEGACY);
            }
            #[cfg(windows)]
            if let Some(dir) = exe.parent().filter(|d| directory(d)) {
                known_downloads(dir, "Aurora.exe", &exe, LEGACY);
                crate::legacy_project::offer(_app, dir);
                old_package(&dir.join("Aurora.update.new.exe"), "Aurora.exe", LEGACY);
                let swap = dir.join("_aurora_swap.bat");
                if ordinary(&swap).is_some_and(|m| m.is_file() && m.len() < 8192) {
                    if let Ok(src) = fs::read_to_string(&swap) {
                        if src.starts_with("@echo off\r\n:wait\r\ntasklist /FI \"PID eq ")
                            && src.contains("Aurora.update.new.exe\" \"")
                            && src.ends_with("del /F /Q \"%~f0\" >NUL 2>&1\r\n") {
                            let _ = verified_remove(&swap, &hex::encode(Sha256::digest(src.as_bytes())));
                        }
                    }
                }
            }
            #[cfg(target_os = "macos")]
            if !exe.starts_with("/Volumes") && !exe.components().any(|c| c.as_os_str() == "AppTranslocation") {
                // Never eject a mounted image. Retry after it has been detached.
                let Ok(info) = std::process::Command::new("/usr/bin/hdiutil").arg("info").output() else { return };
                if !info.status.success() || String::from_utf8_lossy(&info.stdout).contains("Aurora-universal") { return; }
                if let Some(dir) = cache_dir() { clear_installed_image(&dir, APP_VERSION); }
                if let Some(home) = std::env::var_os("HOME") {
                    known_downloads(&Path::new(&home).join("Downloads"), "Aurora-universal.dmg", &exe, LEGACY);
                }
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_known_old_binaries_are_removed() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let manifest = format!("v2.7.5 Aurora.exe 3 {}", hex::encode(Sha256::digest(b"old")));
        for n in ["Aurora.exe","Aurora (2).exe","Aurora (3).exe","personal.exe","planner.db","Aurora_prev.exe.bak"] {
            fs::write(dir.join(n), if n == "Aurora (3).exe" { "new" } else { "old" }).unwrap();
        }
        known_downloads(dir, "Aurora.exe", &dir.join("Aurora.exe"), &manifest);
        assert!(dir.join("Aurora.exe").exists());
        assert!(!dir.join("Aurora (2).exe").exists());
        assert!(dir.join("Aurora (3).exe").exists());
        let legacy = dir.join("_update");
        fs::create_dir(&legacy).unwrap();
        for n in ["Aurora_prev.exe.bak", "planner.db", "apply_update.ps1"] { fs::write(legacy.join(n), "old").unwrap(); }
        legacy_folder(&legacy, &manifest);
        assert!(!legacy.join("Aurora_prev.exe.bak").exists());
        assert!(legacy.join("planner.db").exists() && legacy.join("apply_update.ps1").exists());
        assert!(dir.join("personal.exe").exists() && dir.join("planner.db").exists());
        #[cfg(unix)]
        {
            let link = dir.join("Aurora (4).exe");
            std::os::unix::fs::symlink(dir.join("personal.exe"), &link).unwrap();
            assert!(!old_package(&link, "Aurora.exe", &manifest));
            assert!(link.is_symlink());
        }
    }

    #[test]
    fn recognize_safari_copies_but_preserve_unrelated_files() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let manifest = format!("v3.0.2 Aurora-universal.dmg 3 {}", hex::encode(Sha256::digest(b"old")));
        for name in ["Aurora-universal 2.dmg","Aurora-universal (1).dmg","Aurora-universal saved.dmg"] {
            fs::write(dir.join(name), "old").unwrap();
        }
        known_downloads(dir, "Aurora-universal.dmg", &dir.join("current"), &manifest);
        assert!(!dir.join("Aurora-universal 2.dmg").exists());
        assert!(!dir.join("Aurora-universal (1).dmg").exists());
        assert!(dir.join("Aurora-universal saved.dmg").exists());
    }

    #[test]
    fn keep_pending_or_modified_dmg() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let dmg = dir.join("Aurora-universal.dmg");
        let receipt = dir.join("pending.sha256");
        fs::write(&receipt,format!("v3.0.3 {}",hex::encode(Sha256::digest(b"package")))).unwrap();
        fs::write(&dmg,"package").unwrap();
        clear_installed_image(dir, "3.0.2");
        assert!(dmg.exists());
        fs::write(&dmg,"changed").unwrap();
        clear_installed_image(dir, "3.0.3");
        assert!(dmg.exists());
        fs::write(&dmg,"package").unwrap();
        clear_installed_image(dir, "3.0.3");
        assert!(!dmg.exists() && !receipt.exists());
    }
}

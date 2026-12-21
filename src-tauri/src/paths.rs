use crate::models::DesktopConfig;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct AppPaths {
    pub data_dir: PathBuf,
    pub vault_dir: PathBuf,
    pub events_dir: PathBuf,
    pub notes_dir: PathBuf,
    pub drawer_dir: PathBuf,
    pub images_dir: PathBuf,
    pub meta_dir: PathBuf,
    pub backup_dir: PathBuf,
    pub db_path: PathBuf,
    pub secrets_file: PathBuf,
    pub drawer_index_file: PathBuf,
    pub desktop_config_file: PathBuf,
    pub scratchpad_file: PathBuf,
}

impl AppPaths {
    pub fn resolve() -> Self {
        let data_dir = resolve_data_dir();
        let vault_dir = data_dir.join("AuroraKasa");
        // Keep legacy migration scoped to the program folder, never scan the user's parent directory.
        #[cfg(windows)]
        let vault_dir = fs::read_to_string(data_dir.join("vault.path")).ok()
            .map(|value| PathBuf::from(value.trim_start_matches('\u{feff}').trim()))
            .filter(|p| p.is_absolute() && p.file_name().is_some_and(|n| n.eq_ignore_ascii_case("AuroraKasa")))
            .unwrap_or_else(|| {
                if vault_dir.exists() {
                    return vault_dir;
                }
                if let Ok(profile) = std::env::var("USERPROFILE") {
                    let docs = PathBuf::from(profile).join("Documents");
                    if docs.exists() {
                        return docs.join("AuroraKasa");
                    }
                }
                vault_dir
            });
        Self::from_dirs(data_dir, vault_dir)
    }

    #[cfg(test)]
    pub(crate) fn test_paths(dir: &Path) -> Self {
        Self::from_dirs(dir.to_path_buf(), dir.join("AuroraKasa"))
    }

    fn from_dirs(data_dir: PathBuf, vault_dir: PathBuf) -> Self {
        let events_dir = vault_dir.join("Etkinlikler");
        let notes_dir = vault_dir.join("Notlar");
        let drawer_dir = vault_dir.join("Cekmece");
        let images_dir = drawer_dir.join("Gorseller");
        let meta_dir = vault_dir.join(".aurora");
        let backup_dir = vault_dir.join("Yedekler");

        Self {
            db_path: meta_dir.join("planner.db"),
            secrets_file: meta_dir.join("secrets.json"),
            drawer_index_file: meta_dir.join("drawer.json"),
            desktop_config_file: meta_dir.join("desktop_config.json"),
            scratchpad_file: vault_dir.join("Karalama.md"),
            data_dir,
            vault_dir,
            events_dir,
            notes_dir,
            drawer_dir,
            images_dir,
            meta_dir,
            backup_dir,
        }
    }

    pub fn ensure_structure(&self) -> std::io::Result<()> {
        for dir in [
            &self.vault_dir,
            &self.events_dir,
            &self.notes_dir,
            &self.drawer_dir,
            &self.images_dir,
            &self.meta_dir,
            &self.backup_dir,
        ] {
            fs::create_dir_all(dir)?;
        }

        self.migrate_legacy_files();

        let readme = self.vault_dir.join("BeniOku.md");
        if !readme.exists() {
            let content = concat!(
                "# Aurora Kasa (Yerel Veri Klasörü)\n\n",
                "Bu klasör **Obsidian** veya herhangi bir metin/Markdown düzenleyiciyle doğrudan açılabilir.\n\n",
                "- **Etkinlikler/**: Takvimdeki tarihli etkinliklerin (`.md`)\n",
                "- **Notlar/**: Tüm notların (`.md`)\n",
                "- **Cekmece/**: Link, Görsel ve Metin arşivlerin (`Linkler.md`, `Metinler.md`, `Gorseller.md`, `Gorseller/`)\n",
                "- **Karalama.md**: Hızlı karalama defterin\n",
                "- **Yedekler/**: Otomatik günlük veritabanı yedekleri\n"
            );
            let _ = fs::write(readme, content);
        }
        Ok(())
    }

    fn migrate_legacy_files(&self) {
        let legacy_db = self.data_dir.join("planner.db");
        if !self.db_path.exists() && legacy_db.exists() {
            for suffix in ["", "-wal", "-shm"] {
                let src = self.data_dir.join(format!("planner.db{suffix}"));
                let dst = self.meta_dir.join(format!("planner.db{suffix}"));
                if src.exists() && !dst.exists() {
                    let _ = fs::rename(&src, &dst).or_else(|_| fs::copy(&src, &dst).map(|_| ()));
                }
            }
        }
        let legacy_cfg = self.data_dir.join("desktop_config.json");
        if !self.desktop_config_file.exists() && legacy_cfg.exists() {
            let _ = fs::copy(&legacy_cfg, &self.desktop_config_file);
        }
        let legacy_scratch = self.data_dir.join("scratchpad.txt");
        if !self.scratchpad_file.exists() && legacy_scratch.exists() {
            let _ = fs::copy(&legacy_scratch, &self.scratchpad_file);
        }
    }

    pub fn load_desktop_config(&self) -> DesktopConfig {
        if let Ok(raw) = fs::read_to_string(&self.desktop_config_file) {
            if let Ok(cfg) = serde_json::from_str::<DesktopConfig>(&raw) {
                return cfg;
            }
        }
        DesktopConfig::default()
    }

    pub fn save_desktop_config(&self, cfg: &DesktopConfig) {
        if let Ok(json) = serde_json::to_string_pretty(cfg) {
            let _ = atomic_write_text(&self.desktop_config_file, &json);
        }
    }
}

fn resolve_data_dir() -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join("Documents");
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            if parent.ends_with("target\\debug") || parent.ends_with("target/debug") {
                if let Some(root) = parent.parent().and_then(|p| p.parent()).and_then(|p| p.parent()) {
                    return root.to_path_buf();
                }
            }
            return parent.to_path_buf();
        }
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

pub fn atomic_write_text(path: &Path, text: &str) -> std::io::Result<()> {
    atomic_write_bytes(path, text.as_bytes())
}

pub fn atomic_write_bytes(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let parent = path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    fs::create_dir_all(parent)?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path).map_err(|e| e.error)?;
    Ok(())
}

#[test]
fn replace_file_and_keep_destination_on_failure() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Notlar").join("gün.md");
    atomic_write_text(&path, "ilk").unwrap();
    atomic_write_text(&path, "son").unwrap();
    assert!(atomic_write_text(path.parent().unwrap(), "hata").is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "son");
    assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
}

#[test]
fn inaccessible_vault_does_not_replace_data_or_create_an_alternate_database() {
    let root = tempfile::tempdir().unwrap();
    let paths = AppPaths::test_paths(root.path());
    fs::write(&paths.vault_dir, "keep").unwrap();
    fs::write(paths.data_dir.join("planner.db"), "legacy").unwrap();
    assert!(paths.ensure_structure().is_err());
    assert_eq!(fs::read_to_string(&paths.vault_dir).unwrap(), "keep");
    assert_eq!(fs::read_to_string(paths.data_dir.join("planner.db")).unwrap(), "legacy");
    assert!(!paths.db_path.exists());
}

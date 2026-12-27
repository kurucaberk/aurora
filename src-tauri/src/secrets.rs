use crate::paths::{atomic_write_text, AppPaths};
use crate::platform;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::sync::Mutex;

pub(crate) const KEYRING_SERVICE: &str = "aurora-planner";
const KEYRING_ACCOUNT: &str = "nvidia-api-key";
pub const MASK_SENTINEL: &str = "••••";

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacySecretsFile {
    #[serde(default)]
    nvidia_api_key: String,
    #[serde(default)]
    verified_key_hash: String,
    #[serde(default)]
    migrated_to_keyring: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    key_present: Option<bool>,
}

pub struct SecretStore {
    paths: AppPaths,
    lock: Mutex<()>,
    cached_key: Mutex<Option<String>>,
}

impl SecretStore {
    pub fn new(paths: AppPaths) -> Self {
        let store = Self {
            paths,
            lock: Mutex::new(()),
            cached_key: Mutex::new(None),
        };
        store.migrate_dpapi_to_keyring_if_needed();
        store
    }

    pub fn migrate_dpapi_to_keyring_if_needed(&self) {
        let _guard = self.lock.lock().unwrap();
        if !self.paths.secrets_file.exists() {
            return;
        }
        let Ok(raw) = fs::read_to_string(&self.paths.secrets_file) else {
            return;
        };
        let Ok(mut parsed) = serde_json::from_str::<LegacySecretsFile>(&raw) else {
            return;
        };
        let raw_key = parsed.nvidia_api_key.trim().to_string();
        if raw_key.is_empty() {
            return;
        }

        let plain = if let Some(b64) = raw_key.strip_prefix("dpapi:") {
            platform::dpapi_unprotect_b64(b64).unwrap_or_default()
        } else {
            raw_key
        };

        let plain = plain.trim().to_string();
        if plain.is_empty() {
            return;
        }

        if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT) {
            if entry.set_password(&plain).is_ok() {
                parsed.nvidia_api_key.clear();
                parsed.migrated_to_keyring = true;
                parsed.key_present = Some(true);
                if let Ok(text) = serde_json::to_string_pretty(&parsed) {
                    let _ = atomic_write_text(&self.paths.secrets_file, &text);
                }
                *self.cached_key.lock().unwrap() = Some(plain);
            }
        }
    }

    // A status refresh or background task must never open a Keychain dialog.
    pub fn passive_key(&self) -> String {
        if !cfg!(target_os = "macos") {
            return self.get_api_key();
        }
        self.cached_key.lock().unwrap().clone().unwrap_or_default()
    }

    pub fn masked_status(&self) -> (String, bool) {
        let key = self.passive_key();
        if !cfg!(target_os = "macos") || !key.is_empty() {
            return (mask_api_key(&key), self.is_key_verified(&key));
        }
        // Metadata is a hint for the settings UI only, never a credential.
        let stored = fs::read_to_string(&self.paths.secrets_file).ok()
            .and_then(|s| serde_json::from_str::<LegacySecretsFile>(&s).ok())
            .unwrap_or_default();
        let known = stored.key_present.unwrap_or_else(|| {
            stored.migrated_to_keyring || !stored.verified_key_hash.is_empty()
                || !stored.nvidia_api_key.is_empty()
        });
        if known {
            let pending = self.cached_key.lock().unwrap().is_none();
            (MASK_SENTINEL.to_owned(), pending && !stored.verified_key_hash.is_empty())
        } else {
            (String::new(), false)
        }
    }

    pub fn get_api_key(&self) -> String {
        self.read_with(false, || self.load_key())
    }

    pub fn retry_api_key(&self) -> String {
        self.read_with(true, || self.load_key())
    }

    fn read_with(&self, retry: bool, load: impl FnOnce() -> String) -> String {
        // Serialize simultaneous reads with writes. Never hold cached_key during a prompt.
        let _guard = self.lock.lock().unwrap();
        if let Some(cached) = self.cached_key.lock().unwrap().as_ref() {
            if !cached.is_empty() || (cfg!(target_os = "macos") && !retry) {
                return cached.clone();
            }
        }
        let key = load();
        if cfg!(target_os = "macos") || !key.is_empty() {
            *self.cached_key.lock().unwrap() = Some(key.clone());
        }
        key
    }

    fn load_key(&self) -> String {
        if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT) {
            if let Ok(pw) = entry.get_password() {
                let k = pw.trim().to_string();
                if !k.is_empty() {
                    return k;
                }
            }
        }

        if let Ok(env_k) = std::env::var("NVIDIA_API_KEY") {
            let trimmed = env_k.trim().to_string();
            if !trimmed.is_empty() {
                return trimmed;
            }
        }

        if let Ok(raw) = fs::read_to_string(&self.paths.secrets_file) {
            if let Ok(parsed) = serde_json::from_str::<LegacySecretsFile>(&raw) {
                let k = parsed.nvidia_api_key.trim();
                if !k.is_empty() {
                    if let Some(b64) = k.strip_prefix("dpapi:") {
                        if let Some(plain) = platform::dpapi_unprotect_b64(b64) {
                            return plain;
                        }
                    } else {
                        return k.to_string();
                    }
                }
            }
        }

        String::new()
    }

    pub fn set_api_key(&self, api_key: &str) -> Result<(), String> {
        let _guard = self.lock.lock().unwrap();
        let trimmed = api_key.trim();
        if is_masked_key(trimmed) || !trimmed.bytes().all(|c| c.is_ascii_graphic()) {
            return Err("API anahtarı biçimini kontrol et.".into());
        }
        let failure = |_| "Sistem anahtarlığı güncellenemedi.".to_string();
        let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT).map_err(failure)?;
        if trimmed.is_empty() {
            match entry.delete_credential() {
                Ok(()) | Err(keyring::Error::NoEntry) => (),
                Err(e) => return Err(failure(e)),
            }
        } else {
            entry.set_password(trimmed).map_err(failure)?;
        }
        *self.cached_key.lock().unwrap() = Some(trimmed.to_string());
        // Clear a legacy copy only after a successful write. Never replace unreadable metadata.
        let old = match fs::read_to_string(&self.paths.secrets_file) {
            Ok(raw) => serde_json::from_str::<LegacySecretsFile>(&raw).ok(),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Some(LegacySecretsFile::default()),
            Err(_) => None,
        };
        if let Some(mut old) = old {
            if cfg!(target_os = "macos") || !old.nvidia_api_key.is_empty() {
                old.nvidia_api_key.clear();
                old.migrated_to_keyring = true;
                old.key_present = Some(!trimmed.is_empty());
                old.verified_key_hash.clear();
                if let Ok(text) = serde_json::to_string_pretty(&old) {
                    atomic_write_text(&self.paths.secrets_file, &text)
                        .map_err(|_| "Önceki anahtar kaydı güncellenemedi.".to_string())?;
                }
            }
        }
        Ok(())
    }

    pub fn get_verified_hash(&self) -> String {
        if let Ok(raw) = fs::read_to_string(&self.paths.secrets_file) {
            if let Ok(parsed) = serde_json::from_str::<LegacySecretsFile>(&raw) {
                return parsed.verified_key_hash.trim().to_string();
            }
        }
        String::new()
    }

    pub fn set_verified_hash(&self, hash: &str) {
        let _guard = self.lock.lock().unwrap();
        let mut parsed = match fs::read_to_string(&self.paths.secrets_file) {
            Ok(raw) => match serde_json::from_str::<LegacySecretsFile>(&raw) {
                Ok(metadata) => metadata,
                Err(_) => return,
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => LegacySecretsFile::default(),
            Err(_) => return,
        };
        parsed.verified_key_hash = hash.trim().to_string();
        if !parsed.verified_key_hash.is_empty() {
            parsed.key_present = Some(true);
        }
        if let Ok(text) = serde_json::to_string_pretty(&parsed) {
            let _ = atomic_write_text(&self.paths.secrets_file, &text);
        }
    }

    pub fn is_key_verified(&self, api_key: &str) -> bool {
        let k = api_key.trim();
        if k.is_empty() {
            return false;
        }
        let vh = self.get_verified_hash();
        !vh.is_empty() && vh == key_hash(k)
    }
}

pub fn key_hash(api_key: &str) -> String {
    let k = api_key.trim();
    if k.is_empty() {
        return String::new();
    }
    let mut hasher = Sha256::new();
    hasher.update(k.as_bytes());
    let hex_str = hex::encode(hasher.finalize());
    hex_str[..16].to_string()
}

pub fn is_masked_key(val: &str) -> bool {
    val.contains(MASK_SENTINEL)
}

pub fn mask_api_key(api_key: &str) -> String {
    let k = api_key.trim();
    if k.is_empty() {
        return String::new();
    }
    if is_masked_key(k) {
        return k.to_string();
    }
    // Invalid pasted values must never be sliced across UTF-8 boundaries.
    if !k.is_ascii() { return MASK_SENTINEL.to_string(); }
    if k.starts_with("nvapi-") && k.len() > 10 {
        return format!("nvapi-{MASK_SENTINEL}{}", &k[k.len() - 4..]);
    }
    if k.len() > 8 {
        return format!("{}{MASK_SENTINEL}{}", &k[..3], &k[k.len() - 4..]);
    }
    if k.len() >= 2 {
        format!("{MASK_SENTINEL}{}", &k[k.len() - 2..])
    } else {
        MASK_SENTINEL.to_string()
    }
}

#[test]
fn invalid_key_text_is_fully_masked() {
    assert_eq!(mask_api_key("şğüçöı"), MASK_SENTINEL);
    assert_eq!(mask_api_key("nvapi-example1234"), format!("nvapi-{MASK_SENTINEL}1234"));
}

#[cfg(all(test, target_os = "macos"))]
#[test]
fn mac_background_never_prompts_and_only_explicit_retry_reloads() {
    let dir = tempfile::tempdir().unwrap();
    let paths = AppPaths::test_paths(dir.path());
    paths.ensure_structure().unwrap();
    fs::write(&paths.secrets_file, r#"{"verifiedKeyHash":"previous"}"#).unwrap();
    let store = SecretStore::new(paths);
    assert_eq!(store.masked_status(), (MASK_SENTINEL.to_owned(), true));
    assert!(store.passive_key().is_empty());
    assert!(store.cached_key.lock().unwrap().is_none());
    assert!(store.read_with(false, String::new).is_empty());
    assert_eq!(store.masked_status(), (MASK_SENTINEL.to_owned(), false));
    assert!(store.read_with(false, || panic!("repeated prompt")).is_empty());
    assert_eq!(store.read_with(true, || "test-value".into()), "test-value");
    assert_eq!(store.passive_key(), "test-value");
    assert_eq!(store.read_with(false, || panic!("unnecessary read")), "test-value");
}

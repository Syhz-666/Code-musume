use code_musume_contracts::BanterConfig;
use sha2::{Digest, Sha256};

pub struct Credentials {
    mode: String,
    #[cfg(any(test, feature = "e2e"))]
    test_keys: std::collections::BTreeMap<String, String>,
}
impl Credentials {
    pub fn new(mode: &str) -> Self {
        Self {
            mode: mode.into(),
            #[cfg(any(test, feature = "e2e"))]
            test_keys: Default::default(),
        }
    }
    fn target(&self, c: &BanterConfig) -> String {
        let endpoint = super::banter_api::endpoint(c)
            .map(|u| u.to_string())
            .unwrap_or_default();
        format!(
            "CodeMusume/Banter/{}/{:x}",
            self.mode,
            Sha256::digest(endpoint)
        )
    }
    pub fn read(&self, c: &BanterConfig) -> Result<Option<String>, String> {
        let target = self.target(c);
        #[cfg(any(test, feature = "e2e"))]
        return Ok(self.test_keys.get(&target).cloned());
        #[cfg(not(any(test, feature = "e2e")))]
        system::read(&target)
    }
    pub fn store(&mut self, c: &BanterConfig, value: Option<&str>) -> Result<(), String> {
        let target = self.target(c);
        #[cfg(any(test, feature = "e2e"))]
        {
            if let Some(value) = value {
                self.test_keys.insert(target, value.into());
            } else {
                self.test_keys.remove(&target);
            }
            Ok(())
        }
        #[cfg(not(any(test, feature = "e2e")))]
        system::store(&target, value)
    }
}

#[cfg(any(test, all(windows, not(feature = "e2e"))))]
const RELEASE_KEYS: &str = "CodeMusume/Banter/release/";

#[cfg(any(test, all(windows, not(feature = "e2e"))))]
fn is_release_key(name: &str) -> bool {
    name.strip_prefix(RELEASE_KEYS)
        .is_some_and(|suffix| suffix.len() == 64 && suffix.bytes().all(|b| b.is_ascii_hexdigit()))
}

#[cfg(all(windows, not(any(test, feature = "e2e"))))]
pub(crate) use system::purge_release_keys;

#[cfg(all(windows, not(any(test, feature = "e2e"))))]
mod system {
    use std::{io, ptr, slice};
    use windows_sys::Win32::Security::Credentials::*;

    const MISSING: Option<i32> = Some(1168);
    const ERROR: &str = "无法访问 Windows 凭据管理器";
    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain([0]).collect()
    }

    // Endpoints may have changed. Enumerate only our release namespace, never read the blobs.
    pub fn purge_release_keys() -> Result<(), String> {
        let filter = wide(&format!("{}*", super::RELEASE_KEYS));
        let mut entries = ptr::null_mut();
        let mut count = 0;
        let mut targets = Vec::new();
        unsafe {
            if CredEnumerateW(filter.as_ptr(), 0, &mut count, &mut entries) == 0 {
                return if io::Error::last_os_error().raw_os_error() == MISSING {
                    Ok(())
                } else {
                    Err(ERROR.into())
                };
            }
            for i in 0..count as usize {
                let entry = &**entries.add(i);
                if entry.Type != CRED_TYPE_GENERIC || entry.TargetName.is_null() {
                    continue;
                }
                let mut len = 0;
                while *entry.TargetName.add(len) != 0 {
                    len += 1;
                }
                let name = String::from_utf16_lossy(slice::from_raw_parts(entry.TargetName, len));
                if super::is_release_key(&name) {
                    targets.push(name);
                }
            }
            CredFree(entries.cast());
        }
        for name in targets {
            store(&name, None)?;
        }
        Ok(())
    }

    pub fn read(target: &str) -> Result<Option<String>, String> {
        let target = wide(target);
        let mut pointer = ptr::null_mut();
        // Windows owns the returned buffer until CredFree.
        unsafe {
            if CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut pointer) == 0 {
                return if io::Error::last_os_error().raw_os_error() == MISSING {
                    Ok(None)
                } else {
                    Err(ERROR.into())
                };
            }
            let entry = &*pointer;
            let result = if entry.CredentialBlobSize == 0 {
                Ok(None)
            } else {
                std::str::from_utf8(slice::from_raw_parts(
                    entry.CredentialBlob,
                    entry.CredentialBlobSize as usize,
                ))
                .map(|s| Some(s.to_owned()))
                .map_err(|_| ERROR.into())
            };
            CredFree(pointer.cast());
            result
        }
    }
    pub fn store(target: &str, value: Option<&str>) -> Result<(), String> {
        let mut target = wide(target);
        let result = unsafe {
            if let Some(key) = value {
                let mut key = key.as_bytes().to_vec();
                let entry = CREDENTIALW {
                    Type: CRED_TYPE_GENERIC,
                    TargetName: target.as_mut_ptr(),
                    CredentialBlobSize: key.len() as u32,
                    CredentialBlob: key.as_mut_ptr(),
                    Persist: CRED_PERSIST_LOCAL_MACHINE,
                    ..Default::default()
                };
                CredWriteW(&entry, 0)
            } else {
                CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0)
            }
        };
        if result != 0 || value.is_none() && io::Error::last_os_error().raw_os_error() == MISSING {
            Ok(())
        } else {
            Err(ERROR.into())
        }
    }
}

#[test]
fn purge_only_matches_our_exact_release_credential_names() {
    for digest in ["a".repeat(64), "0123456789abcdef".repeat(4)] {
        let name = format!("{RELEASE_KEYS}{digest}");
        assert!(is_release_key(&name));
        assert!(!is_release_key(&name.replace("/release/", "/dev/")));
        assert!(!is_release_key(&format!("{name}/other")));
        assert!(!is_release_key(&format!("other/{name}")));
    }
    assert!(!is_release_key(&format!(
        "{RELEASE_KEYS}{}",
        "g".repeat(64)
    )));
    assert!(!is_release_key(RELEASE_KEYS));
}

#[cfg(all(not(windows), not(any(test, feature = "e2e"))))]
mod system {
    pub fn read(_: &str) -> Result<Option<String>, String> {
        Ok(None)
    }
    pub fn store(_: &str, _: Option<&str>) -> Result<(), String> {
        Err("此平台不支持 Windows 凭据管理器".into())
    }
}

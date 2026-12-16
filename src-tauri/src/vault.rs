//! Portachiavi delle password delle sessioni.
//!
//! Su Windows le password sono cifrate con DPAPI (CryptProtectData): il file
//! `LightTerm-data\vault\<sessione>.bin` è leggibile solo dallo stesso utente
//! Windows sullo stesso PC. Copiato altrove è inutilizzabile.

use std::path::PathBuf;

fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
        && !name.starts_with('.')
}

fn path(name: &str) -> Result<PathBuf, String> {
    if !valid_name(name) {
        return Err("invalid session name".into());
    }
    let dir = crate::portable::data_dir().join("vault");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{name}.bin")))
}

#[cfg(windows)]
mod crypt {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    const ENTROPY: &[u8] = b"LightTerm-vault-v1";

    fn run(data: &[u8], protect: bool) -> Result<Vec<u8>, String> {
        let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
        let entropy = CRYPT_INTEGER_BLOB { cbData: ENTROPY.len() as u32, pbData: ENTROPY.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
        let ok = unsafe {
            if protect {
                CryptProtectData(&input, std::ptr::null(), &entropy, std::ptr::null(), std::ptr::null(),
                    CRYPTPROTECT_UI_FORBIDDEN, &mut out)
            } else {
                CryptUnprotectData(&input, std::ptr::null_mut(), &entropy, std::ptr::null(), std::ptr::null(),
                    CRYPTPROTECT_UI_FORBIDDEN, &mut out)
            }
        };
        if ok == 0 || out.pbData.is_null() {
            return Err("DPAPI: operation failed".into());
        }
        let v = unsafe { std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec() };
        unsafe { LocalFree(out.pbData as _) };
        Ok(v)
    }

    pub fn protect(d: &[u8]) -> Result<Vec<u8>, String> { run(d, true) }
    pub fn unprotect(d: &[u8]) -> Result<Vec<u8>, String> { run(d, false) }
}

// Solo per sviluppo/test fuori da Windows: NON è cifratura vera.
#[cfg(not(windows))]
mod crypt {
    pub fn protect(d: &[u8]) -> Result<Vec<u8>, String> { Ok(d.iter().map(|b| b ^ 0x5a).collect()) }
    pub fn unprotect(d: &[u8]) -> Result<Vec<u8>, String> { protect(d) }
}

pub fn set(name: &str, secret: &str) -> Result<(), String> {
    let p = path(name)?;
    let blob = crypt::protect(secret.as_bytes())?;
    std::fs::write(p, blob).map_err(|e| e.to_string())
}

pub fn get(name: &str) -> Result<Option<String>, String> {
    let p = path(name)?;
    match std::fs::read(&p) {
        Ok(blob) => {
            let plain = crypt::unprotect(&blob)?;
            Ok(Some(String::from_utf8(plain).map_err(|e| e.to_string())?))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

pub fn delete(name: &str) -> Result<(), String> {
    let p = path(name)?;
    match std::fs::remove_file(p) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

pub fn exists(name: &str) -> bool {
    path(name).map(|p| p.exists()).unwrap_or(false)
}

/// Sessione salvata con `m` (riga di sessions.conf) + se ha una password nel portachiavi.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedSession {
    pub name: String,
    pub proto: String,
    pub host: String,
    pub port: String,
    pub user: String,
    pub auth: String,
    pub color: String,
    /// compatibilità con apparati vecchi (campo 10): vuoto, "Opz=+alg;…" per OpenSSH, "plink"/"plink1"
    pub legacy: String,
    pub has_password: bool,
}

pub fn find_session(name: &str) -> Option<SavedSession> {
    sessions_list().into_iter().find(|s| s.name == name)
}

#[tauri::command]
pub fn sessions_list() -> Vec<SavedSession> {
    let file = crate::portable::data_dir().join("sessions.conf");
    let Ok(text) = std::fs::read_to_string(file) else { return vec![] };
    text.lines()
        .filter(|l| !l.trim().is_empty() && !l.starts_with('#'))
        .filter_map(|l| {
            let f: Vec<&str> = l.split('|').map(str::trim).collect();
            if f.len() < 6 || f[0].is_empty() {
                return None;
            }
            Some(SavedSession {
                name: f[0].into(),
                proto: f[1].into(),
                host: f[2].into(),
                port: f[3].into(),
                user: f[4].into(),
                auth: f[5].into(),
                color: f.get(6).copied().unwrap_or("").into(),
                legacy: f.get(9).copied().unwrap_or("").into(),
                has_password: exists(f[0]),
            })
        })
        .collect()
}

/// Ricorda keepalive / riconnessione della sessione (campi 8 e 9 di sessions.conf),
/// così la prossima apertura con `m` li usa già.
#[tauri::command]
pub fn session_set_opts(name: String, ka: Option<bool>, ar: Option<bool>) -> Result<(), String> {
    if !valid_name(&name) {
        return Err("invalid session name".into());
    }
    let file = crate::portable::data_dir().join("sessions.conf");
    let text = std::fs::read_to_string(&file).map_err(|e| e.to_string())?;
    let mut found = false;
    let mut out = String::with_capacity(text.len() + 8);
    for line in text.lines() {
        let mut f: Vec<String> = line.split('|').map(str::to_string).collect();
        if f.len() >= 6 && f[0].trim() == name {
            found = true;
            while f.len() < 9 {
                f.push(String::new());
            }
            if let Some(v) = ka {
                f[7] = if v { "1" } else { "0" }.into();
            }
            if let Some(v) = ar {
                f[8] = if v { "1" } else { "0" }.into();
            }
            out.push_str(&f.join("|"));
        } else {
            out.push_str(line);
        }
        out.push('\n');
    }
    if !found {
        return Err(format!("session {name} not found"));
    }
    // scrittura sicura: file temporaneo e poi sostituzione
    let tmp = file.with_extension("conf.tmp");
    std::fs::write(&tmp, out).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &file).map_err(|e| e.to_string())
}

/// `tab`: la scheda da cui arriva la richiesta (sequenze OSC 7777 di `m`), assente per le
/// azioni fatte da te nelle impostazioni. Se un assistente AI ha scritto in quella scheda il
/// portachiavi non risponde: conoscendo il token della scheda potrebbe farsi dare le password.
fn check_tab(tab: Option<u32>) -> Result<(), String> {
    match tab {
        Some(id) if crate::mcp::ai_typed(id) => Err("ai-typed".into()),
        _ => Ok(()),
    }
}

#[tauri::command]
pub fn vault_set(name: String, secret: String, tab: Option<u32>) -> Result<(), String> {
    check_tab(tab)?;
    set(&name, &secret)
}

#[tauri::command]
pub fn vault_get(name: String, tab: Option<u32>) -> Result<Option<String>, String> {
    check_tab(tab)?;
    get(&name)
}

#[tauri::command]
pub fn vault_delete(name: String, tab: Option<u32>) -> Result<(), String> {
    check_tab(tab)?;
    delete(&name)
}

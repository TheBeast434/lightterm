//! Gestione dei terminali (pseudo-console). Su Windows usa ConPTY tramite `portable-pty`.

use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;
use tauri::{AppHandle, State};

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
}

#[derive(Default)]
pub struct PtyState {
    sessions: Arc<Mutex<HashMap<u32, Session>>>,
    next_id: AtomicU32,
}

/// Un profilo è "cosa avviare" in una nuova scheda.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub kind: String, // linux | powershell | cmd | wsl | ssh | shell
    #[serde(default)]
    pub arg: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(tag = "event", content = "data", rename_all = "camelCase")]
pub enum PtyEvent {
    Output(String),
    Exit(Option<u32>),
}

fn home_dir() -> PathBuf {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

fn which(exe: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .map(|d| d.join(exe))
        .find(|p| p.is_file())
}

#[tauri::command]
pub fn list_profiles(_app: AppHandle) -> Vec<Profile> {
    let mut v = vec![];
    let p = |id: &str, name: &str, kind: &str, arg: Option<String>| Profile {
        id: id.into(),
        name: name.into(),
        kind: kind.into(),
        arg,
    };

    if cfg!(windows) {
        if crate::portable::busybox().is_some() {
            v.push(p("linux", "Linux (BusyBox)", "linux", None));
        }
        if let Some(sys) = std::env::var_os("SystemRoot").map(PathBuf::from) {
            if sys.join("System32").join("wsl.exe").exists() {
                v.push(p("wsl", "WSL", "wsl", None));
            }
        }
        if which("pwsh.exe").is_some() {
            v.push(p("pwsh", "PowerShell 7", "powershell", Some("pwsh.exe".into())));
        }
        v.push(p("powershell", "Windows PowerShell", "powershell", Some("powershell.exe".into())));
        v.push(p("cmd", "Command Prompt", "cmd", None));
    } else {
        let sh = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
        v.push(p("shell", "Shell", "shell", Some(sh)));
    }

    if cfg!(windows) && crate::portable::busybox().is_some() {
        for name in crate::portable::saved_sessions() {
            v.push(p(&format!("session:{name}"), &name, "session", Some(name.clone())));
        }
    }
    v
}

fn build_command(profile: &Profile, lang: &str) -> Result<CommandBuilder, String> {
    let home = home_dir();
    let mut cmd = match profile.kind.as_str() {
        "linux" | "session" => {
            let bb = crate::portable::busybox()
                .ok_or("busybox is not included in this build: run npm run fetch-busybox")?;
            let mut c = CommandBuilder::new(&bb);
            if profile.kind == "session" {
                // apre direttamente la sessione salvata, poi resta nella shell
                let name = profile.arg.clone().ok_or("missing session")?;
                let name: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || "_-.".contains(*c)).collect();
                c.args(["sh", "-l", "-c", &format!(". \"$ENV\"; m {name}; exec sh -l")]);
            } else {
                c.args(["sh", "-l"]);
            }
            if let Some(rc) = crate::portable::shell_profile() {
                // ash legge $ENV all'avvio delle shell interattive
                c.env("ENV", crate::portable::unix(&rc));
            }
            let _ = crate::portable::m_script();
            let _ = crate::portable::putty(); // client legacy usato da `m` per gli apparati vecchi
            let data = crate::portable::data_dir();
            c.env("HOME", crate::portable::unix(&home));
            c.env("LT_DATA", crate::portable::unix(data));
            c.env("LT_BIN", crate::portable::unix(&data.join("bin")));
            c.env("LT_BUSYBOX", crate::portable::unix(&bb));
            // BusyBox Unicode attiva UTF-8 (caratteri accentati, simboli) solo se il locale lo dice
            let locale = match lang {
                "it" => "it_IT.UTF-8",
                "fr" => "fr_FR.UTF-8",
                "es" => "es_ES.UTF-8",
                "de" => "de_DE.UTF-8",
                _ => "en_US.UTF-8",
            };
            c.env("LANG", locale);
            c.env("LC_ALL", locale);
            c.env("LT_LANG", lang);
            c
        }
        "wsl" => CommandBuilder::new("wsl.exe"),
        "powershell" => {
            let mut c = CommandBuilder::new(profile.arg.as_deref().unwrap_or("powershell.exe"));
            c.arg("-NoLogo");
            c
        }
        "cmd" => CommandBuilder::new("cmd.exe"),
        "ssh" => {
            let host = profile.arg.clone().ok_or("missing host")?;
            let mut c = CommandBuilder::new(if cfg!(windows) { "ssh.exe" } else { "ssh" });
            c.arg(host);
            c
        }
        _ => CommandBuilder::new(profile.arg.as_deref().unwrap_or("/bin/sh")),
    };
    cmd.cwd(&home);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env("TERM_PROGRAM", "LightTerm");
    Ok(cmd)
}

#[tauri::command]
pub fn pty_spawn(
    state: State<'_, PtyState>,
    profile: Profile,
    token: Option<String>,
    lang: Option<String>,
    cols: u16,
    rows: u16,
    on_event: Channel<PtyEvent>,
) -> Result<u32, String> {
    let pty = native_pty_system();
    let pair = pty
        .openpty(PtySize { rows: rows.max(2), cols: cols.max(2), pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;

    // lingua dell'interfaccia, anche per i testi di `m` (inglese se manca o non è supportata)
    let lang = lang.filter(|l| crate::portable::valid_lang(l)).unwrap_or_else(|| "en".into());
    let mut cmd = build_command(&profile, &lang)?;
    // Il token autentica i messaggi OSC 7777 dello script `m` verso il terminale
    let token = token.filter(|t| valid_token(t));
    if let Some(t) = &token {
        cmd.env("LT_TOKEN", t);
    }
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let killer = child.clone_killer();

    let id = state.next_id.fetch_add(1, Ordering::SeqCst) + 1;
    state
        .sessions
        .lock()
        .unwrap()
        .insert(id, Session { master: pair.master, writer, killer });
    crate::mcp::tab_opened(id, &profile.name, cols, rows);

    // Lettura output: decodifica UTF-8 gestendo i caratteri spezzati tra due letture.
    let out = on_event.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 16384];
        let mut pending: Vec<u8> = Vec::new();
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    pending.extend_from_slice(&buf[..n]);
                    let valid = match std::str::from_utf8(&pending) {
                        Ok(s) => s.len(),
                        Err(e) if e.error_len().is_none() => e.valid_up_to(),
                        Err(_) => {
                            let s = String::from_utf8_lossy(&pending).into_owned();
                            pending.clear();
                            crate::mcp::tab_output(id, &s);
                            let _ = out.send(PtyEvent::Output(s));
                            continue;
                        }
                    };
                    if valid > 0 {
                        let s = String::from_utf8(pending.drain(..valid).collect()).unwrap_or_default();
                        crate::mcp::tab_output(id, &s);
                        if out.send(PtyEvent::Output(s)).is_err() {
                            break;
                        }
                    }
                }
            }
        }
    });

    // Attesa fine processo: su Windows ConPTY non chiude il reader finché la
    // pseudo-console non viene rilasciata, quindi rimuoviamo noi la sessione.
    let sessions = state.sessions.clone();
    std::thread::spawn(move || {
        let code = child.wait().ok().map(|s| s.exit_code());
        std::thread::sleep(std::time::Duration::from_millis(150));
        sessions.lock().unwrap().remove(&id);
        crate::mcp::tab_exited(id);
        if let Some(t) = token {
            let _ = std::fs::remove_file(state_file(&t));
        }
        let _ = on_event.send(PtyEvent::Exit(code));
    });

    Ok(id)
}

fn valid_token(t: &str) -> bool {
    t.len() >= 16 && t.len() <= 128 && t.chars().all(|c| c.is_ascii_alphanumeric())
}

fn state_file(token: &str) -> PathBuf {
    crate::portable::data_dir().join("run").join(format!("{token}.state"))
}

/// Stato dei LED della scheda (keepalive, riconnessione) letto dallo script `m`.
#[tauri::command]
pub fn tab_state(token: String, ka: bool, ar: bool) -> Result<(), String> {
    if !valid_token(&token) {
        return Err("invalid token".into());
    }
    let f = state_file(&token);
    if let Some(dir) = f.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(&f, format!("KA={}\nAR={}\n", ka as u8, ar as u8)).map_err(|e| e.to_string())
}

/// All'avvio: via gli stati rimasti da sessioni precedenti (es. dopo un crash).
pub fn clear_states() {
    let _ = std::fs::remove_dir_all(crate::portable::data_dir().join("run"));
}

impl PtyState {
    /// Scrive nel terminale come se fosse la tastiera (usato anche dal server MCP).
    pub fn write(&self, id: u32, data: &[u8]) -> Result<(), String> {
        let mut map = self.sessions.lock().unwrap();
        let s = map.get_mut(&id).ok_or("session closed")?;
        s.writer.write_all(data).map_err(|e| e.to_string())?;
        s.writer.flush().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn pty_write(state: State<'_, PtyState>, id: u32, data: String) -> Result<(), String> {
    state.write(id, data.as_bytes())
}

#[tauri::command]
pub fn pty_resize(state: State<'_, PtyState>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    let map = state.sessions.lock().unwrap();
    if let Some(s) = map.get(&id) {
        crate::mcp::tab_resized(id, cols, rows);
        s.master
            .resize(PtySize { rows: rows.max(2), cols: cols.max(2), pixel_width: 0, pixel_height: 0 })
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn pty_kill(state: State<'_, PtyState>, id: u32) {
    if let Some(mut s) = state.sessions.lock().unwrap().remove(&id) {
        let _ = s.killer.kill();
    }
    crate::mcp::tab_closed(id);
}

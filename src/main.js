import '@xterm/xterm/css/xterm.css';
import './style.css';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { WebglAddon } from '@xterm/addon-webgl';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { KeywordHighlighter } from './highlight.js';
import { TabSearch } from './search.js';
import { loadSettings, saveSettings, DEFAULTS } from './settings.js';
import { SessionRecorder } from './recorder.js';
import { BUILTIN_THEMES, themeFromVSCode, parseJsonc } from './themes.js';
import { BUNDLED_FONTS, detectSystemFonts, queryAllMonospaceFonts, ensureFontLoaded } from './fonts.js';
import { t as tr, tn, setLang, currentLang, applyI18n, locale, LANGUAGES } from './i18n.js';

const isTauri = '__TAURI_INTERNALS__' in window;
let tauri = null;
if (isTauri) {
  const core = await import('@tauri-apps/api/core');
  const clip = await import('@tauri-apps/plugin-clipboard-manager');
  const dialog = await import('@tauri-apps/plugin-dialog');
  const win = await import('@tauri-apps/api/window');
  const wv = await import('@tauri-apps/api/webview');
  const ev = await import('@tauri-apps/api/event');
  tauri = { listen: ev.listen, invoke: core.invoke, Channel: core.Channel, writeText: clip.writeText, readText: clip.readText, openDialog: dialog.open, appWindow: win.getCurrentWindow(), webview: wv.getCurrentWebview() };
}

// ---------- niente menu e scorciatoie del browser (Indietro, Aggiorna, Stampa…) ----------
// Il menu del tasto destro resta solo nelle caselle di testo (taglia/copia/incolla).
document.addEventListener('contextmenu', (e) => {
  if (!e.target.closest('input, textarea')) e.preventDefault();
});
// Tasti che ricaricherebbero la finestra (chiudendo tutte le sessioni) o aprirebbero funzioni del browser.
// Dentro il terminale arrivano comunque al programma (es. Ctrl+R = ricerca nella cronologia di bash).
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const inTerm = !!e.target.closest?.('.term');
  const browserKey = e.key === 'F5' || e.key === 'F7' || e.key === 'BrowserBack' || e.key === 'BrowserForward'
    || (e.ctrlKey && ['r', 'p', 's', 'u', 'o', 'g', 'j', 'h', 'f'].includes(k) && !inTerm)
    || (e.ctrlKey && e.shiftKey && ['i', 'j', 'c', 'delete'].includes(k) && !inTerm)
    || (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !inTerm);
  if (browserKey && !e.target.closest('input, textarea')) e.preventDefault();
  if (e.key === 'F5') e.preventDefault();
}, true);

// ---------- log diagnostico (LightTerm-data\\lightterm.log) ----------
function appLog(msg) {
  const line = `[${new Date().toLocaleString('it-IT')}] ${msg}`;
  if (tauri) tauri.invoke('app_log', { line }).catch(() => {});
  else console.info(line);
}
window.addEventListener('error', (e) => appLog(`ERRORE interfaccia: ${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => appLog(`ERRORE (promise): ${e.reason?.message || e.reason}`));

// ---------- appunti ----------
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1200);
}

async function copyText(text) {
  if (!text) return;
  // niente spazi di riempimento in fondo alle righe (utile soprattutto con la selezione rettangolare)
  text = text.split('\n').map((l) => l.replace(/[ \t]+$/, '')).join('\n');
  try {
    if (tauri) await tauri.writeText(text);
    else await navigator.clipboard.writeText(text);
  } catch (e) { console.warn('copia non riuscita', e); }
  const lines = text.split('\n').length;
  toast(lines > 1 ? tr('clip.copiedLines', { n: lines }) : tr('clip.copied', { text: text.length > 40 ? text.slice(0, 40) + '…' : text }));
}
async function pasteText() {
  try {
    return (tauri ? await tauri.readText() : await navigator.clipboard.readText()) || '';
  } catch { return ''; }
}

// ---------- stato ----------
let settings = loadSettings();
setLang(settings.lang);
applyI18n();
let profiles = [];
const tabs = [];
let active = null;

const $ = (s) => document.querySelector(s);
const tabsEl = $('#tabs');
const termsEl = $('#terms');

function xtermOptions() {
  return {
    fontFamily: `"${settings.fontFamily}", "Cascadia Mono", Consolas, monospace`,
    fontSize: settings.fontSize,
    lineHeight: settings.lineHeight,
    cursorStyle: settings.cursorStyle,
    cursorBlink: settings.cursorBlink,
    scrollback: settings.scrollback,
    theme: termTheme(currentTheme()),
    allowProposedApi: true,
    overviewRuler: { width: 8, showTopBorder: false, showBottomBorder: false }, // segni della ricerca
    rightClickSelectsWord: false,
    macOptionIsMeta: true,
    windowsPty: isTauri && navigator.userAgent.includes('Windows') ? { backend: 'conpty' } : undefined,
  };
}

/** Tema xterm + colori della barra di scorrimento: solo il cursore, nessuna guida. */
function termTheme(theme) {
  const fg = theme.term.foreground.slice(0, 7);
  return {
    ...theme.term,
    overviewRulerBorder: theme.term.background,
    scrollbarSliderBackground: `${fg}33`,
    scrollbarSliderHoverBackground: `${fg}55`,
    scrollbarSliderActiveBackground: `${fg}77`,
  };
}

function findTheme(name) {
  return settings.customThemes.find((t) => t.name === name) || BUILTIN_THEMES.find((t) => t.name === name);
}
function currentTheme() {
  return findTheme(settings.theme) || BUILTIN_THEMES[0];
}

function applyChrome(theme = currentTheme()) {
  const r = document.documentElement.style;
  r.setProperty('--bg', theme.term.background);
  r.setProperty('--fg', theme.ui.fg);
  r.setProperty('--bar', theme.ui.bar);
  r.setProperty('--tab-active', theme.ui.active);
  r.setProperty('--border', theme.ui.border);
  r.setProperty('--accent', theme.ui.accent);
  r.setProperty('color-scheme', theme.type);
}

/** Applica un tema a interfaccia e terminali (anche solo in anteprima). */
function applyTheme(theme) {
  applyChrome(theme);
  for (const t of tabs) {
    t.term.options.theme = termTheme(theme);
    t.hl.configure(settings, theme.type === 'light');
  }
}

// ---------- schede ----------
async function newTab(profile) {
  profile = profile || profiles.find((p) => p.id === settings.defaultProfile) || profiles[0];
  const el = document.createElement('div');
  el.className = 'term';
  termsEl.appendChild(el);

  await ensureFontLoaded(settings.fontFamily);
  const term = new Terminal(xtermOptions());
  const fit = new FitAddon();
  term.loadAddon(fit);
  // link nell'output: Ctrl+clic, aperti nel browser predefinito (mai dentro l'app)
  term.loadAddon(new WebLinksAddon((ev, uri) => {
    if (!ev.ctrlKey) return;
    if (tauri) tauri.invoke('open_url', { url: uri }).catch((e) => toast(tr('term.linkFailed', { error: e })));
  }));
  const u11 = new Unicode11Addon();
  term.loadAddon(u11);
  term.unicode.activeVersion = '11';
  term.open(el);
  if (settings.gpu) {
    try {
      const gl = new WebglAddon();
      gl.onContextLoss(() => {
        // la scheda video ha perso il contesto grafico: si passa al disegno normale
        appLog('ATTENZIONE: contesto WebGL perso (driver grafico). Passo al renderer DOM.');
        toast(tr('term.gpuLost'));
        gl.dispose();
      });
      term.loadAddon(gl);
    } catch (e) {
      appLog(`WebGL non disponibile (${e?.message || e}): uso il renderer DOM`);
    }
  }

  const hl = new KeywordHighlighter(term);
  hl.configure(settings, currentTheme().type === 'light');

  const tab = { id: null, term, fit, hl, el, profile, title: profile?.name || tr('tab.defaultTitle'), alive: true, btn: null,
    search: new TabSearch(term), ignoreSelUntil: 0, ml: true };
  tab.ml = profileMl(tab); // ultimo stato del LED ML per questo tipo di shell
  term.onWriteParsed(() => { if (tab === active && searchOpen()) scheduleCount(); });
  tabs.push(tab);
  renderTabs();
  activate(tab);

  // selezione => copia automatica
  let selTimer;
  term.onSelectionChange(() => {
    if (!settings.copyOnSelect) return;
    clearTimeout(selTimer);
    // le selezioni fatte dalla ricerca (vai alla corrispondenza) non vanno copiate
    if (Date.now() < tab.ignoreSelUntil) return;
    selTimer = setTimeout(() => { if (term.hasSelection()) copyText(term.getSelection()); }, 120);
  });

  // Ctrl+trascinamento => selezione rettangolare. xterm.js la fa con Alt: alla pressione
  // del mouse con Ctrl inoltriamo lo stesso evento come se fosse premuto Alt.
  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !e.ctrlKey || e.altKey || e.ltColumn) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const ev = new MouseEvent('mousedown', {
      bubbles: true, cancelable: true, view: window, detail: e.detail,
      clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY,
      button: 0, buttons: e.buttons, altKey: true, ctrlKey: false, shiftKey: e.shiftKey,
    });
    ev.ltColumn = true;
    e.target.dispatchEvent(ev);
  }, true);
  // cursore a croce quando è attiva la selezione rettangolare
  el.addEventListener('mousemove', (e) => {
    term.element?.classList.toggle('column-select', e.ctrlKey || e.altKey);
  });

  // Ctrl + rotellina => zoom del testo (come VS Code e i browser)
  el.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    e.stopPropagation();
    zoom(e.deltaY < 0 ? 1 : -1);
  }, { passive: false, capture: true });

  // tasto destro => incolla
  el.addEventListener('contextmenu', async (e) => {
    e.preventDefault();
    if (!settings.rightClickPaste) return;
    const t = await pasteText();
    if (t) pasteInto(tab, t);
    term.focus();
  });

  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && e.shiftKey && k === 'c') { copyText(term.getSelection()); return false; }
    if (e.ctrlKey && (k === 'v') && !e.altKey) {
      e.preventDefault();
      pasteText().then((t) => t && pasteInto(tab, t));
      return false;
    }
    if (e.ctrlKey && e.shiftKey && k === 't') { e.preventDefault(); newTab(); return false; }
    // Ctrl+N: nuova scheda (nelle app a schermo intero, es. nano, arriva al programma)
    if (e.ctrlKey && !e.shiftKey && !e.altKey && k === 'n' && settings.ctrlNNewTab && term.buffer.active.type !== 'alternate') {
      e.preventDefault(); newTab(); return false;
    }
    if (e.ctrlKey && e.shiftKey && k === 'w') { e.preventDefault(); closeTab(tab); return false; }
    if (e.ctrlKey && k === 'tab') { e.preventDefault(); cycle(e.shiftKey ? -1 : 1); return false; }
    // Alt+→ / Alt+←: scheda successiva / precedente (stesse regole di Shift+frecce)
    if (e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
      && settings.altArrowTabs && tabs.length > 1 && term.buffer.active.type !== 'alternate') {
      e.preventDefault();
      cycle(e.key === 'ArrowRight' ? 1 : -1);
      return false;
    }
    // Shift+→ / Shift+←: scheda successiva / precedente. Nelle app a schermo intero
    // (vim, nano, mc, htop) e con una sola scheda il tasto arriva al programma.
    if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
      && settings.shiftArrowTabs && tabs.length > 1 && term.buffer.active.type !== 'alternate') {
      e.preventDefault();
      cycle(e.key === 'ArrowRight' ? 1 : -1);
      return false;
    }
    // Ctrl+PagGiù / Ctrl+PagSu: scheda successiva / precedente (come nei browser e in VS Code)
    if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key === 'PageDown' || e.key === 'PageUp')) {
      e.preventDefault();
      cycle(e.key === 'PageDown' ? 1 : -1);
      return false;
    }
    if (e.ctrlKey && (k === '=' || k === '+')) { zoom(1); return false; }
    if (e.ctrlKey && k === '-') { zoom(-1); return false; }
    if (e.ctrlKey && k === '0') { zoom(0); return false; }
    if (e.key === 'F11') { e.preventDefault(); toggleFullscreen(); return false; }
    if (e.ctrlKey && e.shiftKey && k === 'f') { e.preventDefault(); openSearch(); return false; }
    if (e.key === 'F3' && tab.search.re) { e.preventDefault(); searchGo(e.shiftKey ? -1 : 1); return false; }
    if (e.ctrlKey && e.shiftKey && k === 'k') { e.preventDefault(); openThemePicker(); return false; }
    if (e.ctrlKey && e.shiftKey && k === 'l') { e.preventDefault(); toggleRecording(tab); return false; }
    if (e.ctrlKey && e.shiftKey && k === 'a') { e.preventDefault(); toggleLed(tab, 'ka'); return false; }
    if (e.ctrlKey && e.shiftKey && k === 'r') { e.preventDefault(); toggleLed(tab, 'ar'); return false; }
    if (e.ctrlKey && e.shiftKey && k === 'm') { e.preventDefault(); toggleLed(tab, 'ml'); return false; }
    if (e.ctrlKey && e.shiftKey && k === 'd') { e.preventDefault(); downloadSelection(tab); return false; }
    return true;
  });

  // titolo: nome della sessione di `m` se c'è, altrimenti il nome del computer senza "utente@"
  term.onTitleChange((t) => {
    const cwd = (t || '').match(/^\s*[^@\s:]+@[^:\s]+:\s*(.+?)\s*$/);
    if (cwd) tab.remoteCwd = cwd[1]; // cartella corrente (per caricare/scaricare con percorsi relativi)
    if (tab.sessionName) return;
    tab.title = cleanTitle(t) || tab.profile?.name;
    renderTabs();
  });

  if (!tauri) {
    term.writeln(`\x1b[1;32mLightTerm\x1b[0m - ${tr('term.preview')}`);
    term.writeln(tr('term.previewSample'));
    term.onData((d) => term.write(d === '\r' ? '\r\n' : d));
    return tab;
  }

  tab.token = makeToken();
  const auto = setupAutoLogin(tab);
  const ch = new tauri.Channel();
  ch.onmessage = (msg) => {
    if (msg.event === 'output') { tab.rec?.beforeWrite(msg.data); term.write(msg.data, auto.check); markActivity(tab); }
    else if (msg.event === 'exit') {
      tab.alive = false;
      if (tab.rec) setTimeout(() => stopRecording(tab, tr('term.exited')), 400);
      term.write(`\r\n\x1b[90m[${msg.data != null ? tr('term.exitedCode', { code: msg.data }) : tr('term.exited')}. ${tr('term.pressEnter')}]\x1b[0m\r\n`);
      renderTabs();
    }
  };
  fitTab(tab);
  try {
    tab.id = await tauri.invoke('pty_spawn', { profile, token: tab.token, lang: currentLang(), cols: term.cols, rows: term.rows, onEvent: ch });
    syncMcpTabs();
  } catch (err) {
    appLog(`Avvio scheda "${profile?.name}" non riuscito: ${err}`);
    term.writeln(`\x1b[31m${tr('term.startFailed', { name: profile?.name, error: err })}\x1b[0m`);
    tab.alive = false;
  }
  if (settings.log.autoStart && tab.alive) setTimeout(() => startRecording(tab), 300);
  term.onData((d) => {
    if (!tab.alive) { if (d === '\r') closeTab(tab); return; }
    tauri.invoke('pty_write', { id: tab.id, data: d }).catch(() => {});
  });
  term.onResize(({ cols, rows }) => {
    tab.quietUntil = Date.now() + 1500; // la shell ridisegna il prompt: non è "attività"
    if (tab.alive && tab.id) tauri.invoke('pty_resize', { id: tab.id, cols, rows }).catch(() => {});
  });
  return tab;
}

/** "admin@containerlab: ~/dir" -> "containerlab" ; "root@vm01" -> "vm01" ; altri titoli invariati */
function cleanTitle(t) {
  if (!t) return '';
  const m = t.match(/^\s*[^@\s:]+@([^:\s]+)/);
  if (m) return m[1];
  if (/^[a-z]:[\\/].*\.exe\b/i.test(t.trim())) return ''; // percorso di un .exe: si usa il nome del profilo
  return t;
}

// ---------- sessioni salvate: portachiavi e login automatico ----------
function makeToken() {
  const a = new Uint8Array(24);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function b64decode(b64) {
  return new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
}

const PASS_PROMPT = /(password|passphrase|parola d'ordine|kennwort|contraseña|mot de passe)[^:]*:\s*$/i;
const USER_PROMPT = /(login|username|user name|utente)\s*:\s*$/i;
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// ssh: solo la richiesta di ssh.exe per QUESTO server ("utente@host's password:" o
// "(utente@host) Password:"), così sudo o un prompt finto del server non ricevono la password
function sshPassPrompt(user, host) {
  const who = `${user ? reEsc(user) : '[^@\\s]+'}@${reEsc(host)}`;
  return new RegExp(`(^|\\s)(${who}'s password:|\\(${who}\\) password:)\\s*$`, 'i');
}

// Lo script `m` comunica col terminale tramite sequenze OSC 7777 firmate con il
// token segreto della scheda: un server remoto non può fingersi lo script.
function setupAutoLogin(tab) {
  const { term } = tab;
  const st = { name: null, user: null, proto: '', prompt: PASS_PROMPT, until: 0, passSent: false, userSent: false };

  term.parser.registerOscHandler(7777, (data) => {
    const [tok, cmd, a = '', b = '', c = '', d = '', ...rest] = data.split(';');
    if (!tab.token || tok !== tab.token || !tauri) return true; // ignorato
    if (cmd === 'savepass') {
      tauri.invoke('vault_set', { name: a, secret: b64decode(b), tab: tab.id })
        .then(() => toast(tr('pass.saved')))
        .catch((e) => toast(e === 'ai-typed' ? tr('pass.aiTyped') : tr('pass.vaultError', { error: e })));
    } else if (cmd === 'delpass') {
      tauri.invoke('vault_delete', { name: a, tab: tab.id }).catch((e) => { if (e === 'ai-typed') toast(tr('pass.aiTyped')); });
    } else if (cmd === 'autopass') {
      // c = protocollo, d = host (m.sh recenti); senza, si resta sul riconoscimento generico
      const ssh = c === 'ssh' && d;
      Object.assign(st, {
        name: a, user: b, proto: c,
        prompt: ssh ? sshPassPrompt(b, d) : PASS_PROMPT,
        until: Date.now() + (ssh ? 60_000 : 45_000), passSent: false, userSent: false,
      });
    } else if (cmd === 'xfer') {
      // `m get <sessione> <remoto> [cartella]` / `m put <sessione> <locale> [remoto]`
      const p1 = c ? b64decode(c) : '';
      const p2 = d ? b64decode(d) : '';
      if (a === 'get') queueDownload(b, p1, p2 || null, tab);
      else if (a === 'put') queueUpload(b, p1, p2, tab);
    } else if (cmd === 'session') {
      sessionStarted(tab, a, b, c, d, rest[0]);
    } else if (cmd === 'tabcolor') {
      // `m color`: nuovo colore della sessione, sostituisce quello scelto col clic destro
      if (settings.tabStyles[a]) { delete settings.tabStyles[a].color; saveSettings(settings); }
      for (const t of tabs) if (t.sessionName === a) t.color = /^#[0-9a-f]{6}$/i.test(b) ? b : null;
      renderTabs();
    } else if (cmd === 'session-end') {
      sessionEnded(tab);
    } else if (cmd === 'autopass-off') {
      st.name = null;
    }
    return true;
  });

  const check = () => {
    if (!st.name) return;
    if (Date.now() > st.until) { st.name = null; return; }
    const buf = term.buffer.active;
    const line = buf.getLine(buf.baseY + buf.cursorY)?.translateToString(true) || '';
    if (!st.passSent && st.prompt.test(line)) {
      st.passSent = true; // una sola volta: se è sbagliata la scrivi tu, niente blocchi account
      const name = st.name;
      st.name = null;
      tauri.invoke('vault_get', { name, tab: tab.id }).then((pw) => {
        if (pw == null) return;
        tauri.invoke('pty_write', { id: tab.id, data: `${pw}\r` });
        toast(tr('pass.autofilled', { name }));
      }).catch((e) => { if (e === 'ai-typed') toast(tr('pass.aiTyped')); });
    } else if (!st.userSent && st.user && st.proto !== 'ssh' && USER_PROMPT.test(line)) {
      st.userSent = true; // telnet: prima chiede l'utente
      tauri.invoke('pty_write', { id: tab.id, data: `${st.user}\r` });
    }
  };
  return { check };
}

// ---------- registrazione sessioni ----------
let logDefaultDir = 'C:\\Users\\utente\\Documents\\LightTerm\\Log';
const memoryLogs = []; // solo anteprima nel browser
const logDir = () => (settings.log.dir || '').trim() || logDefaultDir;

function makeWriter() {
  if (!tauri) {
    const entry = { path: '', text: '' };
    return {
      open: async (name, ts, header) => {
        entry.path = `${logDir()}\\${name.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')}_${ts}.log`;
        entry.text = header;
        memoryLogs.push(entry);
        return { path: entry.path };
      },
      write: async (t) => { entry.text += t; },
      close: async (f) => { entry.text += f; },
    };
  }
  let id = null;
  return {
    open: async (name, ts, header) => {
      const r = await tauri.invoke('log_open', { dir: logDir(), tabName: name, timestamp: ts, header });
      id = r.id;
      return r;
    },
    write: (text) => tauri.invoke('log_write', { id, text }).catch((e) => toast(tr('rec.error', { error: e }))),
    close: (footer) => tauri.invoke('log_close', { id, footer }).catch(() => {}),
  };
}

async function startRecording(tab) {
  if (tab.rec) return;
  const rec = new SessionRecorder(tab.term, makeWriter(), settings.log);
  tab.rec = rec; // subito, per evitare doppi avvii
  try {
    const path = await rec.start(tab.title || 'sessione');
    toast(tr('rec.started', { file: path.split(/[\\/]/).pop() }));
  } catch (e) {
    tab.rec = null;
    toast(tr('rec.failed', { error: e }));
  }
  renderTabs();
}

async function stopRecording(tab, reason) {
  const rec = tab.rec;
  if (!rec) return;
  tab.rec = null;
  renderTabs();
  await rec.stop(reason);
  toast(tr('rec.saved', { file: rec.path.split(/[\\/]/).pop() }));
}

function toggleRecording(tab = active) {
  if (!tab) return;
  if (tab.rec) stopRecording(tab);
  else startRecording(tab);
}

function activate(tab) {
  active = tab;
  for (const t of tabs) t.el.classList.toggle('visible', t === tab);
  renderTabs();
  tabsEl.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  renderLeds();
  updateXferVisibility();
  if (typeof syncSearchUi === 'function' && sbar) {
    if (searchOpen()) sq.value = tab.search.opts.query;
    syncSearchUi();
  }
  requestAnimationFrame(() => { fitTab(tab); tab.term.focus(); });
}

function closeTab(tab) {
  const i = tabs.indexOf(tab);
  if (i < 0) return;
  if (tab.rec) stopRecording(tab, tr('rec.tabClosed'));
  if (tauri && tab.id) tauri.invoke('pty_kill', { id: tab.id }).catch(() => {}); // anche a processo finito: libera l'output tenuto per MCP
  tab.search.dispose();
  for (const x of xferQueue) if (x.tab === tab) x.tab = null;
  tab.term.dispose();
  tab.el.remove();
  tabs.splice(i, 1);
  if (!tabs.length) { newTab(); return; }
  if (active === tab) activate(tabs[Math.min(i, tabs.length - 1)]);
  else renderTabs();
}

function cycle(dir) {
  if (tabs.length < 2) return;
  const i = (tabs.indexOf(active) + dir + tabs.length) % tabs.length;
  activate(tabs[i]);
}

// i nomi interni (italiani) sono quelli salvati in sessions.conf da m
const TAB_COLORS = [
  ['rosso', '#f14c4c'], ['arancio', '#ff9f1c'], ['giallo', '#e5c32a'], ['verde', '#3ccf6e'],
  ['azzurro', '#2fb3ff'], ['blu', '#5b7cfa'], ['viola', '#b36cf5'], ['rosa', '#ff5fa8'],
];

/** Nome mostrato: quello scelto da te, altrimenti quello automatico. */
const tabLabel = (t) => t.customTitle || t.title;

/** Stile salvato per la sessione di m (nome e colore ricordati tra un avvio e l'altro). */
function sessionStyle(t) {
  return t.sessionName ? (settings.tabStyles[t.sessionName] ||= {}) : null;
}
function saveTabStyle(t) {
  const st = sessionStyle(t);
  if (!st) return;
  st.title = t.customTitle || undefined;
  st.color = t.color || undefined;
  if (!st.title && !st.color && typeof st.ml !== 'boolean') delete settings.tabStyles[t.sessionName];
  saveSettings(settings);
}
function applySessionStyle(t) {
  const st = t.sessionName && settings.tabStyles[t.sessionName];
  if (!st) return;
  if (st.title) t.customTitle = st.title;
  if (st.color) t.color = st.color;
  if (typeof st.ml === 'boolean') t.ml = st.ml; // ultimo stato del LED ML per questa sessione
}

/** LED ML iniziale per una scheda che non è (o non è più) una sessione di m. */
function profileMl(t) {
  const v = settings.profileMl?.[t.profile?.id];
  return typeof v === 'boolean' ? v : settings.pasteConfirm;
}

/** `m` ha aperto una sessione nella scheda: nome, colore, LED ricordati. */
function sessionStarted(t, name, hex, ka, ar, old) {
  t.sessionName = name;
  t.title = name;
  t.remoteCwd = null;
  t.color = /^#[0-9a-f]{6}$/i.test(hex) ? hex : null; // colore scelto in `m add`
  // KA e AR arrivano da sessions.conf: contengono già l'ultima modifica fatta con i LED
  t.ka = ka !== '0';
  t.ar = ar !== '0';
  // compatibilità con apparati vecchi: '1' = algoritmi deboli riattivati, 'p' = client legacy (plink)
  t.old = old === '1' || old === 'p' ? old : null;
  t.ml = settings.pasteConfirm; // prima apertura: valore predefinito
  applySessionStyle(t); // nome/colore del clic destro e LED ML ricordati per questa sessione
  pushTabState(t);
  renderLeds();
  renderTabs();
}

function sessionEnded(t) {
  t.sessionName = null;
  t.old = null;
  t.customTitle = null;
  t.color = null;
  t.ml = profileMl(t);
  renderLeds();
  renderTabs();
}

function renameTab(t, labelEl) {
  const input = document.createElement('input');
  input.className = 'tab-rename';
  input.value = tabLabel(t);
  labelEl.replaceWith(input);
  let done = false;
  // il fuoco va dato dopo che l'attivazione della scheda ha finito di spostarlo sul terminale
  setTimeout(() => {
    input.focus();
    input.select();
    input.onblur = () => finish(true);
  }, 80);
  const finish = (save) => {
    if (done) return;
    done = true;
    if (save) {
      const v = input.value.trim();
      t.customTitle = v && v !== t.title ? v : null; // vuoto = torna al nome automatico
      saveTabStyle(t);
    }
    renderTabs();
    t.term.focus();
  };
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  };
  input.onclick = (e) => e.stopPropagation();
  input.ondblclick = (e) => e.stopPropagation();
}

function openTabMenu(t, x, y) {
  const m = $('#tab-menu');
  m.innerHTML = `
    <button data-a="rename">${tr('tab.menu.rename')} <span>${tr('tab.menu.renameKey')}</span></button>
    <div class="tm-colors">${TAB_COLORS.map(([n, c]) => `<i title="${tr(`color.${n}`)}" data-c="${c}" style="background:${c}"
      class="${t.color === c ? 'sel' : ''}"></i>`).join('')}</div>
    <button data-a="nocolor" ${t.color ? '' : 'disabled'}>${tr('tab.menu.noColor')}</button>
    ${t.customTitle ? `<button data-a="autoname">${tr('tab.menu.autoName')}</button>` : ''}
    <hr><button data-a="close">${tr('tab.menu.close')} <span>Ctrl+Shift+W</span></button>
    ${t.sessionName ? `<div class="hint">${esc(tr('tab.menu.remembered', { name: t.sessionName }))}</div>` : ''}`;
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.min(x, window.innerWidth - r.width - 6)}px`;
  m.style.top = `${Math.min(y, window.innerHeight - r.height - 6)}px`;
  m.onclick = (e) => {
    e.stopPropagation();
    const c = e.target.closest('[data-c]')?.dataset.c;
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (c) { t.color = c; saveTabStyle(t); }
    else if (a === 'nocolor') { t.color = null; saveTabStyle(t); }
    else if (a === 'autoname') { t.customTitle = null; saveTabStyle(t); }
    else if (a === 'close') { m.hidden = true; closeTab(t); return; }
    else if (a === 'rename') {
      m.hidden = true;
      renderTabs();
      const el = [...tabsEl.children][tabs.indexOf(t)]?.querySelector('span');
      if (el) renameTab(t, el);
      return;
    } else return;
    m.hidden = true;
    renderTabs();
  };
}
document.addEventListener('click', () => { $('#tab-menu').hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#tab-menu').hidden = true; });

// ---------- LED della sessione: keepalive (KA) e riconnessione automatica (AR) ----------
const ledsEl = $('#session-leds');

/** Scrive lo stato per lo script `m` (che lo legge alla connessione e quando la connessione cade). */
function pushTabState(t) {
  if (tauri && t.token) tauri.invoke('tab_state', { token: t.token, ka: !!t.ka, ar: !!t.ar }).catch(() => {});
}

function renderLeds() {
  const t = active;
  ledsEl.hidden = !t;
  if (!t) return;
  const ses = !!t.sessionName; // KA e AR solo per le sessioni aperte con m
  ledsEl.querySelector('[data-led=ka]').hidden = !ses;
  ledsEl.querySelector('[data-led=ar]').hidden = !ses;
  ledsEl.querySelector('[data-led=ka]').classList.toggle('on', !!t.ka);
  ledsEl.querySelector('[data-led=ar]').classList.toggle('on', !!t.ar);
  ledsEl.querySelector('[data-led=ml]').classList.toggle('on', !!t.ml);
  ledsEl.querySelector('[data-led=ml]').title = tr(t.ml ? 'led.ml.on' : 'led.ml.off');
  ledsEl.querySelector('[data-led=ka]').title = tr(t.ka ? 'led.ka.on' : 'led.ka.off');
  ledsEl.querySelector('[data-led=ar]').title = tr(t.ar ? 'led.ar.on' : 'led.ar.off');
  const old = ledsEl.querySelector('[data-led=old]');
  old.hidden = !(ses && t.old);
  old.title = t.old === 'p' ? tr('led.oldPlink') : tr('led.old');
  // sotto la barra di ricerca (o l'etichetta della ricerca fissata), se visibili
  const bar = !$('#search').hidden ? $('#search') : (!$('#search-chip').hidden ? $('#search-chip') : null);
  ledsEl.style.top = bar ? `${bar.offsetTop + bar.offsetHeight + 6}px` : '6px';
}

function toggleLed(t, which) {
  if (!t) return;
  if (which === 'ml') {
    t.ml = !t.ml;
    renderLeds();
    // ricordato per la sessione di m, oppure per il tipo di shell (Linux, PowerShell, ...)
    if (t.sessionName) {
      sessionStyle(t).ml = t.ml;
      saveTabStyle(t);
    } else if (t.profile?.id) {
      settings.profileMl = { ...settings.profileMl, [t.profile.id]: t.ml };
      saveSettings(settings);
    }
    const who = t.sessionName ? tr('led.whoSession', { name: t.sessionName }) : (t.profile?.name || tr('led.whoShell'));
    toast(tr(t.ml ? 'led.ml.toastOn' : 'led.ml.toastOff', { who }));
    return;
  }
  if (!t.sessionName) { toast(tr('led.onlySessions')); return; }
  t[which] = !t[which];
  pushTabState(t);
  renderLeds();
  // ricordato nella sessione: le prossime aperture (anche dopo il riavvio) partono così
  if (tauri) {
    tauri.invoke('session_set_opts', { name: t.sessionName, ka: which === 'ka' ? t.ka : null, ar: which === 'ar' ? t.ar : null })
      .catch((e) => toast(tr('led.saveError', { error: e })));
  }
  if (which === 'ka') toast(tr(t.ka ? 'led.ka.toastOn' : 'led.ka.toastOff', { name: t.sessionName }));
  else toast(tr(t.ar ? 'led.ar.toastOn' : 'led.ar.toastOff', { name: t.sessionName }));
}
ledsEl.addEventListener('click', (e) => {
  const led = e.target.closest('[data-led]');
  if (led) toggleLed(active, led.dataset.led);
  active?.term.focus();
});

// ---------- incolla di più righe: conferma e modifica prima di inviare ----------
const pasteDlg = $('#paste-dlg');
const pasteArea = $('#paste-text');
let pasteTarget = null;

function pasteInto(t, text) {
  const body = text.replace(/\r\n?/g, '\n');
  if (!t.ml || !body.replace(/\n+$/, '').includes('\n') && !body.endsWith('\n')) {
    t.term.paste(text);
    return;
  }
  pasteTarget = t;
  pasteArea.value = body;
  updatePasteInfo();
  pasteDlg.showModal();
  pasteArea.focus();
  pasteArea.setSelectionRange(0, 0);
  pasteArea.scrollTop = 0;
}

function updatePasteInfo() {
  const v = pasteArea.value;
  const lines = v.replace(/\n$/, '').split('\n').length;
  $('#paste-title').textContent = tn('paste.title', lines, { tab: tabLabel(pasteTarget) });
  $('#paste-warn').hidden = !/\n/.test(v);
  pasteArea.rows = Math.min(Math.max(lines + 1, 4), 18);
}

function finishPaste(mode) {
  const t = pasteTarget;
  pasteDlg.close();
  pasteTarget = null;
  if (!t || !mode) { t?.term.focus(); return; }
  const text = pasteArea.value;
  if (text) t.term.paste(text);
  t.term.focus();
}

pasteArea.addEventListener('input', updatePasteInfo);
pasteArea.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); finishPaste('all'); }
});
$('#paste-ok').onclick = (e) => { e.preventDefault(); finishPaste('all'); };
$('#paste-cancel').onclick = (e) => { e.preventDefault(); finishPaste(null); };
pasteDlg.addEventListener('cancel', (e) => { e.preventDefault(); finishPaste(null); }); // Esc

// ---------- trasferimento file (scp) con le sessioni di m ----------
let downloadDefault = 'C:\\Users\\utente\\Downloads';
const xferDir = () => (settings.transfer.dir || '').trim() || downloadDefault;
const xferBox = $('#xfers');
const xferQueue = [];
let xferBusy = false;
const baseName = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;

/** Cartella del server per i percorsi relativi ('' = home). */
function remoteDirFor(t) {
  const cwd = t?.remoteCwd;
  if (!cwd || cwd === '~') return '';
  if (cwd.startsWith('~/')) return cwd.slice(2);
  return cwd;
}

/** Percorso sul server di un nome selezionato nel terminale. */
function remotePathFor(t, sel) {
  let s = sel.trim().replace(/^['"]|['"]$/g, '').replace(/[*@|=]$/, ''); // suffissi di `ls -F`
  if (s === '~') return '';
  if (s.startsWith('~/')) return s.slice(2);
  if (s.startsWith('/')) return s;
  const dir = remoteDirFor(t);
  return dir ? `${dir.replace(/\/$/, '')}/${s}` : s;
}

function sessionOf(t) {
  if (t?.sessionName) return t.sessionName;
  toast(tr('xfer.needSession'));
  return null;
}

function downloadSelection(t) {
  const sel = t.term.getSelection().trim();
  if (!sel || sel.includes('\n')) { toast(tr('xfer.selectFile')); return; }
  const ses = sessionOf(t);
  if (ses) queueDownload(ses, remotePathFor(t, sel), null, t);
}

function queueDownload(session, remote, localDir, tab = active) {
  if (!remote) { toast(tr('xfer.noFile')); return; }
  confirmXfers([{ dir: 'get', session, remote, localDir: localDir || xferDir(), name: baseName(remote), tab }]);
}

function queueUpload(session, local, remote, tab = active) {
  if (!local) return;
  confirmXfers([{ dir: 'put', session, local, remote: remote ?? '', name: baseName(local), tab }]);
}

function queueUploads(session, locals, remote, tab = active) {
  confirmXfers(locals.map((local) => ({ dir: 'put', session, local, remote: remote ?? '', name: baseName(local), tab })));
}

/** I riquadri di avanzamento si vedono solo nella scheda da cui è partito il trasferimento. */
function updateXferVisibility() {
  for (const x of xferQueue) {
    if (x.el?.isConnected) x.el.hidden = !!x.tab && x.tab !== active;
  }
}

/** Indicatore sulla scheda: trasferimenti in corso o in coda, con la percentuale. */
function tabXferBadge(t) {
  const mine = xferQueue.filter((x) => x.tab === t && (x.state === 'corso' || x.state === 'attesa'));
  if (!mine.length) return null;
  const el = document.createElement('i');
  el.className = 'xfer-badge';
  el.textContent = '⇅';
  el.title = tn('tab.xfers', mine.length);
  return el;
}

// ---------- conferma prima di trasferire: origine e destinazione complete ----------
const xferDlg = $('#xfer-dlg');
let xferPending = null;
let computerName = 'PC';

function fmtSize(n) {
  if (n == null) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i && n < 10 ? 1 : 0)} ${u[i]}`;
}

/** Percorso remoto mostrato: '' = home ("~"), relativo = dentro la home. */
const showRemote = (p) => (!p ? '~' : p.startsWith('/') ? p : `~/${p}`);

async function confirmXfers(items) {
  let sessions = savedSessionsCache;
  if (tauri) { try { sessions = savedSessionsCache = await tauri.invoke('sessions_list'); } catch { /* cache */ } }
  for (const x of items) {
    x.info = sessions.find((s) => s.name === x.session) || { name: x.session, host: '?', user: '', port: '22' };
    if (x.dir === 'get') {
      x.localPath = tauri ? await tauri.invoke('unique_path', { dir: x.localDir, name: x.name }).catch(() => `${x.localDir}\\${x.name}`)
        : `${x.localDir}\\${x.name}`;
    } else if (tauri) {
      x.local_ = await tauri.invoke('local_info', { path: x.local }).catch(() => null);
      if (x.local_?.full) x.local = x.local_.full;
    }
  }
  const missing = items.filter((x) => x.dir === 'put' && x.local_ && !x.local_.exists);
  if (missing.length) toast(tr('xfer.notFound', { names: missing.map((x) => x.name).join(', ') }));
  const ok = items.filter((x) => !missing.includes(x));
  if (!ok.length) return;
  xferPending = ok;
  renderXferConfirm(ok);
  xferDlg.showModal();
  $('#xfer-go').focus();
}

function renderXferConfirm(items) {
  const x0 = items[0];
  const host = (x) => `${x.info.user ? `${x.info.user}@` : ''}${x.info.host}${x.info.port && x.info.port !== '22' ? `:${x.info.port}` : ''}`;
  const get = x0.dir === 'get';
  $('#xfer-title').textContent = get
    ? tn('xfer.askGet', items.length, { session: x0.session })
    : (items.length > 1 ? tn('xfer.askPut', items.length, { session: x0.session })
      : tr(x0.local_?.isDir ? 'xfer.askPutDir' : 'xfer.askPutFile', { session: x0.session }));
  const total = items.reduce((a, x) => a + (x.local_?.size || 0), 0);
  const rows = items.map((x) => {
    const src = get ? showRemote(x.remote) : x.local;
    const dst = get ? x.localPath : `${showRemote(x.remote).replace(/\/$/, '')}/${x.name}`;
    const size = !get && x.local_ ? ` <small>${fmtSize(x.local_.size)}${x.local_.isDir ? ` · ${tr('xfer.files', { n: x.local_.files })}` : ''}</small>` : '';
    const renamed = get && baseName(x.localPath) !== x.name ? ` <small class="warn">${tr('xfer.renamed')}</small>` : '';
    return `<li><code>${esc(src)}</code>${size}<span class="xc-arrow">→</span><code>${esc(dst)}</code>${renamed}</li>`;
  }).join('');
  const srcHost = get ? `${x0.session} · ${host(x0)}` : tr('xfer.thisPc', { pc: computerName });
  const dstHost = get ? tr('xfer.thisPc', { pc: computerName }) : `${x0.session} · ${host(x0)}`;
  $('#xfer-body').innerHTML = `
    <div class="xc-grid">
      <span>${tr('xfer.source')}</span><b>${esc(srcHost)}</b>
      <span>${tr('xfer.dest')}</span><b>${esc(dstHost)}</b>
      ${!get && total ? `<span>${tr('xfer.size')}</span><b>${fmtSize(total)}</b>` : ''}
    </div>
    <ul class="xc-list">${rows}</ul>
    ${get ? `<div class="xc-dir"><span>${tr('xfer.folder')}</span><code>${esc(x0.localDir)}</code>
      <button type="button" id="xfer-chdir">${tr('xfer.changeFolder')}</button></div>` : ''}
    ${!get ? `<p class="hint">${tr('xfer.overwrite')}</p>` : ''}`;
  const ch = $('#xfer-chdir');
  if (ch) ch.onclick = () => changeXferDir(items);
}

/** Download: scegli un'altra cartella di destinazione (solo per questo trasferimento). */
async function changeXferDir(items) {
  if (!tauri) return;
  const dir = await tauri.openDialog({ directory: true, defaultPath: items[0].localDir, title: tr('xfer.destFolder') })
    .catch(() => null);
  if (typeof dir !== 'string') return;
  for (const x of items) {
    x.localDir = dir;
    x.localPath = await tauri.invoke('unique_path', { dir, name: x.name }).catch(() => `${dir}\\${x.name}`);
  }
  renderXferConfirm(items);
  $('#xfer-go').focus();
}

function finishXferConfirm(go) {
  const items = xferPending;
  xferPending = null;
  xferDlg.close();
  if (go && items) for (const x of items) addXfer(x);
  active?.term.focus();
}
$('#xfer-go').onclick = (e) => { e.preventDefault(); finishXferConfirm(true); };
$('#xfer-cancel').onclick = (e) => { e.preventDefault(); finishXferConfirm(false); };
xferDlg.addEventListener('cancel', (e) => { e.preventDefault(); finishXferConfirm(false); });

function addXfer(x) {
  x.id = null;
  x.state = 'attesa';
  x.el = document.createElement('div');
  x.el.className = 'xfer';
  xferBox.appendChild(x.el);
  xferQueue.push(x);
  renderXfer(x);
  updateXferVisibility();
  renderTabs(); // compare il simbolo ⇅ sulla scheda
  runXfers();
}

function renderXfer(x) {
  const arrow = x.dir === 'get' ? '↓' : '↑';
  const where = x.dir === 'get'
    ? `${x.session}:${x.remote || '~'}  →  ${x.localPath ? baseName(x.localPath.replace(/[\\/][^\\/]*$/, '')) : 'Download'}`
    : `PC  →  ${x.session}:${x.remote || '~'}`;
  const pct = x.percent ?? 0;
  let right = '';
  if (x.state === 'attesa') right = `<span class="xf-st">${tr('xfer.queued')}</span>`;
  else if (x.state === 'corso') right = `<span class="xf-st">${pct}%${x.speed ? ` · ${esc(x.speed)}` : ''}${x.eta ? ` · ${esc(x.eta)}` : ''}</span>`;
  else if (x.state === 'ok') right = `<span class="xf-st ok">${tr('xfer.done')}</span>`;
  else right = `<span class="xf-st err">${tr('xfer.error')}</span>`;
  x.el.className = `xfer ${x.state}`;
  x.el.innerHTML = `
    <div class="xf-top"><b class="xf-arrow">${arrow}</b><span class="xf-name" title="${esc(x.name)}">${esc(x.name)}</span>${right}
      <button class="xf-x" title="${tr(x.state === 'corso' || x.state === 'attesa' ? 'common.cancel' : 'common.close')}">✕</button></div>
    <div class="xf-where" title="${esc(where)}">${esc(where)}</div>
    ${x.state === 'corso' ? `<div class="xf-file">${x.file && x.file !== x.name ? esc(x.file) : ''}</div>` : ''}
    ${x.state === 'err' ? `<div class="xf-msg">${esc(x.message || '')}</div>` : `<div class="xf-bar"><i style="width:${x.state === 'ok' ? 100 : pct}%"></i></div>`}
    ${x.state === 'ok' && x.dir === 'get' ? `<div class="xf-act"><button class="xf-open">${tr('common.openFolder')}</button></div>` : ''}`;
  x.el.querySelector('.xf-x').onclick = () => {
    if (x.state === 'corso' && x.id != null && tauri) tauri.invoke('transfer_cancel', { id: x.id });
    if (x.state === 'attesa') { xferQueue.splice(xferQueue.indexOf(x), 1); x.el.remove(); return; }
    if (x.state !== 'corso') x.el.remove();
  };
  const open = x.el.querySelector('.xf-open');
  if (open) open.onclick = () => tauri?.invoke('open_folder', { path: x.localPath.replace(/[\\/][^\\/]*$/, '') });
}

/** Durante il trasferimento cambia solo testo e barra: niente lampeggi, il pulsante ✕ resta cliccabile. */
function updateXferProgress(x) {
  const st = x.el.querySelector('.xf-st');
  const bar = x.el.querySelector('.xf-bar i');
  if (!st || !bar || !x.el.classList.contains('corso')) { renderXfer(x); return; }
  st.textContent = `${x.percent ?? 0}%${x.speed ? ` · ${x.speed}` : ''}${x.eta ? ` · ${x.eta}` : ''}`;
  bar.style.width = `${x.percent ?? 0}%`;
  const f = x.el.querySelector('.xf-file');
  if (f) f.textContent = x.file && x.file !== x.name ? x.file : '';
}

async function runXfers() {
  if (xferBusy) return;
  const x = xferQueue.find((q) => q.state === 'attesa');
  if (!x) return;
  xferBusy = true;
  x.state = 'corso';
  x.percent = 0;
  renderXfer(x);
  try {
    if (!tauri) throw new Error(tr('xfer.previewOnly'));
    if (x.dir === 'get' && !x.localPath) x.localPath = await tauri.invoke('unique_path', { dir: x.localDir, name: x.name });
    const done = new Promise((resolve) => {
      const ch = new tauri.Channel();
      ch.onmessage = (m) => {
        if (m.event === 'progress') {
          Object.assign(x, m.data);
          updateXferProgress(x);
        }
        else if (m.event === 'done') resolve(m.data);
      };
      tauri.invoke('transfer_start', {
        session: x.session, direction: x.dir, remote: x.remote,
        local: x.dir === 'get' ? x.localPath : x.local, onEvent: ch,
      }).then((id) => { x.id = id; }).catch((e) => resolve({ ok: false, message: String(e) }));
    });
    const r = await done;
    x.state = r.ok ? 'ok' : 'err';
    x.message = r.message;
    if (r.ok && x.dir === 'get' && baseName(x.localPath) !== x.name) x.renamed = true;
    appLog(`Trasferimento ${x.dir} ${x.session} ${x.dir === 'get' ? x.remote : x.local}: ${r.ok ? 'ok' : r.message}`);
  } catch (e) {
    x.state = 'err';
    x.message = String(e.message || e);
  }
  renderXfer(x);
  renderTabs(); // toglie o aggiorna l'indicatore sulla scheda
  if (x.state === 'ok') {
    if (x.renamed) toast(tr('xfer.savedAs', { name: baseName(x.localPath) }));
    setTimeout(() => x.el.remove(), 12000);
  }
  xferBusy = false;
  runXfers();
}

// trascina file da Esplora file sulla scheda: caricamento nella cartella corrente del server
const dropOverlay = $('#drop-overlay');
function tabAtPoint(x, y) {
  const els = [...tabsEl.children];
  for (let i = 0; i < els.length; i++) {
    const r = els[i].getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return tabs[i];
  }
  return active;
}
function showDrop(t, count) {
  dropOverlay.hidden = false;
  const ok = !!t?.sessionName;
  dropOverlay.classList.toggle('bad', !ok);
  dropOverlay.querySelector('b').textContent = ok
    ? tn('xfer.dropHere', count, { session: t.sessionName })
    : tr('xfer.dropNo');
  dropOverlay.querySelector('span').textContent = ok
    ? tr('xfer.dropDir', { dir: t.remoteCwd || tr('xfer.dropHome') })
    : tr('xfer.dropHint');
}
if (tauri?.webview) {
  let dragCount = 0;
  tauri.webview.onDragDropEvent((ev) => {
    const p = ev.payload;
    if (p.type === 'leave') { dropOverlay.hidden = true; return; }
    const pos = p.position ? { x: p.position.x / devicePixelRatio, y: p.position.y / devicePixelRatio } : null;
    const t = pos ? tabAtPoint(pos.x, pos.y) : active;
    if (p.type === 'enter') dragCount = p.paths.length;
    if (p.type === 'enter' || p.type === 'over') { showDrop(t, dragCount); return; }
    if (p.type === 'drop') {
      dropOverlay.hidden = true;
      if (!t?.sessionName) { toast(tr('xfer.dropNeedSession')); return; }
      if (t !== active) activate(t);
      const dir = remoteDirFor(t);
      queueUploads(t.sessionName, p.paths, dir ? `${dir.replace(/\/$/, '')}/` : '', t);
    }
  });
}

// ---------- trascinare le schede per cambiarne la posizione ----------
const dropMark = $('#tab-drop');
let tabDrag = null;
tabsEl.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.tab');
  if (!el || e.button !== 0 || e.target.closest('.close, .rec-dot, .tab-rename')) return;
  tabDrag = { t: tabs[[...tabsEl.children].indexOf(el)], el, x0: e.clientX, on: false, to: -1, id: e.pointerId };
});
window.addEventListener('pointermove', (e) => {
  if (!tabDrag) return;
  if (!tabDrag.on) {
    if (Math.abs(e.clientX - tabDrag.x0) < 6) return;
    tabDrag.on = true;
    tabDrag.el.classList.add('dragging');
    document.body.classList.add('tab-dragging');
  }
  // scorrimento automatico vicino ai bordi della barra
  const box = tabsEl.getBoundingClientRect();
  if (e.clientX < box.left + 24) tabsEl.scrollLeft -= 12;
  else if (e.clientX > box.right - 24) tabsEl.scrollLeft += 12;
  // posizione di inserimento: prima della prima scheda il cui centro è a destra del puntatore
  const els = [...tabsEl.children];
  let to = els.length;
  for (let i = 0; i < els.length; i++) {
    const r = els[i].getBoundingClientRect();
    if (e.clientX < r.left + r.width / 2) { to = i; break; }
  }
  tabDrag.to = to;
  const ref = els[Math.min(to, els.length - 1)].getBoundingClientRect();
  const x = (to >= els.length ? ref.right : ref.left) - tabsEl.parentElement.getBoundingClientRect().left;
  dropMark.style.left = `${Math.max(0, x - 1)}px`;
  dropMark.hidden = false;
});
window.addEventListener('pointerup', () => {
  if (!tabDrag) return;
  const d = tabDrag;
  tabDrag = null;
  dropMark.hidden = true;
  document.body.classList.remove('tab-dragging');
  if (!d.on) return;
  d.el.classList.remove('dragging');
  ignoreTabClickUntil = Date.now() + 250; // il clic che segue il trascinamento non attiva la scheda
  const from = tabs.indexOf(d.t);
  let to = d.to;
  if (from < 0 || to < 0) { renderTabs(); return; }
  if (to > from) to--;
  if (to !== from) {
    tabs.splice(from, 1);
    tabs.splice(to, 0, d.t);
  }
  renderTabs();
});
let ignoreTabClickUntil = 0;

let lastTabClick = { t: null, time: 0 };

function renderTabs() {
  syncMcpTabs();
  document.body.classList.toggle('recording', !!active?.rec);
  tabsEl.innerHTML = '';
  for (const t of tabs) {
    if (t === active) t.activity = false;
    const b = document.createElement('div');
    b.className = 'tab' + (t === active ? ' active' : '') + (t.alive ? '' : ' dead') + (t.rec ? ' rec' : '')
      + (t.color ? ' colored' : '');
    if (t.color) b.style.setProperty('--tab-color', t.color);
    const name = tabLabel(t);
    b.title = (t.rec ? `${name}\n${tr('tab.recording', { path: t.rec.path })}` : name)
      + `\n${tr('tab.tooltip')}`;
    if (t.rec) {
      const dot = document.createElement('i');
      dot.className = 'rec-dot';
      dot.title = tr('tab.stopRec');
      dot.onclick = (e) => { e.stopPropagation(); stopRecording(t); };
      b.appendChild(dot);
    }
    const label = document.createElement('span');
    label.textContent = name;
    const x = document.createElement('button');
    x.className = 'close';
    x.textContent = '×';
    x.title = tr('tab.close');
    x.onclick = (e) => { e.stopPropagation(); closeTab(t); };
    b.append(label);
    if (t.activity && settings.activityDot) {
      const n = document.createElement('i');
      n.className = 'act-dot';
      n.title = tr('tab.activity');
      b.append(n);
    }
    const xb = tabXferBadge(t);
    if (xb) b.append(xb);
    b.append(x);
    // doppio clic = rinomina (rilevato a mano: il primo clic ridisegna le schede)
    b.onclick = (e) => {
      if (e.target.closest('.close, .rec-dot, .tab-rename') || Date.now() < ignoreTabClickUntil) return;
      const now = Date.now();
      if (lastTabClick.t === t && now - lastTabClick.time < 400) {
        lastTabClick.t = null;
        const el = [...tabsEl.children][tabs.indexOf(t)]?.querySelector('span');
        if (el) renameTab(t, el);
        return;
      }
      lastTabClick = { t, time: now };
      if (t !== active) activate(t);
    };
    b.onauxclick = (e) => { if (e.button === 1) closeTab(t); };
    b.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); openTabMenu(t, e.clientX, e.clientY); };
    tabsEl.appendChild(b);
  }
}

/** Nuovo output in una scheda non in primo piano: accende il pallino neon. */
function markActivity(t) {
  if (t === active || t.activity || !settings.activityDot) return;
  if (Date.now() - (t.quietUntil || 0) < 0) return; // ridisegni dovuti al ridimensionamento
  t.activity = true;
  renderTabs();
}

async function toggleFullscreen() {
  if (tauri) {
    const w = tauri.appWindow;
    await w.setFullscreen(!(await w.isFullscreen())).catch(() => {});
  } else if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
  setTimeout(() => (active && fitTab(active)), 150);
}

let zoomToastTimer;
function zoom(d) {
  clearTimeout(zoomToastTimer);
  zoomToastTimer = setTimeout(() => toast(tr('term.fontSize', { size: settings.fontSize })), 60);
  settings.fontSize = d === 0 ? DEFAULTS.fontSize : Math.max(7, Math.min(40, settings.fontSize + d));
  saveSettings(settings);
  applyToAll();
}

async function applyToAll() {
  applyChrome();
  await ensureFontLoaded(settings.fontFamily);
  const o = xtermOptions();
  for (const t of tabs) {
    for (const k of ['fontFamily', 'fontSize', 'lineHeight', 'cursorStyle', 'cursorBlink', 'scrollback', 'theme']) {
      t.term.options[k] = o[k];
    }
    t.hl.configure(settings, currentTheme().type === 'light');
  }
  if (active) requestAnimationFrame(() => fitTab(active));
}

// ---------- ricerca (Ctrl+Shift+F) ----------
const sbar = $('#search');
const sq = $('#f-q');
const searchOpen = () => !sbar.hidden;

function syncSearchUi() {
  const st = active?.search;
  if (!st) return;
  for (const [id, key] of [['#f-case', 'caseSensitive'], ['#f-word', 'wholeWord'], ['#f-regex', 'regex']]) {
    $(id).classList.toggle('on', !!st.opts[key]);
  }
  $('#f-pin').classList.toggle('on', st.pinned);
  sq.classList.toggle('bad', !!st.error);
  sq.title = st.error ? tr('search.badRegex', { error: st.error }) : '';
  updateCount();
  // promemoria quando la barra è chiusa ma l'evidenziazione resta attiva
  const chip = $('#search-chip');
  const showChip = !searchOpen() && st.pinned && !!st.re;
  chip.hidden = !showChip;
  if (showChip) chip.querySelector('span').textContent = st.opts.regex ? `/${st.opts.query}/` : st.opts.query;
  renderLeds(); // i LED si spostano sotto la barra di ricerca
}

function updateCount() {
  const st = active?.search;
  const el = $('#f-count');
  if (!st || !st.re) { el.textContent = st?.error ? 'regex?' : ''; return; }
  const n = st.collect().length;
  el.textContent = n ? `${st.index >= 0 ? Math.min(st.index + 1, n) : '–'}/${n}${n > 20000 ? '+' : ''}` : tr('search.none');
  el.classList.toggle('none', !n);
}

let countTimer;
function scheduleCount() {
  clearTimeout(countTimer);
  countTimer = setTimeout(updateCount, 300);
}

function openSearch() {
  if (!active) return;
  const st = active.search;
  const sel = active.term.getSelection();
  if (sel && !sel.includes('\n') && sel.length < 200) {
    sq.value = st.opts.regex ? sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : sel;
    st.update({ query: sq.value });
  } else {
    sq.value = st.opts.query;
  }
  sbar.hidden = false;
  sq.focus();
  sq.select();
  syncSearchUi();
}

function closeSearch() {
  sbar.hidden = true;
  const st = active?.search;
  if (st && !st.pinned) st.clear();
  syncSearchUi();
  active?.term.focus();
}

function searchGo(dir) {
  const t = active;
  if (!t) return;
  t.ignoreSelUntil = Date.now() + 400;
  const m = t.search.go(dir);
  updateCount();
  if (!m && t.search.re) sq.classList.add('shake');
  setTimeout(() => sq.classList.remove('shake'), 300);
}

let typeTimer;
sq.addEventListener('input', () => {
  clearTimeout(typeTimer);
  typeTimer = setTimeout(() => { active?.search.update({ query: sq.value }); syncSearchUi(); }, 120);
});
sq.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    clearTimeout(typeTimer);
    // ricalcola solo se il testo è cambiato, altrimenti si perde la posizione corrente
    if (active && active.search.opts.query !== sq.value) { active.search.update({ query: sq.value }); syncSearchUi(); }
    searchGo(e.shiftKey ? -1 : 1);
  }
  else if (e.key === 'F3') { e.preventDefault(); searchGo(e.shiftKey ? -1 : 1); }
  else if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
  else if (e.altKey && ['c', 'w', 'r', 'p'].includes(e.key.toLowerCase())) {
    e.preventDefault();
    $({ c: '#f-case', w: '#f-word', r: '#f-regex', p: '#f-pin' }[e.key.toLowerCase()]).click();
  }
});
for (const [id, key] of [['#f-case', 'caseSensitive'], ['#f-word', 'wholeWord'], ['#f-regex', 'regex']]) {
  $(id).onclick = () => {
    const st = active?.search;
    if (!st) return;
    st.update({ [key]: !st.opts[key], query: sq.value });
    syncSearchUi();
    sq.focus();
  };
}
$('#f-pin').onclick = () => {
  if (!active) return;
  active.search.pinned = !active.search.pinned;
  syncSearchUi();
  toast(tr(active.search.pinned ? 'search.pinOn' : 'search.pinOff'));
  sq.focus();
};
$('#f-prev').onclick = () => { searchGo(-1); sq.focus(); };
$('#f-next').onclick = () => { searchGo(1); sq.focus(); };
$('#f-close').onclick = () => closeSearch();
$('#search-chip').onclick = (e) => {
  if (e.target.closest('button')) {
    active.search.pinned = false;
    active.search.clear();
    syncSearchUi();
    return;
  }
  openSearch();
};

// ---------- menu nuove schede ----------
let savedSessionsCache = [];
// stessi colori dello script `m` (nome -> codice)
const SESSION_COLORS = { rosso: '#f14c4c', arancio: '#ff9f1c', giallo: '#e5c32a', verde: '#3ccf6e',
  azzurro: '#2fb3ff', blu: '#5b7cfa', viola: '#b36cf5', rosa: '#ff5fa8' };
const sessionColorHex = (c) => SESSION_COLORS[c] || (/^#[0-9a-f]{6}$/i.test(c) ? c : null);
function renderProfileMenu() {
  const menu = $('#profile-menu');
  menu.innerHTML = '';
  const filter = document.createElement('input');
  filter.className = 'pm-filter';
  filter.placeholder = tr('pm.filter');
  filter.hidden = profiles.length < 8;
  const list = document.createElement('div');
  list.className = 'pm-list';
  const draw = () => {
    const q = filter.value.trim().toLowerCase();
    list.innerHTML = '';
    const shown = profiles.filter((x) => !q || x.name.toLowerCase().includes(q));
    const groups = [
      [tr('pm.shells'), shown.filter((p) => p.kind !== 'session')],
      [tr('pm.sessions'), shown.filter((p) => p.kind === 'session')],
    ];
    for (const [title, items] of groups) {
      if (!items.length) continue;
      const h = document.createElement('div');
      h.className = 'pm-group';
      h.textContent = title;
      list.appendChild(h);
      for (const p of items) {
        const b = document.createElement('button');
        const info = p.kind === 'session' ? savedSessionsCache.find((x) => x.name === p.name) : null;
        const color = info?.color && sessionColorHex(info.color);
        const dot = document.createElement('i');
        dot.className = 'pm-dot';
        if (color) dot.style.background = color;
        else if (p.kind === 'session') dot.classList.add('none');
        else dot.classList.add('shell');
        const name = document.createElement('span');
        name.textContent = p.name;
        b.append(dot, name);
        if (info) {
          const d = document.createElement('small');
          d.textContent = `${info.user ? `${info.user}@` : ''}${info.host}`;
          b.append(d);
          b.title = `${info.proto} ${info.user ? `${info.user}@` : ''}${info.host}:${info.port}`;
        }
        b.onclick = () => { menu.hidden = true; newTab(p); };
        list.appendChild(b);
      }
    }
  };
  filter.oninput = draw;
  filter.onclick = (e) => e.stopPropagation();
  filter.onkeydown = (e) => {
    if (e.key === 'Enter') list.querySelector('button')?.click();
    if (e.key === 'Escape') { menu.hidden = true; active?.term.focus(); }
  };
  draw();
  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.textContent = tr('pm.hint');
  menu.append(filter, list, hint);
}

$('#new-tab').onclick = () => newTab();
// Alt + rotellina (ovunque nella finestra): giù = scheda successiva, su = precedente
let altWheelAt = 0;
window.addEventListener('wheel', (e) => {
  if (!e.altKey || e.ctrlKey || !settings.altArrowTabs || tabs.length < 2) return;
  e.preventDefault();
  e.stopPropagation();
  const now = Date.now();
  if (now - altWheelAt < 140) return; // un cambio per scatto (touchpad e rotelline veloci)
  altWheelAt = now;
  cycle(e.deltaY > 0 || e.deltaX > 0 ? 1 : -1);
}, { passive: false, capture: true });

// rotellina sulla barra = scorrimento orizzontale delle schede
tabsEl.addEventListener('wheel', (e) => {
  const d = e.deltaY || e.deltaX;
  if (!d) return;
  e.preventDefault();
  tabsEl.scrollLeft += d;
}, { passive: false });

// barra di scorrimento sotto le schede (compare solo se le schede non ci stanno)
const track = $('#tabs-track');
const thumb = $('#tabs-thumb');
function updateTabsSlider() {
  const { scrollWidth: sw, clientWidth: cw, scrollLeft: sl } = tabsEl;
  const overflow = sw > cw + 1;
  track.hidden = !overflow;
  if (!overflow) return;
  const tw = track.clientWidth;
  const w = Math.max(28, (cw / sw) * tw);
  thumb.style.width = `${w}px`;
  thumb.style.transform = `translateX(${(sl / (sw - cw)) * (tw - w)}px)`;
}
tabsEl.addEventListener('scroll', updateTabsSlider);
new ResizeObserver(updateTabsSlider).observe(tabsEl);
new MutationObserver(updateTabsSlider).observe(tabsEl, { childList: true });
thumb.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  thumb.setPointerCapture(e.pointerId);
  const startX = e.clientX;
  const startScroll = tabsEl.scrollLeft;
  const ratio = (tabsEl.scrollWidth - tabsEl.clientWidth) / (track.clientWidth - thumb.offsetWidth);
  tabsEl.style.scrollBehavior = 'auto';
  const move = (ev) => { tabsEl.scrollLeft = startScroll + (ev.clientX - startX) * ratio; };
  const up = () => {
    thumb.removeEventListener('pointermove', move);
    thumb.removeEventListener('pointerup', up);
    tabsEl.style.scrollBehavior = '';
  };
  thumb.addEventListener('pointermove', move);
  thumb.addEventListener('pointerup', up);
});
track.addEventListener('pointerdown', (e) => {
  if (e.target !== track) return;
  const r = track.getBoundingClientRect();
  const frac = (e.clientX - r.left) / r.width;
  tabsEl.scrollLeft = frac * (tabsEl.scrollWidth - tabsEl.clientWidth);
});

// ---------- finestra senza cornice: pulsanti riduci / ingrandisci / chiudi ----------
async function syncMaxIcon() {
  if (!tauri) return;
  const max = await tauri.appWindow.isMaximized().catch(() => false);
  $('#win-max').title = tr(max ? 'win.restore' : 'win.max');
  $('#win-max').innerHTML = max
    ? '<svg width="10" height="10" viewBox="0 0 10 10"><path d="M2.5 2.5V.5h7v7h-2" fill="none" stroke="currentColor"/><rect x="0.5" y="2.5" width="7" height="7" fill="none" stroke="currentColor"/></svg>'
    : '<svg width="10" height="10" viewBox="0 0 10 10"><rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor"/></svg>';
}
$('#win-min').onclick = () => tauri?.appWindow.minimize();
$('#win-max').onclick = async () => { await tauri?.appWindow.toggleMaximize(); syncMaxIcon(); };
$('#win-close').onclick = () => tauri?.appWindow.close();
if (tauri) {
  tauri.appWindow.onResized(() => syncMaxIcon());
  syncMaxIcon();
}
$('#new-tab-menu').onclick = async (e) => {
  e.stopPropagation();
  const m = $('#profile-menu');
  if (m.hidden && tauri) {
    // ricarica l'elenco: le sessioni create con `m add` compaiono subito
    try {
      [profiles, savedSessionsCache] = await Promise.all([tauri.invoke('list_profiles').then(localizeProfiles), tauri.invoke('sessions_list')]);
      renderProfileMenu();
    } catch { /* elenco precedente */ }
  }
  m.hidden = !m.hidden;
  if (!m.hidden) {
    // il menu non deve uscire dalla finestra
    const btn = $('#new-tab-menu').getBoundingClientRect();
    m.style.left = '0px';
    const r = m.getBoundingClientRect();
    const over = r.right - (window.innerWidth - 8);
    if (over > 0) m.style.left = `${-over}px`;
    m.style.maxHeight = `${window.innerHeight - btn.bottom - 12}px`;
    const f = m.querySelector('.pm-filter');
    if (f && !f.hidden) { f.value = ''; f.dispatchEvent(new Event('input')); f.focus(); }
  }
};
document.addEventListener('click', () => { $('#profile-menu').hidden = true; });

// ---------- impostazioni ----------
const dlg = $('#settings');

async function fillFontSelect(extra = []) {
  const sel = $('#s-font');
  const system = detectSystemFonts();
  const groups = [
    [tr('set.fontsBundled'), BUNDLED_FONTS],
    [tr('set.fontsSystem'), [...new Set([...system, ...extra])].filter((f) => !BUNDLED_FONTS.includes(f)).sort()],
  ];
  sel.innerHTML = '';
  for (const [label, list] of groups) {
    if (!list.length) continue;
    const og = document.createElement('optgroup');
    og.label = label;
    for (const f of list) {
      const o = document.createElement('option');
      o.value = f;
      o.textContent = f;
      o.style.fontFamily = `"${f}", monospace`;
      og.appendChild(o);
    }
    sel.appendChild(og);
  }
  if (![...sel.options].some((o) => o.value === settings.fontFamily)) {
    const o = document.createElement('option');
    o.value = o.textContent = settings.fontFamily;
    sel.appendChild(o);
  }
  sel.value = settings.fontFamily;
  updatePreview();
}

function updatePreview() {
  const f = $('#s-font').value;
  const p = $('#font-preview');
  p.style.fontFamily = `"${f}", monospace`;
  p.style.fontSize = `${$('#s-size').value}px`;
}

// nomi dei gruppi: quelli predefiniti (anche i vecchi in italiano) seguono la lingua
const OLD_GROUP_NAMES = ['Errori', 'OK', 'Attenzione'];
function groupName(g, i) {
  if (g.name && !OLD_GROUP_NAMES.includes(g.name)) return g.name;
  return tr(['set.hlRed', 'set.hlGreen', 'set.hlOrange'][i] || 'set.hl');
}

function renderGroups() {
  const box = $('#hl-groups');
  box.innerHTML = '';
  settings.highlight.groups.forEach((g, i) => {
    const row = document.createElement('div');
    row.className = 'hl-group';
    row.innerHTML = `
      <div class="hl-head">
        <input type="color" value="${g.color}" data-i="${i}" class="hl-color">
        <input type="text" value="${esc(groupName(g, i))}" data-i="${i}" class="hl-name">
      </div>
      <textarea data-i="${i}" class="hl-words" rows="3" spellcheck="false"></textarea>`;
    row.querySelector('textarea').value = g.words.join(', ');
    row.querySelector('textarea').style.color = g.color;
    box.appendChild(row);
  });
}

// ---------- sessioni salvate e password (impostazioni) ----------
async function renderSavedSessions() {
  const box = $('#saved-sessions');
  let list = [];
  if (tauri) { try { list = await tauri.invoke('sessions_list'); } catch { /* nessuna */ } }
  else list = window.__demoSessions || [];
  if (!list.length) {
    box.innerHTML = `<p class="hint">${tr('set.noSessions')}</p>`;
    return;
  }
  box.innerHTML = '';
  for (const ss of list) {
    const row = document.createElement('div');
    row.className = 'ss-row';
    const auth = ss.auth === 'key' ? 'chiave' : ss.auth === 'password' ? 'password' : 'manuale';
    row.innerHTML = `
      <div class="ss-name">${esc(ss.name)}<span>${esc(ss.proto)} · ${esc(ss.user ? `${ss.user}@` : '')}${esc(ss.host)}:${esc(ss.port)} · ${auth}</span></div>
      <code class="ss-pass">${ss.hasPassword ? '••••••••' : `<i>${tr('set.noPassword')}</i>`}</code>
      <button type="button" class="ss-show" ${ss.hasPassword ? '' : 'disabled'} title="${tr('set.showTitle')}">${tr('set.show')}</button>
      <button type="button" class="ss-copy" ${ss.hasPassword ? '' : 'disabled'} title="${tr('set.copyTitle')}">${tr('set.copy')}</button>`;
    const getPw = async () => (tauri ? tauri.invoke('vault_get', { name: ss.name }) : (window.__demoVault || {})[ss.name]);
    let hideTimer;
    row.querySelector('.ss-show').onclick = async (e) => {
      const btn = e.currentTarget;
      const code = row.querySelector('.ss-pass');
      if (btn.dataset.shown) {
        code.textContent = '••••••••'; delete btn.dataset.shown; btn.textContent = tr('set.show'); clearTimeout(hideTimer); return;
      }
      const pw = await getPw().catch(() => null);
      if (pw == null) { toast(tr('set.passUnreadable')); return; }
      code.textContent = pw;
      btn.dataset.shown = '1';
      btn.textContent = 'Nascondi';
      hideTimer = setTimeout(() => { code.textContent = '••••••••'; delete btn.dataset.shown; btn.textContent = tr('set.show'); }, 30000);
    };
    row.querySelector('.ss-copy').onclick = async () => {
      const pw = await getPw().catch(() => null);
      if (pw == null) return;
      try { if (tauri) await tauri.writeText(pw); else await navigator.clipboard.writeText(pw); } catch { /* */ }
      toast(tr('set.passCopied', { name: ss.name }));
    };
    box.appendChild(row);
  }
}

// ---------- Info (versione e percorsi) ----------
async function renderAbout() {
  const b = __BUILD__;
  let info = { version: b.version, dataDir: '—', logFile: '—', exe: '—' };
  if (tauri) { try { info = await tauri.invoke('app_info'); } catch { /* valori di riserva */ } }
  const d = new Date(b.date);
  $('#about-version').textContent = `v${info.version}`;
  $('#about-build').textContent = `${tr('set.build', { commit: b.commit || tr('set.buildLocal') })}${b.run ? ` · GitHub #${b.run}` : ''} · `
    + `${d.toLocaleDateString(locale())} ${d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}`;
  $('#about-data').textContent = info.dataDir;
  $('#about-log').textContent = info.logFile;
  $('#about-exe').textContent = info.exe;
  const edge = navigator.userAgent.match(/Edg\/([\d.]+)/)?.[1];
  $('#about-engine').textContent = `xterm.js · ${edge ? `WebView2 ${edge}` : navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] || 'browser'}`
    + ` · ${tr('set.graphics', { mode: settings.gpu ? 'WebGL' : 'DOM' })}`;
}
$('#about-open-data').onclick = () => {
  const dir = $('#about-data').textContent;
  if (tauri && dir && dir !== '—') tauri.invoke('open_folder', { path: dir }).catch((e) => toast(String(e)));
};
$('#about-copy').onclick = () => {
  const lines = [`LightTerm v${$('#about-version').textContent.replace(/^v/, '')}`, $('#about-build').textContent,
    `${tr('set.dataDir')}: ${$('#about-data').textContent}`, `${tr('set.diagLog')}: ${$('#about-log').textContent}`,
    `${tr('set.program')}: ${$('#about-exe').textContent}`, `${tr('set.engine')}: ${$('#about-engine').textContent}`,
    `${tr('set.components')}: ${$('#about-components').textContent}`];
  copyText(lines.join('\n'));
};

function openSettings() {
  $('#s-size').value = settings.fontSize;
  $('#s-line').value = settings.lineHeight;
  $('#s-cursor').value = settings.cursorStyle;
  $('#s-blink').checked = settings.cursorBlink;
  $('#s-copy').checked = settings.copyOnSelect;
  $('#s-paste').checked = settings.rightClickPaste;
  $('#s-shiftarrow').checked = settings.shiftArrowTabs;
  $('#s-gpu').checked = settings.gpu;
  $('#s-altarrow').checked = settings.altArrowTabs;
  $('#s-ctrln').checked = settings.ctrlNNewTab;
  $('#s-activity').checked = settings.activityDot;
  $('#s-paste-confirm').checked = settings.pasteConfirm;
  $('#s-scrollback').value = settings.scrollback;
  $('#s-mcp-mode').value = settings.mcp.mode;
  $('#s-mcp-port').value = settings.mcp.port;
  $('#s-mcp-client').value = settings.mcp.client || 'claude-code';
  renderMcpStatus();
  renderSavedSessions();
  renderAbout();
  $('#s-hl').checked = settings.highlight.enabled;
  $('#s-case').checked = settings.highlight.caseSensitive;
  $('#s-theme').textContent = `${settings.theme}  ·  ${tr('set.changeTheme')}`;
  $('#s-xferdir').value = settings.transfer.dir;
  $('#s-xferdir').placeholder = downloadDefault;
  $('#s-logdir').value = settings.log.dir;
  $('#s-logdir').placeholder = logDefaultDir;
  $('#s-logformat').value = settings.log.format;
  $('#s-logts').checked = settings.log.lineTimestamps;
  $('#s-logauto').checked = settings.log.autoStart;
  const sl = $('#s-lang');
  sl.innerHTML = [['auto', tr('set.langAuto')], ...LANGUAGES].map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
  sl.value = settings.lang || 'auto';
  const dp = $('#s-profile');
  dp.innerHTML = profiles.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
  dp.value = settings.defaultProfile;
  if (dp.selectedIndex < 0) dp.selectedIndex = 0;
  fillFontSelect();
  renderGroups();
  dlg.showModal();
}

function readSettingsForm() {
  settings.fontFamily = $('#s-font-custom').value.trim() || $('#s-font').value;
  settings.fontSize = Number($('#s-size').value) || DEFAULTS.fontSize;
  settings.lineHeight = Number($('#s-line').value) || DEFAULTS.lineHeight;
  settings.cursorStyle = $('#s-cursor').value;
  settings.cursorBlink = $('#s-blink').checked;
  settings.copyOnSelect = $('#s-copy').checked;
  settings.rightClickPaste = $('#s-paste').checked;
  settings.shiftArrowTabs = $('#s-shiftarrow').checked;
  if (settings.gpu !== $('#s-gpu').checked) toast(tr('set.gpuToast'));
  settings.gpu = $('#s-gpu').checked;
  settings.altArrowTabs = $('#s-altarrow').checked;
  settings.ctrlNNewTab = $('#s-ctrln').checked;
  settings.activityDot = $('#s-activity').checked;
  settings.pasteConfirm = $('#s-paste-confirm').checked;
  settings.lang = $('#s-lang').value;
  settings.scrollback = Math.min(1_000_000, Math.max(1000, Number($('#s-scrollback').value) || DEFAULTS.scrollback));
  settings.defaultProfile = $('#s-profile').value;
  settings.mcp.mode = $('#s-mcp-mode').value;
  settings.mcp.port = Math.min(65535, Math.max(1024, Number($('#s-mcp-port').value) || DEFAULTS.mcp.port));
  settings.transfer.dir = $('#s-xferdir').value.trim();
  settings.log.dir = $('#s-logdir').value.trim();
  settings.log.format = $('#s-logformat').value;
  settings.log.lineTimestamps = $('#s-logts').checked;
  settings.log.autoStart = $('#s-logauto').checked;
  settings.highlight.enabled = $('#s-hl').checked;
  settings.highlight.caseSensitive = $('#s-case').checked;
  document.querySelectorAll('.hl-group').forEach((row, i) => {
    const g = settings.highlight.groups[i];
    g.color = row.querySelector('.hl-color').value;
    const nm = row.querySelector('.hl-name').value.trim();
    g.name = nm === groupName({}, i) ? '' : nm; // vuoto = nome predefinito nella lingua scelta
    g.words = row.querySelector('.hl-words').value.split(/[,\n]/).map((w) => w.trim()).filter(Boolean);
  });
}

$('#open-settings').onclick = openSettings;
$('#s-font').onchange = updatePreview;
$('#s-size').oninput = updatePreview;
$('#scan-fonts').onclick = async () => {
  $('#scan-fonts').textContent = tr('set.searching');
  const all = await queryAllMonospaceFonts();
  await fillFontSelect(all);
  $('#scan-fonts').textContent = all.length ? tr('set.fontsFound', { n: all.length }) : tr('set.fontsNone');
};
$('#s-save').onclick = (e) => {
  e.preventDefault();
  readSettingsForm();
  saveSettings(settings);
  dlg.close();
  if (currentLang() !== setLang(settings.lang)) relabel();
  applyToAll();
  mcpApply();
};
$('#s-reset').onclick = (e) => {
  e.preventDefault();
  if (!confirm(tr('set.resetAsk'))) return;
  settings = structuredClone(DEFAULTS);
  saveSettings(settings);
  dlg.close();
  applyToAll();
  mcpApply();
};
$('#s-cancel').onclick = (e) => { e.preventDefault(); dlg.close(); active?.term.focus(); };

// ---------- server MCP per gli assistenti AI (Claude, Claude Code, VS Code…) ----------
let mcpInfo = null;

/** Accende/spegne il server MCP del backend secondo le impostazioni. */
async function mcpApply() {
  if (!tauri) return;
  try {
    mcpInfo = await tauri.invoke('mcp_configure', { mode: settings.mcp.mode, port: settings.mcp.port });
    if (mcpInfo.error) toast(tr('set.mcpError', { error: mcpInfo.error }));
    appLog(`MCP: ${mcpInfo.mode}${mcpInfo.running ? ` su ${mcpInfo.url}` : ''}${mcpInfo.error ? ` · errore: ${mcpInfo.error}` : ''}`);
  } catch (e) { appLog(`MCP: ${e}`); }
  syncMcpTabs();
}

/** Titoli delle schede come li vedi tu, così l'assistente sa di quale parli. */
function syncMcpTabs() {
  if (!tauri || settings.mcp.mode === 'off') return;
  const list = tabs.filter((t) => t.id).map((t) => ({ id: t.id, title: tabLabel(t) || '', session: t.sessionName || null, active: t === active }));
  tauri.invoke('mcp_tabs_meta', { tabs: list }).catch(() => {});
}

async function renderMcpStatus() {
  if (tauri) { try { mcpInfo = await tauri.invoke('mcp_info'); } catch { /* resta l'ultimo */ } }
  const el = $('#mcp-status');
  el.textContent = !mcpInfo || mcpInfo.mode === 'off' ? tr('set.mcpStatusOff')
    : mcpInfo.running ? tr('set.mcpStatusOn', { url: mcpInfo.url }) : tr('set.mcpError', { error: mcpInfo.error || '?' });
  renderMcpSnippet();
}

/**
 * Configurazione pronta per ogni client MCP. Tutti avviano "LightTerm.exe --mcp" (stdio standard),
 * cambia solo dove e in che formato va scritto; "http" è per i client che si collegano a un URL.
 */
function mcpSnippet(client, reveal) {
  const exe = mcpInfo?.exe || 'C:\\path\\LightTerm.exe';
  const json = (o) => JSON.stringify(o, null, 2);
  const std = { command: exe, args: ['--mcp'] };
  const file = (f) => tr('set.mcpWhereFile', { file: f });
  switch (client) {
    case 'claude-code': return { where: tr('set.mcpWhereRun'), text: `claude mcp add --scope user lightterm -- "${exe}" --mcp` };
    case 'claude-desktop': return { where: file('%APPDATA%\\Claude\\claude_desktop_config.json'), text: json({ mcpServers: { lightterm: std } }) };
    case 'codex': return { where: tr('set.mcpWhereRun'), text: `codex mcp add lightterm -- "${exe}" --mcp` };
    case 'cursor': return { where: file('%USERPROFILE%\\.cursor\\mcp.json'), text: json({ mcpServers: { lightterm: std } }) };
    case 'vscode': return { where: file('%USERPROFILE%\\.copilot\\mcp-config.json'), text: json({ mcpServers: { lightterm: { type: 'stdio', ...std, tools: ['*'] } } }) };
    case 'gemini': return { where: file('%USERPROFILE%\\.gemini\\settings.json'), text: json({ mcpServers: { lightterm: std } }) };
    case 'http': {
      const token = mcpInfo?.token ? (reveal ? mcpInfo.token : '••••••••') : '<token>';
      return { where: tr('set.mcpWhereHttp'), text: json({ lightterm: { type: 'http', url: mcpInfo?.url || 'http://127.0.0.1:47823/mcp', headers: { Authorization: `Bearer ${token}` } } }) };
    }
    default: return { where: tr('set.mcpWhereStdio'), text: json({ mcpServers: { lightterm: std } }) };
  }
}

function renderMcpSnippet() {
  const s = mcpSnippet($('#s-mcp-client').value, false);
  $('#mcp-where').textContent = s.where;
  $('#mcp-snippet').textContent = s.text;
}
$('#s-mcp-client').onchange = () => { settings.mcp.client = $('#s-mcp-client').value; saveSettings(settings); renderMcpSnippet(); };
$('#s-mcp-copy').onclick = () => {
  copyText(mcpSnippet($('#s-mcp-client').value, true).text);
  toast(tr('set.mcpCopied'));
};
$('#s-mcp-token').onclick = async () => {
  if (!tauri || !confirm(tr('set.mcpNewTokenAsk'))) return;
  mcpInfo = await tauri.invoke('mcp_new_token');
  renderMcpSnippet();
  toast(tr('set.mcpTokenDone'));
};

if (tauri) {
  // l'assistente chiede una nuova scheda: profilo (linux, powershell…) o sessione salvata di m
  tauri.listen('mcp-open-tab', async ({ payload }) => {
    const { req, profile } = payload || {};
    const answer = (tab, error) => tauri.invoke('mcp_open_result', { req, tab: tab ?? null, error: error ?? null }).catch(() => {});
    const want = String(profile || '');
    // elenco aggiornato: comprende le sessioni create con `m add` dopo l'ultima apertura del menu
    try { profiles = localizeProfiles(await tauri.invoke('list_profiles')); } catch { /* resta il precedente */ }
    const p = !want ? undefined
      : profiles.find((x) => x.id === want || x.id === `session:${want}`) || profiles.find((x) => x.name.toLowerCase() === want.toLowerCase());
    if (want && !p) { answer(null, `unknown profile or session: ${want} (see list_sessions)`); return; }
    const tab = await newTab(p);
    if (tab) activate(tab);
    if (tab?.id) answer(tab.id); else answer(null, 'the tab did not start');
  });
  // avviso visibile quando l'assistente scrive in una scheda (al massimo uno ogni 10 s per scheda)
  const lastMcpToast = new Map();
  tauri.listen('mcp-input', ({ payload }) => {
    const t = tabs.find((x) => x.id === payload);
    if (!t) return;
    t.mcpAt = Date.now();
    if (Date.now() - (lastMcpToast.get(t.id) || 0) > 10_000) toast(tr('tab.mcpInput', { name: tabLabel(t) }));
    lastMcpToast.set(t.id, Date.now());
  });
}

// ---------- selettore temi (come "Tema colore" di VS Code) ----------
const picker = $('#picker');
const pickerInput = $('#picker-q');
const pickerList = $('#picker-list');
let pk = null; // stato del selettore aperto

function swatches(theme) {
  if (!theme) return '<span class="sw sw-empty"></span>';
  const c = theme.term;
  return [c.background, c.red, c.green, c.yellow, c.blue, c.magenta, c.cyan, c.foreground]
    .map((x) => `<i style="background:${x}"></i>`).join('');
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

async function openThemePicker() {
  if (pk) return;
  if (dlg.open) dlg.close();
  let vs = [];
  if (tauri) { try { vs = await tauri.invoke('vscode_themes'); } catch { /* VS Code non installato */ } }
  const custom = settings.customThemes;
  const items = [
    ...BUILTIN_THEMES.filter((t) => t.type === 'light').map((t) => ({ group: tr('picker.light'), name: t.name, theme: t })),
    ...BUILTIN_THEMES.filter((t) => t.type === 'dark').map((t) => ({ group: tr('picker.dark'), name: t.name, theme: t })),
    ...custom.map((t) => ({ group: 'Importati', name: t.name, theme: t, removable: true })),
    ...vs.filter((v) => !custom.some((c) => c.name === v.label) && !BUILTIN_THEMES.some((b) => b.name === v.label))
      .map((v) => ({ group: tr('picker.installedIn', { source: v.source }), name: v.label, vs: v, hint: tr(v.uiTheme === 'vs' ? 'picker.lightHint' : 'picker.darkHint') })),
    { group: tr('picker.other'), name: tr('picker.import'), action: 'import' },
  ];
  pk = { items, shown: items, sel: 0, original: currentTheme() };
  pickerInput.value = '';
  renderPicker();
  pk.sel = Math.max(0, pk.shown.findIndex((i) => i.name === settings.theme));
  renderPicker();
  picker.hidden = false;
  pickerList.querySelector('.sel')?.scrollIntoView({ block: 'center' });
  pickerInput.focus();
}

function renderPicker() {
  const q = pickerInput.value.trim().toLowerCase();
  pk.shown = pk.items.filter((i) => !q || i.name.toLowerCase().includes(q) || i.group.toLowerCase().includes(q));
  pk.sel = Math.min(pk.sel, Math.max(0, pk.shown.length - 1));
  let html = '';
  let last = '';
  pk.shown.forEach((it, idx) => {
    if (it.group !== last) { html += `<div class="pk-group">${esc(it.group)}</div>`; last = it.group; }
    const current = it.name === settings.theme ? `<span class="pk-cur">${tr('picker.current')}</span>` : '';
    const del = it.removable ? `<button class="pk-del" title="${tr('picker.remove')}">✕</button>` : '';
    html += `<div class="pk-item${idx === pk.sel ? ' sel' : ''}" data-i="${idx}">
      <span class="pk-sw">${it.action ? '<span class="pk-icon">⇪</span>' : swatches(it.theme)}</span>
      <span class="pk-name">${esc(it.name)}</span>${current}
      <span class="pk-hint">${esc(it.hint || '')}</span>${del}</div>`;
  });
  pickerList.innerHTML = html || `<div class="pk-empty">${tr('picker.none')}</div>`;
  pickerList.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
}

async function resolveItem(it) {
  if (it.theme || !it.vs) return it.theme;
  try {
    const chain = await tauri.invoke('vscode_theme_load', { path: it.vs.path });
    const merged = { name: it.vs.label, type: it.vs.uiTheme === 'vs' ? 'light' : 'dark', colors: {} };
    for (const text of chain) Object.assign(merged.colors, parseJsonc(text).colors || {});
    it.theme = themeFromVSCode(merged, it.vs.label);
    it.theme.name = it.vs.label;
  } catch (e) {
    toast(tr('picker.unreadable', { error: e }));
  }
  return it.theme;
}

async function previewSel() {
  const it = pk?.shown[pk.sel];
  if (!it || it.action) return;
  const th = await resolveItem(it);
  if (th && pk) applyTheme(th);
}

function closePicker(revert) {
  if (!pk) return;
  if (revert) applyTheme(pk.original);
  pk = null;
  picker.hidden = true;
  active?.term.focus();
}

function saveTheme(theme, imported) {
  if (imported) {
    settings.customThemes = settings.customThemes.filter((t) => t.name !== theme.name);
    settings.customThemes.push(theme);
  }
  settings.theme = theme.name;
  saveSettings(settings);
  applyTheme(theme);
}

async function commitSel(idx = pk?.sel) {
  const it = pk?.shown[idx];
  if (!it) return;
  if (it.action === 'import') { closePicker(true); $('#theme-file').click(); return; }
  const th = await resolveItem(it);
  if (!th) return;
  saveTheme(th, !!it.vs);
  closePicker(false);
  toast(`Tema: ${th.name}`);
}

pickerInput.addEventListener('input', () => { pk.sel = 0; renderPicker(); previewSel(); });
pickerInput.addEventListener('keydown', (e) => {
  if (!pk) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = pk.shown.length;
    pk.sel = (pk.sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    renderPicker();
    previewSel();
  } else if (e.key === 'PageDown' || e.key === 'PageUp') {
    e.preventDefault();
    pk.sel = Math.max(0, Math.min(pk.shown.length - 1, pk.sel + (e.key === 'PageDown' ? 8 : -8)));
    renderPicker();
    previewSel();
  } else if (e.key === 'Enter') { e.preventDefault(); commitSel(); }
  else if (e.key === 'Escape') { e.preventDefault(); closePicker(true); }
});
pickerList.addEventListener('mousedown', (e) => e.preventDefault()); // l'input resta a fuoco
pickerList.addEventListener('click', (e) => {
  const row = e.target.closest('.pk-item');
  if (!row) return;
  const it = pk.shown[Number(row.dataset.i)];
  if (e.target.closest('.pk-del')) {
    settings.customThemes = settings.customThemes.filter((t) => t.name !== it.name);
    if (settings.theme === it.name) { settings.theme = DEFAULTS.theme; pk.original = currentTheme(); }
    saveSettings(settings);
    pk.items = pk.items.filter((x) => x !== it);
    renderPicker();
    return;
  }
  commitSel(Number(row.dataset.i));
});
picker.addEventListener('mousedown', (e) => { if (e.target === picker) closePicker(true); });

$('#theme-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const json = parseJsonc(await file.text());
    const th = themeFromVSCode(json, file.name.replace(/\.(json|jsonc)$/i, ''));
    saveTheme(th, true);
    toast(tr('picker.imported', { name: th.name }));
  } catch (err) {
    toast(tr('picker.invalid', { error: err.message || err }));
  }
});
$('#open-themes').onclick = () => openThemePicker();
$('#rec-btn').onclick = () => toggleRecording();
$('#s-xferdefault').onclick = (e) => { e.preventDefault(); $('#s-xferdir').value = ''; };
$('#s-xferopen').onclick = (e) => {
  e.preventDefault();
  if (tauri) tauri.invoke('open_folder', { path: $('#s-xferdir').value.trim() || downloadDefault }).catch((err) => toast(String(err)));
};
$('#s-xferbrowse').onclick = async (e) => {
  e.preventDefault();
  if (!tauri) return;
  const dir = await tauri.openDialog({ directory: true, defaultPath: $('#s-xferdir').value.trim() || downloadDefault,
    title: tr('set.xferPick') }).catch(() => null);
  if (typeof dir === 'string') $('#s-xferdir').value = dir;
};
$('#s-logdefault').onclick = (e) => { e.preventDefault(); $('#s-logdir').value = ''; };
$('#s-logopen').onclick = (e) => {
  e.preventDefault();
  const dir = $('#s-logdir').value.trim() || logDefaultDir;
  if (tauri) tauri.invoke('open_folder', { path: dir }).catch((err) => toast(String(err)));
};
$('#s-logbrowse').onclick = async (e) => {
  e.preventDefault();
  if (!tauri) return;
  const dir = await tauri.openDialog({ directory: true, defaultPath: $('#s-logdir').value.trim() || logDefaultDir,
    title: tr('set.recPick') }).catch(() => null);
  if (typeof dir === 'string') $('#s-logdir').value = dir;
};
$('#s-theme').onclick = (e) => { e.preventDefault(); openThemePicker(); };
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('.term')) return; // già gestito dal terminale
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openThemePicker(); }
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'l' && !dlg.open && !pk) { e.preventDefault(); toggleRecording(); }
  if (e.key === 'F11') { e.preventDefault(); toggleFullscreen(); }
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f' && !dlg.open && !pk) { e.preventDefault(); openSearch(); }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n' && settings.ctrlNNewTab && !dlg.open && !pk) { e.preventDefault(); newTab(); }
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a' && !dlg.open && !pk) { e.preventDefault(); toggleLed(active, 'ka'); }
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'r' && !dlg.open && !pk) { e.preventDefault(); toggleLed(active, 'ar'); }
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm' && !dlg.open && !pk && !pasteDlg.open) { e.preventDefault(); toggleLed(active, 'ml'); }
});

/** Nomi dei profili che dipendono dalla lingua. */
function localizeProfiles(list) {
  for (const p of list) if (p.id === 'cmd') p.name = tr('profile.cmd');
  return list;
}

/** Cambio lingua dalle impostazioni: testi fissi, menu e LED si aggiornano subito. */
function relabel() {
  applyI18n();
  localizeProfiles(profiles);
  renderProfileMenu();
  renderTabs();
  renderLeds();
}

/**
 * Adatta righe e colonne allo spazio della scheda. Con alcune scale dello schermo (125 %, 150 %…)
 * l'altezza reale delle righe viene arrotondata per eccesso e l'ultima riga può uscire dal
 * riquadro: in quel caso si toglie una riga.
 */
function fitTab(tab) {
  tab.fit.fit();
  const el = tab.term.element;
  const screen = el?.querySelector('.xterm-screen');
  if (!screen) return;
  const cs = getComputedStyle(el);
  const avail = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (screen.getBoundingClientRect().height > avail + 0.5 && tab.term.rows > 1) {
    tab.term.resize(tab.term.cols, tab.term.rows - 1);
  }
}

// ---------- avvio ----------
new ResizeObserver(() => (active && fitTab(active))).observe(termsEl);
applyChrome();

if (tauri) {
  try { profiles = localizeProfiles(await tauri.invoke('list_profiles')); } catch (e) { console.error(e); }
  try { logDefaultDir = await tauri.invoke('log_default_dir'); } catch { /* resta il valore di riserva */ }
  try { downloadDefault = await tauri.invoke('download_dir'); } catch { /* valore di riserva */ }
  try { computerName = (await tauri.invoke('app_info')).computer || 'PC'; } catch { /* PC */ }
  if (settings.mcp.mode !== 'off') await mcpApply();
}
if (!profiles.length) profiles = [{ id: 'demo', name: 'Demo', kind: 'shell' }];
renderProfileMenu();
appLog(`Avvio LightTerm ${__BUILD__.version} (${__BUILD__.commit}) · grafica ${settings.gpu ? 'WebGL' : 'DOM'} · ${navigator.userAgent}`);
window.addEventListener('beforeunload', () => appLog('Chiusura LightTerm'));
await newTab();

// solo anteprima nel browser: usato per demo e screenshot
if (!tauri) window.__setCache = (c) => { savedSessionsCache = c; };
if (!tauri) window.__lt = { updateXferProgress, tabXferBadge, xferQueue, updateXferVisibility, confirmXfers, queueUploads, addXfer, renderXfer, showDrop, remotePathFor, sessionStarted, sessionEnded, pasteInto, renderLeds, toggleLed, markActivity, openTabMenu, cleanTitle, openSettings, renderProfileMenu, setProfiles: (p) => { profiles = p; }, openSearch, searchGo, settings: () => settings, cycle, toast, openThemePicker, toggleRecording, memoryLogs, tabs, newTab, activate, renderTabs, get active() { return active; } };

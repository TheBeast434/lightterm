// Impostazioni persistenti (salvate nel localStorage della WebView).

const KEY = 'lightterm.settings.v1';

export const DEFAULTS = {
  lang: 'auto', // 'auto' = lingua di Windows (inglese se non disponibile), oppure en it fr es de
  fontFamily: 'JetBrains Mono',
  fontSize: 14,
  lineHeight: 1.15,
  ligatures: false,
  cursorStyle: 'block',
  cursorBlink: true,
  theme: 'LightTerm Dark',
  customThemes: [],
  tabStyles: {}, // per sessione di m: { nome: { title, color, ml } }
  profileMl: {}, // LED ML ricordato per tipo di shell (linux, powershell, ...)
  pasteConfirm: true, // conferma prima di incollare più righe (LED ML)
  activityDot: true, // pallino neon sulle schede in secondo piano con nuovo output
 // temi importati da VS Code o da file
  scrollback: 50000, // righe di storico per scheda
  gpu: true, // disegno accelerato (WebGL); disattivalo se la scheda video dà problemi
  copyOnSelect: true,
  rightClickPaste: true,
  shiftArrowTabs: true, // Shift+←/→ = scheda precedente/successiva
  altArrowTabs: true, // Alt+←/→ = scheda precedente/successiva
  ctrlNNewTab: true, // Ctrl+N = nuova scheda
  defaultProfile: 'linux',
  transfer: { dir: '' }, // vuoto = cartella Download di Windows
  // server MCP locale per gli assistenti AI: 'off' | 'read' (solo lettura) | 'full' (anche scrittura nelle schede)
  mcp: { mode: 'off', port: 47823, client: 'claude-code' }, // client: per quale assistente mostrare la configurazione
  log: {
    dir: '', // vuoto = Documenti\LightTerm\Log
    format: 'text', // 'text' = come a schermo, 'raw' = con codici colore ANSI
    lineTimestamps: false,
    autoStart: false,
  },
  highlight: {
    enabled: true,
    caseSensitive: false,
    groups: [
      {
        name: '', // vuoto = nome predefinito nella lingua dell'interfaccia
        color: '#ff5555',
        words: ['error', 'errors', 'err', 'fail', 'failed', 'failure', 'fatal', 'critical', 'crit',
          'no', 'false', 'denied', 'refused', 'rejected', 'invalid', 'exception', 'panic', 'abort',
          'aborted', 'dead', 'down', 'inactive', 'unreachable', 'unable', 'cannot', 'timeout',
          'errore', 'errori', 'fallito', 'fallita', 'negato', 'rifiutato',
          'erreur', 'échec', 'échoué', 'refusé', 'fallo', 'fallido', 'denegado', 'rechazado', 'fehler', 'fehlgeschlagen', 'verweigert'],
      },
      {
        name: '',
        color: '#50fa7b',
        words: ['true', 'yes', 'si', 'sì', 'ok', 'active', 'success', 'successful', 'succeeded',
          'passed', 'pass', 'enabled', 'running', 'up', 'online', 'done', 'connected', 'accepted',
          'started', 'healthy', 'ready', 'attivo', 'completato', 'riuscito',
          'oui', 'réussi', 'actif', 'activo', 'correcto', 'completado', 'ja', 'aktiv', 'erfolgreich'],
      },
      {
        name: '',
        color: '#ffaa33',
        words: ['warning', 'warnings', 'warn', 'none', 'null', 'nulla', 'nil', 'undefined',
          'unknown', 'deprecated', 'pending', 'restarting', 'skipped', 'disabled', 'n/a', 'retry', 'degraded',
          'attenzione', 'avviso', 'sconosciuto',
          'avertissement', 'inconnu', 'advertencia', 'desconocido', 'warnung', 'unbekannt'],
      },
    ],
  },
};

function merge(base, over) {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return over ?? base;
  const out = { ...base };
  for (const k of Object.keys(over)) {
    out[k] = base && typeof base[k] === 'object' && !Array.isArray(base[k]) ? merge(base[k], over[k]) : over[k];
  }
  return out;
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return merge(structuredClone(DEFAULTS), JSON.parse(raw));
  } catch { /* impostazioni corrotte o storage non disponibile */ }
  return structuredClone(DEFAULTS);
}

export function saveSettings(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch { /* ignora */ }
}

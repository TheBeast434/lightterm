# LightTerm

[English](README.md) · **Italiano** · [Français](README.fr.md) · [Español](README.es.md) · [Deutsch](README.de.md)

Terminale leggero e portabile per **Windows 11**: un solo `.exe`, niente installazione, una piccola
shell Linux già dentro, sessioni SSH e Telnet salvate e parole chiave colorate mentre l'output arriva.

![Una sessione di LightTerm](docs/site-img/it/sessione.webp)

- **Un solo file:** `LightTerm.exe`, senza installazione né permessi di amministratore. Basato su [Tauri 2](https://tauri.app) e sulla WebView2 già presente in Windows 11
- **Shell Linux inclusa:** [busybox-w32](https://github.com/rmyorston/busybox-w32) (`sh`, `ls`, `grep`, `sed`, `awk`, `vi`, `tar`…), senza VM e senza WSL
- **SSH e scp:** il client OpenSSH integrato in Windows 11
- **Motore del terminale:** [xterm.js](https://xtermjs.org), lo stesso del terminale di VS Code
- **Lingue:** inglese, italiano, francese, spagnolo e tedesco, sia l'interfaccia sia il comando `m`

Sito: <https://valerioblasi.github.io/lightterm/it/>

## Perché esiste

LightTerm nasce da un'esigenza personale: un terminale che facesse esattamente quello che serve ogni
giorno (collegarsi ai server, leggere i log, spostare file) senza il peso di funzioni che non si usano mai.
Leggero, semplice da imparare e pensato prima di tutto per la tastiera: quasi ogni azione ha una
scorciatoia o un comando corto, e il mouse non è mai indispensabile.

**LightTerm è stato sviluppato interamente con l'AI.** L'autore ha descritto ciò che serviva, ha provato
ogni versione sul lavoro vero e ha deciso cosa tenere; il codice è stato scritto da un assistente AI.

## Sessioni: il comando `m`

Nella scheda **Linux (BusyBox)**:

| Comando | Cosa fa |
|---|---|
| `m` | Menu numerato delle sessioni SSH/Telnet: si scrive il numero o il nome |
| `m add` | Nuova sessione: nome, ssh/telnet, host, porta, utente, colore della scheda, keepalive, riconnessione, password |
| `<nome>` | Ogni sessione è anche un comando: `vm01` equivale a `m vm01` |
| `m ls` | Elenco delle sessioni |
| `m rm <nome>` | Elimina la sessione, l'alias e la password salvata |
| `m pass <nome>` | Cambia o elimina la password salvata |
| `m edit <nome>` | Cambia host, porta e utente (Invio mantiene il valore attuale) |
| `m key <nome>` | Copia di nuovo la chiave pubblica sul server |
| `m color <nome>` | Colore della scheda della sessione |
| `m opts <nome>` | Keepalive, riconnessione automatica e compatibilità con apparati vecchi |
| `m get` / `m put` | Scarica / carica file (vedi *Trasferimento file*) |
| `m keys` | Tutte le scorciatoie (anche `?` nel menu) |

Le sessioni salvate compaiono anche nel menu **▾** accanto al `+`.

![Il menu di m](docs/site-img/it/m-menu.webp)

**Accesso automatico.** Quando si crea una sessione SSH, `m` prova prima a copiare la chiave pubblica
sul server (come `ssh-copy-id`, creando la chiave se manca). Se ci riesce, la password non serve più.
Altrimenti (appliance, switch, server che non accettano chiavi) la password resta salvata e LightTerm
la scrive quando ssh la chiede.

**Sicurezza.**
- Le password sono cifrate con **DPAPI di Windows** in `LightTerm-data\vault`: le può leggere solo il
  proprio utente Windows su quel PC; copiate su un altro computer sono inutilizzabili
- La password non compare mai a schermo né nella cronologia, e viene inviata **una sola volta** per
  connessione: se è sbagliata la si scrive a mano, così l'account non si blocca per troppi tentativi
- Viene scritta solo alla richiesta esatta di ssh per quel server (`utente@host's password:`), mai a un
  prompt di `sudo` o a una richiesta finta stampata da un server
- Ogni scheda ha un token segreto: un server remoto non può fingersi `m`
- I link nell'output si aprono nel browser predefinito solo con **Ctrl+clic**
- Impostazioni → *Sessioni salvate e password*: **Mostra** visualizza una password per 30 secondi, **Copia** la copia

Il client Telnet di Windows è disattivato di default. Per attivarlo (PowerShell da amministratore):
`dism /online /Enable-Feature /FeatureName:TelnetClient`

## Apparati vecchi

Switch, router, appliance e server di qualche anno fa accettano spesso solo algoritmi che l'SSH
moderno tiene spenti. LightTerm li gestisce **sessione per sessione**, mai in modo globale:

- Se una connessione viene rifiutata per algoritmi vecchi, `m` fa una breve prova, mostra cosa offre il
  server (per esempio `diffie-hellman-group1-sha1`, `ssh-rsa`, `aes128-cbc`) e chiede se riattivare
  **solo quelli** per quella sessione; le connessioni successive funzionano subito
- Se il server richiede ciò che OpenSSH di Windows non ha più (**SSH-1**, chiavi **DSA**, cifrari molto
  vecchi), `m` propone il **client legacy**: `plink`/`pscp` di PuTTY (licenza MIT), incluso in LightTerm
- Un'etichetta arancione **OLD** sulla scheda, e `OLD` in `m ls`, indicano le sessioni con cifratura
  debole; `m opts <nome>` attiva o toglie la compatibilità. Anche i trasferimenti file la usano

Da usare solo su reti fidate: per gli standard di oggi questi algoritmi sono deboli.

## Schede

- **Colore:** clic destro sulla scheda (per esempio rosso per la produzione); **rinomina:** doppio clic; **sposta:** trascinamento
- Nome e colore vengono **ricordati** per le sessioni aperte con `m`
- Con molte schede compare sotto di esse una barra sottile per scorrerle
- **Alt + frecce**, **Alt + rotellina**, **Shift + frecce** o **Ctrl+PagSu/PagGiù** cambiano scheda
- Un **pallino neon** segnala le schede in secondo piano con nuovo output

![Schede](docs/site-img/it/schede.webp)

## Connessioni che non cadono: i LED KA, AR e ML

In alto a destra in ogni scheda:

- **KA, keepalive** (Ctrl+Shift+A): un segnale ogni 30 s tiene viva la connessione inattiva (vale dalla prossima connessione)
- **AR, riconnessione automatica** (Ctrl+Shift+R): se la linea cade, `m` riconnette dopo un breve conto alla rovescia (Invio = subito, q = annulla)
- **ML, incolla multilinea** (Ctrl+Shift+M): prima di incollare più righe le mostra in una finestra modificabile

L'ultima scelta viene ricordata per ogni sessione (e per ogni tipo di shell), anche dopo il riavvio.

![Incolla multilinea](docs/site-img/it/incolla.webp)

## Trasferimento file (scp)

Funziona con le sessioni **SSH** salvate con `m`: host, utente, porta e chiave o password vengono dalla
sessione. Usa lo `scp` integrato in Windows 11.

| Come | Cosa fa |
|---|---|
| **Trascinare** file o cartelle sulla scheda | li carica nella **cartella corrente** del server |
| **Selezionare** il nome di un file nel terminale e premere **Ctrl+Shift+D** | lo scarica in **Download** |
| `m get <sessione> <file remoto> [cartella locale]` | scarica dal server |
| `m put <sessione> <file locale> [cartella remota]` | carica sul server (predefinita: home) |

- Prima di partire una **conferma** mostra origine e destinazione (Invio trasferisce, Esc annulla); **Cambia cartella…** sceglie un'altra destinazione
- Avanzamento, velocità e tempo rimanente in basso a destra, solo nella scheda da cui è partito il trasferimento; le altre mostrano `⇅`
- Un file scaricato che esiste già viene salvato come `nome (1).ext`

![Conferma del caricamento](docs/site-img/it/conferma.webp)

## Evidenziazione delle parole chiave

L'output viene letto mentre arriva e alcune parole sono colorate in **tre gruppi**: rosso per gli errori
(`error`, `fail`, `failed`, `no`, `false`, `denied`…), verde per l'esito positivo (`ok`, `true`, `yes`,
`active`, `running`…), arancio per l'attenzione (`warning`, `none`, `null`, `unknown`…). Elenchi e
colori sono nelle impostazioni. L'evidenziazione **non modifica l'output**: copia e incolla, `vim`,
`htop` e `less` restano intatti.

**Ricerca:** `Ctrl+Shift+F`, con maiuscole/minuscole, parola intera ed espressioni regolari; le
corrispondenze sono evidenziate nell'output passato e in quello nuovo, e il 📌 pin le mantiene anche
chiudendo la barra.

## Registrazione e storico

- **`Ctrl+Shift+L`** avvia e ferma la registrazione della scheda attiva in `<nome scheda>_AAAA-MM-GG_hh-mm-ss.log`,
  per impostazione predefinita in `Documenti\LightTerm\Log`
- Formato **testo** (quello che si vede, senza codici colore) o **grezzo** (con i colori ANSI); data e ora su ogni riga a scelta
- **Storico** di ogni scheda: Impostazioni → *Righe di storico per scheda* (50.000 di base, fino a 1.000.000)

## Temi

**`Ctrl+Shift+K`** apre il selettore dei temi: le frecce mostrano l'anteprima, Invio conferma, Esc torna indietro.
31 temi inclusi (Dark Modern, Dracula, One Dark Pro, Tokyo Night, Nord, Solarized… più i temi
LightTerm fluo, blu notte e chiari caldi), i temi installati in VS Code (se presente) e l'importazione
di temi VS Code `.json`.

![Temi](docs/site-img/it/temi.webp)

## Lingua

Impostazioni → *Lingua*: **Automatica** segue la lingua di Windows (inglese se non è una delle cinque),
oppure si sceglie English, Italiano, Français, Español, Deutsch. L'interfaccia cambia subito; il comando
`m` usa la nuova lingua nelle nuove schede.

## Assistenti AI (MCP)

LightTerm contiene un piccolo server [MCP](https://modelcontextprotocol.io) locale: Claude, Codex,
Cursor, VS Code, Gemini CLI e qualsiasi altro client MCP possono vedere le schede e, se lo consenti, lavorarci.
È **spento per impostazione predefinita**: si accende in **Impostazioni → Assistenti AI (MCP)**.

| Accesso | Strumenti |
|---|---|
| **Solo lettura** | `list_tabs` (schede, titoli, sessione di `m`, scheda attiva), `read_tab` (output recente come testo), `list_sessions` (sessioni salvate, mai le password) |
| **Completo** | in più `send_input` (scrive in una scheda e restituisce l'output che segue, anche tasti come `ctrl_c`) e `open_tab` (shell o sessione salvata) |

**Configurazione.** Tutti i client MCP avviano `LightTerm.exe --mcp`; cambia solo dove va scritto.
Nelle impostazioni scegli il tuo client e premi **Copia configurazione**:

| Client | Dove |
|---|---|
| Claude Code | `claude mcp add --scope user lightterm -- "C:\percorso\LightTerm.exe" --mcp` |
| Codex | `codex mcp add lightterm -- "C:\percorso\LightTerm.exe" --mcp` |
| Claude Desktop | `%APPDATA%\Claude\claude_desktop_config.json` |
| Cursor | `%USERPROFILE%\.cursor\mcp.json` |
| VS Code (Copilot) | `%USERPROFILE%\.copilot\mcp-config.json` (con `"type": "stdio"`) |
| Gemini CLI | `%USERPROFILE%\.gemini\settings.json` |
| Altri (stdio) | `{ "mcpServers": { "lightterm": { "command": "C:\\percorso\\LightTerm.exe", "args": ["--mcp"] } } }` |
| Altri (HTTP) | `http://127.0.0.1:47823/mcp` con l'intestazione `Authorization: Bearer <token>` |

`LightTerm.exe --mcp` non apre finestre: inoltra i messaggi del client al LightTerm già aperto, leggendo
porta e token da `LightTerm-data\mcp.json`, quindi non c'è nessun token da copiare.

**Sicurezza.**
- Ascolta solo su `127.0.0.1`, vuole un token segreto (rigenerabile con **Nuovo token**) e rifiuta le
  richieste delle pagine web (controlli su `Origin` e `Host`)
- Nessuno strumento restituisce password, e una scheda in cui l'assistente ha scritto non riceve più
  le password salvate (conosce il token segreto della scheda e potrebbe rileggerle): digitala tu, o
  apri la sessione in una nuova scheda
- L'output e i titoli delle schede arrivano all'assistente marcati come dati non affidabili, e il testo
  che non vedi (nascosto o cancellato subito) viene scartato; leggi comunque cosa propone prima di
  lasciarlo scrivere
- Tutto quello che l'assistente scrive compare nella scheda, come se lo scrivessi tu, con un avviso
- In modalità **Completo** l'assistente può fare tutto quello che puoi fare tu in quella sessione: sui
  sistemi di produzione usa **Solo lettura**

## Scorciatoie

| Tasti | Azione |
|---|---|
| `Ctrl+N` o `Ctrl+Shift+T` / `Ctrl+Shift+W` | Nuova / chiudi scheda |
| `Alt+←/→`, `Alt` + rotellina, `Shift+←/→`, `Ctrl+PagSu/PagGiù` | Scheda precedente / successiva |
| `Ctrl` (o `Alt`) + trascinamento | Selezione rettangolare |
| Selezione / tasto destro / `Ctrl+V` | Copia / incolla / incolla |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copia / incolla |
| `Ctrl` + clic su un link | Lo apre nel browser predefinito |
| `Ctrl+Shift+F` | Cerca (testo o regex), `F3` / `Maiusc+F3` |
| `Ctrl+Shift+K` | Tema colore |
| `Ctrl+Shift+L` | Avvia / ferma la registrazione |
| `Ctrl+Shift+A` / `R` / `M` | LED KA / AR / ML |
| `Ctrl+Shift+D` | Scarica il file selezionato |
| `Ctrl +` / `Ctrl -` / `Ctrl 0`, `Ctrl` + rotellina | Dimensione del testo |
| `F11` | Schermo intero |

## Scaricare e avviare

1. Scaricare `LightTerm.exe` dall'[ultimo rilascio](https://github.com/valerioblasi/lightterm/releases/latest)
2. Copiarlo dove si preferisce (Desktop, chiavetta USB, `C:\Tools`…) e avviarlo
3. Al primo avvio Windows può avvisare che il file viene da internet: **Ulteriori informazioni → Esegui comunque**,
   oppure clic destro → Proprietà → **Sblocca**

Impostazioni, sessioni e password cifrate stanno in `LightTerm-data`, accanto all'exe: copiandoli insieme
si sposta tutto. Se la cartella è di sola lettura si usa `%LOCALAPPDATA%\LightTerm`. Per disinstallare
basta cancellare l'exe e `LightTerm-data`.

Diagnostica: Impostazioni → *Info* (versione, cartelle, *Copia informazioni*) e `LightTerm-data\lightterm.log`.
Se il PC si blocca o il testo si vede male, disattivare *Accelerazione grafica (WebGL)*.

## Compilare dai sorgenti

Requisiti: [Node.js 20+](https://nodejs.org), [Rust](https://rustup.rs), Visual Studio Build Tools
("Sviluppo di applicazioni desktop con C++").

```powershell
git clone https://github.com/valerioblasi/lightterm.git
cd lightterm
npm install
npm run fetch-busybox         # la piccola Linux, in src-tauri/resources
npm run fetch-putty           # facoltativo: plink/pscp per gli apparati vecchi
npx tauri dev                 # sviluppo
npx tauri build --no-bundle   # src-tauri/target/release/lightterm.exe (portabile)
```

Ogni push compila l'exe con GitHub Actions (artifact **LightTerm-portable**); un tag `v*` pubblica un rilascio.

Traduzioni: `src/lang/<codice>.js` per l'interfaccia, `src-tauri/resources/lang/m-<codice>.sh` per `m`,
`scripts/site/strings.mjs` per il sito.

## Licenza

LightTerm è distribuito con [licenza MIT](LICENSE).

L'exe include plink/pscp di PuTTY (MIT) e busybox-w32 (GPLv2), compilato senza modifiche dal
[sorgente ufficiale](https://github.com/rmyorston/busybox-w32): la revisione usata e il testo della licenza
sono in `THIRD-PARTY-NOTICES.txt`, allegato a ogni rilascio insieme alle licenze delle librerie
JavaScript, dei font (OFL e UFL) e delle librerie Rust incluse.

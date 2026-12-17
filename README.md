# LightTerm

**English** · [Italiano](README.it.md) · [Français](README.fr.md) · [Español](README.es.md) · [Deutsch](README.de.md)

A lightweight, portable terminal for **Windows 11**: one `.exe`, nothing to install, a small Linux
shell built in, saved SSH and Telnet sessions and keywords coloured as the output arrives.

![A LightTerm session](docs/site-img/en/sessione.webp)

- **One file:** `LightTerm.exe`, no installation and no administrator rights. Built with [Tauri 2](https://tauri.app) on the WebView2 already in Windows 11
- **Linux shell included:** [busybox-w32](https://github.com/rmyorston/busybox-w32) (`sh`, `ls`, `grep`, `sed`, `awk`, `vi`, `tar`…), no VM and no WSL needed
- **SSH and scp:** the OpenSSH client built into Windows 11
- **Terminal engine:** [xterm.js](https://xtermjs.org), the same as VS Code's terminal
- **Languages:** English, Italian, French, Spanish and German, interface and `m` command alike

Website: <https://valerioblasi.github.io/lightterm/>

## Why it exists

LightTerm started from a personal need: a terminal that does exactly what is needed every day
(connecting to servers, reading logs, moving files) without the weight of features that never get used.
It has to be light, quick to learn and driven from the keyboard first: almost every action has a
shortcut or a short command, and the mouse is never required.

**LightTerm was developed entirely with AI.** The author described what was needed, tested every
version on real work and decided what to keep; the code was written by an AI assistant.

## Sessions: the `m` command

In the **Linux (BusyBox)** tab:

| Command | What it does |
|---|---|
| `m` | Numbered menu of the SSH/Telnet sessions: type a number or a name |
| `m add` | New session: name, ssh/telnet, host, port, user, tab colour, keepalive, reconnection, password |
| `<name>` | Every session is also a command: `vm01` is the same as `m vm01` |
| `m ls` | List of the sessions |
| `m rm <name>` | Deletes the session, its alias and its saved password |
| `m pass <name>` | Changes or removes the saved password |
| `m edit <name>` | Changes host, port and user (Enter keeps the current value) |
| `m key <name>` | Copies the public key to the server again |
| `m color <name>` | Tab colour of the session |
| `m opts <name>` | Keepalive, automatic reconnection and compatibility with old devices |
| `m get` / `m put` | Download / upload files (see *File transfer*) |
| `m keys` | Every shortcut (also `?` in the menu) |

Saved sessions are also listed in the **▾** menu next to `+`.

![The m menu](docs/site-img/en/m-menu.webp)

**Automatic login.** When an SSH session is created, `m` first tries to copy your public key to the
server (like `ssh-copy-id`, creating a key if needed). If that works, the password is no longer needed.
If not (appliances, switches, servers that refuse keys) the password stays saved and LightTerm types it
when ssh asks for it.

**Security.**
- Passwords are encrypted with **Windows DPAPI** in `LightTerm-data\vault`: only your Windows user on
  that PC can read them; copied to another computer they are useless
- A password never appears on screen or in the shell history, and is sent **once** per connection:
  if it is wrong, you type it, so the account is not locked by repeated attempts
- It is typed only at the exact prompt of ssh for that server (`user@host's password:`), never at a
  `sudo` prompt or at a fake prompt printed by a server
- Every tab has a secret token: a remote server cannot pretend to be `m`
- Links in the output open in the default browser only with **Ctrl+click**
- Settings → *Saved sessions and passwords*: **Show** displays a password for 30 seconds, **Copy** copies it

The Windows Telnet client is off by default. To turn it on (PowerShell as administrator):
`dism /online /Enable-Feature /FeatureName:TelnetClient`

## Old devices

Switches, routers, appliances and servers from years ago often accept only algorithms that modern
SSH turns off. LightTerm handles them **per session**, never globally:

- If a connection is refused because of old algorithms, `m` makes a short test, shows what the server
  offers (for example `diffie-hellman-group1-sha1`, `ssh-rsa`, `aes128-cbc`) and asks whether to turn
  on **only those** for that session; the next connections work at once
- If the server needs what Windows OpenSSH no longer has (**SSH-1**, **DSA** keys, very old ciphers),
  `m` offers the **legacy client**: PuTTY `plink`/`pscp` (MIT license), included in LightTerm
- An orange **OLD** badge on the tab, and `OLD` in `m ls`, show which sessions use weak encryption;
  `m opts <name>` turns compatibility on or off. File transfers use the same settings

Use it only on trusted networks: these algorithms are weak by today's standards.

## Tabs

- **Colour:** right click on the tab (red for production, for example); **rename:** double click; **move:** drag
- Name and colour are **remembered** for sessions opened with `m`
- With many tabs, a thin bar appears under them to scroll
- **Alt + arrows**, **Alt + mouse wheel**, **Shift + arrows** or **Ctrl+PgUp/PgDn** switch tab
- A **neon dot** marks background tabs with new output

![Tabs](docs/site-img/en/schede.webp)

## Connections that stay up: the KA, AR and ML LEDs

At the top right of every tab:

- **KA, keepalive** (Ctrl+Shift+A): a signal every 30 s keeps an idle connection alive (applies from the next connection)
- **AR, automatic reconnection** (Ctrl+Shift+R): if the line drops, `m` reconnects after a short countdown (Enter = now, q = cancel)
- **ML, multi-line paste** (Ctrl+Shift+M): before pasting more than one line they are shown in an editable window

The last choice is remembered for each session (and for each shell type), even after a restart.

![Multi-line paste](docs/site-img/en/incolla.webp)

## File transfer (scp)

Works with the **SSH** sessions saved with `m`: host, user, port and key or password come from the
session. It uses the `scp` built into Windows 11.

| How | What it does |
|---|---|
| **Drag** files or folders onto the tab | uploads them to the server's **current folder** |
| **Select** a file name in the terminal and press **Ctrl+Shift+D** | downloads it to **Downloads** |
| `m get <session> <remote file> [local folder]` | downloads from the server |
| `m put <session> <local file> [remote folder]` | uploads to the server (default: home) |

- A **confirmation** shows source and destination before starting (Enter transfers, Esc cancels); **Change folder…** picks another destination
- Progress, speed and time left at the bottom right, only in the tab that started the transfer; the other tabs show `⇅`
- A downloaded file that already exists is saved as `name (1).ext`

![Upload confirmation](docs/site-img/en/conferma.webp)

## Keyword highlighting

Output is read as it arrives and some words are coloured in **three groups**:
red for errors (`error`, `fail`, `failed`, `no`, `false`, `denied`…), green for success
(`ok`, `true`, `yes`, `active`, `running`…), orange for warnings (`warning`, `none`, `null`, `unknown`…).
Lists and colours are in the settings. Highlighting **does not change the output**: copy and paste,
`vim`, `htop` and `less` stay intact.

**Search:** `Ctrl+Shift+F`, with match case, whole word and regular expressions; matches are
highlighted in past and new output, and the 📌 pin keeps them after the bar is closed.

## Recording and history

- **`Ctrl+Shift+L`** starts and stops recording the active tab to `<tab name>_YYYY-MM-DD_hh-mm-ss.log`,
  by default in `Documents\LightTerm\Log`
- **Text** format (what you see, without colour codes) or **raw** (with ANSI colours); optional timestamp on every line
- **History** of each tab: Settings → *History lines per tab* (50,000 by default, up to 1,000,000)

## Themes

**`Ctrl+Shift+K`** opens the theme picker: arrows preview, Enter confirms, Esc goes back.
31 themes included (Dark Modern, Dracula, One Dark Pro, Tokyo Night, Nord, Solarized… plus LightTerm's
own neon, night blue and warm light themes), the themes installed in VS Code (if any) and
import of VS Code `.json` themes.

![Themes](docs/site-img/en/temi.webp)

## Language

Settings → *Language*: **Automatic** follows the Windows language (English if it is not one of the
five), or pick English, Italiano, Français, Español, Deutsch. The interface changes at once; the `m`
command uses the new language in new tabs.

## AI assistants (MCP)

LightTerm includes a small local [MCP](https://modelcontextprotocol.io) server, so Claude, Codex,
Cursor, VS Code, Gemini CLI and any other MCP client can see your tabs and, if you allow it, work in them.
It is **off by default**: turn it on in **Settings → AI assistants (MCP)**.

| Access | Tools |
|---|---|
| **Read only** | `list_tabs` (tabs, titles, `m` session, active tab), `read_tab` (recent output as plain text), `list_sessions` (saved sessions, never passwords) |
| **Full** | also `send_input` (types into a tab and returns the output that follows, special keys such as `ctrl_c` included) and `open_tab` (shell or saved session) |

**Setup.** Every MCP client starts `LightTerm.exe --mcp`; only the place where you write it changes.
In the settings choose your client and press **Copy configuration**:

| Client | Where |
|---|---|
| Claude Code | `claude mcp add --scope user lightterm -- "C:\path\LightTerm.exe" --mcp` |
| Codex | `codex mcp add lightterm -- "C:\path\LightTerm.exe" --mcp` |
| Claude Desktop | `%APPDATA%\Claude\claude_desktop_config.json` |
| Cursor | `%USERPROFILE%\.cursor\mcp.json` |
| VS Code (Copilot) | `%USERPROFILE%\.copilot\mcp-config.json` (with `"type": "stdio"`) |
| Gemini CLI | `%USERPROFILE%\.gemini\settings.json` |
| Others (stdio) | `{ "mcpServers": { "lightterm": { "command": "C:\\path\\LightTerm.exe", "args": ["--mcp"] } } }` |
| Others (HTTP) | `http://127.0.0.1:47823/mcp` with the header `Authorization: Bearer <token>` |

`LightTerm.exe --mcp` opens no window: it forwards the client's messages to the LightTerm that is already
open, reading port and token from `LightTerm-data\mcp.json`, so there is no token to copy.

**Security.**
- Listens only on `127.0.0.1`, wants a secret token (new one with **New token**) and refuses requests
  from web pages (`Origin` and `Host` checks)
- No tool returns passwords, and a tab where the assistant has typed no longer gets saved passwords
  filled in (the assistant knows that tab's secret token and could otherwise read them back): type the
  password yourself, or open the session in a new tab
- Tab output and titles are handed to the assistant marked as untrusted data, and text hidden from you
  (concealed or immediately erased) is dropped; still, read what it proposes before letting it type
- Everything the assistant types appears in the tab, like your own typing, with a notice
- In **Full** mode an assistant can do whatever you can do in that session: use **Read only** on
  production systems

## Shortcuts

| Keys | Action |
|---|---|
| `Ctrl+N` or `Ctrl+Shift+T` / `Ctrl+Shift+W` | New / close tab |
| `Alt+←/→`, `Alt` + wheel, `Shift+←/→`, `Ctrl+PgUp/PgDn` | Previous / next tab |
| `Ctrl` (or `Alt`) + drag | Rectangular selection |
| Select / right click / `Ctrl+V` | Copy / paste / paste |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copy / paste |
| `Ctrl` + click on a link | Open it in the default browser |
| `Ctrl+Shift+F` | Search (text or regex), `F3` / `Shift+F3` |
| `Ctrl+Shift+K` | Colour theme |
| `Ctrl+Shift+L` | Start / stop recording |
| `Ctrl+Shift+A` / `R` / `M` | KA / AR / ML LEDs |
| `Ctrl+Shift+D` | Download the selected file |
| `Ctrl +` / `Ctrl -` / `Ctrl 0`, `Ctrl` + wheel | Text size |
| `F11` | Full screen |

## Download and run

1. Download `LightTerm.exe` from the [latest release](https://github.com/valerioblasi/lightterm/releases/latest)
2. Copy it wherever you like (Desktop, a USB stick, `C:\Tools`…) and run it
3. On first launch Windows may warn that the file comes from the internet: **More info → Run anyway**,
   or right click → Properties → **Unblock**

Settings, sessions and encrypted passwords are kept in `LightTerm-data`, next to the exe: copying the two
together moves everything. If that folder is read-only, `%LOCALAPPDATA%\LightTerm` is used. To uninstall,
delete the exe and `LightTerm-data`.

Diagnostics: Settings → *Info* (version, folders, *Copy information*) and `LightTerm-data\lightterm.log`.
If the PC freezes or text looks wrong, turn off *Graphics acceleration (WebGL)*.

## Build from source

Requirements: [Node.js 20+](https://nodejs.org), [Rust](https://rustup.rs), Visual Studio Build Tools
("Desktop development with C++").

```powershell
git clone https://github.com/valerioblasi/lightterm.git
cd lightterm
npm install
npm run fetch-busybox         # the small Linux, into src-tauri/resources
npm run fetch-putty           # optional: plink/pscp for old devices
npx tauri dev                 # development
npx tauri build --no-bundle   # src-tauri/target/release/lightterm.exe (portable)
```

Every push builds the exe on GitHub Actions (artifact **LightTerm-portable**); a `v*` tag publishes a release.

```
src/                 interface (xterm.js): main.js, highlight.js, search.js, themes.js, i18n.js, lang/
src-tauri/src/       pty.rs (ConPTY), portable.rs, vault.rs (DPAPI), transfer.rs (scp), log.rs, applog.rs, vscode.rs
src-tauri/resources/ m.sh, lang/m-*.sh (texts of m), lightterm-profile.sh, busybox.exe (built in CI)
docs/                website (GitHub Pages) and guides
scripts/             site generator, third-party notices
```

Translations: `src/lang/<code>.js` for the interface, `src-tauri/resources/lang/m-<code>.sh` for `m`,
`scripts/site/strings.mjs` for the website.

## License

LightTerm is released under the [MIT license](LICENSE).

The exe includes PuTTY plink/pscp (MIT) and busybox-w32 (GPLv2), built unmodified from the
[official source](https://github.com/rmyorston/busybox-w32): the revision used and the license text are in
`THIRD-PARTY-NOTICES.txt`, attached to every release together with the licenses of the JavaScript
libraries, fonts (OFL and UFL) and Rust crates included.

```
cargo install cargo-about --features cli
cargo about generate -m src-tauri/Cargo.toml src-tauri/about.hbs -o rust-licenses.txt
node scripts/third-party.mjs --rust rust-licenses.txt --out THIRD-PARTY-NOTICES.txt
```

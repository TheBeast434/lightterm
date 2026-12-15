# LightTerm

[English](README.md) · [Italiano](README.it.md) · [Français](README.fr.md) · [Español](README.es.md) · **Deutsch**

Ein schlankes, portables Terminal für **Windows 11**: eine einzige `.exe`, keine Installation, eine
kleine Linux-Shell an Bord, gespeicherte SSH- und Telnet-Sitzungen und Schlüsselwörter, die beim
Eintreffen der Ausgabe eingefärbt werden.

![Eine LightTerm-Sitzung](docs/site-img/de/sessione.webp)

- **Eine Datei:** `LightTerm.exe`, ohne Installation und ohne Administratorrechte. Gebaut mit [Tauri 2](https://tauri.app) auf dem WebView2, das Windows 11 schon mitbringt
- **Linux-Shell inklusive:** [busybox-w32](https://github.com/rmyorston/busybox-w32) (`sh`, `ls`, `grep`, `sed`, `awk`, `vi`, `tar`…), ohne VM und ohne WSL
- **SSH und scp:** der in Windows 11 eingebaute OpenSSH-Client
- **Terminal-Engine:** [xterm.js](https://xtermjs.org), dieselbe wie im Terminal von VS Code
- **Sprachen:** Englisch, Italienisch, Französisch, Spanisch und Deutsch, für die Oberfläche wie für den Befehl `m`

Website: <https://valerioblasi.github.io/lightterm/de/>

## Warum es das gibt

LightTerm entstand aus einem persönlichen Bedarf: ein Terminal, das genau das kann, was man jeden Tag
braucht (sich mit Servern verbinden, Logs lesen, Dateien verschieben), ohne den Ballast von Funktionen,
die nie genutzt werden. Schlank, schnell zu lernen und in erster Linie für die Tastatur gedacht: Fast
jede Aktion hat ein Tastenkürzel oder einen kurzen Befehl, die Maus ist nie zwingend nötig.

**LightTerm wurde vollständig mit KI entwickelt.** Der Autor hat beschrieben, was gebraucht wurde, jede
Version im echten Arbeitsalltag getestet und entschieden, was bleibt; der Code wurde von einem KI-Assistenten geschrieben.

## Sitzungen: der Befehl `m`

Im Tab **Linux (BusyBox)**:

| Befehl | Wirkung |
|---|---|
| `m` | Nummeriertes Menü der SSH/Telnet-Sitzungen: Nummer oder Name eingeben |
| `m add` | Neue Sitzung: Name, ssh/telnet, Host, Port, Benutzer, Tabfarbe, Keepalive, Wiederverbindung, Passwort |
| `<Name>` | Jede Sitzung ist auch ein Befehl: `vm01` entspricht `m vm01` |
| `m ls` | Liste der Sitzungen |
| `m rm <Name>` | Löscht Sitzung, Alias und gespeichertes Passwort |
| `m pass <Name>` | Ändert oder löscht das gespeicherte Passwort |
| `m edit <Name>` | Ändert Host, Port und Benutzer (Eingabe behält den aktuellen Wert) |
| `m key <Name>` | Kopiert den öffentlichen Schlüssel erneut auf den Server |
| `m color <Name>` | Tabfarbe der Sitzung |
| `m opts <Name>` | Keepalive, automatische Wiederverbindung und Kompatibilität mit alten Geräten |
| `m get` / `m put` | Dateien herunter-/hochladen (siehe *Dateiübertragung*) |
| `m keys` | Alle Tastenkürzel (auch `?` im Menü) |

Gespeicherte Sitzungen stehen auch im Menü **▾** neben dem `+`.

![Das Menü von m](docs/site-img/de/m-menu.webp)

**Automatische Anmeldung.** Beim Anlegen einer SSH-Sitzung versucht `m` zuerst, den öffentlichen
Schlüssel auf den Server zu kopieren (wie `ssh-copy-id`, bei Bedarf wird ein Schlüssel erzeugt). Klappt
das, wird das Passwort nicht mehr gebraucht. Sonst (Appliances, Switches, Server ohne Schlüssel-Login)
bleibt das Passwort gespeichert und LightTerm gibt es ein, wenn ssh danach fragt.

**Sicherheit.**
- Passwörter werden mit **Windows DPAPI** in `LightTerm-data\vault` verschlüsselt: Nur Ihr
  Windows-Benutzer auf diesem PC kann sie lesen; auf einen anderen Rechner kopiert sind sie nutzlos
- Ein Passwort erscheint nie auf dem Bildschirm oder im Verlauf und wird **einmal** pro Verbindung
  gesendet: Ist es falsch, tippt man es selbst, damit das Konto nicht gesperrt wird
- Es wird nur bei der genauen ssh-Abfrage für diesen Server eingegeben (`user@host's password:`), nie bei
  einer `sudo`-Abfrage oder einer von einem Server vorgetäuschten Abfrage
- Jeder Tab hat ein geheimes Token: Ein entfernter Server kann sich nicht als `m` ausgeben
- Links in der Ausgabe öffnen sich im Standardbrowser nur mit **Strg+Klick**
- Einstellungen → *Gespeicherte Sitzungen und Passwörter*: **Anzeigen** zeigt ein Passwort 30 Sekunden lang, **Kopieren** kopiert es

Der Telnet-Client von Windows ist standardmäßig aus. Zum Aktivieren (PowerShell als Administrator):
`dism /online /Enable-Feature /FeatureName:TelnetClient`

## Alte Geräte

Switches, Router, Appliances und Server von vor einigen Jahren akzeptieren oft nur Algorithmen, die
modernes SSH abschaltet. LightTerm behandelt sie **pro Sitzung**, nie global:

- Wird eine Verbindung wegen alter Algorithmen abgelehnt, macht `m` einen kurzen Test, zeigt, was der
  Server anbietet (zum Beispiel `diffie-hellman-group1-sha1`, `ssh-rsa`, `aes128-cbc`), und fragt, ob
  **nur diese** für die Sitzung eingeschaltet werden sollen; die nächsten Verbindungen klappen sofort
- Braucht der Server, was OpenSSH unter Windows nicht mehr kann (**SSH-1**, **DSA**-Schlüssel, sehr alte
  Chiffren), bietet `m` den **Legacy-Client** an: `plink`/`pscp` von PuTTY (MIT-Lizenz), in LightTerm enthalten
- Ein orangefarbenes **OLD** am Tab und `OLD` in `m ls` zeigen Sitzungen mit schwacher Verschlüsselung;
  `m opts <Name>` schaltet die Kompatibilität ein oder aus. Auch Dateiübertragungen nutzen sie

Nur in vertrauenswürdigen Netzen verwenden: Nach heutigen Maßstäben sind diese Algorithmen schwach.

## Tabs

- **Farbe:** Rechtsklick auf den Tab (Rot für Produktion zum Beispiel); **umbenennen:** Doppelklick; **verschieben:** ziehen
- Name und Farbe werden für Sitzungen, die mit `m` geöffnet wurden, **gespeichert**
- Bei vielen Tabs erscheint darunter eine schmale Leiste zum Blättern
- **Alt + Pfeile**, **Alt + Mausrad**, **Umschalt + Pfeile** oder **Strg+Bild↑/Bild↓** wechseln den Tab
- Ein **Neonpunkt** markiert Hintergrund-Tabs mit neuer Ausgabe

![Tabs](docs/site-img/de/schede.webp)

## Verbindungen, die halten: die LEDs KA, AR und ML

Oben rechts an jedem Tab:

- **KA, Keepalive** (Strg+Umschalt+A): Ein Signal alle 30 s hält eine untätige Verbindung am Leben (ab der nächsten Verbindung)
- **AR, automatische Wiederverbindung** (Strg+Umschalt+R): Bricht die Leitung ab, verbindet `m` nach einem kurzen Countdown neu (Eingabe = sofort, q = abbrechen)
- **ML, mehrzeiliges Einfügen** (Strg+Umschalt+M): Vor dem Einfügen mehrerer Zeilen erscheinen sie in einem bearbeitbaren Fenster

Die letzte Wahl wird pro Sitzung (und pro Shell-Typ) gespeichert, auch über einen Neustart hinweg.

![Mehrzeiliges Einfügen](docs/site-img/de/incolla.webp)

## Dateiübertragung (scp)

Funktioniert mit den mit `m` gespeicherten **SSH**-Sitzungen: Host, Benutzer, Port und Schlüssel oder
Passwort kommen aus der Sitzung. Genutzt wird das in Windows 11 eingebaute `scp`.

| Wie | Wirkung |
|---|---|
| Dateien oder Ordner auf den Tab **ziehen** | lädt sie in den **aktuellen Ordner** des Servers hoch |
| Einen Dateinamen im Terminal **markieren** und **Strg+Umschalt+D** drücken | lädt die Datei nach **Downloads** herunter |
| `m get <Sitzung> <entfernte Datei> [lokaler Ordner]` | vom Server herunterladen |
| `m put <Sitzung> <lokale Datei> [entfernter Ordner]` | auf den Server hochladen (Standard: Home) |

- Eine **Bestätigung** zeigt Quelle und Ziel vor dem Start (Eingabe überträgt, Esc bricht ab); **Ordner ändern…** wählt ein anderes Ziel
- Fortschritt, Geschwindigkeit und Restzeit unten rechts, nur im Ausgangstab; die anderen Tabs zeigen `⇅`
- Eine heruntergeladene Datei, die schon existiert, wird als `Name (1).ext` gespeichert

![Bestätigung des Uploads](docs/site-img/de/conferma.webp)

## Hervorhebung von Schlüsselwörtern

Die Ausgabe wird beim Eintreffen gelesen und manche Wörter in **drei Gruppen** eingefärbt: Rot für
Fehler (`error`, `fail`, `failed`, `no`, `false`, `denied`…), Grün für Erfolg (`ok`, `true`, `yes`,
`active`, `running`…), Orange für Warnungen (`warning`, `none`, `null`, `unknown`…). Listen und Farben
stehen in den Einstellungen. Die Hervorhebung **verändert die Ausgabe nicht**: Kopieren und Einfügen,
`vim`, `htop` und `less` bleiben unberührt.

**Suche:** `Strg+Umschalt+F`, mit Groß-/Kleinschreibung, ganzem Wort und regulären Ausdrücken; Treffer
werden in alter und neuer Ausgabe hervorgehoben, die 📌-Nadel behält sie nach dem Schließen der Leiste.

## Aufzeichnung und Verlauf

- **`Strg+Umschalt+L`** startet und beendet die Aufzeichnung des aktiven Tabs in `<Tabname>_JJJJ-MM-TT_hh-mm-ss.log`,
  standardmäßig in `Dokumente\LightTerm\Log`
- Format **Text** (was zu sehen ist, ohne Farbcodes) oder **roh** (mit ANSI-Farben); Datum und Uhrzeit pro Zeile optional
- **Verlauf** jedes Tabs: Einstellungen → *Verlaufszeilen pro Tab* (standardmäßig 50.000, bis 1.000.000)

## Themes

**`Strg+Umschalt+K`** öffnet die Theme-Auswahl: Pfeiltasten zeigen eine Vorschau, Eingabe bestätigt, Esc geht zurück.
31 Themes inklusive (Dark Modern, Dracula, One Dark Pro, Tokyo Night, Nord, Solarized… dazu LightTerms
eigene Neon-, Nachtblau- und warme helle Themes), die in VS Code installierten Themes (falls vorhanden)
und der Import von VS-Code-Themes als `.json`.

![Themes](docs/site-img/de/temi.webp)

## Sprache

Einstellungen → *Sprache*: **Automatisch** folgt der Windows-Sprache (Englisch, wenn es keine der fünf
ist), oder English, Italiano, Français, Español, Deutsch auswählen. Die Oberfläche wechselt sofort; der
Befehl `m` nutzt die neue Sprache in neuen Tabs.

## Tastenkürzel

| Tasten | Aktion |
|---|---|
| `Strg+N` oder `Strg+Umschalt+T` / `Strg+Umschalt+W` | Neuer Tab / Tab schließen |
| `Alt+←/→`, `Alt` + Mausrad, `Umschalt+←/→`, `Strg+Bild↑/Bild↓` | Vorheriger / nächster Tab |
| `Strg` (oder `Alt`) + ziehen | Rechteckauswahl |
| Markieren / Rechtsklick / `Strg+V` | Kopieren / einfügen / einfügen |
| `Strg+Umschalt+C` / `Strg+Umschalt+V` | Kopieren / einfügen |
| `Strg` + Klick auf einen Link | Öffnet ihn im Standardbrowser |
| `Strg+Umschalt+F` | Suchen (Text oder Regex), `F3` / `Umschalt+F3` |
| `Strg+Umschalt+K` | Farbschema |
| `Strg+Umschalt+L` | Aufzeichnung starten / beenden |
| `Strg+Umschalt+A` / `R` / `M` | LEDs KA / AR / ML |
| `Strg+Umschalt+D` | Markierte Datei herunterladen |
| `Strg +` / `Strg -` / `Strg 0`, `Strg` + Mausrad | Textgröße |
| `F11` | Vollbild |

## Herunterladen und starten

1. `LightTerm.exe` aus dem [neuesten Release](https://github.com/valerioblasi/lightterm/releases/latest) herunterladen
2. An einen beliebigen Ort kopieren (Desktop, USB-Stick, `C:\Tools`…) und starten
3. Beim ersten Start kann Windows warnen, dass die Datei aus dem Internet stammt: **Weitere Informationen → Trotzdem ausführen**,
   oder Rechtsklick → Eigenschaften → **Zulassen**

Einstellungen, Sitzungen und verschlüsselte Passwörter liegen in `LightTerm-data` neben der exe: Beide
zusammen kopieren nimmt alles mit. Ist der Ordner schreibgeschützt, wird `%LOCALAPPDATA%\LightTerm`
genutzt. Zum Deinstallieren die exe und `LightTerm-data` löschen.

Diagnose: Einstellungen → *Info* (Version, Ordner, *Informationen kopieren*) und `LightTerm-data\lightterm.log`.
Hängt der PC oder sieht der Text falsch aus, *Grafikbeschleunigung (WebGL)* abschalten.

## Aus dem Quellcode bauen

Voraussetzungen: [Node.js 20+](https://nodejs.org), [Rust](https://rustup.rs), Visual Studio Build Tools
(„Desktopentwicklung mit C++“).

```powershell
git clone https://github.com/valerioblasi/lightterm.git
cd lightterm
npm install
npm run fetch-busybox         # das kleine Linux, nach src-tauri/resources
npm run fetch-putty           # optional: plink/pscp für alte Geräte
npx tauri dev                 # Entwicklung
npx tauri build --no-bundle   # src-tauri/target/release/lightterm.exe (portabel)
```

Jeder Push baut die exe mit GitHub Actions (Artefakt **LightTerm-portable**); ein Tag `v*` veröffentlicht ein Release.

Übersetzungen: `src/lang/<Code>.js` für die Oberfläche, `src-tauri/resources/lang/m-<Code>.sh` für `m`,
`scripts/site/strings.mjs` für die Website.

## Lizenz

LightTerm steht unter der [MIT-Lizenz](LICENSE).

Die exe enthält plink/pscp von PuTTY (MIT) und busybox-w32 (GPLv2), unverändert aus dem
[offiziellen Quellcode](https://github.com/rmyorston/busybox-w32) gebaut: Die verwendete Revision und der
Lizenztext stehen in `THIRD-PARTY-NOTICES.txt`, das jedem Release beiliegt, zusammen mit den Lizenzen der
JavaScript-Bibliotheken, der Schriften (OFL und UFL) und der enthaltenen Rust-Bibliotheken.

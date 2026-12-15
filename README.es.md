# LightTerm

[English](README.md) · [Italiano](README.it.md) · [Français](README.fr.md) · **Español** · [Deutsch](README.de.md)

Un terminal ligero y portátil para **Windows 11**: un solo `.exe`, nada que instalar, un pequeño shell
Linux integrado, sesiones SSH y Telnet guardadas y palabras clave coloreadas a medida que llega la salida.

![Una sesión de LightTerm](docs/site-img/es/sessione.webp)

- **Un solo archivo:** `LightTerm.exe`, sin instalación ni permisos de administrador. Hecho con [Tauri 2](https://tauri.app) sobre el WebView2 que ya trae Windows 11
- **Shell Linux incluido:** [busybox-w32](https://github.com/rmyorston/busybox-w32) (`sh`, `ls`, `grep`, `sed`, `awk`, `vi`, `tar`…), sin máquina virtual ni WSL
- **SSH y scp:** el cliente OpenSSH integrado en Windows 11
- **Motor del terminal:** [xterm.js](https://xtermjs.org), el mismo del terminal de VS Code
- **Idiomas:** inglés, italiano, francés, español y alemán, tanto la interfaz como el comando `m`

Sitio web: <https://valerioblasi.github.io/lightterm/es/>

## Por qué existe

LightTerm nace de una necesidad personal: un terminal que hiciera exactamente lo que hace falta cada día
(conectarse a servidores, leer registros, mover archivos) sin el peso de funciones que nunca se usan.
Ligero, fácil de aprender y pensado ante todo para el teclado: casi cada acción tiene un atajo o un
comando corto, y el ratón nunca es imprescindible.

**LightTerm se ha desarrollado íntegramente con IA.** El autor describió lo que necesitaba, probó cada
versión en el trabajo real y decidió qué conservar; el código lo escribió un asistente de IA.

## Sesiones: el comando `m`

En la pestaña **Linux (BusyBox)**:

| Comando | Qué hace |
|---|---|
| `m` | Menú numerado de las sesiones SSH/Telnet: escribir un número o un nombre |
| `m add` | Nueva sesión: nombre, ssh/telnet, host, puerto, usuario, color de la pestaña, keepalive, reconexión, contraseña |
| `<nombre>` | Cada sesión es también un comando: `vm01` equivale a `m vm01` |
| `m ls` | Lista de sesiones |
| `m rm <nombre>` | Borra la sesión, su alias y su contraseña guardada |
| `m pass <nombre>` | Cambia o borra la contraseña guardada |
| `m edit <nombre>` | Cambia host, puerto y usuario (Intro mantiene el valor actual) |
| `m key <nombre>` | Vuelve a copiar la clave pública en el servidor |
| `m color <nombre>` | Color de la pestaña de la sesión |
| `m opts <nombre>` | Keepalive, reconexión automática y compatibilidad con equipos antiguos |
| `m get` / `m put` | Descargar / subir archivos (ver *Transferencia de archivos*) |
| `m keys` | Todos los atajos (también `?` en el menú) |

Las sesiones guardadas aparecen también en el menú **▾** junto al `+`.

![El menú de m](docs/site-img/es/m-menu.webp)

**Acceso automático.** Al crear una sesión SSH, `m` intenta primero copiar la clave pública en el
servidor (como `ssh-copy-id`, creando la clave si falta). Si lo consigue, la contraseña ya no hace falta.
Si no (appliances, switches, servidores que no aceptan claves), la contraseña queda guardada y LightTerm
la escribe cuando ssh la pide.

**Seguridad.**
- Las contraseñas se cifran con **DPAPI de Windows** en `LightTerm-data\vault`: solo tu usuario de
  Windows en ese PC puede leerlas; copiadas a otro equipo no sirven
- Una contraseña nunca aparece en pantalla ni en el historial, y se envía **una sola vez** por conexión:
  si es incorrecta se escribe a mano, para no bloquear la cuenta
- Solo se escribe en la petición exacta de ssh para ese servidor (`user@host's password:`), nunca en un
  aviso de `sudo` ni en una petición falsa impresa por un servidor
- Cada pestaña tiene un token secreto: un servidor remoto no puede hacerse pasar por `m`
- Los enlaces de la salida se abren en el navegador predeterminado solo con **Ctrl+clic**
- Ajustes → *Sesiones guardadas y contraseñas*: **Mostrar** enseña una contraseña 30 segundos, **Copiar** la copia

El cliente Telnet de Windows viene desactivado. Para activarlo (PowerShell como administrador):
`dism /online /Enable-Feature /FeatureName:TelnetClient`

## Equipos antiguos

Switches, routers, appliances y servidores de hace unos años suelen aceptar solo algoritmos que el SSH
moderno tiene desactivados. LightTerm los gestiona **sesión por sesión**, nunca de forma global:

- Si una conexión se rechaza por algoritmos antiguos, `m` hace una prueba breve, muestra lo que ofrece el
  servidor (por ejemplo `diffie-hellman-group1-sha1`, `ssh-rsa`, `aes128-cbc`) y pregunta si reactivar
  **solo esos** para esa sesión; las conexiones siguientes funcionan al momento
- Si el servidor necesita lo que el OpenSSH de Windows ya no tiene (**SSH-1**, claves **DSA**, cifrados
  muy antiguos), `m` propone el **cliente legacy**: `plink`/`pscp` de PuTTY (licencia MIT), incluido en LightTerm
- Una etiqueta naranja **OLD** en la pestaña, y `OLD` en `m ls`, señalan las sesiones con cifrado débil;
  `m opts <nombre>` activa o quita la compatibilidad. Las transferencias de archivos también la usan

Usarlo solo en redes de confianza: según los estándares actuales, estos algoritmos son débiles.

## Pestañas

- **Color:** clic derecho en la pestaña (rojo para producción, por ejemplo); **renombrar:** doble clic; **mover:** arrastrar
- El nombre y el color se **recuerdan** para las sesiones abiertas con `m`
- Con muchas pestañas aparece debajo una barra fina para desplazarlas
- **Alt + flechas**, **Alt + rueda**, **Mayús + flechas** o **Ctrl+RePág/AvPág** cambian de pestaña
- Un **punto neón** marca las pestañas en segundo plano con salida nueva

![Pestañas](docs/site-img/es/schede.webp)

## Conexiones que no se caen: los LED KA, AR y ML

Arriba a la derecha de cada pestaña:

- **KA, keepalive** (Ctrl+Mayús+A): una señal cada 30 s mantiene viva una conexión inactiva (desde la próxima conexión)
- **AR, reconexión automática** (Ctrl+Mayús+R): si la línea se cae, `m` vuelve a conectar tras una breve cuenta atrás (Intro = ahora, q = cancelar)
- **ML, pegado de varias líneas** (Ctrl+Mayús+M): antes de pegar más de una línea se muestran en una ventana editable

La última elección se recuerda para cada sesión (y cada tipo de shell), también tras reiniciar.

![Pegado de varias líneas](docs/site-img/es/incolla.webp)

## Transferencia de archivos (scp)

Funciona con las sesiones **SSH** guardadas con `m`: host, usuario, puerto y clave o contraseña salen de
la sesión. Usa el `scp` integrado en Windows 11.

| Cómo | Qué hace |
|---|---|
| **Arrastrar** archivos o carpetas a la pestaña | los sube a la **carpeta actual** del servidor |
| **Seleccionar** un nombre de archivo en el terminal y pulsar **Ctrl+Mayús+D** | lo descarga en **Descargas** |
| `m get <sesión> <archivo remoto> [carpeta local]` | descarga del servidor |
| `m put <sesión> <archivo local> [carpeta remota]` | sube al servidor (predeterminada: home) |

- Una **confirmación** muestra origen y destino antes de empezar (Intro transfiere, Esc cancela); **Cambiar carpeta…** elige otro destino
- Progreso, velocidad y tiempo restante abajo a la derecha, solo en la pestaña de origen; las demás muestran `⇅`
- Un archivo descargado que ya existe se guarda como `nombre (1).ext`

![Confirmación de subida](docs/site-img/es/conferma.webp)

## Resaltado de palabras clave

La salida se lee mientras llega y algunas palabras se colorean en **tres grupos**: rojo para errores
(`error`, `fail`, `failed`, `no`, `false`, `denied`…), verde para el éxito (`ok`, `true`, `yes`,
`active`, `running`…), naranja para avisos (`warning`, `none`, `null`, `unknown`…). Listas y colores
están en los ajustes. El resaltado **no modifica la salida**: copiar y pegar, `vim`, `htop` y `less`
quedan intactos.

**Búsqueda:** `Ctrl+Mayús+F`, con mayúsculas, palabra completa y expresiones regulares; las
coincidencias se resaltan en la salida anterior y en la nueva, y el 📌 las mantiene al cerrar la barra.

## Grabación e historial

- **`Ctrl+Mayús+L`** inicia y detiene la grabación de la pestaña activa en `<nombre de la pestaña>_AAAA-MM-DD_hh-mm-ss.log`,
  por defecto en `Documentos\LightTerm\Log`
- Formato **texto** (lo que se ve, sin códigos de color) o **en bruto** (con colores ANSI); fecha y hora en cada línea opcional
- **Historial** de cada pestaña: Ajustes → *Líneas de historial por pestaña* (50.000 por defecto, hasta 1.000.000)

## Temas

**`Ctrl+Mayús+K`** abre el selector de temas: las flechas muestran la vista previa, Intro confirma, Esc vuelve atrás.
31 temas incluidos (Dark Modern, Dracula, One Dark Pro, Tokyo Night, Nord, Solarized… más los temas
LightTerm neón, azul noche y claros cálidos), los temas instalados en VS Code (si está) y la importación
de temas VS Code `.json`.

![Temas](docs/site-img/es/temi.webp)

## Idioma

Ajustes → *Idioma*: **Automático** sigue el idioma de Windows (inglés si no es uno de los cinco), o se
elige English, Italiano, Français, Español, Deutsch. La interfaz cambia al momento; el comando `m` usa
el nuevo idioma en las pestañas nuevas.

## Atajos

| Teclas | Acción |
|---|---|
| `Ctrl+N` o `Ctrl+Mayús+T` / `Ctrl+Mayús+W` | Nueva pestaña / cerrar pestaña |
| `Alt+←/→`, `Alt` + rueda, `Mayús+←/→`, `Ctrl+RePág/AvPág` | Pestaña anterior / siguiente |
| `Ctrl` (o `Alt`) + arrastrar | Selección rectangular |
| Seleccionar / clic derecho / `Ctrl+V` | Copiar / pegar / pegar |
| `Ctrl+Mayús+C` / `Ctrl+Mayús+V` | Copiar / pegar |
| `Ctrl` + clic en un enlace | Lo abre en el navegador predeterminado |
| `Ctrl+Mayús+F` | Buscar (texto o regex), `F3` / `Mayús+F3` |
| `Ctrl+Mayús+K` | Tema de color |
| `Ctrl+Mayús+L` | Iniciar / detener la grabación |
| `Ctrl+Mayús+A` / `R` / `M` | LED KA / AR / ML |
| `Ctrl+Mayús+D` | Descargar el archivo seleccionado |
| `Ctrl +` / `Ctrl -` / `Ctrl 0`, `Ctrl` + rueda | Tamaño del texto |
| `F11` | Pantalla completa |

## Descargar y ejecutar

1. Descargar `LightTerm.exe` de la [última versión](https://github.com/valerioblasi/lightterm/releases/latest)
2. Copiarlo donde se prefiera (Escritorio, un USB, `C:\Tools`…) y ejecutarlo
3. En el primer arranque Windows puede avisar de que el archivo viene de internet: **Más información → Ejecutar de todas formas**,
   o clic derecho → Propiedades → **Desbloquear**

Ajustes, sesiones y contraseñas cifradas están en `LightTerm-data`, junto al exe: copiando ambos se
traslada todo. Si esa carpeta es de solo lectura se usa `%LOCALAPPDATA%\LightTerm`. Para desinstalar,
borrar el exe y `LightTerm-data`.

Diagnóstico: Ajustes → *Información* (versión, carpetas, *Copiar información*) y `LightTerm-data\lightterm.log`.
Si el PC se bloquea o el texto se ve mal, desactivar *Aceleración gráfica (WebGL)*.

## Compilar desde el código fuente

Requisitos: [Node.js 20+](https://nodejs.org), [Rust](https://rustup.rs), Visual Studio Build Tools
("Desarrollo para el escritorio con C++").

```powershell
git clone https://github.com/valerioblasi/lightterm.git
cd lightterm
npm install
npm run fetch-busybox         # el pequeño Linux, en src-tauri/resources
npm run fetch-putty           # opcional: plink/pscp para equipos antiguos
npx tauri dev                 # desarrollo
npx tauri build --no-bundle   # src-tauri/target/release/lightterm.exe (portátil)
```

Cada push compila el exe con GitHub Actions (artefacto **LightTerm-portable**); un tag `v*` publica una versión.

Traducciones: `src/lang/<código>.js` para la interfaz, `src-tauri/resources/lang/m-<código>.sh` para `m`,
`scripts/site/strings.mjs` para el sitio web.

## Licencia

LightTerm se distribuye con [licencia MIT](LICENSE).

El exe incluye plink/pscp de PuTTY (MIT) y busybox-w32 (GPLv2), compilado sin cambios desde el
[código oficial](https://github.com/rmyorston/busybox-w32): la revisión usada y el texto de la licencia
están en `THIRD-PARTY-NOTICES.txt`, adjunto a cada versión junto con las licencias de las bibliotecas
JavaScript, de las fuentes (OFL y UFL) y de las bibliotecas Rust incluidas.

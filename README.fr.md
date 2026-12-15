# LightTerm

[English](README.md) · [Italiano](README.it.md) · **Français** · [Español](README.es.md) · [Deutsch](README.de.md)

Un terminal léger et portable pour **Windows 11** : un seul `.exe`, rien à installer, un petit shell
Linux intégré, des sessions SSH et Telnet enregistrées et des mots-clés colorés au fil de la sortie.

![Une session LightTerm](docs/site-img/fr/sessione.webp)

- **Un seul fichier :** `LightTerm.exe`, sans installation ni droits d'administrateur. Construit avec [Tauri 2](https://tauri.app) sur le WebView2 déjà présent dans Windows 11
- **Shell Linux inclus :** [busybox-w32](https://github.com/rmyorston/busybox-w32) (`sh`, `ls`, `grep`, `sed`, `awk`, `vi`, `tar`…), sans VM ni WSL
- **SSH et scp :** le client OpenSSH intégré à Windows 11
- **Moteur du terminal :** [xterm.js](https://xtermjs.org), le même que le terminal de VS Code
- **Langues :** anglais, italien, français, espagnol et allemand, pour l'interface comme pour la commande `m`

Site : <https://valerioblasi.github.io/lightterm/fr/>

## Pourquoi il existe

LightTerm est né d'un besoin personnel : un terminal qui fasse exactement ce qui sert chaque jour (se
connecter aux serveurs, lire des journaux, déplacer des fichiers) sans le poids de fonctions qui ne
servent jamais. Léger, rapide à prendre en main et pensé d'abord pour le clavier : presque chaque action
a un raccourci ou une commande courte, et la souris n'est jamais indispensable.

**LightTerm a été entièrement développé avec l'IA.** L'auteur a décrit ce dont il avait besoin, a testé
chaque version en conditions réelles et a choisi ce qu'il fallait garder ; le code a été écrit par un assistant IA.

## Les sessions : la commande `m`

Dans l'onglet **Linux (BusyBox)** :

| Commande | Effet |
|---|---|
| `m` | Menu numéroté des sessions SSH/Telnet : taper un numéro ou un nom |
| `m add` | Nouvelle session : nom, ssh/telnet, hôte, port, utilisateur, couleur de l'onglet, keepalive, reconnexion, mot de passe |
| `<nom>` | Chaque session est aussi une commande : `vm01` équivaut à `m vm01` |
| `m ls` | Liste des sessions |
| `m rm <nom>` | Supprime la session, son alias et son mot de passe |
| `m pass <nom>` | Change ou supprime le mot de passe enregistré |
| `m edit <nom>` | Change l'hôte, le port et l'utilisateur (Entrée garde la valeur actuelle) |
| `m key <nom>` | Recopie la clé publique sur le serveur |
| `m color <nom>` | Couleur de l'onglet de la session |
| `m opts <nom>` | Keepalive, reconnexion automatique et compatibilité avec les équipements anciens |
| `m get` / `m put` | Télécharger / envoyer des fichiers (voir *Transfert de fichiers*) |
| `m keys` | Tous les raccourcis (aussi `?` dans le menu) |

Les sessions enregistrées apparaissent aussi dans le menu **▾** à côté du `+`.

![Le menu de m](docs/site-img/fr/m-menu.webp)

**Connexion automatique.** À la création d'une session SSH, `m` essaie d'abord de copier la clé publique
sur le serveur (comme `ssh-copy-id`, en créant la clé si besoin). Si cela marche, le mot de passe ne sert
plus. Sinon (appliances, commutateurs, serveurs qui refusent les clés) le mot de passe reste enregistré
et LightTerm le saisit quand ssh le demande.

**Sécurité.**
- Les mots de passe sont chiffrés avec **DPAPI de Windows** dans `LightTerm-data\vault` : seul votre
  utilisateur Windows sur ce PC peut les lire ; copiés sur un autre ordinateur, ils sont inutilisables
- Un mot de passe n'apparaît jamais à l'écran ni dans l'historique, et il est envoyé **une seule fois**
  par connexion : s'il est faux, on le tape à la main, pour ne pas bloquer le compte
- Il n'est saisi qu'à l'invite exacte de ssh pour ce serveur (`user@host's password:`), jamais à une
  invite `sudo` ni à une fausse invite affichée par un serveur
- Chaque onglet a un jeton secret : un serveur distant ne peut pas se faire passer pour `m`
- Les liens de la sortie s'ouvrent dans le navigateur par défaut seulement avec **Ctrl+clic**
- Réglages → *Sessions enregistrées et mots de passe* : **Afficher** montre un mot de passe 30 secondes, **Copier** le copie

Le client Telnet de Windows est désactivé par défaut. Pour l'activer (PowerShell en administrateur) :
`dism /online /Enable-Feature /FeatureName:TelnetClient`

## Équipements anciens

Les commutateurs, routeurs, appliances et serveurs d'il y a quelques années n'acceptent souvent que des
algorithmes que le SSH moderne désactive. LightTerm les gère **session par session**, jamais globalement :

- Si une connexion est refusée à cause d'algorithmes anciens, `m` fait un court test, affiche ce que
  propose le serveur (par exemple `diffie-hellman-group1-sha1`, `ssh-rsa`, `aes128-cbc`) et demande s'il
  faut réactiver **seulement ceux-là** pour cette session ; les connexions suivantes marchent aussitôt
- Si le serveur demande ce qu'OpenSSH de Windows n'a plus (**SSH-1**, clés **DSA**, très anciens
  chiffrements), `m` propose le **client legacy** : `plink`/`pscp` de PuTTY (licence MIT), inclus dans LightTerm
- Une étiquette orange **OLD** sur l'onglet, et `OLD` dans `m ls`, signalent les sessions au chiffrement
  faible ; `m opts <nom>` active ou retire la compatibilité. Les transferts de fichiers l'utilisent aussi

À utiliser seulement sur des réseaux de confiance : selon les normes actuelles, ces algorithmes sont faibles.

## Onglets

- **Couleur :** clic droit sur l'onglet (rouge pour la production, par exemple) ; **renommer :** double-clic ; **déplacer :** glisser
- Le nom et la couleur sont **mémorisés** pour les sessions ouvertes avec `m`
- Avec beaucoup d'onglets, une fine barre apparaît dessous pour les faire défiler
- **Alt + flèches**, **Alt + molette**, **Maj + flèches** ou **Ctrl+PgPréc/PgSuiv** changent d'onglet
- Un **point néon** signale les onglets en arrière-plan qui ont reçu du texte

![Onglets](docs/site-img/fr/schede.webp)

## Des connexions qui tiennent : les LED KA, AR et ML

En haut à droite de chaque onglet :

- **KA, keepalive** (Ctrl+Maj+A) : un signal toutes les 30 s maintient une connexion inactive (à partir de la prochaine connexion)
- **AR, reconnexion automatique** (Ctrl+Maj+R) : si la ligne tombe, `m` se reconnecte après un court compte à rebours (Entrée = tout de suite, q = annuler)
- **ML, collage multiligne** (Ctrl+Maj+M) : avant de coller plusieurs lignes, elles s'affichent dans une fenêtre modifiable

Le dernier choix est mémorisé pour chaque session (et chaque type de shell), même après un redémarrage.

![Collage multiligne](docs/site-img/fr/incolla.webp)

## Transfert de fichiers (scp)

Fonctionne avec les sessions **SSH** enregistrées avec `m` : hôte, utilisateur, port et clé ou mot de
passe viennent de la session. Utilise le `scp` intégré à Windows 11.

| Comment | Effet |
|---|---|
| **Glisser** des fichiers ou dossiers sur l'onglet | les envoie dans le **dossier courant** du serveur |
| **Sélectionner** un nom de fichier dans le terminal puis **Ctrl+Maj+D** | le télécharge dans **Téléchargements** |
| `m get <session> <fichier distant> [dossier local]` | télécharge depuis le serveur |
| `m put <session> <fichier local> [dossier distant]` | envoie sur le serveur (par défaut : home) |

- Une **confirmation** montre la source et la destination avant le départ (Entrée transfère, Échap annule) ; **Changer de dossier…** choisit une autre destination
- Progression, vitesse et temps restant en bas à droite, seulement dans l'onglet d'origine ; les autres affichent `⇅`
- Un fichier téléchargé qui existe déjà est enregistré sous `nom (1).ext`

![Confirmation d'envoi](docs/site-img/fr/conferma.webp)

## Surbrillance des mots-clés

La sortie est lue au fil de l'eau et certains mots sont colorés en **trois groupes** : rouge pour les
erreurs (`error`, `fail`, `failed`, `no`, `false`, `denied`…), vert pour la réussite (`ok`, `true`,
`yes`, `active`, `running`…), orange pour les avertissements (`warning`, `none`, `null`, `unknown`…).
Listes et couleurs sont dans les réglages. La surbrillance **ne modifie pas la sortie** : copier-coller,
`vim`, `htop` et `less` restent intacts.

**Recherche :** `Ctrl+Maj+F`, avec casse, mot entier et expressions régulières ; les résultats sont
surlignés dans la sortie passée et nouvelle, et l'épingle 📌 les garde après la fermeture de la barre.

## Enregistrement et historique

- **`Ctrl+Maj+L`** démarre et arrête l'enregistrement de l'onglet actif dans `<nom de l'onglet>_AAAA-MM-JJ_hh-mm-ss.log`,
  par défaut dans `Documents\LightTerm\Log`
- Format **texte** (ce qui est affiché, sans codes couleur) ou **brut** (avec les couleurs ANSI) ; date et heure sur chaque ligne en option
- **Historique** de chaque onglet : Réglages → *Lignes d'historique par onglet* (50 000 par défaut, jusqu'à 1 000 000)

## Thèmes

**`Ctrl+Maj+K`** ouvre le sélecteur de thèmes : les flèches donnent un aperçu, Entrée valide, Échap revient en arrière.
31 thèmes inclus (Dark Modern, Dracula, One Dark Pro, Tokyo Night, Nord, Solarized… plus les thèmes
LightTerm néon, bleu nuit et clairs chauds), les thèmes installés dans VS Code (s'il est présent) et
l'import de thèmes VS Code `.json`.

![Thèmes](docs/site-img/fr/temi.webp)

## Langue

Réglages → *Langue* : **Automatique** suit la langue de Windows (anglais si ce n'est pas l'une des cinq),
ou bien English, Italiano, Français, Español, Deutsch. L'interface change aussitôt ; la commande `m`
utilise la nouvelle langue dans les nouveaux onglets.

## Raccourcis

| Touches | Action |
|---|---|
| `Ctrl+N` ou `Ctrl+Maj+T` / `Ctrl+Maj+W` | Nouvel onglet / fermer l'onglet |
| `Alt+←/→`, `Alt` + molette, `Maj+←/→`, `Ctrl+PgPréc/PgSuiv` | Onglet précédent / suivant |
| `Ctrl` (ou `Alt`) + glisser | Sélection rectangulaire |
| Sélection / clic droit / `Ctrl+V` | Copier / coller / coller |
| `Ctrl+Maj+C` / `Ctrl+Maj+V` | Copier / coller |
| `Ctrl` + clic sur un lien | L'ouvre dans le navigateur par défaut |
| `Ctrl+Maj+F` | Rechercher (texte ou regex), `F3` / `Maj+F3` |
| `Ctrl+Maj+K` | Thème de couleurs |
| `Ctrl+Maj+L` | Démarrer / arrêter l'enregistrement |
| `Ctrl+Maj+A` / `R` / `M` | LED KA / AR / ML |
| `Ctrl+Maj+D` | Télécharger le fichier sélectionné |
| `Ctrl +` / `Ctrl -` / `Ctrl 0`, `Ctrl` + molette | Taille du texte |
| `F11` | Plein écran |

## Télécharger et lancer

1. Télécharger `LightTerm.exe` depuis la [dernière version](https://github.com/valerioblasi/lightterm/releases/latest)
2. Le copier où l'on veut (Bureau, clé USB, `C:\Tools`…) et le lancer
3. Au premier lancement, Windows peut signaler que le fichier vient d'internet : **Informations complémentaires → Exécuter quand même**,
   ou clic droit → Propriétés → **Débloquer**

Réglages, sessions et mots de passe chiffrés sont dans `LightTerm-data`, à côté de l'exe : les copier
ensemble déplace tout. Si ce dossier est en lecture seule, `%LOCALAPPDATA%\LightTerm` est utilisé. Pour
désinstaller, supprimer l'exe et `LightTerm-data`.

Diagnostic : Réglages → *Infos* (version, dossiers, *Copier les informations*) et `LightTerm-data\lightterm.log`.
Si le PC se bloque ou si le texte s'affiche mal, désactiver *Accélération graphique (WebGL)*.

## Compiler depuis les sources

Prérequis : [Node.js 20+](https://nodejs.org), [Rust](https://rustup.rs), Visual Studio Build Tools
(« Développement Desktop en C++ »).

```powershell
git clone https://github.com/valerioblasi/lightterm.git
cd lightterm
npm install
npm run fetch-busybox         # le petit Linux, dans src-tauri/resources
npm run fetch-putty           # facultatif : plink/pscp pour les équipements anciens
npx tauri dev                 # développement
npx tauri build --no-bundle   # src-tauri/target/release/lightterm.exe (portable)
```

Chaque push compile l'exe avec GitHub Actions (artefact **LightTerm-portable**) ; un tag `v*` publie une version.

Traductions : `src/lang/<code>.js` pour l'interface, `src-tauri/resources/lang/m-<code>.sh` pour `m`,
`scripts/site/strings.mjs` pour le site.

## Licence

LightTerm est distribué sous [licence MIT](LICENSE).

L'exe inclut plink/pscp de PuTTY (MIT) et busybox-w32 (GPLv2), compilé sans modification depuis la
[source officielle](https://github.com/rmyorston/busybox-w32) : la révision utilisée et le texte de la
licence se trouvent dans `THIRD-PARTY-NOTICES.txt`, joint à chaque version avec les licences des
bibliothèques JavaScript, des polices (OFL et UFL) et des bibliothèques Rust incluses.

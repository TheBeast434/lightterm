# m - LightTerm SSH/Telnet session manager
#
#   m                 menu: numbered list, pick a number or a name
#   m <name|number>   opens the session (same as the <name> alias)
#   m add             creates a new session (and its alias)
#   m ls              lists the sessions
#   m rm <name>       deletes session, alias and saved password
#   m pass <name>     changes/saves the password
#   m edit <name>     changes host, port and user of the session
#   m key <name>      (re)copies the public key to the server (like ssh-copy-id)
#   m color <name>    changes the session's tab colour
#   m opts <name>     default keepalive and automatic reconnection
#   m keys            every LightTerm keyboard and mouse shortcut
#   m get <name> <remote file> [folder]        download (default: Downloads)
#   m put <name> <local file> [remote folder]  upload (default: home)
#   m help
#
# sessions.conf format: name|protocol|host|port|user|auth|colour|keepalive|reconnect|compat
#   (auth: key | password | none; keepalive and reconnect: 1 | 0, empty = 1;
#    colour: rosso arancio giallo verde azzurro blu viola rosa, the internal names;
#    compat: empty = modern SSH; "Opt=+alg,alg;Opt2=+alg" = old algorithms turned back on
#    for Windows OpenSSH; "plink" / "plink1" = PuTTY plink, SSH-2 / SSH-1, for what OpenSSH dropped)
#
# Texts come from lang/m-<language>.sh (LT_LANG, set by LightTerm); English is the fallback.

DATA="${LT_DATA:-$HOME/.lightterm}"
DB="$DATA/sessions.conf"
ALIASES="$DATA/sessions-aliases.sh"
KEY="$HOME/.ssh/id_ed25519"
PLINK_EXE="${LT_BIN:-${0%/*}}/plink.exe"
mkdir -p "$DATA" && touch "$DB"

E=$(printf '\033')
B="$E[1m"; G="$E[32m"; R="$E[31m"; Y="$E[33m"; C="$E[36m"; D="$E[90m"; N="$E[0m"

# Texts: English first, then the chosen language on top (a missing sentence stays in English).
# `.` is a shell builtin: no extra process on Windows.
_ld="${LT_BIN:-${0%/*}}/lang"
[ -f "$_ld/m-en.sh" ] && . "$_ld/m-en.sh"
case "$LT_LANG" in it|fr|es|de) [ -f "$_ld/m-$LT_LANG.sh" ] && . "$_ld/m-$LT_LANG.sh" ;; esac

# Tab colours (the same as LightTerm's right-click menu).
# NB: on Windows every $(...) or pipe starts a process (~50-100 ms): no subshells here,
# functions set variables (CH = #rrggbb, CD = coloured dot, CN = internal name, CL = shown name).
COLOR_NAMES="rosso arancio giallo verde azzurro blu viola rosa"
color_set() { # color_set name|number
  CN=$1
  case "$1" in
    1|rosso)   CN=rosso;   CH='#f14c4c'; CD="$E[38;2;241;76;76m●$N";  CL=$L_C_1 ;;
    2|arancio) CN=arancio; CH='#ff9f1c'; CD="$E[38;2;255;159;28m●$N"; CL=$L_C_2 ;;
    3|giallo)  CN=giallo;  CH='#e5c32a'; CD="$E[38;2;229;195;42m●$N"; CL=$L_C_3 ;;
    4|verde)   CN=verde;   CH='#3ccf6e'; CD="$E[38;2;60;207;110m●$N"; CL=$L_C_4 ;;
    5|azzurro) CN=azzurro; CH='#2fb3ff'; CD="$E[38;2;47;179;255m●$N"; CL=$L_C_5 ;;
    6|blu)     CN=blu;     CH='#5b7cfa'; CD="$E[38;2;91;124;250m●$N"; CL=$L_C_6 ;;
    7|viola)   CN=viola;   CH='#b36cf5'; CD="$E[38;2;179;108;245m●$N"; CL=$L_C_7 ;;
    8|rosa)    CN=rosa;    CH='#ff5fa8'; CD="$E[38;2;255;95;168m●$N"; CL=$L_C_8 ;;
    *)         CN='';      CH='';        CD=' ';                       CL=$L_NORMAL ;;
  esac
}
color_num() { # color_num name -> CNUM (0 = normal)
  CNUM=0; _i=0
  for _c in $COLOR_NAMES; do _i=$((_i + 1)); [ "$_c" = "$1" ] && CNUM=$_i; done
}
pick_color() { # pick_color [default number] -> $REPLY = internal colour name or empty (normal)
  say "$L_TAB_COLOR"
  printf '  %s0%s %s' "$C" "$N" "$L_NORMAL"
  _i=0
  for _c in $COLOR_NAMES; do
    _i=$((_i + 1)); color_set "$_c"
    printf '   %s%s%s %s %s' "$C" "$_i" "$N" "$CD" "$CL"
  done
  printf '\n'
  ask "$L_COLOR_NUM" "${1:-0}"
  color_set "$REPLY"
  REPLY=$CN
}

# Messages to the LightTerm terminal (accepted only with the tab's secret token)
osc() { [ -n "$LT_TOKEN" ] && printf '\033]7777;%s;%s\007' "$LT_TOKEN" "$1"; }
title() { printf '\033]0;%s\007' "$1"; }

say()  { printf '%s\n' "$*"; }
# the *f variants take a format with %s (the translated texts) and its arguments
sayf()  { _f=$1; shift; printf "$_f\n" "$@"; }
ok()    { printf '%s✔%s %s\n' "$G" "$N" "$*"; }
okf()   { _f=$1; shift; printf "%s✔%s $_f\n" "$G" "$N" "$@"; }
warn()  { printf '%s!%s %s\n' "$Y" "$N" "$*"; }
err()   { printf '%s✖%s %s\n' "$R" "$N" "$*" >&2; }
errf()  { _f=$1; shift; printf "%s✖%s $_f\n" "$R" "$N" "$@" >&2; }

# pad TEXT WIDTH -> $P: TEXT followed by spaces up to WIDTH characters
# (printf %-Ns counts bytes, so accented letters would break the columns)
pad() { P=$1; _l=${#1}; while [ "$_l" -lt "$2" ]; do P="$P "; _l=$((_l + 1)); done; }

ask() { # ask "Question" "default" -> $REPLY
  if [ -n "$2" ]; then printf '%s %s[%s]%s: ' "$1" "$D" "$2" "$N"; else printf '%s: ' "$1"; fi
  read -r REPLY || REPLY=""
  [ -z "$REPLY" ] && REPLY="$2"
}

ask_secret() { # -> $REPLY, no echo
  printf '%s: ' "$1"
  if stty -echo 2>/dev/null; then read -r REPLY; stty echo 2>/dev/null
  else read -rs REPLY 2>/dev/null || read -r REPLY; fi
  printf '\n'
}

yes_no() { # yes_no "Question" y|n  (y = $L_Y, n = $L_N: the default answer)
  if [ "$2" = y ]; then _d=$L_Y; else _d=$L_N; fi
  if [ -n "$1" ]; then ask "$1 $L_YN" "$_d"; else ask "$L_YN" "$_d"; fi
  # yes in every language: y(es), s(ì/í), o(ui), j(a)
  case "$REPLY" in [yYsSoOjJ]*) return 0 ;; *) return 1 ;; esac
}

valid_name() {
  case "$1" in ''|.*|*[!A-Za-z0-9_.-]*) return 1 ;; esac
  [ ${#1} -le 40 ]
}

count() { _c=$(grep -c . "$DB" 2>/dev/null); echo "${_c:-0}"; }

# loads session $1 (name or number) into S_NAME S_PROTO S_HOST S_PORT S_USER S_AUTH
load() {
  case "$1" in
    *[!0-9]*|'') line=$(grep "^$1|" "$DB" | head -n 1) ;;
    *) line=$(grep . "$DB" | sed -n "${1}p") ;;
  esac
  [ -n "$line" ] || return 1
  IFS='|' read -r S_NAME S_PROTO S_HOST S_PORT S_USER S_AUTH S_COLOR S_KA S_AR S_LEGACY <<EOF
$line
EOF
  # sessions created by older versions: options on
  [ "$S_KA" = 0 ] || S_KA=1
  [ "$S_AR" = 0 ] || S_AR=1
  S_LEGACY=${S_LEGACY%%|*}
  legacy_args
}

# compatibility with old devices (field 10) -> LEGACY_ARGS for ssh/scp, PLINK = "" | 2 | 1 (SSH version)
legacy_args() {
  LEGACY_ARGS=""; PLINK=""
  case "$S_LEGACY" in
    plink1) PLINK=1 ;;
    plink) PLINK=2 ;;
    ?*) _o=$IFS; IFS=';'; for _x in $S_LEGACY; do LEGACY_ARGS="$LEGACY_ARGS -o $_x"; done; IFS=$_o ;;
  esac
}
# value for the tab's OLD badge: 0 = modern, 1 = old algorithms, p = legacy client
old_flag() { if [ -n "$PLINK" ]; then OLD=p; elif [ -n "$S_LEGACY" ]; then OLD=1; else OLD=0; fi; }

# State of the tab's LEDs (written by LightTerm): KA=0/1, AR=0/1.
# Read with the `read` builtin (no extra process on Windows).
read_state() {
  KA=$S_KA; AR=$S_AR
  _st="$DATA/run/$LT_TOKEN.state"
  [ -n "$LT_TOKEN" ] && [ -f "$_st" ] || return 0
  while IFS='=' read -r _k _v; do
    case "$_k" in KA) KA=$_v ;; AR) AR=$_v ;; esac
  done < "$_st"
}

save_aliases() {
  {
    say "# generated by m: do not edit"
    grep . "$DB" | while IFS='|' read -r n _; do say "alias $n='m $n'"; done
  } > "$ALIASES"
}

list() {
  if [ "$(count)" -eq 0 ]; then
    sayf "$L_NO_SESSIONS" "${B}m add${N}"
    return 1
  fi
  pad "$L_H_NAME" 14; _h1=$P; pad "$L_H_TYPE" 7; _h2=$P; pad "$L_H_DEST" 34; _h3=$P; pad "$L_H_OPTS" 12; _h4=$P
  printf '\n  %s#     %s %s %s %s %s%s\n' "$D" "$_h1" "$_h2" "$_h3" "$_h4" "$L_H_ACCESS" "$N"
  i=0
  grep . "$DB" | while IFS='|' read -r n p h po u a col ka ar lg; do
    i=$((i + 1))
    case "$a" in
      key) acc="${G}$L_ACC_KEY${N}" ;;
      password) acc="${Y}$L_ACC_PASS${N}" ;;
      *) acc="${D}$L_ACC_MANUAL${N}" ;;
    esac
    # KA = keepalive, AR = automatic reconnection (green = on)
    if [ "$p" = ssh ]; then
      if [ "$ka" = 0 ]; then o1="${D}KA${N}"; else o1="${G}KA${N}"; fi
      if [ "$ar" = 0 ]; then o2="${D}AR${N}"; else o2="${G}AR${N}"; fi
    else o1="${D}--${N}"; o2="  "; fi
    # OLD = compatibility with old devices (weak algorithms or legacy client)
    case "$lg" in '') o3="   " ;; *) o3="${Y}OLD${N}" ;; esac
    color_set "$col"
    printf '  %s%-3s%s %s %s%-14s%s %-7s %-34s %s %s %s    %s\n' "$C" "$i" "$N" "$CD" "$B" "$n" "$N" "$p" "${u:+$u@}$h:$po" "$o1" "$o2" "$o3" "$acc"
  done
  printf '\n'
}

# ---------- connection ----------
# keepalive: a signal to the server every 30 s; after 3 unanswered the connection is considered lost
SSH_KEEPALIVE_ON="-o ServerAliveInterval=30 -o ServerAliveCountMax=3"
SSH_KEEPALIVE_OFF="-o ServerAliveInterval=0"

open_once() {
  # the terminal types the password only when asked for it (and if it is saved)
  [ "$S_AUTH" != "key" ] && osc "autopass;$S_NAME;$S_USER;$S_PROTO;$S_HOST"
  read_state # the "KA" LED applies from the next connection/reconnection
  if [ "$KA" = 1 ]; then SSH_KEEPALIVE=$SSH_KEEPALIVE_ON; else SSH_KEEPALIVE=$SSH_KEEPALIVE_OFF; fi
  case "$S_PROTO" in
    ssh)
      if [ -n "$PLINK" ]; then
        # legacy client: PuTTY plink (SSH-1, DSA keys, ciphers that OpenSSH dropped)
        if [ ! -f "$PLINK_EXE" ]; then err "$L_NO_PLINK"; return 127; fi
        "$PLINK_EXE" -ssh -"$PLINK" -t -P "$S_PORT" ${S_USER:+-l "$S_USER"} "$S_HOST"
        return
      fi
      # shellcheck disable=SC2086
      if [ -n "$S_USER" ]; then ssh $SSH_KEEPALIVE $LEGACY_ARGS -p "$S_PORT" "$S_USER@$S_HOST"
      else ssh $SSH_KEEPALIVE $LEGACY_ARGS -p "$S_PORT" "$S_HOST"; fi
      ;;
    telnet)
      if command -v telnet >/dev/null 2>&1; then telnet "$S_HOST" "$S_PORT"
      else err "$L_TELNET_MISSING"
           say "  dism /online /Enable-Feature /FeatureName:TelnetClient"
           return 127
      fi
      ;;
  esac
}

# asks whether to reconnect: countdown, Enter = now, q = cancel
ask_reconnect() {
  wait_s=$1
  while [ "$wait_s" -gt 0 ]; do
    printf "\r%s$L_LOST%s $L_RECONNECT_IN  %s$L_RECONNECT_KEYS%s   " "$Y" "$N" "$wait_s" "$D" "$N"
    if read -r -t 1 ans 2>/dev/null; then
      printf '\n'
      case "$ans" in q|Q|n|N) return 1 ;; *) return 0 ;; esac
    fi
    wait_s=$((wait_s - 1))
  done
  printf '\n'
  return 0
}

# The server refused every algorithm of a modern SSH: find out what it offers
# (a short test connection, repeated for each kind: key exchange, host key, cipher, MAC),
# turn back on only those that the SSH of Windows still has, or else offer the legacy client.
# rc 0 = new settings saved, try again.
detect_legacy() {
  [ "$S_PROTO" = ssh ] && [ -z "$PLINK" ] || return 1
  _orig=$S_LEGACY; _acc=$S_LEGACY; _found=""; _need=""; _i=0
  while [ "$_i" -lt 5 ]; do
    _i=$((_i + 1))
    S_LEGACY=$_acc; legacy_args
    # shellcheck disable=SC2086
    _out=$(ssh -o BatchMode=yes -o ConnectTimeout=8 -o StrictHostKeyChecking=accept-new $LEGACY_ARGS \
      -p "$S_PORT" "${S_USER:+$S_USER@}$S_HOST" exit 2>&1)
    case "$_out" in
      *"major versions differ"*|*"rotocol version 1"*) _need=1; break ;;
      *"Their offer:"*) ;;
      *) break ;;
    esac
    _offer=${_out##*Their offer: }
    _offer=${_offer%%[!A-Za-z0-9@.,_+-]*}
    case "$_out" in
      *"key exchange method"*) _k=KexAlgorithms; _q=kex ;;
      *"host key type"*) _k=HostKeyAlgorithms; _q=key ;;
      *"cipher"*) _k=Ciphers; _q=cipher ;;
      *"MAC"*) _k=MACs; _q=mac ;;
      *) break ;;
    esac
    _sup=$(ssh -Q "$_q" 2>/dev/null | tr -d '\r')
    _ok=""; _o=$IFS; IFS=','
    for _a in $_offer; do
      case "
$_sup
" in *"
$_a
"*) _ok="${_ok:+$_ok,}$_a" ;; esac
    done
    IFS=$_o
    if [ -z "$_ok" ]; then _need=2; _found="$_found $_offer"; break; fi
    _acc="${_acc:+$_acc;}$_k=+$_ok"
    [ "$_k" = HostKeyAlgorithms ] && _acc="$_acc;PubkeyAcceptedAlgorithms=+$_ok"
    _found="$_found $_ok"
  done
  S_LEGACY=$_orig; legacy_args
  if [ -n "$_need" ]; then
    if [ "$_need" = 1 ]; then warn "$L_SSH1"; else printf "%s!%s $L_OLD_PLINK\n" "$Y" "$N" "${_found# }"; fi
    if [ ! -f "$PLINK_EXE" ]; then err "$L_NO_PLINK"; return 1; fi
    yes_no "$L_ASK_PLINK" y || return 1
    if [ "$_need" = 1 ]; then _acc=plink1; else _acc=plink; fi
  elif [ "$_acc" != "$_orig" ]; then
    printf "%s!%s $L_OLD_FOUND\n" "$Y" "$N" "${_found# }"
    yes_no "$L_ASK_COMPAT" y || return 1
  else
    return 1
  fi
  set_field "$S_NAME" 10 "$_acc"
  S_LEGACY=$_acc; legacy_args
  okf "$L_COMPAT_SAVED" "$S_NAME"
  return 0
}

connect() {
  if ! load "$1"; then errf "$L_NOT_FOUND" "$1"; return 1; fi
  title "$S_NAME"
  # the tab shows the session name while the connection is open
  color_set "$S_COLOR"
  old_flag
  osc "session;$S_NAME;$CH;$S_KA;$S_AR;$OLD"
  tries=0; probed=0
  while :; do
    say "${D}$L_CONNECTING ${N}${B}$S_NAME${N}${D} ($S_PROTO ${S_USER:+$S_USER@}$S_HOST:$S_PORT)…${N}"
    t0=$(date +%s 2>/dev/null || echo 0)
    open_once
    rc=$?
    osc "autopass-off"
    t1=$(date +%s 2>/dev/null || echo 0)
    read_state # the "AR" LED may have changed while the connection was open
    # dropped connection: 255 from ssh, any error from plink
    drop=0
    if [ "$S_PROTO" = ssh ] && { [ "$rc" -eq 255 ] || { [ -n "$PLINK" ] && [ "$rc" -ne 0 ]; }; }; then drop=1; fi
    # refused at once by an old device: look for the algorithms it needs (once)
    if [ "$drop" = 1 ] && [ "$probed" = 0 ] && [ "$tries" -eq 0 ] && [ $((t1 - t0)) -lt 10 ]; then
      probed=1
      if detect_legacy; then
        old_flag; osc "session;$S_NAME;$CH;$S_KA;$S_AR;$OLD"
        continue
      fi
    fi
    if [ "$drop" = 1 ] && [ "$AR" != 1 ]; then
      [ $((t1 - t0)) -ge 10 ] && warn "$L_LOST_NO_AR"
      break
    fi
    # 255 = connection dropped (network, timeout, server restarted). If it drops at once
    # (under 10 s: wrong password, host unreachable) it does not insist.
    if [ "$drop" = 1 ] && [ $((t1 - t0)) -ge 10 ]; then
      tries=$((tries + 1))
      delay=$((tries < 4 ? 5 : 15))
      ask_reconnect "$delay" || break
      continue
    fi
    if [ "$drop" = 1 ] && [ "$tries" -gt 0 ]; then
      # while reconnecting the server may not answer yet: try again
      tries=$((tries + 1))
      ask_reconnect 15 || break
      continue
    fi
    break
  done
  osc "session-end"
  return $rc
}

# ---------- public key (equivalent of ssh-copy-id) ----------
copy_key() {
  if [ -n "$PLINK" ]; then warn "$L_KEY_PLINK"; return 1; fi
  if [ ! -f "$KEY.pub" ]; then
    sayf "$L_KEYGEN" "$KEY"
    mkdir -p "$HOME/.ssh"
    ssh-keygen -q -t ed25519 -N '' -C "lightterm@${COMPUTERNAME:-pc}" -f "$KEY" || return 1
  fi
  sayf "$L_COPYKEY" "${B}$S_USER@$S_HOST${N}"
  osc "autopass;$S_NAME;$S_USER;$S_PROTO;$S_HOST"
  # shellcheck disable=SC2086
  ssh -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 $LEGACY_ARGS -p "$S_PORT" "$S_USER@$S_HOST" \
    'umask 077; mkdir -p ~/.ssh && k=$(cat) && (grep -qxF "$k" ~/.ssh/authorized_keys 2>/dev/null || printf "%s\n" "$k" >> ~/.ssh/authorized_keys)' \
    < "$KEY.pub"
  osc "autopass-off"
  # check: login without a password?
  # shellcheck disable=SC2086
  if ssh -o BatchMode=yes -o ConnectTimeout=8 $LEGACY_ARGS -p "$S_PORT" "$S_USER@$S_HOST" true 2>/dev/null; then
    ok "$L_KEY_OK"
    return 0
  fi
  warn "$L_KEY_FAIL"
  return 1
}

set_field() { # set_field name field_number value
  tmp="$DB.tmp"
  awk -F'|' -v OFS='|' -v n="$1" -v f="$2" -v v="$3" '$1==n{$f=v}1' "$DB" > "$tmp" && mv "$tmp" "$DB"
}
set_auth() { set_field "$1" 6 "$2"; }

ask_opts() { # ask_opts [ka] [ar] -> OPT_KA OPT_AR
  if [ "${1:-1}" = 1 ]; then d1=y; else d1=n; fi
  if [ "${2:-1}" = 1 ]; then d2=y; else d2=n; fi
  if yes_no "$L_ASK_KA" "$d1"; then OPT_KA=1; else OPT_KA=0; fi
  if yes_no "$L_ASK_AR" "$d2"; then OPT_AR=1; else OPT_AR=0; fi
}

change_opts() {
  if ! load "$1"; then errf "$L_NOT_FOUND" "$1"; return 1; fi
  if [ "$S_PROTO" != ssh ]; then warn "$L_OPTS_SSH_ONLY"; return 0; fi
  ask_opts "$S_KA" "$S_AR"
  set_field "$S_NAME" 8 "$OPT_KA"
  set_field "$S_NAME" 9 "$OPT_AR"
  # compatibility with old devices
  if [ -n "$S_LEGACY" ]; then
    printf "$L_ASK_LEGACY_OFF " "$S_LEGACY"
    if yes_no "" n; then set_field "$S_NAME" 10 ""; okf "$L_COMPAT_OFF" "$S_NAME"; fi
  elif [ -f "$PLINK_EXE" ] && yes_no "$L_ASK_LEGACY_ON" n; then
    set_field "$S_NAME" 10 plink; okf "$L_COMPAT_SAVED" "$S_NAME"
  fi
  okf "$L_OPTS_SAVED" "$S_NAME"
}

change_color() {
  if ! load "$1"; then errf "$L_NOT_FOUND" "$1"; return 1; fi
  color_num "$S_COLOR"
  pick_color "$CNUM"
  set_field "$S_NAME" 7 "$REPLY"
  color_set "$REPLY"
  osc "tabcolor;$S_NAME;$CH"
  okf "$L_COLOR_SET" "$S_NAME" "$CL $CD"
}

# ---------- new session ----------
add() {
  say "${B}$L_NEW_SESSION${N}  ${D}$L_DEFAULT_HINT${N}"
  while :; do
    ask "$L_ASK_NAME" "$1"; name=$REPLY; set --
    if ! valid_name "$name"; then err "$L_BAD_NAME"; continue; fi
    if grep -q "^$name|" "$DB"; then errf "$L_EXISTS" "$name"; continue; fi
    if [ "$name" = m ] || { command -v "$name" >/dev/null 2>&1 && ! grep -q "alias $name=" "$ALIASES" 2>/dev/null; }; then
      errf "$L_IS_COMMAND" "$name"; continue
    fi
    break
  done
  ask "$L_ASK_PROTO" "ssh"; proto=$(printf '%s' "$REPLY" | tr 'A-Z' 'a-z')
  case "$proto" in ssh|telnet) ;; *) err "$L_BAD_PROTO"; return 1 ;; esac
  host=""
  while [ -z "$host" ]; do ask "$L_ASK_HOST" ""; host=$REPLY; done
  [ "$proto" = ssh ] && dport=22 || dport=23
  ask "$L_ASK_PORT" "$dport"; port=$REPLY
  ask "$L_ASK_USER" "${USER:-root}"; user=$REPLY
  pick_color; color=$REPLY
  OPT_KA=""; OPT_AR=""
  [ "$proto" = ssh ] && ask_opts 1 1

  ask_secret "$L_ASK_PASS"; pass=$REPLY
  auth=none
  if [ -n "$pass" ]; then
    osc "savepass;$name;$(printf '%s' "$pass" | base64 | tr -d '\n')"
    auth=password
  fi
  printf '%s|%s|%s|%s|%s|%s|%s|%s|%s|\n' "$name" "$proto" "$host" "$port" "$user" "$auth" "$color" "$OPT_KA" "$OPT_AR" >> "$DB"
  S_NAME=$name S_PROTO=$proto S_HOST=$host S_PORT=$port S_USER=$user S_AUTH=$auth S_COLOR=$color S_KA=${OPT_KA:-1} S_AR=${OPT_AR:-1}
  S_LEGACY=""; legacy_args
  # an old device is recognised now, before copying the key
  [ "$proto" = ssh ] && detect_legacy

  if [ "$proto" = ssh ] && [ -z "$PLINK" ] && yes_no "$L_ASK_COPYKEY" y; then
    if copy_key; then
      set_auth "$name" key
      if [ -n "$pass" ] && yes_no "$L_ASK_DELPASS" y; then
        osc "delpass;$name"; ok "$L_PASS_DELETED"
      fi
    elif [ -n "$pass" ]; then
      ok "$L_USE_SAVED"
    fi
  fi
  save_aliases
  okf "$L_CREATED" "${B}$name${N}" "${B}$name${N}" "${B}m $name${N}"
}

remove() {
  if ! load "$1"; then errf "$L_NOT_FOUND" "$1"; return 1; fi
  printf "$L_ASK_DELETE " "$S_NAME"
  yes_no "" n || return 0
  tmp="$DB.tmp"; grep -v "^$S_NAME|" "$DB" > "$tmp"; mv "$tmp" "$DB"
  osc "delpass;$S_NAME"
  save_aliases
  okf "$L_DELETED" "$S_NAME"
}

# changes host, port and user (Enter keeps the current value)
edit_session() {
  if ! load "$1"; then errf "$L_NOT_FOUND" "$1"; return 1; fi
  sayf "${B}$L_EDIT_TITLE${N}" "$S_NAME"
  ask "$L_ASK_HOST" "$S_HOST"; h=$REPLY
  while :; do
    ask "$L_ASK_PORT" "$S_PORT"; po=$REPLY
    case "$po" in ''|*[!0-9]*) err "$L_BAD_PORT" ;; *) break ;; esac
  done
  ask "$L_ASK_USER" "$S_USER"; u=$REPLY
  case "$h$u" in *'|'*|*' '*) err "$L_BAD_VALUE"; return 1 ;; esac
  [ -n "$h" ] || { err "$L_BAD_VALUE"; return 1; }
  if [ "$h" = "$S_HOST" ] && [ "$po" = "$S_PORT" ] && [ "$u" = "$S_USER" ]; then ok "$L_NO_CHANGE"; return 0; fi
  set_field "$S_NAME" 3 "$h"
  set_field "$S_NAME" 4 "$po"
  set_field "$S_NAME" 5 "$u"
  okf "$L_EDITED" "$S_NAME"
  # another user or server: the saved password or the copied key may no longer be valid
  if [ "$u" != "$S_USER" ] || [ "$h" != "$S_HOST" ]; then
    if [ "$S_AUTH" = key ] && [ "$S_PROTO" = ssh ] && [ -z "$PLINK" ]; then
      if yes_no "$L_ASK_RECOPY" y; then load "$S_NAME" && copy_key && set_auth "$S_NAME" key; fi
    elif yes_no "$L_ASK_PASS_TOO" y; then
      change_pass "$S_NAME"
    fi
  fi
}

change_pass() {
  if ! load "$1"; then errf "$L_NOT_FOUND" "$1"; return 1; fi
  printf "$L_ASK_NEWPASS" "$S_NAME"
  ask_secret ""
  if [ -n "$REPLY" ]; then
    osc "savepass;$S_NAME;$(printf '%s' "$REPLY" | base64 | tr -d '\n')"
    [ "$S_AUTH" = key ] || set_auth "$S_NAME" password
    ok "$L_PASS_SAVED"
  else
    osc "delpass;$S_NAME"
    [ "$S_AUTH" = password ] && set_auth "$S_NAME" none
    ok "$L_PASS_DELETED"
  fi
}

# file transfer: LightTerm runs it (progress at the bottom right)
xfer() { # xfer get|put name path1 [path2]
  _dir=$1
  if ! load "$2"; then errf "$L_XFER_NOT_FOUND" "$2"; return 1; fi
  if [ "$S_PROTO" != ssh ]; then err "$L_XFER_SSH_ONLY"; return 1; fi
  if [ -z "$LT_TOKEN" ]; then err "$L_XFER_INSIDE"; return 1; fi
  _a=$3; _b=$4
  if [ "$_dir" = put ]; then
    if [ -z "$_a" ]; then err "$L_USAGE_PUT"; return 1; fi
    case "$_a" in /*|[A-Za-z]:*) ;; *) _a="$PWD/$_a" ;; esac
    if [ ! -e "$_a" ]; then errf "$L_FILE_NOT_FOUND" "$_a"; return 1; fi
  else
    if [ -z "$_a" ]; then err "$L_USAGE_GET"; return 1; fi
    case "$_b" in ''|/*|[A-Za-z]:*) ;; *) _b="$PWD/$_b" ;; esac
  fi
  # encoded paths: they may contain spaces and ';'
  _e1=$(printf '%s' "$_a" | base64 | tr -d '\n')
  _e2=""; [ -n "$_b" ] && _e2=$(printf '%s' "$_b" | base64 | tr -d '\n')
  osc "xfer;$_dir;$S_NAME;$_e1;$_e2"
  if [ "$_dir" = get ]; then okf "$L_DL_STARTED" "$S_NAME" "$_a"; else okf "$L_UL_STARTED" "$S_NAME" "${_b:-$L_HOME}"; fi
  say "${D}$L_XFER_PROGRESS${N}"
}

# shortcut list (printf only: instant on Windows too). k: key column, h: section title
k() { pad "$1" 30; printf '  %s%s%s %s\n' "$C" "$P" "$N" "$2"; }
h() { printf '\n%s%s%s\n' "$B" "$1" "$N"; }

menu() {
  title "$L_WINDOW_SESSIONS"
  say "${B}$L_MENU_TITLE${N}"
  list || { yes_no "$L_CREATE_NOW" y && add; return; }
  say "${D}$L_MENU_HELP${N}"
  ask "$L_ASK_SESSION" ""
  case "$REPLY" in
    ''|q|Q) title "LightTerm" ;;
    a|A) add ;;
    d|D) ask "$L_ASK_DEL_WHICH" ""; [ -n "$REPLY" ] && remove "$REPLY" ;;
    p|P) ask "$L_ASK_WHICH" ""; [ -n "$REPLY" ] && change_pass "$REPLY" ;;
    e|E|u|U) ask "$L_ASK_WHICH" ""; [ -n "$REPLY" ] && edit_session "$REPLY" ;;
    k|K) ask "$L_ASK_WHICH" ""; load "$REPLY" && copy_key && set_auth "$S_NAME" key ;;
    c|C) ask "$L_ASK_WHICH" ""; [ -n "$REPLY" ] && change_color "$REPLY" ;;
    o|O) ask "$L_ASK_WHICH" ""; [ -n "$REPLY" ] && change_opts "$REPLY" ;;
    '?'|h|H) show_keys ;;
    *) connect "$REPLY" ;;
  esac
}

usage() { errf "$L_USAGE" "$1"; }

case "$1" in
  '') menu ;;
  add|new) shift; add "$@" ;;
  ls|list) list ;;
  rm|del) [ -n "$2" ] && remove "$2" || usage rm ;;
  pass) [ -n "$2" ] && change_pass "$2" || usage pass ;;
  edit|user|modifica) [ -n "$2" ] && edit_session "$2" || usage edit ;;
  color|colour|colore) [ -n "$2" ] && change_color "$2" || usage color ;;
  opts|opzioni|options) [ -n "$2" ] && change_opts "$2" || usage opts ;;
  keys|tasti|shortcuts|scorciatoie) show_keys ;;
  get|scarica) shift; xfer get "$@" ;;
  put|carica) shift; xfer put "$@" ;;
  key) if load "${2:-}"; then copy_key && set_auth "$S_NAME" key; else usage key; fi ;;
  -h|help|--help) say "$L_HELP" ;;
  *) connect "$1" ;;
esac

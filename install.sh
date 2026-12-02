#!/usr/bin/env bash
# Installs the Mika Control Room as a service that starts on boot.
#
#   sudo ./install.sh                         # finds Mika's service on its own
#   sudo ./install.sh --unit mika-bot.service --port 8080
#   sudo ./install.sh --uninstall
#
# Works whether Mika is a system service (systemctl) or a user service
# (systemctl --user). It reads Mika's user and folder from Mika's own unit, and
# changes nothing about Mika itself. It sets up:
#   1. For a system service only: /etc/sudoers.d/mika-dashboard, which lets the
#      dashboard start, stop and restart that one unit, and nothing else.
#   2. Adds the dashboard's user to systemd-journal, to read Mika's logs.
#   3. /etc/systemd/system/mika-dashboard.service, enabled and started.
set -euo pipefail

UNIT=
PORT=4173
REPO=
UNINSTALL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --unit) UNIT=$2; shift 2 ;;
    --port) PORT=$2; shift 2 ;;
    --repo) REPO=$2; shift 2 ;;
    --uninstall) UNINSTALL=1; shift ;;
    -h|--help) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run with sudo: sudo ./install.sh"
command -v systemctl >/dev/null || die "systemd is required."
command -v python3 >/dev/null || die "python3 is required: sudo apt install python3"

SERVICE=/etc/systemd/system/mika-dashboard.service
SUDOERS=/etc/sudoers.d/mika-dashboard

if [ "$UNINSTALL" -eq 1 ]; then
  systemctl disable --now mika-dashboard.service 2>/dev/null || true
  rm -f "$SERVICE" "$SUDOERS"
  systemctl daemon-reload
  say "Removed the mika-dashboard service. Mika itself was not touched."
  exit 0
fi

[[ "$PORT" =~ ^[0-9]+$ ]] || die "Port must be a number."
DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

# The person who ran sudo. Their user services are where a --user Mika lives.
ME=${SUDO_USER:-}
[ "$ME" = root ] && ME=
ME_UID=
if [ -n "$ME" ]; then
  ME_UID=$(id -u "$ME")
fi
usys() {
  # systemctl --user for $ME, from a root shell.
  [ -n "$ME" ] && [ -S "/run/user/$ME_UID/bus" ] || return 1
  runuser -u "$ME" -- env XDG_RUNTIME_DIR="/run/user/$ME_UID" \
    DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$ME_UID/bus" systemctl --user "$@"
}
loaded_system() { [ "$(systemctl show "$1" -p LoadState --value 2>/dev/null)" = loaded ]; }
loaded_user() { [ "$(usys show "$1" -p LoadState --value 2>/dev/null)" = loaded ]; }
list_mika() {
  { "$@" list-units --type=service --all --no-legend --plain; "$@" list-unit-files --type=service --no-legend --plain; } 2>/dev/null \
    | awk '{print $1}' | grep -i 'mika' | grep -v '^mika-dashboard\.service$' | sort -u || true
}

# Find Mika's unit: the one named with --unit, or any service with "mika" in its name.
MODE=
if [ -n "$UNIT" ]; then
  [[ "$UNIT" == *.service ]] || UNIT="$UNIT.service"
  [[ "$UNIT" =~ ^[A-Za-z0-9_.@:-]+\.service$ ]] || die "Use a unit name like mika.service."
  if loaded_system "$UNIT"; then MODE=system; elif loaded_user "$UNIT"; then MODE=user; fi
else
  mapfile -t SYS < <(list_mika systemctl)
  mapfile -t USR < <(list_mika usys)
  if [ $((${#SYS[@]} + ${#USR[@]})) -eq 1 ]; then
    if [ ${#SYS[@]} -eq 1 ]; then UNIT=${SYS[0]}; MODE=system; else UNIT=${USR[0]}; MODE=user; fi
  elif [ $((${#SYS[@]} + ${#USR[@]})) -gt 1 ]; then
    echo "Found more than one Mika service:"
    for u in "${SYS[@]}"; do echo "  $u (system)"; done
    for u in "${USR[@]}"; do echo "  $u (user)"; done
    die "Pick one with --unit NAME.service"
  fi
fi
if [ -z "$MODE" ]; then
  echo "Couldn't find Mika's systemd service${UNIT:+ ($UNIT)}."
  echo "Check with:  systemctl list-units --type=service | grep -i mika"
  echo "        and: systemctl --user list-units --type=service | grep -i mika"
  die "Run again with --unit NAME.service. If Mika isn't a systemd service yet, set one up first."
fi

if [ "$MODE" = user ]; then
  ctl() { usys "$@"; }
  MIKA_USER=$ME
else
  ctl() { systemctl "$@"; }
  MIKA_USER=$(systemctl show "$UNIT" -p User --value)
  MIKA_USER=${MIKA_USER:-root}
fi
id "$MIKA_USER" >/dev/null 2>&1 || die "User $MIKA_USER from $UNIT doesn't exist."

# Mika's folder: --repo, the unit's WorkingDirectory, the running bot's folder, or the script in ExecStart.
find_repo() {
  local d=$1
  while [ -n "$d" ] && [ "$d" != / ]; do
    if [ -d "$d/.git" ] && [ -f "$d/package.json" ]; then echo "$d"; return 0; fi
    d=$(dirname "$d")
  done
  return 1
}
if [ -z "$REPO" ]; then
  PID=$(ctl show "$UNIT" -p MainPID --value 2>/dev/null || echo 0)
  for c in "$(ctl show "$UNIT" -p WorkingDirectory --value 2>/dev/null | sed 's/^[!-]*//')" \
           "$( [ "${PID:-0}" != 0 ] && readlink "/proc/$PID/cwd" || true)" \
           $(ctl show "$UNIT" -p ExecStart --value 2>/dev/null | grep -o 'argv\[\]=[^;]*' | cut -d= -f2- | tr ' ' '\n' | grep '^/' | xargs -r -n1 dirname); do
    [ -n "$c" ] && REPO=$(find_repo "$c") && break
  done
fi
if [ -z "$REPO" ] || [ ! -d "$REPO/.git" ]; then
  read -r -p "Path to the Mika folder (the Git checkout): " REPO
fi
[ -d "$REPO/.git" ] || die "$REPO is not a Git checkout."
REPO=$(cd "$REPO" && pwd)
runuser -u "$MIKA_USER" -- test -r "$DIR/tools/server.py" || die "$MIKA_USER can't read $DIR. Clone the dashboard into $MIKA_USER's home folder."

say "Mika: $UNIT ($MODE service), running as $MIKA_USER from $REPO"

# 1. Permission to control the unit. A user service needs none: the dashboard runs as that user.
if [ "$MODE" = system ] && [ "$MIKA_USER" != root ]; then
  SYSTEMCTL=$(command -v systemctl)
  TMP=$(mktemp)
  cat > "$TMP" <<EOF
# Written by mika-dashboard/install.sh. Lets the dashboard control $UNIT and nothing else.
$MIKA_USER ALL=(root) NOPASSWD: $SYSTEMCTL start $UNIT, $SYSTEMCTL stop $UNIT, $SYSTEMCTL restart $UNIT, $SYSTEMCTL kill --signal=SIGKILL $UNIT
EOF
  visudo -cqf "$TMP" || { rm -f "$TMP"; die "sudoers check failed."; }
  install -m 0440 -o root -g root "$TMP" "$SUDOERS"
  rm -f "$TMP"
  say "✓ Allowed $MIKA_USER to start, stop and restart $UNIT"
else
  rm -f "$SUDOERS"
fi

# 2. Read Mika's logs.
if [ "$MIKA_USER" != root ]; then
  usermod -aG systemd-journal "$MIKA_USER"
  say "✓ Added $MIKA_USER to systemd-journal"
fi

EXTRA=
ORDER=
if [ "$MODE" = user ]; then
  # Keep $MIKA_USER's services (Mika included) running after logout and at boot.
  loginctl enable-linger "$MIKA_USER"
  say "✓ Turned on lingering for $MIKA_USER, so user services start at boot"
  UID_=$(id -u "$MIKA_USER")
  EXTRA="Environment=XDG_RUNTIME_DIR=/run/user/$UID_
Environment=DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$UID_/bus"
  ORDER=" user@$UID_.service"
fi

# Login settings live here (gitignored).
install -d -m 0700 -o "$MIKA_USER" -g "$(id -gn "$MIKA_USER")" "$DIR/data"

# 3. The service.
cat > "$SERVICE" <<EOF
# Written by mika-dashboard/install.sh. Re-run it to change settings.
[Unit]
Description=Mika Control Room dashboard
After=network-online.target$ORDER
Wants=network-online.target$ORDER

[Service]
User=$MIKA_USER
SupplementaryGroups=systemd-journal
WorkingDirectory=$DIR
$EXTRA
ExecStart=$(command -v python3) $DIR/tools/server.py --unit $UNIT --repo $REPO --port $PORT$( [ "$MODE" = user ] && echo ' --user-unit')
Restart=on-failure
RestartSec=5
# The controls may use sudo for systemctl, so NoNewPrivileges stays off.
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable mika-dashboard.service >/dev/null 2>&1
systemctl restart mika-dashboard.service
sleep 2
systemctl is-active --quiet mika-dashboard.service || { journalctl -u mika-dashboard -n 20 --no-pager; die "The dashboard didn't start. See the log above."; }
say "✓ Started mika-dashboard.service"

echo
say "Open the dashboard from any device on your network:"
for ip in $(hostname -I 2>/dev/null); do
  [[ "$ip" == *:* ]] || echo "  http://$ip:$PORT/"
done
echo "  http://$(hostname).local:$PORT/"
echo
echo "The first visit asks you to set a username and password (or skip)."
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q 'Status: active'; then
  echo "ufw is on. To let other devices in: sudo ufw allow $PORT/tcp"
fi

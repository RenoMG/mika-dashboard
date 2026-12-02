#!/usr/bin/env bash
# Installs the Mika Control Room as a service that starts on boot.
#
#   sudo ./install.sh                  # Mika runs as mika.service
#   sudo ./install.sh --unit bot.service --port 8080
#   sudo ./install.sh --uninstall
#
# It reads Mika's user and folder from Mika's own systemd unit, and changes
# nothing about Mika itself. It sets up three things:
#   1. /etc/sudoers.d/mika-dashboard: lets the dashboard start, stop and restart
#      that one unit, and nothing else.
#   2. Adds the dashboard's user to systemd-journal, to read Mika's logs.
#   3. /etc/systemd/system/mika-dashboard.service, enabled and started.
set -euo pipefail

UNIT=mika.service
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

[[ "$UNIT" =~ ^[A-Za-z0-9_.@:-]+\.service$ ]] || die "Use a full unit name, like mika.service."
[[ "$PORT" =~ ^[0-9]+$ ]] || die "Port must be a number."
[ "$(systemctl show "$UNIT" -p LoadState --value)" = loaded ] || die "Can't find $UNIT. Pass the right name with --unit."

DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
MIKA_USER=$(systemctl show "$UNIT" -p User --value)
MIKA_USER=${MIKA_USER:-root}
[ -n "$REPO" ] || REPO=$(systemctl show "$UNIT" -p WorkingDirectory --value | sed 's/^[!-]*//')
if [ -z "$REPO" ] || [ ! -d "$REPO/.git" ]; then
  read -r -p "Path to the Mika folder (the Git checkout): " REPO
fi
[ -d "$REPO/.git" ] || die "$REPO is not a Git checkout."
REPO=$(cd "$REPO" && pwd)
id "$MIKA_USER" >/dev/null 2>&1 || die "User $MIKA_USER from $UNIT doesn't exist."
sudo -u "$MIKA_USER" test -r "$DIR/tools/server.py" || die "$MIKA_USER can't read $DIR. Clone the dashboard into $MIKA_USER's home folder."

say "Mika: $UNIT, running as $MIKA_USER from $REPO"

# 1. Permission to control this one unit.
if [ "$MIKA_USER" != root ]; then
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

  # 2. Read Mika's logs.
  usermod -aG systemd-journal "$MIKA_USER"
  say "✓ Added $MIKA_USER to systemd-journal"
fi

# Login settings live here (gitignored).
install -d -m 0700 -o "$MIKA_USER" -g "$(id -gn "$MIKA_USER")" "$DIR/data"

# 3. The service.
cat > "$SERVICE" <<EOF
# Written by mika-dashboard/install.sh. Re-run it to change settings.
[Unit]
Description=Mika Control Room dashboard
After=network-online.target
Wants=network-online.target

[Service]
User=$MIKA_USER
SupplementaryGroups=systemd-journal
WorkingDirectory=$DIR
ExecStart=$(command -v python3) $DIR/tools/server.py --unit $UNIT --repo $REPO --port $PORT
Restart=on-failure
RestartSec=5
# The controls use sudo for systemctl, so NoNewPrivileges stays off.
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable mika-dashboard.service >/dev/null 2>&1
systemctl restart mika-dashboard.service
sleep 1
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

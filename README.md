# Mika Control Room

A local dashboard and maintenance panel for the [Mika](https://github.com/RenoMG/Mika) Discord bot. It runs on the same machine as Mika (a Raspberry Pi, say), and any phone or computer on your home network can open it.

It is **completely separate from the bot**. Mika doesn't know it exists, and the dashboard never changes Mika's code or config. Everything it shows comes from outside the bot:

- **Bot status:** running or stopped, uptime, CPU, memory across all shards, and restart count, from systemd.
- **Logs and incidents:** live from Mika's journal, sorted by source (Discord, MongoDB, cache, AniList, Kitsu). Includes the most frequent errors, search, and CSV export.
- **Connections:** Discord, MongoDB main and cache, AniList and Kitsu states, read from what Mika logs since its last start.
- **Host:** CPU, load, memory, disk, temperature, uptime, and Raspberry Pi under-voltage and throttling warnings.
- **Controls:** Start, Stop, Restart, and Force stop.
- **Maintenance:** Check for updates, Git pull, Pull & restart, Install dependencies, Deploy slash commands, and Check and Migrate database. These run Mika's own `npm` scripts, and each button only shows up if Mika's `package.json` has that script.

It uses only Python's and the browser's standard libraries. There's no build step, no `pip install`, and no outside requests.

## Install

On the Pi, as the user that runs Mika (usually `pi`):

```sh
git clone https://github.com/RenoMG/mika-dashboard ~/mika-dashboard
cd ~/mika-dashboard
sudo ./install.sh
```

The installer finds Mika's service on its own: any systemd unit with "mika" in its name. It can be a system service (`systemctl`) or a user service (`systemctl --user`). It reads Mika's user, folder, and Node.js (nvm and fnm included) from that unit, then:

1. for a system service, lets the dashboard start, stop, and restart that unit (and nothing else) through a sudoers rule. A user service needs no sudo, because the dashboard runs as the same user,
2. adds that user to `systemd-journal` so it can read Mika's logs (and, for a user service, turns on lingering so user services start at boot),
3. installs and starts a `mika-dashboard` service that starts on boot.

At the end it prints the address to open, such as `http://192.168.1.20:4173/` or `http://raspberrypi.local:4173/`.

If it finds more than one, or none, name it: `sudo ./install.sh --unit mika-bot.service`. Add `--port 8080` to change the port. Run `sudo ./install.sh --uninstall` to remove the dashboard.

## First visit: password

The first time you open the dashboard, it asks you to pick a **username and password**, or to skip. With no password, anyone on your network can use the controls, and the dashboard shows a reminder. You can turn the password on, change it, or turn it off any time under **Settings**.

Forgot it? On the Pi, in the dashboard folder, run:

```sh
python3 tools/server.py --reset-password
```

Then reload the page.

Passwords are hashed with PBKDF2 and stored in `data/auth.json` (readable only by the dashboard's user). Signing in sets a cookie that lasts 30 days, or 1 day if you untick "Keep me signed in".

## Updating the dashboard

```sh
cd ~/mika-dashboard && git pull && sudo systemctl restart mika-dashboard
```

## Running it by hand

```sh
python3 tools/server.py
```

It finds Mika's folder and Node.js from `mika.service` on its own. Useful options:

| Option | What it does |
| --- | --- |
| `--unit NAME.service` | The bot's systemd unit (default `mika.service`) |
| `--repo PATH` | Mika's folder, if it can't be found from the unit |
| `--npm PATH` | npm to use for maintenance tasks |
| `--port N` | Port (default 4173) |
| `--bind 127.0.0.1` | Only allow this machine (default: every network interface) |
| `--allow-host NAME` | Another host name to accept, like a custom DNS name. IP addresses and the Pi's own name always work |
| `--user-unit` | Mika runs as a `systemctl --user` service (no sudo needed) |

## What the buttons run

| Button | Runs |
| --- | --- |
| Start / Stop / Restart | `sudo -n systemctl start\|stop\|restart mika.service` |
| Force stop | `systemctl kill --signal=SIGKILL`, then `systemctl stop` so `Restart=` doesn't bring it back |
| Check for updates | `git fetch --prune` |
| Git pull | `git pull --ff-only`, then `npm ci --omit=dev` if `package.json` or the lockfile changed |
| Pull & restart | Git pull, then Restart if the pull worked |
| Install dependencies | `npm ci --omit=dev` |
| Deploy slash commands | `npm run deploy:commands` |
| Check database | `npm run db:check` (read-only) |
| Migrate database | `npm run db:migrate` |

npm tasks run in Mika's folder as Mika's user, so they use Mika's own `.env`. Risky actions ask you to confirm first. Only one runs at a time, and each one's output shows on the page. A pull never merges or overwrites local changes: if it can't fast-forward, it stops and shows Git's message.

## Security

- The dashboard listens on your whole network so other devices can reach it. Keep it on your home network. To use it away from home, use something like Tailscale rather than forwarding the port on your router.
- With a password set, every page and action needs you to be signed in. After 5 wrong tries, sign-in is blocked for 5 minutes.
- Requests are refused if they name a domain the dashboard doesn't recognize (this blocks DNS rebinding) or come from another site. Actions need JSON, and the session cookie is `SameSite=Strict` and `HttpOnly`. Pages are served with a strict Content-Security-Policy.
- The sudoers rule allows exactly four `systemctl` commands for one unit. Credentials in URLs, and `token=` or `password=` values, are hidden in action output and logs.
- The connection is plain HTTP, which is normal for a home-network tool. Tailscale encrypts traffic if you want that.

## Tests

```sh
python3 -m unittest tests.test_server tests.test_collector
```

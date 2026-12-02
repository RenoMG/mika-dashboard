# Mika Control Room

A control panel for the [Mika](https://github.com/RenoMG/Mika) Discord bot. It runs on the same machine as Mika (a Raspberry Pi, say) and shows:

- **Bot status:** running or stopped, PID, uptime, memory across all shards, and restart count, from systemd.
- **Controls:** Start, Stop, Restart, Force stop, Check for updates, Git pull, and Pull & restart.
- **Git:** branch, commit, how far behind `origin` you are, local changes, and recent commits.
- **Logs and incidents:** live from Mika's journal, classified by source (Discord, MongoDB, cache, AniList, Kitsu), with search and CSV export.
- **Commands:** volume, success rate, P95 duration, and recent invocations, recorded by the bot itself.
- **Connections:** Discord gateway ping, MongoDB main and cache states, and AniList/Kitsu health, live from the bot.
- **Host:** CPU, memory, and disk.

Everything is Python and browser standard library. There's no build step, no `pip install`, and no external requests.

## Setup on the Pi

These steps assume Mika runs as a systemd service called `mika.service` from `/home/pi/Mika` as user `pi`. Change the names to match yours.

1. **Turn on the bot's telemetry.** Add this to Mika's `.env`, then restart Mika:

   ```sh
   MIKA_TELEMETRY_FILE=telemetry.json
   ```

   Every 15 seconds the bot writes command names, outcomes, durations, and connection states to that file. It holds no user ids, server ids, or message content, and opens no ports. Leave it unset to turn telemetry off. The dashboard still works, without command stats and with connection states read from logs.

2. **Clone this repo and create a token** for the controls:

   ```sh
   git clone https://github.com/RenoMG/mika-dashboard ~/mika-dashboard
   cd ~/mika-dashboard
   echo "MIKA_DASHBOARD_TOKEN=$(python3 -c 'import secrets;print(secrets.token_urlsafe(24))')" > .env
   chmod 600 .env
   ```

3. **Allow the controls to manage the bot.** The dashboard runs as `pi`, so it needs permission to run `systemctl` for `mika.service`, and only that:

   ```sh
   sudo visudo -f /etc/sudoers.d/mika-dashboard   # paste deploy/mika-dashboard.sudoers
   sudo usermod -aG systemd-journal pi            # read Mika's logs
   ```

   If Mika runs as a user service (`systemctl --user`), skip sudo and pass `--user-unit` to the server.

4. **Run it as a service** so it starts on boot:

   ```sh
   sudo cp deploy/mika-dashboard.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now mika-dashboard
   ```

5. **Open it.** On the Pi, go to http://127.0.0.1:4173/. From another computer, tunnel in:

   ```sh
   ssh -L 4173:127.0.0.1:4173 pi@your-pi
   ```

   Then open http://127.0.0.1:4173/ there. Paste the token from `.env` under **Settings**.

To try it by hand first: `MIKA_DASHBOARD_TOKEN=... python3 tools/server.py --unit mika.service --repo /home/pi/Mika`.

## What the controls do

| Button | Runs |
| --- | --- |
| Start / Stop / Restart | `sudo -n systemctl start\|stop\|restart mika.service` |
| Force stop | `systemctl kill --signal=SIGKILL`, then `systemctl stop` so `Restart=` doesn't bring it back |
| Check for updates | `git fetch --prune` |
| Git pull | `git pull --ff-only`, then `npm ci --omit=dev` if `package.json` or the lockfile changed |
| Pull & restart | Git pull, then Restart if the pull succeeded |

Stop, Restart, Force stop, and both pulls ask for confirmation. One action runs at a time, and the output of each shows on the dashboard. A pull never merges or overwrites local changes: if it can't fast-forward, it stops and shows Git's message. If slash commands or models changed, the output reminds you to run `npm run deploy:commands` or `npm run db:check`.

## Security

- The server listens on `127.0.0.1` by default. Use an SSH tunnel or Tailscale to reach it rather than opening a port. With `--bind 0.0.0.0` it refuses to start without a token. Add the name you browse to with `--allow-host mika-pi:4173`.
- With a token set, **every** API call needs it, because logs can hold private data. Without a token the dashboard is view-only and the controls are off.
- Requests with a foreign `Host` or `Origin` are refused, which blocks DNS rebinding and cross-site requests. Pages are served with a strict Content-Security-Policy.
- The sudoers rule allows exactly four `systemctl` commands for one unit. URLs with credentials, and `token=`/`password=` values, are redacted from action output and logs.

## Server options

```
python3 tools/server.py [--unit mika.service] [--user-unit] [--repo PATH] [--telemetry PATH]
                        [--bind 127.0.0.1] [--port 4173] [--token-file PATH] [--allow-host HOST:PORT] [--no-sudo]
```

`--telemetry` defaults to `REPO/telemetry.json`. `--no-sudo` calls `systemctl` directly, for when the server runs as root or polkit allows it. `tools/collect.py` prints the same snapshot as JSON, which helps with debugging: `python3 tools/collect.py --repo /home/pi/Mika`.

## Checks

```sh
node --check dist/app.js
python3 -m unittest discover -s tests
```

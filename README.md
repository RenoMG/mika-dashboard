# Mika Control Room

A standalone, dependency-free, read-only dashboard for Mika. It is **not** Mika’s bot repo or a database admin client. The dashboard starts with explicitly labeled demo data. It never contacts Discord, MongoDB, or the anime APIs itself.

## Run locally

From the repo root:
 
```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:4173/ on that computer. No package install, build, or account is needed.

The dashboard includes command volume, errors, P95 duration, service health, a searchable incident timeline and CSV export, a read-only collection snapshot browser, host resource gauges, release history, and light/dark/system themes. The layout adapts to phones with a slide-out menu and stacked tables. Start in **Data & settings** to import a JSON snapshot or a systemd JSON Lines journal. Imports stay in browser memory until reload; theme preference is stored locally.

## Run the read-only collector on the Pi

Run under an account that can read the Mika service journal. Replace `mika.service` with the actual unit. This is optional and does not modify Mika, install a service, or add any MongoDB connections.

```sh
python3 tools/collect.py --unit mika.service --interval 30
```

Keep the dashboard HTTP server running on the same machine and choose **Data & settings → Start local refresh**. For viewing on a different computer without exposing the dashboard to the network, use an SSH port forward (example: `ssh -L 4173:127.0.0.1:4173 your-pi`), then open the local URL. Do not expose this unauthenticated dashboard server or raw snapshots to the public internet. Raw journals and collection snapshots can contain private data; review and redact yours before exporting or sharing it. Collector redaction is best effort, not a substitute for review.

To inspect an offline journal instead, export it with `journalctl -u mika.service -n 1500 -o json > mika.jsonl` and import the file. Use `tools/collect.py --journal-file mika.jsonl` to produce a dashboard JSON snapshot from it instead.

### What can be observed without bot changes?

- The journal parser matches Mika's own console output: `Connected/Disconnected/Reconnected to database.`, the `cache database` equivalents from `src/db/cacheConnection.js`, `Database error.`, `Ready! Logged in as …`, and `Launched shard N`. Stack-trace frames from `console.error` are skipped.
- MongoDB Main, MongoDB Cache, and Discord Gateway show their last known state from events logged **since the current service start** (taken from systemd). Older events don't describe the running process, so those stay Unknown. AniList and Kitsu stay Unknown because the bot doesn't log successful API calls.
- Bot memory uses the service's whole cgroup (`MemoryCurrent`), so it counts the ShardingManager and every shard process, not just `mika.js`.
- Collection browsing requires a separately generated, sanitized snapshot. Command totals, latency, and success rates require a per-command telemetry input. The existing bot journal is not a complete log of successful commands.
- Host metrics come from Linux `/proc`, available disk space, and systemd's memory accounting for the unit. Release history requires release records in a snapshot. There are no controls to restart Mika, deploy code, or run migrations.

### Snapshot format

Known fields are optional except for `version` and `capturedAt`. All times are ISO 8601. Use **Download current JSON** in demo mode for a more complete example.

```json
{
  "version": 1,
  "capturedAt": "2026-12-02T20:00:00Z",
  "source": "Local export",
  "logs": [{"time":"2026-12-02T19:59:00Z","source":"MongoDB Cache","level":"ok","message":"Reconnected to cache database."}],
  "commands": [{"time":"2026-12-02T19:58:00Z","name":"/guess play","outcome":"Success","ms":108}],
  "services": [{"name":"Mika process","status":"Healthy"}],
  "collections": [{"name":"users","cluster":"Main","documents":[{"id":"anon-01","level":4}]}],
  "host": {"name":"mika-pi","cpu":13,"memory":42,"disk":37},
  "releases": [{"time":"2026-12-02T18:00:00Z","version":"Example release","detail":"Verified restart"}]
}
```

`logs[].level`: `info`, `warn`, `error`, or `ok` (recovery). `commands[].outcome`: `Success` or `Error`. Service status: `Healthy`, `Degraded`, `Offline`, or `Unknown`. Optional service latency is in milliseconds. Service names: Mika process, Discord Gateway, MongoDB Main, MongoDB Cache, AniList, Kitsu.

The application has no analytics or external asset requests. Before sharing this repository, confirm no snapshots, logs, or credentials are staged.

## Checks

```sh
node --check dist/app.js
python3 -m unittest discover -s tests
```

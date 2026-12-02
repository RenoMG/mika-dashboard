#!/usr/bin/env python3
"""Build a bounded snapshot of Mika from systemd, the journal, Git, /proc, and the bot's telemetry file."""
import argparse, datetime as dt, json, os, pathlib, platform, re, shutil, socket, subprocess, tempfile, time

SERVICES = ['Mika process', 'Discord Gateway', 'MongoDB Main', 'MongoDB Cache', 'AniList', 'Kitsu']

def run(*argv, timeout=10, cwd=None):
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=timeout, check=False, cwd=cwd)
    except (OSError, subprocess.TimeoutExpired):
        return None

# Keep these rules in sync with journal() in dist/app.js. They match the
# console output of the Mika bot (src/mongoEvents, src/db/cacheConnection.js,
# src/events/ready.js and mika.js's ShardingManager).
CACHE_RE = re.compile(r'cache database|cache mongodb|cache eviction|cache indexes')
MAIN_RE = re.compile(r'\bdatabase\b|mongoose|mongo|index build')
GATEWAY_RE = re.compile(r'discord|gateway|logged in as|launched shard|\bshard\b')
OK_RE = re.compile(r'^(?:re)?connected to|reconnected|session resumed|^ready! logged in')
ERROR_RE = re.compile(r'error\b|timed? out|failed|exception|econnrefused|enotfound|not created')
WARN_RE = re.compile(r'disconnect|rate limit|warning|skipp(?:ed|ing)')
STACK_RE = re.compile(r'^\s+at\s')

def classify(message, priority):
    s = message.strip().lower()
    source = ('MongoDB Cache' if CACHE_RE.search(s) else
              'MongoDB Main' if MAIN_RE.search(s) else
              'AniList' if 'anilist' in s else 'Kitsu' if 'kitsu' in s else
              'Discord Gateway' if GATEWAY_RE.search(s) else 'Mika process')
    level = ('ok' if OK_RE.search(s) else
             'error' if ERROR_RE.search(s) or priority in ['0','1','2','3'] else
             'warn' if WARN_RE.search(s) or priority == '4' else 'info')
    return source, level

def utc(t=None):
    return dt.datetime.fromtimestamp(time.time() if t is None else t, dt.timezone.utc).isoformat(timespec='milliseconds')

def read_journal(raw):
    result = []
    for line in raw.splitlines():
        try:
            frame = json.loads(line)
            message = frame['MESSAGE']
            # Stack frames from console.error(redact(error)) arrive as separate
            # journal lines; they add noise and local paths, not events.
            if not isinstance(message, str) or not message.strip() or STACK_RE.match(message):
                continue
            stamp = utc(int(frame['__REALTIME_TIMESTAMP']) / 1_000_000)
            source, level = classify(message, str(frame.get('PRIORITY', '')))
            sanitized = re.sub(r'(?i)(?:mongodb(?:\+srv)?|https?)://[^\s"<>]+', '[redacted URL]', message)
            sanitized = re.sub(r'(?i)\b(token|password|secret|api[_ -]?key)(\s*[:=]\s*)[^\s,;]+', r'\1\2[redacted]', sanitized)
            result.append({'time':stamp,'source':source,'level':level,'message':sanitized[:1000]})
        except (KeyError, TypeError, ValueError, OverflowError, OSError):
            continue
    return sorted(result, key=lambda x:x['time'], reverse=True)

def boot_time():
    try:
        line = next(x for x in pathlib.Path('/proc/stat').read_text().splitlines() if x.startswith('btime '))
        return int(line.split()[1])
    except (OSError, ValueError, StopIteration, IndexError):
        return None

def infer_states(states, logs, started):
    """Derive connection states from events logged since the current service start.

    Mongoose and the bot log every connect, disconnect and reconnect, so the
    latest such event since this start is a reasonable last known state. Older
    events say nothing about the current process, so those stay Unknown."""
    if states['Mika process'] != 'Healthy' or started is None:
        return {}
    since = utc(started)
    details = {}
    for name in ['MongoDB Main', 'MongoDB Cache', 'Discord Gateway']:
        latest = next((x for x in logs if x['time'] >= since and x['source'] == name and x['level'] != 'info'), None)
        if name == 'MongoDB Cache' and not latest and any(
                x['time'] >= since and x['source'] == name and 'not configured' in x['message'].lower() for x in logs):
            details[name] = 'Not configured · live API lookups'
            continue
        if latest:
            states[name] = 'Healthy' if latest['level'] == 'ok' else 'Degraded'
            details[name] = 'Last event since service start'
    return details

def host_metrics(root, pid, memory_bytes=None):
    result = {'name':socket.gethostname(),'platform':platform.platform()}
    disk = shutil.disk_usage(root)
    result['disk'] = round(100 * disk.used / disk.total, 1)
    def cpu():
        vals = list(map(int, pathlib.Path('/proc/stat').read_text().splitlines()[0].split()[1:9]))
        return sum(vals), sum(vals[3:5])
    try:
        a, ai = cpu()
        time.sleep(.25)
        b, bi = cpu()
        if b > a:
            result['cpu'] = round(100 * (1 - (bi-ai)/(b-a)), 1)
    except (OSError, ValueError, IndexError):
        pass
    try:
        mem = {k:int(v.split()[0]) for k,v in
               (line.split(':',1) for line in pathlib.Path('/proc/meminfo').read_text().splitlines())}
        result['memory'] = round(100 * (1-mem['MemAvailable']/mem['MemTotal']), 1)
        mins = int(float(pathlib.Path('/proc/uptime').read_text().split()[0])) // 60
        result['uptime'] = f'{mins//1440}d {(mins%1440)//60}h {mins%60}m'
        if memory_bytes:
            # Whole service cgroup: the ShardingManager plus every shard process.
            result['processMemory'] = f'{memory_bytes/1048576:.1f} MiB'
        elif pid:
            rss = next(x for x in pathlib.Path(f'/proc/{pid}/status').read_text().splitlines() if x.startswith('VmRSS:'))
            result['processMemory'] = f'{int(rss.split()[1])/1024:.1f} MiB'
    except (OSError, ValueError, KeyError, StopIteration, ZeroDivisionError):
        pass
    return result

def atomic_json(path, data):
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as f:
        tmp = pathlib.Path(f.name)
        try:
            json.dump(data, f, ensure_ascii=False)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
    os.replace(tmp, path)

UNIT_RE = re.compile(r'[A-Za-z0-9_.@:-]+\.service')
PROCESS_STATE = {'active':'Healthy','failed':'Offline','inactive':'Offline','deactivating':'Degraded','activating':'Degraded','reloading':'Degraded'}
TELEMETRY_FRESH_S = 90

def systemctl(*args, user=False):
    return run('systemctl', *(['--user'] if user else []), *args)

def unit_props(unit, user=False):
    st = systemctl('show', unit, '-p', 'LoadState', '-p', 'ActiveState', '-p', 'SubState', '-p', 'MainPID',
                   '-p', 'MemoryCurrent', '-p', 'ActiveEnterTimestampMonotonic', '-p', 'NRestarts', user=user)
    return dict(line.split('=', 1) for line in st.stdout.splitlines() if '=' in line) if st and st.returncode == 0 else {}

def read_logs(unit, user=False, lines=1500):
    q = run('journalctl', *(['--user'] if user else []), '--no-pager', '--quiet', '-u', unit,
            '--since', '7 days ago', '-n', str(lines), '-o', 'json')
    return (read_journal(q.stdout), True) if q and q.returncode == 0 else ([], False)

def git_info(repo, commits=8):
    """Branch, commit, and recent history of the bot checkout. Read-only."""
    if not repo:
        return None
    g = lambda *a: run('git', '-C', str(repo), *a)
    head = g('log', '-1', '--format=%H%x1f%h%x1f%s%x1f%cI%x1f%an')
    if not head or head.returncode != 0 or not head.stdout.strip():
        return {'error': 'Not a Git checkout, or Git cannot read it.'}
    full, short, subject, date, author = (head.stdout.strip().split('\x1f') + [''] * 5)[:5]
    branch = g('rev-parse', '--abbrev-ref', 'HEAD')
    upstream = g('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}')
    counts = g('rev-list', '--left-right', '--count', 'HEAD...@{u}')
    ahead = behind = None
    if counts and counts.returncode == 0 and len(counts.stdout.split()) == 2:
        ahead, behind = map(int, counts.stdout.split())
    status = g('status', '--porcelain', '--untracked-files=no')
    log = g('log', f'-{commits}', '--format=%h%x1f%s%x1f%cI%x1f%an')
    history = []
    for line in (log.stdout.splitlines() if log and log.returncode == 0 else []):
        parts = line.split('\x1f')
        if len(parts) == 4:
            history.append({'commit': parts[0], 'subject': parts[1][:200], 'time': parts[2], 'author': parts[3][:80]})
    fetched = pathlib.Path(repo, '.git', 'FETCH_HEAD')
    return {
        'branch': branch.stdout.strip() if branch and branch.returncode == 0 else '',
        'upstream': upstream.stdout.strip() if upstream and upstream.returncode == 0 else '',
        'commit': short, 'fullCommit': full, 'subject': subject[:200], 'time': date, 'author': author[:80],
        'ahead': ahead, 'behind': behind,
        'dirty': len(status.stdout.splitlines()) if status and status.returncode == 0 else None,
        'fetchedAt': utc(fetched.stat().st_mtime) if fetched.exists() else None,
        'history': history,
    }

def read_telemetry(path):
    """Merge the bot's telemetry files (one per shard). Returns (commands, services, fresh)."""
    if not path:
        return [], {}, False
    path = pathlib.Path(path)
    files = [path] + sorted(path.parent.glob(path.stem + '.shard*' + path.suffix)) if path.parent.exists() else []
    commands, services, fresh = [], {}, False
    for f in files:
        try:
            if time.time() - f.stat().st_mtime > 7 * 86400:
                continue
            data = json.loads(f.read_text())
            if not isinstance(data, dict):
                continue
            recent = time.time() - f.stat().st_mtime <= TELEMETRY_FRESH_S
            fresh = fresh or recent
            for c in data.get('commands') or []:
                if isinstance(c, dict) and isinstance(c.get('name'), str) and c.get('outcome') in ('Success', 'Error') and isinstance(c.get('time'), str):
                    commands.append({'time': c['time'], 'name': c['name'][:80], 'outcome': c['outcome'],
                                     'ms': c['ms'] if isinstance(c.get('ms'), (int, float)) and c['ms'] >= 0 else None})
            if recent:
                for s in data.get('services') or []:
                    if isinstance(s, dict) and s.get('name') in SERVICES and s.get('status') in ('Healthy', 'Degraded', 'Offline', 'Unknown'):
                        services.setdefault(s['name'], s)
        except (OSError, ValueError):
            continue
    commands.sort(key=lambda c: c['time'], reverse=True)
    return commands[:30000], services, fresh

def process_info(props):
    pid = props.get('MainPID', '0')
    pid = int(pid) if pid.isdigit() else 0
    active = props.get('ActiveState', '')
    mono, btime = props.get('ActiveEnterTimestampMonotonic', ''), boot_time()
    started = btime + int(mono) / 1_000_000 if mono.isdigit() and int(mono) and btime and active == 'active' else None
    mem = props.get('MemoryCurrent', '')
    restarts = props.get('NRestarts', '')
    return {
        'loaded': props.get('LoadState') == 'loaded',
        'state': active or 'unknown', 'subState': props.get('SubState', ''),
        'pid': pid if active == 'active' and pid else None,
        'startedAt': utc(started) if started else None,
        'memoryBytes': int(mem) if mem.isdigit() and int(mem) < 2**60 else None,
        'restarts': int(restarts) if restarts.isdigit() else None,
    }, started

def build_snapshot(unit, repo=None, telemetry=None, user=False, disk_root='/'):
    props = unit_props(unit, user)
    proc, started = process_info(props)
    logs, journal_ok = read_logs(unit, user)
    states = {k: 'Unknown' for k in SERVICES}
    if proc['loaded']:
        states['Mika process'] = PROCESS_STATE.get(proc['state'], 'Unknown')
    details = infer_states(states, logs, started)
    commands, live, fresh = read_telemetry(telemetry)
    services = []
    for name in SERVICES:
        s = {'name': name, 'status': states[name]}
        if name in details:
            s['detail'] = details[name]
        # Fresh telemetry from the running bot beats anything read from logs.
        if name in live and states['Mika process'] == 'Healthy':
            s = {k: v for k, v in live[name].items() if k in ('name', 'status', 'detail', 'latency')}
        services.append(s)
    return {
        'version': 1, 'capturedAt': utc(), 'source': f'Live · {unit}',
        'unit': unit, 'process': proc, 'git': git_info(repo),
        'journal': journal_ok, 'telemetry': {'configured': bool(telemetry), 'fresh': fresh},
        'logs': logs, 'commands': commands, 'services': services,
        'host': host_metrics(pathlib.Path(disk_root), proc['pid'], proc['memoryBytes']),
    }

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--unit', default='mika.service')
    p.add_argument('--user-unit', action='store_true', help='The bot runs as a systemd --user service')
    p.add_argument('--repo', type=pathlib.Path, help='Path to the Mika checkout, for Git details')
    p.add_argument('--telemetry', type=pathlib.Path, help='The bot\'s MIKA_TELEMETRY_FILE')
    p.add_argument('--journal-file', type=pathlib.Path, help='Parse a saved systemd JSON journal and print events')
    p.add_argument('--output', type=pathlib.Path, help='Write the snapshot here instead of printing it')
    args = p.parse_args()
    if args.journal_file:
        payload = {'version': 1, 'capturedAt': utc(), 'source': 'Systemd journal export', 'logs': read_journal(args.journal_file.read_text())}
    else:
        if not UNIT_RE.fullmatch(args.unit):
            p.error('Use an explicit systemd .service unit name.')
        payload = build_snapshot(args.unit, args.repo, args.telemetry, args.user_unit)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        atomic_json(args.output, payload)
        print(f'Saved {args.output} ({len(payload["logs"])} events)', flush=True)
    else:
        print(json.dumps(payload, indent=2, ensure_ascii=False))

if __name__ == '__main__':
    main()

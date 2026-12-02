#!/usr/bin/env python3
"""Build a bounded snapshot of Mika from the outside: systemd, the journal, Git, package.json, /proc and /sys.

Nothing here needs the bot's cooperation. The bot is never modified."""
import argparse, datetime as dt, json, os, pathlib, platform, re, shutil, socket, subprocess, tempfile, time

SERVICES = ['Mika process', 'Discord Gateway', 'MongoDB Main', 'MongoDB Cache', 'AniList', 'Kitsu']

def run(*argv, timeout=10, cwd=None, env=None):
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=timeout, check=False, cwd=cwd, env=env,
                              stdin=subprocess.DEVNULL)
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
    for name in ['MongoDB Main', 'MongoDB Cache', 'Discord Gateway', 'AniList', 'Kitsu']:
        latest = next((x for x in logs if x['time'] >= since and x['source'] == name and x['level'] != 'info'), None)
        if name == 'MongoDB Cache' and not latest and any(
                x['time'] >= since and x['source'] == name and 'not configured' in x['message'].lower() for x in logs):
            details[name] = 'Not configured · live API lookups'
            continue
        if latest:
            states[name] = 'Healthy' if latest['level'] == 'ok' else 'Degraded'
            details[name] = 'Last event since service start'
    return details

def _read(path):
    try:
        return pathlib.Path(path).read_text(errors='replace').strip()
    except OSError:
        return ''

def temperature():
    """CPU temperature in Celsius from /sys, preferring the CPU zone (Raspberry Pi: cpu-thermal)."""
    zones = sorted(pathlib.Path('/sys/class/thermal').glob('thermal_zone*'))
    best = None
    for z in zones:
        raw, kind = _read(z / 'temp'), _read(z / 'type').lower()
        if not raw.lstrip('-').isdigit():
            continue
        c = int(raw) / 1000
        if not -40 < c < 150:
            continue
        if any(k in kind for k in ('cpu', 'soc', 'x86_pkg', 'k10temp', 'coretemp')):
            return round(c, 1)
        best = best if best is not None else round(c, 1)
    return best

THROTTLE_BITS = {0: 'Under-voltage now', 1: 'CPU capped now', 2: 'Throttled now', 3: 'Soft temperature limit now',
                 16: 'Under-voltage since boot', 17: 'CPU capped since boot', 18: 'Throttled since boot',
                 19: 'Soft temperature limit since boot'}

def throttling():
    """Raspberry Pi power and heat flags from vcgencmd, if it is installed."""
    if not shutil.which('vcgencmd'):
        return None
    r = run('vcgencmd', 'get_throttled', timeout=3)
    m = re.search(r'0x[0-9a-fA-F]+', r.stdout) if r and r.returncode == 0 else None
    if not m:
        return None
    v = int(m.group(), 16)
    return [label for bit, label in THROTTLE_BITS.items() if v >> bit & 1]

def os_name():
    for line in _read('/etc/os-release').splitlines():
        if line.startswith('PRETTY_NAME='):
            return line.split('=', 1)[1].strip('"')
    return platform.system()

def host_metrics(root):
    result = {'name': socket.gethostname(), 'os': os_name(), 'kernel': platform.release(),
              'arch': platform.machine(), 'cores': os.cpu_count(),
              'model': _read('/proc/device-tree/model').rstrip('\x00') or None}
    try:
        disk = shutil.disk_usage(root)
        result.update(disk=round(100 * disk.used / disk.total, 1), diskUsed=disk.used, diskTotal=disk.total)
    except OSError:
        pass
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
        result['load'] = [round(x, 2) for x in os.getloadavg()]
    except OSError:
        pass
    try:
        mem = {k:int(v.split()[0]) for k,v in
               (line.split(':',1) for line in pathlib.Path('/proc/meminfo').read_text().splitlines())}
        result['memory'] = round(100 * (1-mem['MemAvailable']/mem['MemTotal']), 1)
        result['memoryUsed'] = (mem['MemTotal'] - mem['MemAvailable']) * 1024
        result['memoryTotal'] = mem['MemTotal'] * 1024
        if mem.get('SwapTotal'):
            result['swap'] = round(100 * (1 - mem['SwapFree'] / mem['SwapTotal']), 1)
        secs = int(float(pathlib.Path('/proc/uptime').read_text().split()[0]))
        result['uptimeSeconds'] = secs
    except (OSError, ValueError, KeyError, ZeroDivisionError):
        pass
    result['temperature'] = temperature()
    result['throttling'] = throttling()
    return result

def bot_info(repo, node=None):
    """Read-only facts about the Mika checkout: version and which npm scripts exist."""
    if not repo:
        return {}
    try:
        pkg = json.loads(pathlib.Path(repo, 'package.json').read_text())
    except (OSError, ValueError):
        return {}
    scripts = pkg.get('scripts') if isinstance(pkg.get('scripts'), dict) else {}
    info = {'name': str(pkg.get('name', ''))[:80], 'version': str(pkg.get('version', ''))[:40],
            'scripts': sorted(k for k in scripts if isinstance(k, str))[:50],
            'node': None}
    if node:
        r = run(node, '--version', timeout=5)
        info['node'] = r.stdout.strip()[:20] if r and r.returncode == 0 else None
    return info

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

def systemctl(*args, user=False):
    return run('systemctl', *(['--user'] if user else []), *args)

def unit_props(unit, user=False):
    st = systemctl('show', unit, '-p', 'LoadState', '-p', 'ActiveState', '-p', 'SubState', '-p', 'MainPID',
                   '-p', 'MemoryCurrent', '-p', 'ActiveEnterTimestampMonotonic', '-p', 'NRestarts',
                   '-p', 'CPUUsageNSec', '-p', 'TasksCurrent', user=user)
    return dict(line.split('=', 1) for line in st.stdout.splitlines() if '=' in line) if st and st.returncode == 0 else {}

def read_logs(unit, user=False, lines=1500):
    # --user-unit searches every journal file this user can read. `--user -u` only opens
    # per-user files, which don't exist when the journal is kept in memory (common on a Pi).
    q = run('journalctl', '--no-pager', '--quiet', '--user-unit' if user else '-u', unit,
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

_cpu_sample = {}

def process_info(props, unit=''):
    pid = props.get('MainPID', '0')
    pid = int(pid) if pid.isdigit() else 0
    active = props.get('ActiveState', '')
    mono, btime = props.get('ActiveEnterTimestampMonotonic', ''), boot_time()
    started = btime + int(mono) / 1_000_000 if mono.isdigit() and int(mono) and btime and active == 'active' else None
    mem = props.get('MemoryCurrent', '')
    restarts = props.get('NRestarts', '')
    tasks = props.get('TasksCurrent', '')
    # CPU use of the whole service cgroup since the previous snapshot, as a share of the machine.
    cpu, ns, now = None, props.get('CPUUsageNSec', ''), time.monotonic()
    if ns.isdigit() and int(ns) < 2**60 and active == 'active':
        prev = _cpu_sample.get(unit)
        if prev and now > prev[1] and int(ns) >= prev[0]:
            cpu = round(100 * (int(ns) - prev[0]) / ((now - prev[1]) * 1e9 * (os.cpu_count() or 1)), 1)
        _cpu_sample[unit] = (int(ns), now)
    return {
        'loaded': props.get('LoadState') == 'loaded',
        'state': active or 'unknown', 'subState': props.get('SubState', ''),
        'pid': pid if active == 'active' and pid else None,
        'startedAt': utc(started) if started else None,
        'memoryBytes': int(mem) if mem.isdigit() and int(mem) < 2**60 else None,
        'restarts': int(restarts) if restarts.isdigit() else None,
        'tasks': int(tasks) if tasks.isdigit() and int(tasks) < 2**60 else None,
        'cpu': cpu,
    }, started

def build_snapshot(unit, repo=None, user=False, disk_root='/', node=None):
    props = unit_props(unit, user)
    proc, started = process_info(props, unit)
    logs, journal_ok = read_logs(unit, user)
    states = {k: 'Unknown' for k in SERVICES}
    if proc['loaded']:
        states['Mika process'] = PROCESS_STATE.get(proc['state'], 'Unknown')
    details = infer_states(states, logs, started)
    services = []
    for name in SERVICES:
        s = {'name': name, 'status': states[name]}
        if name in details:
            s['detail'] = details[name]
        services.append(s)
    return {
        'version': 2, 'capturedAt': utc(), 'source': f'Live · {unit}',
        'unit': unit, 'process': proc, 'git': git_info(repo), 'bot': bot_info(repo, node),
        'journal': journal_ok, 'logs': logs, 'services': services,
        'host': host_metrics(pathlib.Path(disk_root)),
    }

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--unit', default='mika.service')
    p.add_argument('--user-unit', action='store_true', help='The bot runs as a systemd --user service')
    p.add_argument('--repo', type=pathlib.Path, help='Path to the Mika checkout, for Git details')
    p.add_argument('--journal-file', type=pathlib.Path, help='Parse a saved systemd JSON journal and print events')
    p.add_argument('--output', type=pathlib.Path, help='Write the snapshot here instead of printing it')
    args = p.parse_args()
    if args.journal_file:
        payload = {'version': 2, 'capturedAt': utc(), 'source': 'Systemd journal export', 'logs': read_journal(args.journal_file.read_text())}
    else:
        if not UNIT_RE.fullmatch(args.unit):
            p.error('Use an explicit systemd .service unit name.')
        payload = build_snapshot(args.unit, args.repo, args.user_unit)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        atomic_json(args.output, payload)
        print(f'Saved {args.output} ({len(payload["logs"])} events)', flush=True)
    else:
        print(json.dumps(payload, indent=2, ensure_ascii=False))

if __name__ == '__main__':
    main()

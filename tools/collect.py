#!/usr/bin/env python3
"""Produce a bounded read-only snapshot from Linux systemd and /proc."""
import argparse, datetime as dt, json, os, pathlib, platform, re, shutil, socket, subprocess, tempfile, time

SERVICES = ['Mika process', 'Discord Gateway', 'MongoDB Main', 'MongoDB Cache', 'AniList', 'Kitsu']

def run(*argv):
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=10, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return None

def classify(message, priority):
    s = message.lower()
    source = ('MongoDB Cache' if re.search(r'cache database|cache mongodb', s) else
              'MongoDB Main' if re.search(r'\bdatabase\b|mongoose|mongodb', s) else
              'AniList' if 'anilist' in s else 'Kitsu' if 'kitsu' in s else
              'Discord Gateway' if re.search(r'discord|gateway', s) else 'Mika process')
    level = ('ok' if re.search(r'reconnected|session resumed', s) else
             'error' if re.search(r'\berror\b|timed? out|failed|exception', s) or priority in ['0','1','2','3'] else
             'warn' if re.search(r'disconnect|rate limit|warning', s) or priority == '4' else 'info')
    return source, level

def utc(t=None):
    return dt.datetime.fromtimestamp(time.time() if t is None else t, dt.timezone.utc).isoformat(timespec='milliseconds')

def read_journal(raw):
    result = []
    for line in raw.splitlines():
        try:
            frame = json.loads(line)
            message = frame['MESSAGE']
            if not isinstance(message, str):
                continue
            stamp = utc(int(frame['__REALTIME_TIMESTAMP']) / 1_000_000)
            source, level = classify(message, str(frame.get('PRIORITY', '')))
            sanitized = re.sub(r'(?i)(?:mongodb(?:\+srv)?|https?)://[^\s"<>]+', '[redacted URL]', message)
            sanitized = re.sub(r'(?i)\b(token|password|secret|api[_ -]?key)(\s*[:=]\s*)[^\s,;]+', r'\1\2[redacted]', sanitized)
            result.append({'time':stamp,'source':source,'level':level,'message':sanitized[:1000]})
        except (KeyError, TypeError, ValueError, OverflowError, OSError):
            continue
    return sorted(result, key=lambda x:x['time'], reverse=True)

def host_metrics(root, pid):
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
        if pid:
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

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--unit', default='mika.service')
    p.add_argument('--journal-file', type=pathlib.Path, help='Use a saved systemd JSON journal instead')
    p.add_argument('--output', default='dist/snapshot.json', type=pathlib.Path)
    p.add_argument('--interval', default=0, type=int, help='Seconds between snapshots; zero runs once')
    args = p.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9_.@:-]+\.service', args.unit) or args.unit.startswith('-'):
        p.error('Use an explicit systemd .service unit name.')
    if args.interval and args.interval < 15:
        p.error('Use 0 or an interval of at least 15 seconds.')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    while True:
        captured = utc()
        q = None if args.journal_file else run('journalctl','--no-pager','--quiet','-u',args.unit,'--since','7 days ago','-n','1500','-o','json')
        logs = read_journal(args.journal_file.read_text() if args.journal_file else q.stdout if q and q.returncode == 0 else '')
        if not args.journal_file and (not q or q.returncode != 0):
            print('Warning: journal unavailable; check the unit name and read permissions.', flush=True)
        st = None if args.journal_file else run('systemctl','show',args.unit,'-p','LoadState','-p','ActiveState','-p','MainPID')
        props = dict(line.split('=',1) for line in st.stdout.splitlines() if '=' in line) if st and st.returncode == 0 else {}
        pid = int(props.get('MainPID','0')) if props.get('MainPID','0').isdigit() else 0
        if pid:
            pid = pid if props.get('ActiveState') == 'active' else 0
        # A recent positive DB log does not prove current reachability.
        states = {k:'Unknown' for k in SERVICES}
        if props.get('LoadState') == 'loaded':
            states['Mika process'] = {'active':'Healthy','failed':'Offline','inactive':'Offline','deactivating':'Degraded','activating':'Degraded'}.get(props.get('ActiveState'),'Unknown')
        payload = {'version':1,'capturedAt':captured,'source':'Systemd journal export' if args.journal_file else f'Local journal · {args.unit}',
                   'logs':logs,'services':[{'name':k,'status':v} for k,v in states.items()],
                   'host':host_metrics(args.output.parent,pid)}
        atomic_json(args.output,payload)
        print(f'Saved {args.output} ({len(logs)} events)',flush=True)
        if not args.interval:
            break
        time.sleep(args.interval)

if __name__ == '__main__':
    main()

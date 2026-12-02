#!/usr/bin/env python3
"""Serve the Mika Control Room and run bot controls (start, stop, restart, Git pull).

Standard library only. Binds to 127.0.0.1 by default. Controls need a token
(MIKA_DASHBOARD_TOKEN or --token-file); without one the dashboard is view-only.
"""
import argparse, hmac, http.server, ipaddress, json, os, pathlib, re, shutil, socket, sys, threading, time, uuid

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import collect  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
SNAPSHOT_TTL_S = 4
MAX_BODY = 4096
ACTIONS = {
    'start': 'Start',
    'stop': 'Stop',
    'restart': 'Restart',
    'kill': 'Force stop',
    'fetch': 'Check for updates',
    'pull': 'Git pull',
    'pull-restart': 'Pull & restart',
}
SECRET_RE = [
    (re.compile(r'(?i)(?:mongodb(?:\+srv)?|https?)://[^\s"<>]*@[^\s"<>]+'), '[redacted URL]'),
    (re.compile(r'(?i)\b(token|password|secret|api[_ -]?key)(\s*[:=]\s*)[^\s,;]+'), r'\1\2[redacted]'),
]


def redact(text):
    for pattern, repl in SECRET_RE:
        text = pattern.sub(repl, text)
    return text


class Controller:
    """Runs one action at a time and keeps a short history of results."""

    def __init__(self, unit, repo, user_unit, sudo, npm, on_change=lambda: None):
        self.unit, self.repo, self.user_unit, self.sudo, self.npm = unit, repo, user_unit, sudo, npm
        self.on_change = on_change
        self.lock = threading.Lock()
        self.history = []
        self.current = None

    def _systemctl(self, *args):
        argv = ['systemctl'] + (['--user'] if self.user_unit else []) + list(args) + [self.unit]
        if self.sudo:
            argv = ['sudo', '-n'] + argv
        return argv

    def _step(self, record, argv, timeout=60, cwd=None):
        record['output'] += '$ ' + ' '.join(argv) + '\n'
        r = collect.run(*argv, timeout=timeout, cwd=cwd)
        if r is None:
            record['output'] += 'Command failed to run or timed out.\n'
            return False
        out = (r.stdout + r.stderr).strip()
        if out:
            record['output'] += redact(out)[-6000:] + '\n'
        if r.returncode != 0:
            record['output'] += f'Exited with status {r.returncode}.\n'
            if self.sudo and 'password is required' in r.stderr:
                record['output'] += 'sudo needs a NOPASSWD rule for this command. See deploy/mika-dashboard.sudoers.\n'
        return r.returncode == 0

    def _pull(self, record):
        if not self.repo:
            record['output'] += 'No --repo configured, so Git actions are off.\n'
            return False
        git = ['git', '-C', str(self.repo)]
        before = collect.run(*git, 'rev-parse', 'HEAD')
        if not self._step(record, git + ['pull', '--ff-only'], timeout=180):
            return False
        after = collect.run(*git, 'rev-parse', 'HEAD')
        if before and after and before.stdout.strip() != after.stdout.strip():
            changed = collect.run(*git, 'diff', '--name-only', before.stdout.strip(), after.stdout.strip())
            files = changed.stdout.split() if changed else []
            if {'package.json', 'package-lock.json'} & set(files):
                if not self.npm:
                    record['output'] += 'Dependencies changed, but npm was not found. Run npm ci yourself.\n'
                    return False
                if not self._step(record, [self.npm, 'ci', '--omit=dev', '--no-audit', '--no-fund'], timeout=900, cwd=str(self.repo)):
                    return False
            for hint, cmd in (('src/commands/', 'npm run deploy:commands'), ('src/Models/', 'npm run db:check')):
                if any(f.startswith(hint) for f in files):
                    record['output'] += f'Note: files under {hint} changed. You may need to run {cmd}.\n'
        return True

    def _run(self, record):
        name = record['action']
        ok = False
        try:
            if name in ('start', 'stop', 'restart'):
                ok = self._step(record, self._systemctl(name))
            elif name == 'kill':
                # SIGKILL every process in the unit, then stop it so Restart= does not bring it back.
                self._step(record, self._systemctl('kill', '--signal=SIGKILL'))
                ok = self._step(record, self._systemctl('stop'))
            elif name == 'fetch':
                ok = bool(self.repo) and self._step(record, ['git', '-C', str(self.repo), 'fetch', '--prune'], timeout=120)
            elif name == 'pull':
                ok = self._pull(record)
            elif name == 'pull-restart':
                ok = self._pull(record) and self._step(record, self._systemctl('restart'))
        except Exception as error:  # keep the server alive whatever happens
            record['output'] += f'Unexpected error: {type(error).__name__}\n'
        record.update(state='ok' if ok else 'failed', finishedAt=collect.utc())
        self.on_change()  # the next status read must show the result, not a cached snapshot
        with self.lock:
            self.current = None
            self.history.insert(0, record)
            del self.history[15:]

    def start(self, name):
        with self.lock:
            if self.current:
                return None, f'{ACTIONS[self.current["action"]]} is still running.'
            record = {'id': uuid.uuid4().hex[:12], 'action': name, 'label': ACTIONS[name], 'state': 'running',
                      'startedAt': collect.utc(), 'finishedAt': None, 'output': ''}
            self.current = record
        threading.Thread(target=self._run, args=(record,), daemon=True).start()
        return record, None

    def state(self):
        with self.lock:
            return {'current': dict(self.current) if self.current else None, 'history': [dict(r) for r in self.history]}


class Snapshots:
    def __init__(self, args):
        self.args, self.lock, self.cached, self.at = args, threading.Lock(), None, 0

    def get(self, force=False):
        with self.lock:
            if force or not self.cached or time.time() - self.at > SNAPSHOT_TTL_S:
                a = self.args
                self.cached = collect.build_snapshot(a.unit, a.repo, a.telemetry, a.user_unit, a.repo or '/')
                self.at = time.time()
            return self.cached

    def invalidate(self):
        with self.lock:
            self.at = 0


def make_handler(args, token, controller, snapshots):
    allowed_hosts = {f'{h}:{args.port}' for h in ('127.0.0.1', 'localhost', '[::1]')} | set(args.allow_host or [])

    class Handler(http.server.SimpleHTTPRequestHandler):
        server_version = 'MikaControlRoom'
        sys_version = ''

        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(DIST), **kw)

        def log_message(self, fmt, *a):
            if args.verbose:
                super().log_message(fmt, *a)

        def end_headers(self):
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.send_header('X-Frame-Options', 'DENY')
            self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
            super().end_headers()

        def _json(self, code, body):
            data = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _host_ok(self):
            # Blocks DNS rebinding: a page on another name can't reach this server.
            return args.any_host or self.headers.get('Host', '') in allowed_hosts

        def _authorized(self):
            if not token:
                return False
            got = self.headers.get('Authorization', '')
            ok = got.startswith('Bearer ') and hmac.compare_digest(got[7:].encode(), token.encode())
            if not ok and got:
                time.sleep(1)  # slows guessing
            return ok

        def _info(self):
            return {'controls': bool(token), 'unit': args.unit, 'repo': bool(args.repo),
                    'telemetry': bool(args.telemetry), 'actions': ACTIONS}

        def do_GET(self):
            if not self._host_ok():
                return self._json(421, {'error': 'Unrecognized Host header. Add it with --allow-host.'})
            path = self.path.split('?', 1)[0]
            if path.startswith('/api/'):
                # With a token set, everything under /api needs it: logs are private.
                if token and not self._authorized():
                    return self._json(401, {'error': 'Token required.', 'info': {'controls': True, 'locked': True}})
                if path == '/api/status':
                    snap = dict(snapshots.get())
                    snap['actions'] = controller.state()
                    snap['server'] = self._info()
                    return self._json(200, snap)
                return self._json(404, {'error': 'Not found.'})
            if path in ('/snapshot.json',) or path.endswith('.py'):
                return self._json(404, {'error': 'Not found.'})
            return super().do_GET()

        def do_HEAD(self):
            return self.do_GET() if self._host_ok() else self._json(421, {})

        def do_POST(self):
            if not self._host_ok():
                return self._json(421, {'error': 'Unrecognized Host header.'})
            origin = self.headers.get('Origin')
            if origin and origin.split('://', 1)[-1] != self.headers.get('Host'):
                return self._json(403, {'error': 'Cross-origin request refused.'})
            if self.path != '/api/action':
                return self._json(404, {'error': 'Not found.'})
            if not token:
                return self._json(403, {'error': 'Controls are off. Set MIKA_DASHBOARD_TOKEN on the server to turn them on.'})
            if not self._authorized():
                return self._json(401, {'error': 'Wrong or missing token.'})
            if not self.headers.get('Content-Type', '').startswith('application/json'):
                return self._json(415, {'error': 'Send JSON.'})
            length = int(self.headers.get('Content-Length') or 0)
            if length <= 0 or length > MAX_BODY:
                return self._json(400, {'error': 'Bad request body.'})
            try:
                name = json.loads(self.rfile.read(length)).get('action')
            except (ValueError, AttributeError):
                return self._json(400, {'error': 'Bad request body.'})
            if name not in ACTIONS:
                return self._json(400, {'error': 'Unknown action.'})
            if name in ('fetch', 'pull', 'pull-restart') and not args.repo:
                return self._json(400, {'error': 'Start the server with --repo to use Git actions.'})
            record, busy = controller.start(name)
            if busy:
                return self._json(409, {'error': busy})
            return self._json(202, {'action': record})

    return Handler


def is_loopback(host):
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return host == 'localhost'


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--unit', default='mika.service', help='systemd unit that runs Mika')
    p.add_argument('--user-unit', action='store_true', help='Mika runs as a systemd --user service (no sudo needed)')
    p.add_argument('--repo', type=pathlib.Path, help='Path to the Mika checkout, for Git details and pulls')
    p.add_argument('--telemetry', type=pathlib.Path, help="Path to the bot's MIKA_TELEMETRY_FILE (default: REPO/telemetry.json)")
    p.add_argument('--bind', default='127.0.0.1')
    p.add_argument('--port', type=int, default=4173)
    p.add_argument('--token-file', type=pathlib.Path, help='File holding the control token (instead of MIKA_DASHBOARD_TOKEN)')
    p.add_argument('--allow-host', action='append', help='Extra Host header to accept, e.g. mika-pi.local:4173')
    p.add_argument('--any-host', action='store_true', help=argparse.SUPPRESS)
    p.add_argument('--no-sudo', action='store_true', help='Call systemctl directly (when running as root or with polkit rules)')
    p.add_argument('--verbose', action='store_true')
    args = p.parse_args()

    if not collect.UNIT_RE.fullmatch(args.unit):
        p.error('Use an explicit systemd .service unit name.')
    if args.repo:
        args.repo = args.repo.resolve()
        if not (args.repo / '.git').exists():
            p.error(f'{args.repo} is not a Git checkout.')
    if args.telemetry is None and args.repo:
        args.telemetry = args.repo / 'telemetry.json'

    token = (args.token_file.read_text().strip() if args.token_file else os.environ.get('MIKA_DASHBOARD_TOKEN', '').strip())
    if token and len(token) < 16:
        p.error('Use a token of at least 16 characters, e.g. python3 -c "import secrets;print(secrets.token_urlsafe(24))"')
    if not is_loopback(args.bind) and not token:
        p.error('Refusing to listen beyond this machine without a token. Set MIKA_DASHBOARD_TOKEN.')

    sudo = not (args.user_unit or args.no_sudo or os.geteuid() == 0)
    snapshots = Snapshots(args)
    controller = Controller(args.unit, args.repo, args.user_unit, sudo, shutil.which('npm'), snapshots.invalidate)
    handler = make_handler(args, token, controller, snapshots)
    family = socket.AF_INET6 if ':' in args.bind else socket.AF_INET
    server_class = type('Server', (http.server.ThreadingHTTPServer,), {'address_family': family, 'daemon_threads': True})
    httpd = server_class((args.bind, args.port), handler)
    print(f'Mika Control Room on http://{args.bind}:{args.port}/ · unit {args.unit} · controls {"on" if token else "off (no token)"}', flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()

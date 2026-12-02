#!/usr/bin/env python3
"""Serve the Mika Control Room: status, logs, host stats, bot controls, and maintenance.

Standard library only, and fully separate from the bot: it watches Mika through
systemd, the journal, Git, and package.json, and never changes the bot's code
or config. Listens on every interface (port 4173) so other devices on your
network can open it. Set an optional username and password from the dashboard.
"""
import argparse, http.cookies, http.server, ipaddress, json, os, pathlib, re, shutil, socket, sys, threading, time, uuid

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import auth as auth_mod  # noqa: E402
import collect  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
SNAPSHOT_TTL_S = 4
MAX_BODY = 4096
COOKIE = 'mika_session'

# name: (label, group, npm script it needs or None)
ACTIONS = {
    'start': ('Start', 'process', None),
    'stop': ('Stop', 'process', None),
    'restart': ('Restart', 'process', None),
    'kill': ('Force stop', 'process', None),
    'fetch': ('Check for updates', 'git', None),
    'pull': ('Git pull', 'git', None),
    'pull-restart': ('Pull & restart', 'git', None),
    'npm-install': ('Install dependencies', 'npm', None),
    'deploy-commands': ('Deploy slash commands', 'npm', 'deploy:commands'),
    'db-check': ('Check database', 'npm', 'db:check'),
    'db-migrate': ('Migrate database', 'npm', 'db:migrate'),
}
SCRIPT_TIMEOUT = {'deploy:commands': 300, 'db:check': 600, 'db:migrate': 1800}
SECRET_RE = [
    (re.compile(r'(?i)(?:mongodb(?:\+srv)?|https?)://[^\s"<>]*@[^\s"<>]+'), '[redacted URL]'),
    (re.compile(r'(?i)\b(token|password|secret|api[_ -]?key)(\s*[:=]\s*)[^\s,;]+'), r'\1\2[redacted]'),
]


def redact(text):
    for pattern, repl in SECRET_RE:
        text = pattern.sub(repl, text)
    return text


def npm_scripts(repo):
    try:
        scripts = json.loads(pathlib.Path(repo, 'package.json').read_text()).get('scripts')
        return set(scripts) if isinstance(scripts, dict) else set()
    except (OSError, ValueError, AttributeError, TypeError):
        return set()


class Controller:
    """Runs one action at a time and keeps a short history of results."""

    def __init__(self, unit, repo, user_unit, sudo, npm, on_change=lambda: None):
        self.unit, self.repo, self.user_unit, self.sudo, self.npm = unit, repo, user_unit, sudo, npm
        self.on_change = on_change
        self.lock = threading.Lock()
        self.history = []
        self.current = None

    def available(self):
        """Actions that can run with this setup, so the UI shows only working buttons."""
        scripts = npm_scripts(self.repo) if self.repo else set()
        out = []
        for name, (_, group, script) in ACTIONS.items():
            if group == 'git' and not self.repo:
                continue
            if group == 'npm' and not (self.repo and self.npm and (script is None or script in scripts)):
                continue
            out.append(name)
        return out

    def _systemctl(self, *args):
        argv = ['systemctl'] + (['--user'] if self.user_unit else []) + list(args) + [self.unit]
        if self.sudo:
            argv = ['sudo', '-n'] + argv
        return argv

    def _npm_env(self):
        # npm scripts start node via `#!/usr/bin/env node`, so node's folder must be on PATH.
        env = dict(os.environ)
        env['PATH'] = str(pathlib.Path(self.npm).parent) + os.pathsep + env.get('PATH', '/usr/bin:/bin')
        return env

    def _step(self, record, argv, timeout=60, cwd=None, env=None):
        record['output'] += '$ ' + ' '.join(argv) + '\n'
        r = collect.run(*argv, timeout=timeout, cwd=cwd, env=env)
        if r is None:
            record['output'] += 'Command failed to run or timed out.\n'
            return False
        out = (r.stdout + r.stderr).strip()
        if out:
            record['output'] += redact(out)[-12000:] + '\n'
        if r.returncode != 0:
            record['output'] += f'Exited with status {r.returncode}.\n'
            if self.sudo and 'password is required' in r.stderr:
                record['output'] += 'sudo needs permission for this. Run sudo ./install.sh again on the Pi.\n'
        return r.returncode == 0

    def _npm(self, record, *args, timeout=900):
        return self._step(record, [self.npm, *args], timeout=timeout, cwd=str(self.repo), env=self._npm_env())

    def _pull(self, record):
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
                    record['output'] += 'Dependencies changed, but npm was not found. Install them yourself.\n'
                    return False
                if not self._npm(record, 'ci', '--omit=dev', '--no-audit', '--no-fund'):
                    return False
            for hint, label in (('src/commands/', 'Deploy slash commands'), ('src/Models/', 'Check database')):
                if any(f.startswith(hint) for f in files):
                    record['output'] += f'Note: files under {hint} changed. You may want to run {label} on the Maintenance page.\n'
        else:
            record['output'] += 'Already up to date.\n'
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
                ok = self._step(record, ['git', '-C', str(self.repo), 'fetch', '--prune'], timeout=120)
            elif name == 'pull':
                ok = self._pull(record)
            elif name == 'pull-restart':
                ok = self._pull(record) and self._step(record, self._systemctl('restart'))
            elif name == 'npm-install':
                ok = self._npm(record, 'ci', '--omit=dev', '--no-audit', '--no-fund')
            else:
                script = ACTIONS[name][2]
                ok = self._npm(record, 'run', script, timeout=SCRIPT_TIMEOUT.get(script, 600))
        except Exception as error:  # keep the server alive whatever happens
            record['output'] += f'Unexpected error: {type(error).__name__}\n'
        record.update(state='ok' if ok else 'failed', finishedAt=collect.utc())
        self.on_change()  # the next status read must show the result, not a cached snapshot
        with self.lock:
            self.current = None
            self.history.insert(0, record)
            del self.history[20:]

    def start(self, name):
        with self.lock:
            if self.current:
                return None, f'{self.current["label"]} is still running.'
            record = {'id': uuid.uuid4().hex[:12], 'action': name, 'label': ACTIONS[name][0], 'state': 'running',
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
                self.cached = collect.build_snapshot(a.unit, a.repo, a.user_unit, a.repo or '/', a.node)
                self.at = time.time()
            return self.cached

    def invalidate(self):
        with self.lock:
            self.at = 0


def host_name(header):
    """The name part of a Host header, lowercased, without the port."""
    h = (header or '').strip().lower()
    if h.startswith('['):
        return h[1:h.find(']')] if ']' in h else ''
    return h.rsplit(':', 1)[0] if h.count(':') == 1 else h


def make_host_check(extra=(), any_host=False):
    me = socket.gethostname().lower()
    names = {'localhost', me, me + '.local', me.split('.')[0] + '.local'} | {host_name(x) for x in extra or []}

    def ok(header):
        # Blocks DNS rebinding: a page on someone else's domain can't reach this server,
        # while plain IP addresses and this machine's own names always work.
        if any_host:
            return True
        name = host_name(header)
        if name in names:
            return True
        try:
            ipaddress.ip_address(name)
            return True
        except ValueError:
            return False
    return ok


def make_handler(args, auth, controller, snapshots):
    host_ok = make_host_check(args.allow_host, args.any_host)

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

        def _json(self, code, body, cookie=None):
            data = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            if cookie is not None:
                self.send_header('Set-Cookie', cookie)
            self.end_headers()
            self.wfile.write(data)

        # ---- sessions ----
        def _session(self):
            try:
                jar = http.cookies.SimpleCookie(self.headers.get('Cookie', ''))
            except http.cookies.CookieError:
                return ''
            return jar[COOKIE].value if COOKIE in jar else ''

        def _signed_in(self):
            return not auth.enabled or auth.valid(self._session())

        def _cookie(self, remember):
            value, max_age = auth.issue(remember)
            return f'{COOKIE}={value}; Path=/; HttpOnly; SameSite=Strict' + (f'; Max-Age={max_age}' if max_age else '')

        @staticmethod
        def _clear_cookie():
            return f'{COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'

        def _auth_state(self):
            return {'enabled': auth.enabled, 'setupDone': auth.setup_done, 'signedIn': self._signed_in(),
                    'username': auth.username if self._signed_in() else ''}

        def _info(self):
            return {'unit': args.unit, 'repo': str(args.repo) if args.repo else None, 'npm': bool(args.npm),
                    'actions': {k: {'label': v[0], 'group': v[1]} for k, v in ACTIONS.items()},
                    'available': controller.available()}

        # ---- GET ----
        def do_GET(self):
            if not host_ok(self.headers.get('Host')):
                return self._json(421, {'error': 'Unrecognized Host header. Start the server with --allow-host NAME.'})
            path = self.path.split('?', 1)[0]
            if path == '/api/auth':
                return self._json(200, self._auth_state())
            if path.startswith('/api/'):
                if not self._signed_in():
                    return self._json(401, {'error': 'Sign in first.', 'auth': self._auth_state()})
                if path == '/api/status':
                    snap = dict(snapshots.get())
                    snap['actions'] = controller.state()
                    snap['server'] = self._info()
                    snap['auth'] = self._auth_state()
                    return self._json(200, snap)
                return self._json(404, {'error': 'Not found.'})
            if path.endswith('.py'):
                return self._json(404, {'error': 'Not found.'})
            return super().do_GET()

        def do_HEAD(self):
            return self.do_GET() if host_ok(self.headers.get('Host')) else self._json(421, {})

        # ---- POST ----
        def _body(self):
            if not self.headers.get('Content-Type', '').startswith('application/json'):
                return None, 'Send JSON.'
            try:
                length = int(self.headers.get('Content-Length') or 0)
            except ValueError:
                length = -1
            if length < 0 or length > MAX_BODY:
                return None, 'Bad request body.'
            try:
                body = json.loads(self.rfile.read(length) or b'{}')
            except ValueError:
                return None, 'Bad request body.'
            return (body, None) if isinstance(body, dict) else (None, 'Bad request body.')

        def do_POST(self):
            if not host_ok(self.headers.get('Host')):
                return self._json(421, {'error': 'Unrecognized Host header.'})
            origin = self.headers.get('Origin')
            if origin and origin.split('://', 1)[-1] != self.headers.get('Host'):
                return self._json(403, {'error': 'Cross-origin request refused.'})
            body, err = self._body()
            if err:
                return self._json(415 if err == 'Send JSON.' else 400, {'error': err})
            route = {'/api/login': self._login, '/api/logout': self._logout, '/api/password': self._password,
                     '/api/password/remove': self._remove_password, '/api/setup/skip': self._skip_setup,
                     '/api/action': self._action}.get(self.path)
            return route(body) if route else self._json(404, {'error': 'Not found.'})

        def _ip(self):
            return self.client_address[0]

        def _login(self, body):
            if not auth.enabled:
                return self._json(400, {'error': 'No password is set.'})
            if auth.locked_out(self._ip()):
                return self._json(429, {'error': 'Too many tries. Wait a few minutes.'})
            if not auth.check(body.get('username'), body.get('password')):
                auth.note_failure(self._ip())
                time.sleep(1)  # slows guessing
                return self._json(401, {'error': 'Wrong username or password.'})
            auth.clear_failures(self._ip())
            return self._json(200, {'ok': True}, cookie=self._cookie(bool(body.get('remember'))))

        def _logout(self, body):
            return self._json(200, {'ok': True}, cookie=self._clear_cookie())

        def _current_ok(self, body):
            """Changing or removing a password needs the current one too."""
            if not self._signed_in():
                return 'Sign in first.'
            if auth.locked_out(self._ip()):
                return 'Too many tries. Wait a few minutes.'
            if not auth.check(auth.username, body.get('current', '')):
                auth.note_failure(self._ip())
                time.sleep(1)
                return 'Your current password is wrong.'
            return None

        def _password(self, body):
            if auth.enabled:
                err = self._current_ok(body)
                if err:
                    return self._json(401, {'error': err})
            username, password = body.get('username'), body.get('password')
            err = auth.validate(username, password)
            if err:
                return self._json(400, {'error': err})
            auth.set_password(username, password)
            return self._json(200, {'ok': True}, cookie=self._cookie(bool(body.get('remember', True))))

        def _remove_password(self, body):
            if not auth.enabled:
                return self._json(200, {'ok': True})
            err = self._current_ok(body)
            if err:
                return self._json(401, {'error': err})
            auth.remove_password()
            return self._json(200, {'ok': True}, cookie=self._clear_cookie())

        def _skip_setup(self, body):
            if not auth.enabled:
                auth.finish_setup()
            return self._json(200, {'ok': True})

        def _action(self, body):
            if not self._signed_in():
                return self._json(401, {'error': 'Sign in first.'})
            name = body.get('action')
            if name not in ACTIONS:
                return self._json(400, {'error': 'Unknown action.'})
            if name not in controller.available():
                return self._json(400, {'error': 'That action isn’t available with this setup.'})
            record, busy = controller.start(name)
            if busy:
                return self._json(409, {'error': busy})
            return self._json(202, {'action': record})

    return Handler


def detect(unit, user=False):
    """Read the bot's folder and node binary from its systemd unit, without touching the bot."""
    r = collect.systemctl('show', unit, '-p', 'WorkingDirectory', '-p', 'ExecStart', '-p', 'MainPID', user=user)
    props = dict(line.split('=', 1) for line in r.stdout.splitlines() if '=' in line) if r and r.returncode == 0 else {}
    exec_start = props.get('ExecStart', '')
    m = re.search(r'path=(\S+)', exec_start)
    node = m.group(1) if m else None
    pid = props.get('MainPID', '0')
    proc = pathlib.Path('/proc', pid) if pid.isdigit() and pid != '0' else None

    def link(name):
        try:
            return os.readlink(proc / name) if proc else None
        except OSError:
            return None

    # A wrapper (fnm exec, bash -lc, npm start) hides the real node, so ask the running process.
    if not node or pathlib.Path(node).name not in ('node', 'npm'):
        exe = link('exe')
        node = exe if exe and pathlib.Path(exe).name == 'node' else node
    # The checkout: the unit's WorkingDirectory, the running process's folder, or a script path in ExecStart.
    argv = re.search(r'argv\[\]=([^;]*)', exec_start)
    candidates = [props.get('WorkingDirectory', '').lstrip('!-'), link('cwd')]
    candidates += [str(pathlib.Path(a).parent) for a in (argv.group(1).split() if argv else []) if a.startswith('/')]
    for c in candidates:
        if not c or c == '~':
            continue
        for d in (pathlib.Path(c), *pathlib.Path(c).parents):
            if (d / '.git').exists() and (d / 'package.json').exists():
                return d, node
    return None, node


def lan_addresses():
    r = collect.run('hostname', '-I', timeout=3)
    return [a for a in (r.stdout.split() if r and r.returncode == 0 else []) if ':' not in a][:3]


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--unit', default='mika.service', help='systemd unit that runs Mika (default: mika.service)')
    p.add_argument('--user-unit', action='store_true', help='Mika runs as a systemd --user service (no sudo needed)')
    p.add_argument('--repo', type=pathlib.Path, help="Path to the Mika checkout (default: read from the unit's WorkingDirectory)")
    p.add_argument('--npm', help="Path to npm (default: next to the unit's node, or on PATH)")
    p.add_argument('--bind', default='0.0.0.0', help='Address to listen on (default: 0.0.0.0, every interface). Use 127.0.0.1 for this machine only.')
    p.add_argument('--port', type=int, default=4173)
    p.add_argument('--data-dir', type=pathlib.Path, default=ROOT / 'data', help='Where the login settings are kept')
    p.add_argument('--allow-host', action='append', help='Extra host name to accept, e.g. mika.example.lan (IP addresses and this machine\'s name always work)')
    p.add_argument('--any-host', action='store_true', help=argparse.SUPPRESS)
    p.add_argument('--no-sudo', action='store_true', help='Call systemctl directly (when running as root or with polkit rules)')
    p.add_argument('--reset-password', action='store_true', help='Remove the dashboard password and exit')
    p.add_argument('--verbose', action='store_true')
    args = p.parse_args()

    auth = auth_mod.Auth(args.data_dir / 'auth.json')
    if args.reset_password:
        auth.remove_password()
        print('Password removed. Open the dashboard to set a new one.')
        return

    if not collect.UNIT_RE.fullmatch(args.unit):
        p.error('Use an explicit systemd .service unit name.')
    wd, node = detect(args.unit, args.user_unit)
    if args.repo is None and wd and (wd / '.git').exists():
        args.repo = wd
    if args.repo:
        args.repo = args.repo.resolve()
        if not (args.repo / '.git').exists():
            p.error(f'{args.repo} is not a Git checkout.')
    # Use the same Node.js the bot runs with (nvm installs aren't on the service's PATH).
    if not args.npm and node and pathlib.Path(node).name == 'npm':
        args.npm = node
    elif not args.npm and node and pathlib.Path(node).name == 'node' and (pathlib.Path(node).parent / 'npm').exists():
        args.npm = str(pathlib.Path(node).parent / 'npm')
    args.npm = args.npm or shutil.which('npm')
    args.node = node if node and pathlib.Path(node).name == 'node' else (str(pathlib.Path(args.npm).parent / 'node') if args.npm else shutil.which('node'))

    sudo = not (args.user_unit or args.no_sudo or os.geteuid() == 0)
    snapshots = Snapshots(args)
    controller = Controller(args.unit, args.repo, args.user_unit, sudo, args.npm, snapshots.invalidate)
    handler = make_handler(args, auth, controller, snapshots)
    family = socket.AF_INET6 if ':' in args.bind else socket.AF_INET
    server_class = type('Server', (http.server.ThreadingHTTPServer,), {'address_family': family, 'daemon_threads': True})
    httpd = server_class((args.bind, args.port), handler)
    where = [f'http://{a}:{args.port}/' for a in (lan_addresses() if args.bind in ('0.0.0.0', '::') else [args.bind])]
    print(f'Mika Control Room · unit {args.unit} · repo {args.repo or "not found"} · npm {args.npm or "not found"}', flush=True)
    print('Open ' + ' or '.join(where or [f'http://127.0.0.1:{args.port}/']) +
          (' · password on' if auth.enabled else ' · no password yet: set one in the dashboard'), flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()

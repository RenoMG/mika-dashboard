"""Optional username and password for the dashboard, set from the UI.

Stored in a small JSON file next to the dashboard (data/auth.json, mode 600).
Passwords are hashed with PBKDF2-SHA256. Sessions are signed cookies, so they
survive a server restart, and changing or removing the password ends them all.
"""
import base64, hashlib, hmac, json, os, pathlib, secrets, tempfile, threading, time

ITERATIONS = 240_000
SESSION_S = 30 * 86400
SHORT_SESSION_S = 86400
MAX_FAILURES, FAILURE_WINDOW_S = 5, 300
MIN_PASSWORD = 8


def _b64(b):
    return base64.urlsafe_b64encode(b).decode().rstrip('=')


def _hash(password, salt, iterations=ITERATIONS):
    return _b64(hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), iterations))


class Auth:
    def __init__(self, path):
        self.path = pathlib.Path(path)
        self.lock = threading.Lock()
        self.failures = {}
        self.data = self._load()
        if not self.data.get('secret'):
            self.data['secret'] = secrets.token_urlsafe(32)
            self.data.setdefault('generation', 1)
            self._save()

    def _load(self):
        try:
            data = json.loads(self.path.read_text())
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=self.path.parent, prefix='.auth-')
        try:
            os.fchmod(fd, 0o600)
            with os.fdopen(fd, 'w') as f:
                json.dump(self.data, f)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, self.path)
        except BaseException:
            pathlib.Path(tmp).unlink(missing_ok=True)
            raise

    # ---- state ----
    @property
    def enabled(self):
        return bool(self.data.get('hash'))

    @property
    def username(self):
        return self.data.get('username', '') if self.enabled else ''

    @property
    def setup_done(self):
        return self.enabled or bool(self.data.get('setupDone'))

    def finish_setup(self):
        with self.lock:
            self.data['setupDone'] = True
            self._save()

    # ---- passwords ----
    @staticmethod
    def validate(username, password):
        if not isinstance(username, str) or not 1 <= len(username.strip()) <= 64:
            return 'Use a username of 1 to 64 characters.'
        if not isinstance(password, str) or len(password) < MIN_PASSWORD:
            return f'Use a password of at least {MIN_PASSWORD} characters.'
        if len(password) > 256:
            return 'That password is too long.'
        return None

    def set_password(self, username, password):
        salt = secrets.token_urlsafe(16)
        with self.lock:
            self.data.update(username=username.strip(), salt=salt, hash=_hash(password, salt),
                             iterations=ITERATIONS, setupDone=True,
                             generation=int(self.data.get('generation', 1)) + 1)
            self._save()

    def remove_password(self):
        with self.lock:
            for k in ('username', 'salt', 'hash', 'iterations'):
                self.data.pop(k, None)
            self.data['generation'] = int(self.data.get('generation', 1)) + 1
            self.data['setupDone'] = True
            self._save()

    def check(self, username, password):
        if not self.enabled or not isinstance(username, str) or not isinstance(password, str) or len(password) > 256:
            return False
        good_user = hmac.compare_digest(username.strip().lower().encode(), self.data['username'].lower().encode())
        got = _hash(password, self.data['salt'], int(self.data.get('iterations', ITERATIONS)))
        return hmac.compare_digest(got.encode(), self.data['hash'].encode()) and good_user

    # ---- brute-force guard ----
    def locked_out(self, ip):
        now = time.time()
        recent = [t for t in self.failures.get(ip, []) if now - t < FAILURE_WINDOW_S]
        self.failures[ip] = recent
        return len(recent) >= MAX_FAILURES

    def note_failure(self, ip):
        self.failures.setdefault(ip, []).append(time.time())
        if len(self.failures) > 1000:  # bound memory
            self.failures.clear()

    def clear_failures(self, ip):
        self.failures.pop(ip, None)

    # ---- sessions ----
    def _sign(self, payload):
        return _b64(hmac.new(self.data['secret'].encode(), payload.encode(), hashlib.sha256).digest())

    def issue(self, remember):
        life = SESSION_S if remember else SHORT_SESSION_S
        payload = f'{int(time.time()) + life}.{self.data.get("generation", 1)}.{secrets.token_urlsafe(9)}'
        return payload + '.' + self._sign(payload), (life if remember else None)

    def valid(self, cookie):
        if not self.enabled or not cookie or cookie.count('.') != 3:
            return False
        payload, sig = cookie.rsplit('.', 1)
        if not hmac.compare_digest(sig.encode(), self._sign(payload).encode()):
            return False
        exp, gen, _ = payload.split('.', 2)
        return exp.isdigit() and int(exp) > time.time() and gen == str(self.data.get('generation', 1))

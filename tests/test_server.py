import http.client
import json
import pathlib
import subprocess
import tempfile
import threading
import time
import types
import unittest
from http.server import ThreadingHTTPServer

from tools import auth as auth_mod, collect, server


class GitTests(unittest.TestCase):
    def test_git_info_reads_a_checkout(self):
        with tempfile.TemporaryDirectory() as d:
            g = lambda *a: subprocess.run(['git', '-C', d, *a], check=True, capture_output=True)
            g('init', '-q', '-b', 'main')
            g('-c', 'user.email=a@b', '-c', 'user.name=Reno', 'commit', '-q', '--allow-empty', '-m', 'First')
            info = collect.git_info(pathlib.Path(d))
            self.assertEqual(info['branch'], 'main')
            self.assertEqual(info['subject'], 'First')
            self.assertEqual(info['dirty'], 0)
            self.assertEqual(len(info['history']), 1)
        self.assertIn('error', collect.git_info(pathlib.Path('/')))

    def test_bot_info_reads_package_json(self):
        with tempfile.TemporaryDirectory() as d:
            pathlib.Path(d, 'package.json').write_text(json.dumps({'name': 'mika', 'version': '2.0.0', 'scripts': {'db:check': 'x'}}))
            info = collect.bot_info(d)
            self.assertEqual(info['version'], '2.0.0')
            self.assertEqual(info['scripts'], ['db:check'])
        self.assertEqual(collect.bot_info('/nonexistent'), {})


class HostTests(unittest.TestCase):
    def test_host_metrics(self):
        h = collect.host_metrics(pathlib.Path('/'))
        for key in ('name', 'os', 'cores', 'disk', 'memory'):
            self.assertIn(key, h)

    def test_host_check(self):
        ok = server.make_host_check(['mika.example.lan'])
        for good in ('127.0.0.1:4173', '192.168.1.20:4173', '[::1]:4173', 'localhost:4173', 'mika.example.lan:4173', '192.168.1.20'):
            self.assertTrue(ok(good), good)
        for bad in ('evil.example:4173', 'evil.example', '', None):
            self.assertFalse(ok(bad), bad)


class AuthTests(unittest.TestCase):
    def test_password_and_sessions(self):
        with tempfile.TemporaryDirectory() as d:
            a = auth_mod.Auth(pathlib.Path(d, 'auth.json'))
            self.assertFalse(a.enabled)
            self.assertFalse(a.valid('anything'))
            self.assertIsNotNone(a.validate('admin', 'short'))
            a.set_password('Admin', 'correct horse')
            self.assertEqual(oct(pathlib.Path(d, 'auth.json').stat().st_mode & 0o777), '0o600')
            self.assertTrue(a.check('admin', 'correct horse'))
            self.assertFalse(a.check('admin', 'wrong horse!'))
            self.assertFalse(a.check('someone', 'correct horse'))
            cookie, _ = a.issue(True)
            self.assertTrue(a.valid(cookie))
            self.assertFalse(a.valid(cookie[:-2] + 'xx'))
            # A fresh process reads the same file and accepts the same session.
            self.assertTrue(auth_mod.Auth(pathlib.Path(d, 'auth.json')).valid(cookie))
            a.set_password('admin', 'another password')
            self.assertFalse(a.valid(cookie))  # changing the password ends old sessions
            a.remove_password()
            self.assertFalse(a.enabled)
            self.assertTrue(a.setup_done)


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        repo = pathlib.Path(cls.tmp.name, 'Mika')
        repo.mkdir()
        repo.joinpath('package.json').write_text(json.dumps({'scripts': {'deploy:commands': 'x', 'db:check': 'x'}}))
        args = types.SimpleNamespace(unit='mika.service', repo=repo, user_unit=False, port=0, npm='/usr/bin/npm',
                                     allow_host=[], any_host=False, verbose=False)
        cls.ran = []
        controller = server.Controller('mika.service', repo, False, False, '/usr/bin/npm')
        controller._step = lambda record, argv, **kw: cls.ran.append(argv) or True
        cls.controller = controller
        snapshots = types.SimpleNamespace(get=lambda force=False: {'version': 2, 'logs': []}, invalidate=lambda: None)
        cls.auth = auth_mod.Auth(pathlib.Path(cls.tmp.name, 'data', 'auth.json'))
        cls.httpd = ThreadingHTTPServer(('127.0.0.1', 0), None)
        args.port = cls.httpd.server_address[1]
        cls.httpd.RequestHandlerClass = server.make_handler(args, cls.auth, controller, snapshots)
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.host = f'127.0.0.1:{args.port}'

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.tmp.cleanup()

    def setUp(self):
        self.auth.remove_password()
        self.auth.failures.clear()

    def request(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection('127.0.0.1', self.httpd.server_address[1], timeout=10)
        h = {'Host': self.host, **({'Content-Type': 'application/json'} if body is not None else {}), **(headers or {})}
        c.request(method, path, body=json.dumps(body) if body is not None else None, headers=h)
        r = c.getresponse()
        return r.status, r.read(), r.getheader('Set-Cookie') or ''

    def wait_idle(self):
        for _ in range(100):
            if not self.controller.state()['current']:
                return
            time.sleep(.02)

    def test_open_without_password(self):
        status, body, _ = self.request('GET', '/api/status')
        self.assertEqual(status, 200)
        self.assertFalse(json.loads(body)['auth']['enabled'])
        self.assertEqual(self.request('POST', '/api/action', {'action': 'restart'})[0], 202)
        self.wait_idle()

    def test_first_run_setup_and_login(self):
        status, _, cookie = self.request('POST', '/api/password', {'username': 'admin', 'password': 'correct horse'})
        self.assertEqual(status, 200)
        self.assertIn('HttpOnly', cookie)
        self.assertIn('SameSite=Strict', cookie)
        session = {'Cookie': cookie.split(';', 1)[0]}
        self.assertEqual(self.request('GET', '/api/status')[0], 401)
        self.assertEqual(self.request('POST', '/api/action', {'action': 'restart'})[0], 401)
        self.assertEqual(self.request('GET', '/api/status', headers=session)[0], 200)
        # Anyone else can't replace the password once it's set.
        self.assertEqual(self.request('POST', '/api/password', {'username': 'x', 'password': 'taken over!'})[0], 401)
        self.assertEqual(self.request('POST', '/api/login', {'username': 'admin', 'password': 'nope nope'})[0], 401)
        status, _, cookie = self.request('POST', '/api/login', {'username': 'admin', 'password': 'correct horse'})
        self.assertEqual(status, 200)
        self.assertEqual(self.request('GET', '/api/status', headers={'Cookie': cookie.split(';', 1)[0]})[0], 200)
        # Changing the password needs the current one.
        self.assertEqual(self.request('POST', '/api/password', {'current': 'wrong', 'username': 'a', 'password': '12345678'}, session)[0], 401)
        self.assertEqual(self.request('POST', '/api/password/remove', {'current': 'correct horse'}, session)[0], 200)
        self.assertEqual(self.request('GET', '/api/status')[0], 200)

    def test_login_lockout(self):
        self.auth.set_password('admin', 'correct horse')
        orig, server.time.sleep = server.time.sleep, lambda s: None
        try:
            for _ in range(auth_mod.MAX_FAILURES):
                self.request('POST', '/api/login', {'username': 'admin', 'password': 'bad guess'})
            self.assertEqual(self.request('POST', '/api/login', {'username': 'admin', 'password': 'correct horse'})[0], 429)
        finally:
            server.time.sleep = orig

    def test_rejects_foreign_host_and_origin(self):
        self.assertEqual(self.request('GET', '/', headers={'Host': 'evil.example'})[0], 421)
        self.assertEqual(self.request('POST', '/api/action', {'action': 'stop'}, {'Origin': 'http://evil.example'})[0], 403)
        # A form post can't send JSON, so cross-site forms are refused too.
        self.assertEqual(self.request('POST', '/api/action', None, {'Content-Type': 'text/plain', 'Content-Length': '2'})[0], 415)

    def test_actions(self):
        self.assertEqual(self.request('POST', '/api/action', {'action': 'rm -rf'})[0], 400)
        self.assertEqual(self.request('POST', '/api/action', {'action': 'db-migrate'})[0], 400)  # not in package.json
        available = self.controller.available()
        self.assertIn('deploy-commands', available)
        self.assertNotIn('db-migrate', available)
        self.assertEqual(self.request('POST', '/api/action', {'action': 'kill'})[0], 202)
        self.wait_idle()
        self.assertIn(['systemctl', 'kill', '--signal=SIGKILL', 'mika.service'], self.ran)
        self.assertIn(['systemctl', 'stop', 'mika.service'], self.ran)
        self.assertEqual(self.request('POST', '/api/action', {'action': 'deploy-commands'})[0], 202)
        self.wait_idle()
        self.assertIn(['/usr/bin/npm', 'run', 'deploy:commands'], self.ran)

    def test_does_not_serve_sources(self):
        self.assertEqual(self.request('GET', '/server.py')[0], 404)

    def test_redacts_secrets(self):
        self.assertNotIn('hunter2', server.redact('remote: https://user:hunter2@github.com/x password=hunter2'))


if __name__ == '__main__':
    unittest.main()

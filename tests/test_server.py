import http.client
import json
import os
import pathlib
import subprocess
import tempfile
import threading
import time
import types
import unittest
from http.server import ThreadingHTTPServer

from tools import collect, server

TOKEN = 'unit-test-token-0123456789'


class TelemetryTests(unittest.TestCase):
    def test_merges_shards_and_reports_freshness(self):
        with tempfile.TemporaryDirectory() as d:
            base = pathlib.Path(d, 'telemetry.json')
            row = lambda name: {'time': '2026-12-02T20:00:00Z', 'name': name, 'outcome': 'Success', 'ms': 50}
            base.write_text(json.dumps({'commands': [row('/search'), {'bad': 1}], 'services': [{'name': 'MongoDB Main', 'status': 'Healthy'}]}))
            pathlib.Path(d, 'telemetry.shard1.json').write_text(json.dumps({'commands': [row('/level')]}))
            commands, services, fresh = collect.read_telemetry(base)
            self.assertEqual(sorted(c['name'] for c in commands), ['/level', '/search'])
            self.assertTrue(fresh)
            self.assertEqual(services['MongoDB Main']['status'], 'Healthy')
            old = time.time() - 600
            os.utime(base, (old, old))
            os.utime(pathlib.Path(d, 'telemetry.shard1.json'), (old, old))
            _, services, fresh = collect.read_telemetry(base)
            self.assertFalse(fresh)
            self.assertEqual(services, {})

    def test_missing_file_is_quiet(self):
        self.assertEqual(collect.read_telemetry(pathlib.Path('/nonexistent/telemetry.json')), ([], {}, False))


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


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        args = types.SimpleNamespace(unit='mika.service', repo=None, telemetry=None, user_unit=False, port=0,
                                     allow_host=[], any_host=False, verbose=False)
        cls.ran = []
        controller = server.Controller('mika.service', None, False, False, None)
        controller._step = lambda record, argv, **kw: cls.ran.append(argv) or True
        snapshots = types.SimpleNamespace(get=lambda force=False: {'version': 1, 'logs': []}, invalidate=lambda: None)
        cls.httpd = ThreadingHTTPServer(('127.0.0.1', 0), None)
        args.port = cls.httpd.server_address[1]
        cls.httpd.RequestHandlerClass = server.make_handler(args, TOKEN, controller, snapshots)
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.host = f'127.0.0.1:{args.port}'

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def request(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection('127.0.0.1', self.httpd.server_address[1], timeout=5)
        h = {'Host': self.host, **(headers or {})}
        c.request(method, path, body=json.dumps(body) if body is not None else None, headers=h)
        r = c.getresponse()
        return r.status, r.read()

    def auth(self, extra=None):
        return {'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', **(extra or {})}

    def test_status_needs_token(self):
        self.assertEqual(self.request('GET', '/api/status')[0], 401)
        status, body = self.request('GET', '/api/status', headers=self.auth())
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body)['server']['controls'])

    def test_rejects_foreign_host_and_origin(self):
        self.assertEqual(self.request('GET', '/', headers={'Host': 'evil.example'})[0], 421)
        status, _ = self.request('POST', '/api/action', {'action': 'stop'}, self.auth({'Origin': 'http://evil.example'}))
        self.assertEqual(status, 403)

    def test_actions(self):
        self.assertEqual(self.request('POST', '/api/action', {'action': 'rm -rf'}, self.auth())[0], 400)
        self.assertEqual(self.request('POST', '/api/action', {'action': 'pull'}, self.auth())[0], 400)  # no --repo
        status, body = self.request('POST', '/api/action', {'action': 'kill'}, self.auth())
        self.assertEqual(status, 202)
        for _ in range(50):
            if not self.request('GET', '/api/status', headers=self.auth()) or not json.loads(self.request('GET', '/api/status', headers=self.auth())[1])['actions']['current']:
                break
            time.sleep(.02)
        self.assertIn(['systemctl', 'kill', '--signal=SIGKILL', 'mika.service'], self.ran)
        self.assertIn(['systemctl', 'stop', 'mika.service'], self.ran)

    def test_does_not_serve_sources(self):
        self.assertEqual(self.request('GET', '/server.py')[0], 404)

    def test_redacts_secrets(self):
        self.assertNotIn('hunter2', server.redact('remote: https://user:hunter2@github.com/x password=hunter2'))


if __name__ == '__main__':
    unittest.main()

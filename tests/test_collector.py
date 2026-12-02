import json
import tempfile
import unittest
from pathlib import Path
from tools.collect import classify, read_journal, atomic_json, infer_states, SERVICES

class CollectorTests(unittest.TestCase):
    def test_events(self):
        self.assertEqual(classify('Reconnected to cache database.', '6'), ('MongoDB Cache','ok'))
        self.assertEqual(classify('Database connection timed out.', '6'), ('MongoDB Main','error'))
        self.assertEqual(classify('Disconnected from cache database.', '6'), ('MongoDB Cache','warn'))

    def test_mika_bot_messages(self):
        # Exact console output of the Mika bot repository.
        cases = {
            'Connected to database.': ('MongoDB Main','ok'),
            'Disconnected from database.': ('MongoDB Main','warn'),
            'Reconnected to database.': ('MongoDB Main','ok'),
            'Database error. MongoServerSelectionError: connect ECONNREFUSED': ('MongoDB Main','error'),
            'Database connection failed.': ('MongoDB Main','error'),
            'Connected to cache database.': ('MongoDB Cache','ok'),
            'Cache database error.': ('MongoDB Cache','error'),
            'Cache eviction failed.': ('MongoDB Cache','error'),
            'Cache indexes were not created.': ('MongoDB Cache','error'),
            'Cache database is not configured. Anime lookups will use live AniList and Kitsu.': ('MongoDB Cache','info'),
            'Ready! Logged in as Mika#1234': ('Discord Gateway','ok'),
            'Launched shard 0': ('Discord Gateway','info'),
            'Guess queue failed.': ('Mika process','error'),
        }
        for message, expected in cases.items():
            self.assertEqual(classify(message, '6'), expected, message)

    def test_stack_frames_skipped(self):
        rows = [{'MESSAGE':m,'__REALTIME_TIMESTAMP':'1796241540000000'} for m in
                ['Guess reveal failed. Error: boom', '    at reveal (/srv/mika/src/guess/round.js:316:9)']]
        events = read_journal('\n'.join(json.dumps(r) for r in rows))
        self.assertEqual([e['message'] for e in events], ['Guess reveal failed. Error: boom'])

    def test_infer_states(self):
        logs = read_journal('\n'.join(json.dumps({'MESSAGE':m,'__REALTIME_TIMESTAMP':str(t*1_000_000)}) for t,m in [
            (100,'Disconnected from database.'), (200,'Ready! Logged in as Mika#1'),
            (210,'Connected to database.'), (220,'Disconnected from cache database.')]))
        states = {k:'Unknown' for k in SERVICES}
        states['Mika process'] = 'Healthy'
        details = infer_states(states, logs, 150)
        self.assertEqual(states['MongoDB Main'], 'Healthy')
        self.assertEqual(states['MongoDB Cache'], 'Degraded')
        self.assertEqual(states['Discord Gateway'], 'Healthy')
        self.assertEqual(states['AniList'], 'Unknown')
        self.assertIn('MongoDB Main', details)
        offline = {k:'Unknown' for k in SERVICES}
        offline['Mika process'] = 'Offline'
        infer_states(offline, logs, 150)
        self.assertEqual(offline['MongoDB Main'], 'Unknown')

    def test_bad_rows_and_redaction(self):
        row = json.dumps({'MESSAGE':'MongoDB error mongodb://example.local password=do-not-show',
                          '__REALTIME_TIMESTAMP':'1796241540000000','PRIORITY':'3'})
        events = read_journal('invalid\n[]\n'+row)
        self.assertEqual(len(events),1)
        self.assertNotIn('do-not-show',events[0]['message'])
        self.assertNotIn('example.local',events[0]['message'])

    def test_atomic_file(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/'snapshot.json'
            atomic_json(path,{'version':1})
            self.assertEqual(json.loads(path.read_text()), {'version':1})

if __name__ == '__main__':
    unittest.main()

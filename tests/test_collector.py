import json
import tempfile
import unittest
from pathlib import Path
from tools.collect import classify, read_journal, atomic_json

class CollectorTests(unittest.TestCase):
    def test_events(self):
        self.assertEqual(classify('Reconnected to cache database.', '6'), ('MongoDB Cache','ok'))
        self.assertEqual(classify('Database connection timed out.', '6'), ('MongoDB Main','error'))
        self.assertEqual(classify('Disconnected from cache database.', '6'), ('MongoDB Cache','warn'))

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

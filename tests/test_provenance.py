import copy
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from _provenance import validate_provenance

class ProvenanceTests(unittest.TestCase):
    def test_baseline_and_schema_controls(self):
        self.assertEqual(validate_provenance(ROOT), [])
        original = json.loads((ROOT / 'provenance.json').read_text())
        cases = []
        for key, value in [('schema_version', True), ('delivery_version', '0.1.0')]:
            bad = copy.deepcopy(original); bad[key] = value; cases.append(bad)
        bad = copy.deepcopy(original); bad['entries'].pop(); cases.append(bad)
        bad = copy.deepcopy(original); bad['entries'][0]['file'] = '../missing'; cases.append(bad)
        bad = copy.deepcopy(original); bad['entries'][0]['reuse'] = 'unknown'; cases.append(bad)
        bad = copy.deepcopy(original)
        sourced = next(entry for entry in bad['entries'] if isinstance(entry.get('source'), dict))
        sourced['source']['commit'] = 'latest'
        cases.append(bad)
        for bad in cases:
            with patch.object(Path, 'read_text', return_value=json.dumps(bad)):
                self.assertTrue(validate_provenance(ROOT))

if __name__ == '__main__':
    unittest.main()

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

    def test_license_inventory_matches_references_tree(self):
        inventory = json.loads((ROOT / 'references/license-inventory.json').read_text(encoding='utf-8'))
        prov = json.loads((ROOT / 'provenance.json').read_text(encoding='utf-8'))
        baseline = set(prov['baseline']['files'])
        entries = {entry['file'] for entry in prov['entries']}
        ignored = {'node_modules', '__pycache__', '.git', '.cache', '.idea'}
        refs = sorted(
            path.relative_to(ROOT).as_posix()
            for path in (ROOT / 'references').rglob('*')
            if path.is_file() and not ignored.intersection(path.relative_to(ROOT).parts)
        )
        summary = inventory['summary']
        self.assertEqual(summary['total_reference_files'], len(refs))
        self.assertEqual(summary['in_v1_baseline'], sum(1 for r in refs if r in baseline))
        self.assertEqual(summary['in_v2_v3_entries'], sum(1 for r in refs if r in entries))
        self.assertEqual(summary['new_outside_v1_baseline'], sorted(r for r in refs if r not in baseline))

        seen_files = 0
        for root_entry in inventory['roots']:
            root_name = root_entry['root']
            if root_name == 'references':
                subset = [r for r in refs if Path(r).parent.as_posix() == 'references']
            else:
                subset = [r for r in refs if r.startswith(root_name + '/')]
            seen_files += len(subset)
            self.assertEqual(root_entry['file_count'], len(subset), root_name)
            self.assertEqual(root_entry['in_v1_baseline'], sum(1 for r in subset if r in baseline), root_name)
            self.assertEqual(root_entry['in_v2_v3_entries'], sum(1 for r in subset if r in entries), root_name)
        self.assertEqual(seen_files, len(refs))

if __name__ == '__main__':
    unittest.main()

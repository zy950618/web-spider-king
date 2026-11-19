import copy
import json
from pathlib import Path
import sys
import unittest
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from _release_metadata import validate_manifest, validate_entries

class ReleaseMetadataTests(unittest.TestCase):
    def test_manifest(self):
        value = json.loads((ROOT / 'manifest.json').read_text())
        self.assertEqual(validate_manifest(value), [])
        for key in ('name', 'version', 'status', 'maturity_tier', 'lifecycle_stage',
                    'delivery_label', 'public_redistribution', 'validation_scope',
                    'local_use', 'release_blockers', 'unverified_capabilities'):
            for invalid in (None, True, '', 1, {}):
                with self.subTest(key=key, invalid=invalid):
                    changed = copy.deepcopy(value)
                    changed[key] = invalid
                    self.assertTrue(validate_manifest(changed))
        self.assertTrue(validate_manifest([]))

class EntryTests(unittest.TestCase):
    def test_valid_and_mutations(self):
        skill = (ROOT / 'SKILL.md').read_text()
        ui = (ROOT / 'agents/interface.yaml').read_text()
        self.assertEqual(validate_entries(skill, ui), [])
        for bad in ('', '---\nname: true\ndescription: "ok"\n---',
                    skill.replace('name: web-spider-king', 'name: other'),
                    skill.replace('description:', 'description: true\nother:'),
                    skill.replace('name:', 'name: null\nduplicate:')):
            self.assertTrue(validate_entries(bad, ui))
        for bad in ('', ui.replace('$web-spider-king', '$other'),
                    ui.replace('interface:', 'interface: true'),
                    ui.replace('"Web Spider King"', 'true'),
                    ui.replace('"manual"', 'null'),
                    ui.replace('paths: []', 'paths: false'),
                    ui.replace('canonical_format:', 'canonical_format: ""\n  other:'),
                    ui + '\ninterface: false\n'):
            self.assertTrue(validate_entries(skill, bad), bad)

if __name__ == '__main__':
    unittest.main()

from pathlib import Path
import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest
import warnings
import zipfile
from unittest.mock import patch
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from release_gate import REQUIRED, inspect_zip, gate
from build_release import build
from _test_support import run

class ReleaseGateTests(unittest.TestCase):
    def archive(self, path, extra=(), missing=None):
        with zipfile.ZipFile(path, 'w') as z:
            for name in sorted(REQUIRED - {missing}):
                z.writestr('web-spider-king/' + name, '{"version":"2.0.0"}' if name == 'manifest.json' else '')
            for name in extra:
                z.writestr(name, '')
    def test_zip_negative_controls(self):
        with tempfile.TemporaryDirectory() as temp:
            p = Path(temp) / 'test.zip'
            self.archive(p)
            self.assertEqual(len(inspect_zip(p)), len(REQUIRED))
            bad = ['../escape', '/absolute', 'web-spider-king/../escape',
                   'web-spider-king/node_modules/x', 'web-spider-king/__pycache__/x.pyc',
                   'web-spider-king/SKILL.md', 'web-spider-king/skill.md']
            for name in bad:
                with warnings.catch_warnings():
                    warnings.simplefilter('ignore')
                    self.archive(p, [name])
                with self.assertRaises(ValueError, msg=name):
                    inspect_zip(p)
            self.archive(p, missing='SKILL.md')
            self.assertEqual(gate(p)['status'], 'failed')
            link = zipfile.ZipInfo('web-spider-king/link')
            link.create_system = 3; link.external_attr = (stat.S_IFLNK | 0o777) << 16
            self.archive(p, [link])
            with self.assertRaises(ValueError):
                inspect_zip(p)
    def test_failed_and_timeout_job(self):
        with tempfile.TemporaryDirectory() as temp:
            p = Path(temp) / 'test.zip'; self.archive(p)
            for code in (7, 124):
                with patch('release_gate.preflight', return_value=[]), patch('release_gate.run', return_value=subprocess.CompletedProcess([], code, 'failure')):
                    result = gate(p)
                self.assertEqual(result['status'], 'failed')
                self.assertEqual(len(result['jobs']), 1)
    def test_failed_build_preserves_existing(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve(); source = base / 'source'; source.mkdir()
            (source / 'SKILL.md').write_text('trusted fixture')
            output = base / 'last.zip'; output.write_bytes(b'last-valid')
            with patch('build_release.gate', return_value={'status': 'failed'}):
                build(source, output, base / 'report.json')
            self.assertEqual(output.read_bytes(), b'last-valid')
    def test_temp_symlink_and_input_link_rejection(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve(); real = base / 'real'; real.mkdir()
            linked = base / 'linked'; linked.symlink_to(real, target_is_directory=True)
            env = dict(os.environ, TMPDIR=str(linked))
            code = 'import tempfile,pathlib; p=pathlib.Path(tempfile.gettempdir()); assert not p.is_symlink()'
            self.assertEqual(run([sys.executable, '-c', code], ROOT, env=env).returncode, 0)
            result = run([sys.executable, '-B', str(ROOT / 'scripts/scaffold_reverse_project.py'), 'sample', '--root', str(linked)], ROOT)
            self.assertNotEqual(result.returncode, 0)

    def test_browser_gate_rejects_failure_and_missing_proof(self):
        with tempfile.TemporaryDirectory() as temp:
            p = Path(temp) / 'test.zip'; self.archive(p)
            for code in (0, 7, 124):
                def fake_run(command, root, timeout):
                    browser = 'scripts/v3_e2e_browser.py' in command
                    return subprocess.CompletedProcess(command, code if browser else 0, '')
                with patch('release_gate.preflight', return_value=[]), patch('release_gate.run', side_effect=fake_run):
                    result = gate(p, browser_binary='/fixture/browser', browser_kind='patchright')
                self.assertEqual(result['status'], 'failed')
                self.assertEqual(result['browser_status'], 'failed')
                self.assertEqual(len(result['jobs']), 4)

    def test_browser_gate_pass_and_scope(self):
        with tempfile.TemporaryDirectory() as temp:
            p = Path(temp) / 'test.zip'; self.archive(p)
            def fake_run(command, root, timeout):
                if 'scripts/v3_e2e_browser.py' in command:
                    output = Path(command[command.index('--output') + 1])
                    output.mkdir()
                    (output / 'report.json').write_text(json.dumps({'status': 'PASS'}))
                return subprocess.CompletedProcess(command, 0, '')
            with patch('release_gate.preflight', return_value=[]), patch('release_gate.run', side_effect=fake_run):
                result = gate(p, browser_binary='/fixture/browser', browser_kind='patchright')
                offline = gate(p)
            self.assertEqual(result['status'], 'passed')
            self.assertEqual(result['verification_scope'], 'offline+browser')
            self.assertEqual(offline['browser_status'], 'not_requested')
            self.assertEqual(offline['verification_scope'], 'offline')
            self.assertEqual(gate(p, browser_kind='patchright')['status'], 'failed')

if __name__ == '__main__':
    unittest.main()

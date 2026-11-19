import os
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from _test_support import preflight, run

class PreflightTests(unittest.TestCase):
    def test_missing_tools(self):
        with patch('shutil.which', return_value=None):
            errors = preflight(ROOT)
        self.assertTrue(any('missing node' in e for e in errors))
        self.assertTrue(any('missing npm' in e for e in errors))
    def test_python_version(self):
        with patch('sys.version_info', (3, 11)):
            self.assertTrue(any('Python' in e for e in preflight(ROOT)))
    def test_missing_ast(self):
        with patch('_test_support.run', side_effect=[subprocess.CompletedProcess([], 0, '22.0.0'), subprocess.CompletedProcess([], 1, '')]):
            self.assertTrue(any('npm --prefix' in e for e in preflight(ROOT)))
    def test_normal(self):
        self.assertEqual(preflight(ROOT, installed=False), [])
    def test_child_failure_timeout(self):
        self.assertEqual(run([sys.executable, '-c', 'raise SystemExit(7)'], ROOT).returncode, 7)
        self.assertEqual(run([sys.executable, '-c', 'import time; time.sleep(10)'], ROOT, .1).returncode, 124)

if __name__ == '__main__':
    unittest.main()

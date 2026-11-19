"""Offline process/identity regressions; subprocesses use only session scratch."""
import hashlib
import importlib.util
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[1] / 'scripts/v3_e2e_browser.py'
spec = importlib.util.spec_from_file_location('v3_browser', SOURCE)
v3 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v3)


class BrowserTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ['PI_SCRATCH_DIR'])
        self.addCleanup(self.temp.cleanup)
        self.output = Path(self.temp.name)

    def stage(self, code, event=None, timeout=.2):
        real_popen = subprocess.Popen
        processes = []
        def spawn(*args, **kwargs):
            process = real_popen(*args, **kwargs)
            processes.append(process)
            return process
        try:
            with patch.object(v3.subprocess, 'Popen', side_effect=spawn):
                return v3.browser_stage([sys.executable, '-c', code], self.output,
                                        os.environ, event or threading.Event(), timeout)
        finally:
            for process in processes:
                self.assertIsNotNone(process.poll())
                with self.assertRaises(ProcessLookupError):
                    os.killpg(process.pid, 0)

    def test_completed_browser_does_not_need_to_exit(self):
        event = threading.Event()
        timer = threading.Timer(.1, event.set)
        timer.start()
        self.addCleanup(timer.join)
        result = self.stage('import time; time.sleep(60)', event, 2)
        self.assertTrue(result['process_group_cleaned'])

    def test_marker_in_stdout_is_not_completion(self):
        with self.assertRaises(TimeoutError):
            self.stage("import time; print('BROWSER_HANDOFF_PASS', flush=True); time.sleep(60)")

    def test_early_exit_is_failure(self):
        with self.assertRaises(RuntimeError):
            self.stage('pass', timeout=2)

    def test_exception_cleans_up(self):
        event = unittest.mock.Mock()
        event.wait.side_effect = ValueError('observer failure')
        with self.assertRaisesRegex(ValueError, 'observer failure'):
            self.stage('import time; time.sleep(60)', event)

    def test_term_ignoring_process_is_killed(self):
        with self.assertRaises(TimeoutError):
            self.stage('import signal,time; signal.signal(signal.SIGTERM,signal.SIG_IGN); time.sleep(60)', timeout=.3)

    def test_inherited_pipe_child_is_cleaned(self):
        with self.assertRaises(TimeoutError):
            self.stage('import subprocess,sys,time; subprocess.Popen([sys.executable,"-c","import time; time.sleep(60)"]); time.sleep(60)', timeout=.3)

    def test_identity_records_actual_binary_not_ua(self):
        result = v3.browser_identity(sys.executable, 'cloakbrowser', os.environ)
        self.assertEqual(result['browser_kind'], 'cloakbrowser')
        self.assertEqual(result['browser_path'], str(Path(sys.executable).resolve()))
        self.assertEqual(result['browser_sha256'], hashlib.sha256(Path(sys.executable).read_bytes()).hexdigest())
        self.assertIn('Python', result['browser_version'])
        self.assertEqual(v3.browser_identity(sys.executable, 'unspecified', os.environ)['browser_kind'], 'unspecified')

    def test_unknown_kind_rejected(self):
        with self.assertRaises(ValueError):
            v3.browser_identity(sys.executable, 'guessed-from-UA', os.environ)


if __name__ == '__main__':
    unittest.main()

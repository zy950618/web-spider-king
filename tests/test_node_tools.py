import shutil
import subprocess
from pathlib import Path
import unittest

class NodeToolTests(unittest.TestCase):
    def test_node_tools(self):
        if not shutil.which('node'):
            self.fail('missing Node dependency for tool fixtures')
        for script in sorted(Path(__file__).parent.glob('*-tool.test.cjs')):
            with self.subTest(script=script.name):
                result = subprocess.run(['node', str(script)], text=True, capture_output=True, timeout=30)
                self.assertEqual(result.returncode, 0, result.stdout+result.stderr)

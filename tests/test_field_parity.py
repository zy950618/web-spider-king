import importlib.util
from pathlib import Path
import unittest
spec = importlib.util.spec_from_file_location('parity', Path(__file__).parents[1]/'scripts/field_parity.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class ParityTests(unittest.TestCase):
    def test_escapes(self):
        self.assertEqual(m.pointer({'a/b': {'~': [7]}}, '/a~1b/~0/0'), 7)
    def test_root(self):
        self.assertEqual(m.pointer({'': 0}, ''), {'': 0})
    def test_null_missing(self):
        self.assertIsNone(m.pointer({'a': None}, '/a'))
        with self.assertRaises(KeyError): m.pointer({}, '/a')
    def test_types(self):
        self.assertFalse(m.strict_equal(False, 0))
        self.assertFalse(m.strict_equal({'x': [False]}, {'x': [0]}))
    def test_invalid(self):
        for path in ('x', '/~2', '/~'):
            with self.assertRaises(ValueError): m.pointer({}, path)
        with self.assertRaises(KeyError): m.pointer([0], '/00')
    def test_reports(self):
        mapping=[{'api_pointer':'/x','expected_pointer':'/x'}]
        self.assertTrue(m.compare({'x':0},{'x':0},mapping)['passed'])
        self.assertFalse(m.compare({'x':0},{'x':False},mapping)['passed'])
        self.assertEqual(m.compare({}, {'x':None},mapping)['fields'][0]['status'],'unresolved')
        self.assertFalse(m.compare({}, {}, [])['passed'])

    def test_configuration_errors(self):
        for value in (None, {}, 'mapping', 1):
            report = m.compare({}, {}, value)
            self.assertFalse(report['passed'])
            self.assertEqual(report['status'], 'configuration_error')
        for item in ({'expected_pointer': '/x'}, None, [],
                     {'api_pointer': None, 'expected_pointer': ''},
                     {'api_pointer': '/missing/~2', 'expected_pointer': ''}):
            report = m.compare({}, {}, [item])
            self.assertFalse(report['passed'])
            self.assertEqual(report['fields'][0]['status'], 'configuration_error')

    def test_report_contract(self):
        mapping = [{'api_pointer': '/x', 'expected_pointer': '/x'}]
        report = m.compare({'x': 1}, {'x': True}, mapping)
        self.assertEqual(report['fields'], [{'api_pointer': '/x',
            'expected_pointer': '/x', 'status': 'mismatch',
            'api_type': 'int', 'expected_type': 'bool'}])
        self.assertEqual(m.compare({}, {'x': None}, mapping)['fields'][0]['status'], 'unresolved')
        mixed = m.compare({'x': 1}, {'x': 1}, [None] + mapping)
        self.assertFalse(mixed['passed'])
        self.assertEqual(mixed['fields'][1]['status'], 'pass')

    def test_cli_errors(self):
        import contextlib
        import io
        import json
        from unittest.mock import patch, mock_open
        for content, status in (('not json', 'input_error'), ('null', 'configuration_error')):
            output = io.StringIO()
            with patch('sys.argv', ['field_parity.py', 'api', 'expected', 'mapping']), \
                 patch('builtins.open', mock_open(read_data=content)), \
                 contextlib.redirect_stdout(output):
                self.assertEqual(m.main(), 1)
            self.assertEqual(json.loads(output.getvalue())['status'], status)

if __name__ == '__main__': unittest.main()

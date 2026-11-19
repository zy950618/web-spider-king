"""Body availability is not completeness; compare only same-stage byte lengths."""
import base64
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import evidence_normalizer as n


class CompletenessTests(unittest.TestCase):
    def response(self, response, har=True):
        return n._normalize_response(response, n.Redactor(b'x' * 32), 'response', har=har)['body']

    def test_har_partial_preserves_length_and_mismatch(self):
        body = self.response({'bodySize': 99, 'content': {'text': 'abc', 'size': 10}})
        self.assertEqual(body['declared_length'], 10)
        self.assertEqual(body['length_match'], False)
        self.assertEqual(body['completeness'], 'length-mismatch')
        self.assertTrue(body['available'])

    def test_har_compressed_uses_decoded_size(self):
        body = self.response({'bodySize': 25, 'content': {'text': '中文', 'size': 6}})
        self.assertEqual(body['declared_length'], 6)
        self.assertTrue(body['length_match'])
        self.assertEqual(body['completeness'], 'length-verified')

    def test_base64_counts_bytes_not_encoded_characters(self):
        body = self.response({'content': {'text': base64.b64encode(b'\x00\xff\x80').decode(), 'encoding': 'base64', 'size': 3}})
        self.assertEqual(body['length'], 3)
        self.assertTrue(body['length_match'])

    def test_missing_body_is_not_empty(self):
        body = self.response({'content': {'size': 9}})
        self.assertFalse(body['available'])
        self.assertEqual(body['completeness'], 'unavailable')
        self.assertEqual(body['declared_length'], 9)

    def test_empty_is_length_verified(self):
        body = self.response({'content': {'size': 0}})
        self.assertEqual(body['completeness'], 'length-verified')

    def test_unknown_and_invalid_lengths_do_not_verify(self):
        for size in (None, -1, True, '3'):
            with self.subTest(size=size):
                body = self.response({'bodySize': 3, 'content': {'text': 'abc', 'size': size}})
                self.assertEqual(body['completeness'], 'unknown')
                self.assertNotIn('length_match', body)

    def test_generic_body_size_has_unknown_stage(self):
        body = self.response({'body': 'abc', 'body_size': 3}, har=False)
        self.assertEqual(body['declared_length'], 3)
        self.assertEqual(body['completeness'], 'unknown')
        self.assertNotIn('length_match', body)

    def test_direct_known_length_mismatch(self):
        body = n.normalize_body(n.BodyMaterial(b'abc', None), n.Redactor(b'x' * 32), response=True, declared_length=9)
        self.assertEqual(body['completeness'], 'length-mismatch')


if __name__ == '__main__':
    unittest.main()

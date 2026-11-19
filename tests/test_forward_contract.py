"""Local contract regression tests; no model/forward-performance claim."""
import hashlib
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import _suite_contract as contract
import forward_test_report as forward


class ForwardContractTests(unittest.TestCase):
    source_root = forward.DEFAULT_SKILL_ROOT

    @classmethod
    def setUpClass(cls):
        # Validate a distribution fixture, not the installed development tree.
        temporary = tempfile.TemporaryDirectory(prefix='forward-package-')
        cls.addClassCleanup(temporary.cleanup)
        cls.skill_root = Path(temporary.name).resolve() / 'skill'
        ast_profile = cls.source_root / 'references/profiles/static-ast'

        def ignore_local_install(directory, names):
            if Path(directory) == ast_profile and 'node_modules' in names:
                return ['node_modules']
            return []

        shutil.copytree(cls.source_root, cls.skill_root,
                        ignore=ignore_local_install, symlinks=True)
        root_patch = patch.object(forward, 'DEFAULT_SKILL_ROOT', cls.skill_root)
        root_patch.start()
        cls.addClassCleanup(root_patch.stop)

    def test_distribution_fixture_excludes_local_ast_install(self):
        self.assertFalse((self.skill_root / 'references/profiles/static-ast/node_modules').exists())
        for relative in ('SKILL.md', 'references/profiles/static-ast/package.json',
                         'references/profiles/static-ast/package-lock.json'):
            self.assertEqual((self.skill_root / relative).read_bytes(),
                             (self.source_root / relative).read_bytes())

    def test_distribution_digest_rejects_bundled_dependencies(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            for relative in ('node_modules', 'references/profiles/static-ast/node_modules'):
                with self.subTest(relative=relative):
                    dependency = root / relative
                    dependency.mkdir(parents=True)
                    with self.assertRaisesRegex(forward.ForwardTestError, 'generated cache directory'):
                        forward._skill_package_digest(root)
                    dependency.rmdir()

    def test_current_suite_and_pinned_digest(self):
        result = forward.Validation([])
        cases, digest, _, _ = forward._load_suite(forward.DEFAULT_SKILL_ROOT, result)
        self.assertEqual(result.errors, [])
        self.assertEqual(len(cases), 191)
        self.assertEqual(len({case.heading for case in cases}), 191)
        self.assertEqual(digest, forward.OFFICIAL_SUITE_CONTRACT_SHA256)

    def test_old_digest_is_rejected(self):
        result = forward.Validation([])
        with patch.object(forward, 'OFFICIAL_SUITE_CONTRACT_SHA256',
                          '18c566e0ad2d5d648b79d0f4f3fb8e2f4de9f9196aa5f092acf45d7223b6cf69'):
            forward._load_suite(forward.DEFAULT_SKILL_ROOT, result)
        self.assertIn('current official-suite contract digest is not the reviewed digest', result.errors)

    def test_digest_covers_failure_signals_and_normalizes_newlines(self):
        text = (forward.DEFAULT_SKILL_ROOT / forward.DEFAULT_SUITE_RELATIVE_PATH).read_text()
        digest = contract.official_suite_contract_digest(text)
        self.assertEqual(digest, contract.official_suite_contract_digest(text.replace('\n', '\r\n')))
        self.assertNotEqual(digest, contract.official_suite_contract_digest(text + '\n- Additional failure signal\n'))

    def test_bounded_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'fixture'
            path.write_bytes(b'abc')
            self.assertEqual(contract.sha256(path), hashlib.sha256(b'abc').hexdigest())
            with patch.object(contract, 'MAX_VALIDATION_FILE_BYTES', 2):
                with self.assertRaisesRegex(ValueError, 'validation limit'):
                    contract.sha256(path)

    def test_original_report_positive_and_negative_fixtures(self):
        # Original read-only validator fixture: smoke positive, full-claim/hash/
        # traversal/package/type/response-scope/evidence/hardlink negatives.
        forward.run_self_test()


if __name__ == '__main__':
    unittest.main()

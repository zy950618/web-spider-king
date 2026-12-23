from pathlib import Path
import shutil
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import scaffold_reverse_project as srp


class ScaffoldPathPolicyTests(unittest.TestCase):
    def test_allows_non_link_root_under_symlinked_ancestor(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            real_parent = base / "real_parent"
            real_parent.mkdir()
            link_ancestor = base / "link_ancestor"
            link_ancestor.symlink_to(real_parent, target_is_directory=True)

            real_root = real_parent / "workspace"
            real_root.mkdir()
            via_ancestor = link_ancestor / "workspace" / "nested_root"

            project, stats = srp.scaffold(via_ancestor, "Demo Target", "generic", False)
            self.assertTrue(project.is_dir())
            self.assertEqual(project, (real_root / "nested_root" / "demo-target").resolve())
            self.assertGreater(stats.created, 0)
            self.assertTrue((project / "README.md").is_file())

    def test_rejects_symlink_root_and_symlink_intermediate_dir(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            real = base / "real"
            real.mkdir()
            linked = base / "linked"
            linked.symlink_to(real, target_is_directory=True)

            with self.assertRaises(srp.UnsafeProjectPathError):
                srp.scaffold(linked, "sample", "generic", False)

            with self.assertRaises(srp.UnsafeProjectPathError):
                srp.scaffold(linked / "sub", "sample", "generic", False)

    def test_rejects_symlink_project_and_hardlinked_target_file(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            outside = base / "outside"
            outside.mkdir()
            root = base / "root"
            root.mkdir()

            linked_project = root / "sample"
            linked_project.symlink_to(outside, target_is_directory=True)
            with self.assertRaises(srp.UnsafeProjectPathError):
                srp.scaffold(root, "sample", "generic", False)

            project, _ = srp.scaffold(root, "clean-proj", "generic", False)
            target = project / "README.md"
            target.unlink()
            outside_file = outside / "shared.txt"
            outside_file.write_text("shared", encoding="utf-8")
            target.hardlink_to(outside_file)
            with self.assertRaises(srp.UnsafeProjectPathError):
                srp.scaffold(root, "clean-proj", "generic", True)

    def test_rejects_internal_symlink_dir_symlink_target_and_non_dir_root(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            outside = base / "outside"
            outside.mkdir()
            root = base / "root"
            root.mkdir()

            project, _ = srp.scaffold(root, "internal-check", "generic", False)
            analysis_dir = project / "analysis"
            shutil.rmtree(analysis_dir)
            analysis_dir.symlink_to(outside, target_is_directory=True)
            with self.assertRaises(srp.UnsafeProjectPathError):
                srp.scaffold(root, "internal-check", "generic", True)

            clean_proj, _ = srp.scaffold(root, "target-link-check", "generic", False)
            target = clean_proj / "README.md"
            target.unlink()
            outside_file = outside / "secret.txt"
            outside_file.write_text("secret", encoding="utf-8")
            target.symlink_to(outside_file)
            with self.assertRaises(srp.UnsafeProjectPathError):
                srp.scaffold(root, "target-link-check", "generic", False)
            with self.assertRaises(srp.UnsafeProjectPathError):
                srp.scaffold(root, "target-link-check", "generic", True)

            hard_proj, _ = srp.scaffold(root, "hardlink-nonforce", "generic", False)
            hard_target = hard_proj / "README.md"
            hard_target.unlink()
            hard_target.hardlink_to(outside_file)
            _, stats = srp.scaffold(root, "hardlink-nonforce", "generic", False)
            self.assertEqual(stats.updated, 0)
            self.assertEqual(hard_target.read_text(encoding="utf-8"), "secret")

            file_root = base / "not_a_dir"
            file_root.write_text("x", encoding="utf-8")
            with self.assertRaises(NotADirectoryError):
                srp.scaffold(file_root / "nested", "sample", "generic", False)


if __name__ == "__main__":
    unittest.main()

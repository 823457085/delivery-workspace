import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


INSTALLER = Path(__file__).resolve().parents[1] / "install.py"
START = b"<!-- mr-review-comments:auto-publish -->"


class InstallTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.home = root / "user"
        self.home.mkdir()
        self.source = root / "unpacked" / "mr-review-comments"
        self.destination = self.home / "skills" / "mr-review-comments"
        self.source.mkdir(parents=True)
        shutil.copyfile(INSTALLER, self.source / "install.py")
        self.fixture("SKILL.md", b"skill")
        self.fixture("agents/openai.yaml", b"interface: {}")
        self.fixture("references/pat.md", b"setup")
        self.fixture("scripts/publish.py", b"# publisher")

    def fixture(self, name, data):
        path = self.source / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return path

    def run_install(self, success=True):
        result = subprocess.run(
            [sys.executable, str(self.source / "install.py")],
            env={**os.environ, "CODEX_HOME": str(self.home)},
            capture_output=True, text=True, cwd=self.home,
        )
        self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)
        return result

    def test_fresh_install_repeat_and_update(self):
        self.fixture("scripts/__pycache__/old.py", b"ignore")
        self.fixture("scripts/.env", b"ignore")
        self.fixture("scripts/.local/personal.py", b"ignore")
        self.fixture("tests/test_publish.py", b"ignore")
        global_file = self.home / "AGENTS.md"
        before = "# 我的偏好\r\n\r\n沿用已有分支命名规则。".encode()
        global_file.write_bytes(before)
        global_file.chmod(0o640)
        self.run_install()
        after = global_file.read_bytes()
        self.assertTrue(after.startswith(before + b"\r\n\r\n"))
        self.assertEqual(after.count(START), 1)
        if os.name != "nt":
            self.assertEqual(global_file.stat().st_mode & 0o777, 0o640)
        for name in ["SKILL.md", "agents/openai.yaml", "references/pat.md", "scripts/publish.py"]:
            self.assertEqual((self.destination / name).read_bytes(), (self.source / name).read_bytes())
        for name in ["scripts/__pycache__", "scripts/.env", "scripts/.local", "tests", "install.py"]:
            self.assertFalse((self.destination / name).exists())
        self.run_install()
        self.assertEqual(global_file.read_bytes(), after)
        self.fixture("scripts/publish.py", b"# version two")
        (self.source / "references/pat.md").unlink()
        self.run_install()
        self.assertEqual((self.destination / "scripts/publish.py").read_bytes(), b"# version two")
        self.assertFalse((self.destination / "references/pat.md").exists())
        self.assertEqual(global_file.read_bytes(), after)

    def test_effective_personal_override(self):
        original = self.home / "AGENTS.md"
        original.write_text("original")
        override = self.home / "AGENTS.override.md"
        override.write_text("override")
        self.run_install()
        self.assertEqual(original.read_text(), "original")
        self.assertTrue(override.read_bytes().startswith(b"override\n\n" + START))

    def test_empty_override_uses_agents(self):
        override = self.home / "AGENTS.override.md"
        override.write_bytes(b" \n")
        self.run_install()
        self.assertEqual(override.read_bytes(), b" \n")
        self.assertIn(START, (self.home / "AGENTS.md").read_bytes())

    def test_existing_foreign_skill_is_preserved(self):
        self.destination.mkdir(parents=True)
        existing = self.destination / "SKILL.md"
        existing.write_text("different skill")
        self.run_install(success=False)
        self.assertEqual(existing.read_text(), "different skill")
        self.assertFalse((self.home / "AGENTS.md").exists())

    def test_protects_user_changes_before_updating_any_files(self):
        self.run_install()
        local_edit = self.destination / "scripts/publish.py"
        local_edit.write_text("mine")
        self.fixture("SKILL.md", b"upstream update")
        self.run_install(success=False)
        self.assertEqual(local_edit.read_text(), "mine")
        self.assertEqual((self.destination / "SKILL.md").read_bytes(), b"skill")

    def test_customized_policy_is_preserved(self):
        policy = self.home / "AGENTS.md"
        changed = START + "\n发布前先确认\n<!-- /mr-review-comments:auto-publish -->".encode()
        policy.write_bytes(changed)
        self.run_install(success=False)
        self.assertEqual(policy.read_bytes(), changed)
        self.assertFalse(self.destination.exists())


if __name__ == "__main__":
    unittest.main()

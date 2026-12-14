#!/usr/bin/env python3
"""ai-delivery-kit 仓库扩展规范解析器单元测试（纯 Python 3 标准库）。"""

from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

KIT_ROOT = Path(__file__).resolve().parent.parent
RESOLVER = KIT_ROOT / "scripts" / "resolve-repo-extension.py"


def run_resolver(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(RESOLVER), *args],
        capture_output=True,
        text=True,
        check=False,
    )


def write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


def init_git_repo(repo: Path) -> None:
    subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
    subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=repo, check=True)
    subprocess.run(["git", "config", "user.name", "Test User"], cwd=repo, check=True)


def git_commit_all(repo: Path, message: str) -> str:
    subprocess.run(["git", "add", "-A"], cwd=repo, check=True)
    subprocess.run(["git", "commit", "-q", "-m", message], cwd=repo, check=True)
    proc = subprocess.run(
        ["git", "-C", str(repo), "rev-parse", "HEAD"],
        capture_output=True,
        text=True,
        check=True,
    )
    return proc.stdout.strip()


def create_sample_repo(root: Path, profile_yaml: str) -> None:
    write_text(root / "ARCHITECTURE.md", "# Architecture\n")
    write_text(root / "docs/standards/rules/arch.md", "# Arch\n")
    write_text(root / "docs/standards/rules/domain.md", "# Domain\n")
    write_text(root / "docs/standards/rules/security.md", "# Security\n")
    write_text(root / "docs/standards/checklists/g2a.md", "# G2a\n")
    write_text(root / "docs/standards/checklists/review.md", "# Review\n")
    write_text(root / "scripts/checks/check_sample.py", "print('ok')\n")
    write_text(root / "docs/standards/profile.yaml", profile_yaml)


VALID_PROFILE = """\
# 样例项目规范清单
schema_version: 1

service:
  name: sample-service
  owner: payment-team
  stack: go
  domains: [payment, acquirer]

kit_extensions:
  recommended_skills:
    - go-service-code-review
    - independent-diff-review

rules:
  always:
    - ARCHITECTURE.md
    - docs/standards/rules/arch.md
  by_action:
    design:
      - docs/standards/rules/arch.md
      - docs/standards/rules/domain.md
    implement:
      - docs/standards/rules/domain.md
    review:
      - docs/standards/rules/domain.md
      - docs/standards/rules/security.md
    bugfix:
      - docs/standards/rules/domain.md
    release:
      - docs/standards/rules/security.md

checklists:
  G2a:
    - docs/standards/checklists/g2a.md
  G3:
    - docs/standards/checklists/review.md
  review:
    - docs/standards/checklists/review.md

checks:
  review:
    - id: sample-guard
      title: 样例静态守卫
      command: "python3 scripts/checks/check_sample.py --repo ."
      severity: P0
      readonly: true
  G3:
    - id: sample-guard
      title: 样例静态守卫
      command: "python3 scripts/checks/check_sample.py --repo ."
      severity: P0
      readonly: true
"""


class ResolveRepoExtensionTest(unittest.TestCase):
    def test_missing_profile_returns_not_found(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "plain-repo"
            repo.mkdir()
            proc = run_resolver("--repo", str(repo), "--action", "review", "--format", "json")
            self.assertEqual(proc.returncode, 0, proc.stderr)
            payload = json.loads(proc.stdout)
            self.assertFalse(payload["found"])
            self.assertEqual(payload["source_mode"], "snapshot")
            self.assertEqual(payload["rules"], [])
            self.assertEqual(payload["checks"], [])

    def test_resolve_actions_and_gate_g3_merge_and_deduplicate(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "sample-service"
            create_sample_repo(repo, VALID_PROFILE)

            proc_design = run_resolver("--repo", str(repo), "--action", "design", "--format", "json")
            self.assertEqual(proc_design.returncode, 0, proc_design.stderr)
            data_design = json.loads(proc_design.stdout)
            self.assertTrue(data_design["found"])
            self.assertEqual(
                data_design["rules"],
                [
                    "ARCHITECTURE.md",
                    "docs/standards/rules/arch.md",
                    "docs/standards/rules/domain.md",
                ],
            )
            self.assertEqual(data_design["checklists"], ["docs/standards/checklists/g2a.md"])
            self.assertEqual(data_design["checks"], [])

            proc_g3 = run_resolver("--repo", str(repo), "--action", "gate:G3", "--format", "json")
            self.assertEqual(proc_g3.returncode, 0, proc_g3.stderr)
            data_g3 = json.loads(proc_g3.stdout)
            self.assertEqual(len(data_g3["checks"]), 1)
            chk = data_g3["checks"][0]
            self.assertEqual(chk["id"], "sample-guard")
            self.assertEqual(chk["status"], "not_run")
            self.assertNotIn("command", chk)
            self.assertIn("docs/standards/profile.yaml", data_g3["file_sha256"])

    def test_git_dirty_worktree_uses_committed_blobs_not_worktree(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "git-service"
            create_sample_repo(repo, VALID_PROFILE)
            init_git_repo(repo)
            clean_sha = git_commit_all(repo, "clean profile")

            dirty_profile = VALID_PROFILE.replace("payment-team", "dirty-owner-uncommitted")
            write_text(repo / "docs/standards/profile.yaml", dirty_profile)
            write_text(repo / "docs/standards/rules/security.md", "# Tampered\n")

            proc = run_resolver("--repo", str(repo), "--action", "review", "--format", "json")
            self.assertEqual(proc.returncode, 0, proc.stderr)
            payload = json.loads(proc.stdout)
            self.assertTrue(payload["found"])
            self.assertEqual(payload["source_mode"], "git_commit")
            self.assertEqual(payload["repo_commit"], clean_sha)
            self.assertEqual(payload["service"]["owner"], "payment-team")
            sec_hash = payload["file_sha256"]["docs/standards/rules/security.md"]
            expected = subprocess.run(
                ["git", "-C", str(repo), "show", f"{clean_sha}:docs/standards/rules/security.md"],
                capture_output=True,
                check=True,
            ).stdout
            self.assertEqual(sec_hash, hashlib.sha256(expected).hexdigest())

    def test_historical_ref_records_full_commit_and_digest(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "hist-service"
            create_sample_repo(repo, VALID_PROFILE)
            init_git_repo(repo)
            first_sha = git_commit_all(repo, "first")

            write_text(
                repo / "docs/standards/profile.yaml",
                VALID_PROFILE.replace("payment-team", "second-revision"),
            )
            second_sha = git_commit_all(repo, "second")

            proc = run_resolver(
                "--repo", str(repo), "--ref", first_sha, "--action", "review", "--format", "json"
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            payload = json.loads(proc.stdout)
            self.assertEqual(payload["repo_commit"], first_sha)
            self.assertEqual(payload["service"]["owner"], "payment-team")
            self.assertNotEqual(first_sha, second_sha)

    def test_git_rejects_committed_symlink_rule(self) -> None:
        profile = """\
schema_version: 1
service:
  name: symlink-service
  owner: team
  stack: go
rules:
  always:
    - docs/standards/rules/evil.md
"""
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "symlink-service"
            repo.mkdir(parents=True)
            target = repo / "docs/standards/rules/escape-target.md"
            write_text(target, "# target\n")
            symlink = repo / "docs/standards/rules/evil.md"
            symlink.parent.mkdir(parents=True, exist_ok=True)
            symlink.symlink_to(target)
            write_text(repo / "docs/standards/profile.yaml", profile)
            init_git_repo(repo)
            git_commit_all(repo, "symlink rule")

            proc = run_resolver("--repo", str(repo), "--action", "review", "--format", "json")
            self.assertNotEqual(proc.returncode, 0)
            combined = (proc.stderr + proc.stdout).lower()
            self.assertIn("symbolic link", combined)

    def test_snapshot_inside_git_parent_uses_snapshot_mode(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            outer = Path(tmp) / "outer-git"
            outer.mkdir()
            init_git_repo(outer)
            write_text(outer / "README.md", "outer\n")
            git_commit_all(outer, "outer")

            snap = Path(tmp) / "snapshot-copy"
            create_sample_repo(snap, VALID_PROFILE)

            proc = run_resolver(
                "--repo",
                str(snap),
                "--snapshot",
                str(snap),
                "--action",
                "design",
                "--format",
                "json",
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            payload = json.loads(proc.stdout)
            self.assertEqual(payload["source_mode"], "snapshot")
            self.assertTrue(payload["found"])
            self.assertEqual(payload["repo_commit"], "")

    def test_snapshot_rejects_dangling_profile_symlink(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "snap-dangle"
            repo.mkdir()
            (repo / "docs" / "standards").mkdir(parents=True)
            link = repo / "docs/standards/profile.yaml"
            link.symlink_to(repo / "missing-profile.yaml")

            proc = run_resolver("--repo", str(repo), "--action", "review", "--format", "json")
            self.assertEqual(proc.returncode, 1)
            self.assertIn("dangling", proc.stderr.lower())

    def test_conflicting_same_check_id_fails_validation(self) -> None:
        profile = """\
schema_version: 1
service:
  name: conflict-checks
  owner: team
  stack: go
rules:
  always:
    - ARCHITECTURE.md
checks:
  review:
    - id: dup-guard
      title: Title A
      severity: P0
      command: "python3 scripts/checks/check_sample.py"
  G3:
    - id: dup-guard
      title: Title B
      severity: P0
      command: "python3 scripts/checks/check_sample.py"
"""
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "conflict-checks"
            create_sample_repo(repo, profile)
            proc = run_resolver("--repo", str(repo), "--validate")
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn("conflicting definitions", proc.stderr)

    def test_identical_same_check_id_coalesces_in_output(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "sample-service"
            create_sample_repo(repo, VALID_PROFILE)
            proc = run_resolver("--repo", str(repo), "--action", "gate:G3", "--format", "json")
            self.assertEqual(proc.returncode, 0, proc.stderr)
            payload = json.loads(proc.stdout)
            self.assertEqual(len(payload["checks"]), 1)

    def test_output_never_echoes_command_json_and_markdown(self) -> None:
        secret_cmd = "python3 scripts/checks/check_sample.py --repo . --secret-token"
        profile = VALID_PROFILE.replace(
            'command: "python3 scripts/checks/check_sample.py --repo ."',
            f'command: "{secret_cmd}"',
        )
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "no-echo"
            create_sample_repo(repo, profile)
            proc_json = run_resolver("--repo", str(repo), "--action", "review", "--format", "json")
            self.assertEqual(proc_json.returncode, 0, proc_json.stderr)
            self.assertNotIn("secret-token", proc_json.stdout)
            data = json.loads(proc_json.stdout)
            self.assertEqual(data["checks"][0]["status"], "not_run")

            proc_md = run_resolver("--repo", str(repo), "--action", "review", "--format", "markdown")
            self.assertEqual(proc_md.returncode, 0, proc_md.stderr)
            self.assertNotIn("secret-token", proc_md.stdout)
            self.assertIn("not_run", proc_md.stdout)
            self.assertIn("SHA-256", proc_md.stdout)

    def test_git_profile_absent_from_commit_returns_found_false_despite_worktree_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "untracked-profile"
            repo.mkdir()
            init_git_repo(repo)
            write_text(repo / "README.md", "base\n")
            git_commit_all(repo, "no profile yet")
            create_sample_repo(repo, VALID_PROFILE)

            proc = run_resolver("--repo", str(repo), "--action", "review", "--format", "json")
            self.assertEqual(proc.returncode, 0, proc.stderr)
            payload = json.loads(proc.stdout)
            self.assertFalse(payload["found"])
            self.assertEqual(payload["source_mode"], "git_commit")

    def test_resolves_git_toplevel_from_nested_subdir_in_multi_repo_workspace(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp) / "raytheon"
            write_text(workspace / "docs/standards/profile.yaml", "schema_version: 1\n")

            sub_repo = workspace / "service" / "sample-service"
            create_sample_repo(sub_repo, VALID_PROFILE)
            init_git_repo(sub_repo)
            git_commit_all(sub_repo, "init")
            nested = sub_repo / "internal" / "domain"
            nested.mkdir(parents=True)

            proc = run_resolver("--repo", str(nested), "--action", "review", "--format", "json")
            self.assertEqual(proc.returncode, 0, proc.stderr)
            payload = json.loads(proc.stdout)
            self.assertTrue(payload["found"])
            self.assertEqual(Path(payload["repo_root"]).resolve(), sub_repo.resolve())
            self.assertEqual(payload["source_mode"], "git_commit")

    def test_validate_passes_valid_profile_with_kit_root(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "sample-service"
            create_sample_repo(repo, VALID_PROFILE)
            proc = run_resolver("--repo", str(repo), "--validate", "--kit-root", str(KIT_ROOT))
            self.assertEqual(proc.returncode, 0, proc.stderr + proc.stdout)

    def test_validate_rejects_path_traversal_and_absolute_path(self) -> None:
        bad_profile = """\
schema_version: 1
service:
  name: bad-repo
  owner: team
  stack: go
rules:
  always:
    - ../escape.md
    - /etc/passwd
"""
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "bad-repo"
            write_text(repo / "docs/standards/profile.yaml", bad_profile)
            proc = run_resolver("--repo", str(repo), "--validate")
            self.assertNotEqual(proc.returncode, 0)
            combined = proc.stderr + proc.stdout
            self.assertIn("..", combined)
            self.assertIn("/etc/passwd", combined)

    def test_validate_rejects_missing_referenced_file(self) -> None:
        bad_profile = """\
schema_version: 1
service:
  name: missing-file-repo
  owner: team
  stack: go
rules:
  always:
    - docs/standards/rules/does-not-exist.md
"""
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "missing-file-repo"
            write_text(repo / "docs/standards/profile.yaml", bad_profile)
            proc = run_resolver("--repo", str(repo), "--validate")
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn("does-not-exist.md", proc.stderr + proc.stdout)

    def test_validate_rejects_unknown_skill_when_kit_root_given(self) -> None:
        bad_profile = """\
schema_version: 1
service:
  name: bad-skill-repo
  owner: team
  stack: go
kit_extensions:
  recommended_skills:
    - non-existent-skill-xyz
rules:
  always:
    - ARCHITECTURE.md
"""
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "bad-skill-repo"
            write_text(repo / "ARCHITECTURE.md", "# Arch\n")
            write_text(repo / "docs/standards/profile.yaml", bad_profile)
            proc = run_resolver("--repo", str(repo), "--validate", "--kit-root", str(KIT_ROOT))
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn("non-existent-skill-xyz", proc.stderr + proc.stdout)

    def test_validate_rejects_boolean_schema_version(self) -> None:
        bad_profile = """\
schema_version: true
service:
  name: bool-schema
  owner: team
  stack: go
rules:
  always:
    - ARCHITECTURE.md
"""
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "bool-schema"
            write_text(repo / "ARCHITECTURE.md", "# Arch\n")
            write_text(repo / "docs/standards/profile.yaml", bad_profile)
            proc = run_resolver("--repo", str(repo), "--validate")
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn("schema_version", proc.stderr)

    def test_validate_rejects_unsupported_yaml_syntax(self) -> None:
        tab_profile = "schema_version: 1\nservice:\n\tname: tab-repo\n"
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "tab-repo"
            write_text(repo / "docs/standards/profile.yaml", tab_profile)
            proc = run_resolver("--repo", str(repo), "--validate")
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn("tab", proc.stderr + proc.stdout)

    def test_nonexistent_repo_path_fails_instead_of_silent_not_found(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            missing = Path(tmp) / "does-not-exist-repo"
            proc = run_resolver("--repo", str(missing), "--action", "review", "--format", "json")
            self.assertEqual(proc.returncode, 2)
            self.assertIn("does not exist", proc.stderr)

    def test_ref_and_snapshot_mutually_exclusive(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "mutex"
            repo.mkdir()
            proc = run_resolver("--repo", str(repo), "--ref", "HEAD", "--snapshot", str(repo))
            self.assertEqual(proc.returncode, 2)
            self.assertIn("mutually exclusive", proc.stderr)

    def test_git_ref_must_resolve_to_commit_not_tree_or_blob(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "non-commit-ref"
            create_sample_repo(repo, VALID_PROFILE)
            init_git_repo(repo)
            git_commit_all(repo, "initial")

            tree_sha = subprocess.run(
                ["git", "-C", str(repo), "rev-parse", "HEAD^{tree}"],
                capture_output=True,
                text=True,
                check=True,
            ).stdout.strip()

            proc = run_resolver(
                "--repo", str(repo), "--ref", tree_sha, "--action", "review", "--format", "json"
            )
            self.assertEqual(proc.returncode, 2, proc.stderr + proc.stdout)
            self.assertIn("invalid git ref", proc.stderr)

    def test_directory_profile_is_error_not_absent_git_and_snapshot(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            snap = Path(tmp) / "snapshot-dir-profile"
            snap.mkdir()
            (snap / "docs" / "standards" / "profile.yaml").mkdir(parents=True)
            proc_snap = run_resolver(
                "--repo", str(snap), "--action", "review", "--format", "json"
            )
            self.assertEqual(proc_snap.returncode, 1, proc_snap.stderr)
            self.assertIn("directory", proc_snap.stderr.lower())

            repo = Path(tmp) / "git-dir-profile"
            repo.mkdir()
            init_git_repo(repo)
            write_text(repo / "README.md", "# readme\n")
            prof_dir = repo / "docs" / "standards" / "profile.yaml"
            prof_dir.mkdir(parents=True)
            write_text(prof_dir / ".keep", "keep\n")
            git_commit_all(repo, "dir profile")

            proc_git = run_resolver(
                "--repo", str(repo), "--action", "review", "--format", "json"
            )
            self.assertEqual(proc_git.returncode, 1, proc_git.stderr)
            self.assertIn("directory", proc_git.stderr.lower())

    def test_yaml_duplicate_list_item_continuation_key_rejected(self) -> None:
        profile = """\
schema_version: 1
service:
  name: dup-item-key
  owner: team
  stack: go
rules:
  always:
    - ARCHITECTURE.md
checks:
  review:
    - id: guard-a
      title: A
      severity: P0
      title: duplicate
"""
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "dup-item-key"
            write_text(repo / "ARCHITECTURE.md", "# arch\n")
            write_text(repo / "docs/standards/profile.yaml", profile)
            proc = run_resolver("--repo", str(repo), "--validate")
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn("duplicate key", proc.stderr)

    def test_git_literal_pathspec_for_metacharacter_paths(self) -> None:
        weird_name = "docs/standards/rules/bracket [meta].md"
        profile = """\
schema_version: 1
service:
  name: meta-path
  owner: team
  stack: go
rules:
  always:
    - "docs/standards/rules/bracket [meta].md"
"""
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "meta-path"
            write_text(repo / weird_name, "# bracket path\n")
            write_text(repo / "docs/standards/profile.yaml", profile)
            init_git_repo(repo)
            git_commit_all(repo, "bracket path")

            proc = run_resolver(
                "--repo", str(repo), "--action", "review", "--format", "json"
            )
            self.assertEqual(proc.returncode, 0, proc.stderr + proc.stdout)
            payload = json.loads(proc.stdout)
            self.assertIn(weird_name, payload["rules"])
            self.assertIn(weird_name, payload["file_sha256"])

    def test_invalid_action_rejected_before_missing_profile_handling(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "no-profile-bad-action"
            repo.mkdir()
            proc = run_resolver(
                "--repo", str(repo), "--action", "not-a-real-action", "--format", "json"
            )
            self.assertEqual(proc.returncode, 2, proc.stderr)
            self.assertIn("unsupported action", proc.stderr)

    def test_bare_git_clone_uses_commit_blobs_with_ref(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp) / "fixture-service"
            create_sample_repo(work, VALID_PROFILE)
            init_git_repo(work)
            commit_sha = git_commit_all(work, "profile for bare clone")

            bare = Path(tmp) / "fixture-service.git"
            subprocess.run(
                ["git", "clone", "-q", "--bare", str(work), str(bare)],
                check=True,
            )

            proc = run_resolver(
                "--repo",
                str(bare),
                "--ref",
                commit_sha,
                "--action",
                "review",
                "--format",
                "json",
            )
            self.assertEqual(proc.returncode, 0, proc.stderr + proc.stdout)
            payload = json.loads(proc.stdout)
            self.assertTrue(payload["found"])
            self.assertEqual(payload["source_mode"], "git_commit")
            self.assertEqual(payload["repo_commit"], commit_sha)
            self.assertEqual(Path(payload["repo_root"]).resolve(), bare.resolve())
            self.assertEqual(payload["service"]["owner"], "payment-team")

            blob = subprocess.run(
                [
                    "git",
                    "-C",
                    str(bare),
                    "show",
                    f"{commit_sha}:docs/standards/rules/security.md",
                ],
                capture_output=True,
                check=True,
            ).stdout
            self.assertEqual(
                payload["file_sha256"]["docs/standards/rules/security.md"],
                hashlib.sha256(blob).hexdigest(),
            )

    def test_markdown_owner_with_backticks_uses_extended_code_fence(self) -> None:
        owner = 'pay`ment-"team'
        profile = VALID_PROFILE.replace("payment-team", owner)
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "backtick-owner"
            create_sample_repo(repo, profile)
            proc = run_resolver("--repo", str(repo), "--action", "review", "--format", "markdown")
            self.assertEqual(proc.returncode, 0, proc.stderr)
            owner_segment = proc.stdout.split("Owner:")[1].split("Stack:")[0]
            self.assertEqual(
                owner_segment.strip(),
                f"``{owner}``，",
                "owner with embedded backticks must use extended inline-code fences",
            )


if __name__ == "__main__":
    unittest.main()
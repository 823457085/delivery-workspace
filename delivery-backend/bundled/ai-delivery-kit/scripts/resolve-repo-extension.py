#!/usr/bin/env python3
"""AI Delivery Kit 仓库级规范与扩展能力解析器（纯 Python 3 标准库，零外部依赖）。

用途：
1. 锁定目标业务仓库根路径（Git 提交不可变视图或显式快照目录）。
2. 探测并解析 `<repo_root>/docs/standards/profile.yaml`（严格 YAML 子集）。
3. 按标准动作输出去重后的必读规则、专项检查表、推荐 Kit 技能与 advisory checks（status=not_run）。
4. 通过 `--validate` 校验 profile.yaml 契约、路径隔离与技能注册（不执行、不回显 checks 命令）。
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import stat
import subprocess
import sys
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

PROFILE_REL_PATH = "docs/standards/profile.yaml"
MAX_FILE_BYTES = 256 * 1024
VALID_ACTIONS = ("design", "implement", "review", "bugfix", "release")
VALID_GATES = ("R0", "R1a", "R1b", "G1", "G2a", "G2b", "G3", "G5", "G8", "G9")
VALID_SEVERITIES = ("P0", "P1", "P2", "P3")
ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]*$")

GATE_TO_BASE_ACTIONS: dict[str, list[str]] = {
    "G2a": ["design"],
    "G3": ["implement", "review"],
    "G8": ["release"],
}

ACTION_TO_CHECKLIST_SCOPES: dict[str, list[str]] = {
    "design": ["G2a"],
    "implement": ["G3"],
    "review": ["review"],
    "bugfix": [],
    "release": ["G8"],
}


class ProfileParseError(ValueError):
    """profile.yaml 语法或不受支持的 YAML 结构错误。"""


class ProfileSourceError(ValueError):
    """读取 profile 或其引用文件时的受控失败（路径逃逸、符号链接、体积超限等）。"""


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


GIT_REGULAR_FILE_MODES = frozenset({"100644", "100755"})


def markdown_inline_code(text: str) -> str:
    """用足够长的反引号分隔符包裹不可信文本（行内反引号内反斜杠转义不可靠）。"""
    tick = 1
    while True:
        delim = "`" * tick
        if delim not in text:
            return f"{delim}{text}{delim}"
        tick += 1


def escape_markdown_plain(text: str) -> str:
    """不可信纯文本（代码 span 之外）的 HTML 实体转义。"""
    return html.escape(text, quote=False)


def validate_action_name(action: str) -> None:
    if action.startswith("gate:"):
        gate_id = action.split(":", 1)[1]
        if gate_id not in VALID_GATES:
            raise ValueError(f"unsupported gate action: {action}")
        return
    if action not in VALID_ACTIONS:
        raise ValueError(f"unsupported action: {action}")


def strip_inline_comment(line: str) -> str:
    """剥离引号之外的行尾 # 注释。"""
    in_single = False
    in_double = False
    escaped = False
    for idx, ch in enumerate(line):
        if escaped:
            escaped = False
            continue
        if in_double and ch == "\\":
            escaped = True
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "#" and not in_single and not in_double:
            if idx == 0 or line[idx - 1].isspace():
                return line[:idx].rstrip()
    return line.rstrip()


def parse_scalar(raw: str, line_no: int) -> Any:
    """解析受支持的标量或行内字符串列表。"""
    text = raw.strip()
    if text == "":
        return ""

    if text.startswith(("&", "*")) or text in ("|", ">", "|-", ">-", "|+", ">+"):
        raise ProfileParseError(
            f"line {line_no}: unsupported YAML syntax (anchor/alias/block scalar): {text!r}"
        )

    if text.startswith("[") and text.endswith("]"):
        inner = text[1:-1].strip()
        if not inner:
            return []
        items: list[Any] = []
        current: list[str] = []
        in_single = False
        in_double = False
        escaped = False
        for ch in inner:
            if escaped:
                current.append(ch)
                escaped = False
                continue
            if in_double and ch == "\\":
                current.append(ch)
                escaped = True
                continue
            if ch == "'" and not in_double:
                in_single = not in_single
                current.append(ch)
            elif ch == '"' and not in_single:
                in_double = not in_double
                current.append(ch)
            elif ch == "," and not in_single and not in_double:
                token = "".join(current).strip()
                if not token:
                    raise ProfileParseError(f"line {line_no}: empty item in inline list")
                items.append(parse_scalar(token, line_no))
                current = []
            else:
                current.append(ch)
        if in_single or in_double:
            raise ProfileParseError(f"line {line_no}: unterminated quote in inline list")
        tail = "".join(current).strip()
        if tail:
            items.append(parse_scalar(tail, line_no))
        return items

    if (text.startswith('"') and text.endswith('"')) or (
        text.startswith("'") and text.endswith("'")
    ):
        if len(text) < 2:
            raise ProfileParseError(f"line {line_no}: unterminated quoted string")
        quote = text[0]
        body = text[1:-1]
        if quote == '"':
            return body.replace('\\"', '"').replace("\\\\", "\\")
        return body.replace("''", "'")

    if text == "true":
        return True
    if text == "false":
        return False
    if text in ("null", "~"):
        return None
    if re.fullmatch(r"-?\d+", text):
        return int(text)
    if text.startswith("{"):
        raise ProfileParseError(f"line {line_no}: inline mapping is not supported in strict YAML subset")
    return text


def split_key_value(content: str, line_no: int) -> tuple[str, str]:
    """拆分 `key: value`（忽略引号内部的冒号）。"""
    in_single = False
    in_double = False
    for idx, ch in enumerate(content):
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == ":" and not in_single and not in_double:
            next_ok = idx + 1 == len(content) or content[idx + 1].isspace()
            if next_ok:
                key = content[:idx].strip()
                val = content[idx + 1 :].strip()
                if not key:
                    raise ProfileParseError(f"line {line_no}: empty mapping key")
                return key, val
    raise ProfileParseError(f"line {line_no}: expected 'key: value', got {content!r}")


def tokenize_yaml_lines(text: str) -> list[tuple[int, int, str]]:
    """预处理 YAML 文本为 (line_no, indent, content) 列表并拦截非法语法。"""
    tokens: list[tuple[int, int, str]] = []
    seen_content = False
    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        if "\t" in raw_line:
            raise ProfileParseError(f"line {line_no}: tab indentation is forbidden; use spaces")
        cleaned = strip_inline_comment(raw_line)
        if not cleaned.strip():
            continue
        stripped = cleaned.strip()
        if stripped == "---":
            if seen_content:
                raise ProfileParseError(f"line {line_no}: multi-document YAML is not supported")
            continue
        if stripped == "...":
            continue
        seen_content = True
        indent = len(cleaned) - len(cleaned.lstrip(" "))
        tokens.append((line_no, indent, cleaned.lstrip(" ")))
    return tokens


def parse_strict_yaml(text: str) -> dict[str, Any]:
    """解析受支持的严格 YAML 子集，返回顶层 dict。"""
    tokens = tokenize_yaml_lines(text)
    if not tokens:
        return {}

    def parse_block(index: int, expected_indent: int) -> tuple[Any, int]:
        line_no, indent, content = tokens[index]
        if indent < expected_indent:
            return {}, index
        if content.startswith("- ") or content == "-":
            return parse_list(index, indent)
        return parse_mapping(index, indent)

    def parse_list(index: int, list_indent: int) -> tuple[list[Any], int]:
        items: list[Any] = []
        n = len(tokens)
        while index < n:
            line_no, indent, content = tokens[index]
            if indent < list_indent:
                break
            if indent > list_indent:
                raise ProfileParseError(f"line {line_no}: unexpected indentation inside list")
            if not (content.startswith("- ") or content == "-"):
                break

            rest = content[1:].strip()
            index += 1
            if not rest:
                if index < n and tokens[index][1] > list_indent:
                    nested, index = parse_block(index, tokens[index][1])
                    items.append(nested)
                else:
                    items.append(None)
                continue

            if ":" in rest and not rest.startswith(('"', "'", "[")):
                try:
                    k, v = split_key_value(rest, line_no)
                    is_mapping_item = True
                except ProfileParseError:
                    is_mapping_item = False
                if is_mapping_item:
                    obj: dict[str, Any] = {}
                    if v == "":
                        if index < n and tokens[index][1] > list_indent:
                            obj[k], index = parse_block(index, tokens[index][1])
                        else:
                            obj[k] = None
                    else:
                        obj[k] = parse_scalar(v, line_no)

                    if index < n and tokens[index][1] > list_indent:
                        item_indent = tokens[index][1]
                        extra, index = parse_mapping(
                            index, item_indent, reserved_keys=frozenset(obj.keys())
                        )
                        obj.update(extra)
                    items.append(obj)
                    continue

            items.append(parse_scalar(rest, line_no))
        return items, index

    def parse_mapping(
        index: int,
        map_indent: int,
        reserved_keys: frozenset[str] | None = None,
    ) -> tuple[dict[str, Any], int]:
        result: dict[str, Any] = {}
        n = len(tokens)
        while index < n:
            line_no, indent, content = tokens[index]
            if indent < map_indent:
                break
            if indent > map_indent:
                raise ProfileParseError(f"line {line_no}: unexpected indentation in mapping")
            if content.startswith("- ") or content == "-":
                break

            key, val = split_key_value(content, line_no)
            if key in result:
                raise ProfileParseError(f"line {line_no}: duplicate key {key!r}")
            if reserved_keys and key in reserved_keys:
                raise ProfileParseError(f"line {line_no}: duplicate key {key!r}")
            index += 1

            if val == "":
                if index < n and tokens[index][1] > map_indent:
                    child, index = parse_block(index, tokens[index][1])
                    result[key] = child
                else:
                    result[key] = None
            else:
                result[key] = parse_scalar(val, line_no)
        return result, index

    root, next_idx = parse_block(0, 0)
    if next_idx != len(tokens):
        raise ProfileParseError(f"line {tokens[next_idx][0]}: trailing unparsed content")
    if not isinstance(root, dict):
        raise ProfileParseError("profile.yaml root must be a YAML mapping")
    return root


def validate_rel_path(rel_path: Any, field_name: str, errors: list[str]) -> bool:
    """校验相对路径语法；返回 False 表示已记录错误。"""
    if not isinstance(rel_path, str) or not rel_path.strip():
        errors.append(f"{field_name}: path must be a non-empty string")
        return False
    p = Path(rel_path)
    if p.is_absolute() or rel_path.startswith("/") or rel_path.startswith("~"):
        errors.append(f"{field_name}: absolute path is forbidden: {rel_path}")
        return False
    if ".." in p.parts:
        errors.append(f"{field_name}: path traversal ('..') is forbidden: {rel_path}")
        return False
    return True


class ContentSource(ABC):
    """不可变内容源（Git 提交或显式快照）。"""

    mode: str

    @abstractmethod
    def profile_present(self) -> bool:
        """profile 在数据源中是否存在（Git：仅提交内 blob）。"""

    @abstractmethod
    def read_regular_file(self, rel_path: str) -> bytes:
        """读取常规文件字节；不存在或非法对象抛出 ProfileSourceError。"""

    @abstractmethod
    def reference_status(self, rel_path: str) -> str | None:
        """返回引用路径的错误描述；None 表示存在且可读。"""


class GitCommitSource(ContentSource):
    mode = "git_commit"

    def __init__(self, repo_root: Path, commit_sha: str) -> None:
        self.repo_root = repo_root.resolve()
        self.commit_sha = commit_sha

    def _git_env(self) -> dict[str, str]:
        return {**os.environ, "GIT_NO_REPLACE_OBJECTS": "1"}

    def _git(self, args: list[str], *, literal_pathspecs: bool = False) -> subprocess.CompletedProcess[bytes]:
        cmd = ["git", "-C", str(self.repo_root)]
        if literal_pathspecs:
            cmd.append("--literal-pathspecs")
        cmd.extend(args)
        return subprocess.run(
            cmd,
            capture_output=True,
            check=False,
            env=self._git_env(),
        )

    def _parse_ls_tree_entry(self, entry: bytes, expected_path: str) -> tuple[str, str, str]:
        text = entry.decode("utf-8", errors="replace")
        if "\t" not in text:
            raise ProfileSourceError(f"unexpected ls-tree output for {expected_path}")
        meta, path = text.split("\t", 1)
        if path != expected_path:
            raise ProfileSourceError(
                f"ls-tree path mismatch for {expected_path!r}: got {path!r}"
            )
        parts = meta.split()
        if len(parts) != 3:
            raise ProfileSourceError(f"unexpected ls-tree output for {expected_path}")
        mode_str, obj_kind, obj_id = parts
        return mode_str, obj_kind, obj_id

    def _ls_tree_entry(self, rel_path: str) -> tuple[str, str, str] | None:
        """返回 (mode, kind, oid)；路径不存在返回 None；Git 失败或异常对象抛出 ProfileSourceError。"""
        proc = self._git(
            [
                "ls-tree",
                "-z",
                self.commit_sha,
                "--",
                rel_path,
            ],
            literal_pathspecs=True,
        )
        if proc.returncode != 0:
            stderr = proc.stderr.decode("utf-8", errors="replace").strip()
            raise ProfileSourceError(
                f"cannot inspect git tree entry: {rel_path} ({stderr})"
            )
        raw = proc.stdout
        if not raw:
            return None
        if raw.count(b"\0") > 1 or not raw.endswith(b"\0"):
            raise ProfileSourceError(f"unexpected ls-tree output for {rel_path}")
        entry = raw[:-1]
        if not entry:
            return None
        mode_str, obj_kind, obj_id = self._parse_ls_tree_entry(entry, rel_path)
        return mode_str, obj_kind, obj_id

    def _assert_parent_directories(self, rel_path: str) -> None:
        parts = Path(rel_path).parts
        if len(parts) <= 1:
            return
        for i in range(len(parts) - 1):
            parent = "/".join(parts[: i + 1])
            found = self._ls_tree_entry(parent)
            if found is None:
                return
            mode_str, obj_kind, _oid = found
            if obj_kind == "commit":
                raise ProfileSourceError(f"referenced path is a submodule: {parent}")
            if mode_str == "120000" or obj_kind == "link":
                raise ProfileSourceError(f"symbolic links are not allowed: {parent}")
            if obj_kind != "tree":
                raise ProfileSourceError(f"parent path is not a directory: {parent}")

    def _resolve_regular_blob(self, rel_path: str) -> str | None:
        """返回 blob oid；缺失返回 None；非法对象抛出 ProfileSourceError。"""
        self._assert_parent_directories(rel_path)
        found = self._ls_tree_entry(rel_path)
        if found is None:
            return None
        mode_str, obj_kind, obj_id = found
        if obj_kind == "commit":
            raise ProfileSourceError(f"referenced path is a submodule, not a file: {rel_path}")
        if mode_str == "120000" or obj_kind == "link":
            raise ProfileSourceError(f"symbolic links are not allowed: {rel_path}")
        if obj_kind == "tree":
            raise ProfileSourceError(f"referenced path is a directory, not a file: {rel_path}")
        if obj_kind != "blob":
            raise ProfileSourceError(f"referenced path is not a regular file blob: {rel_path}")
        if mode_str not in GIT_REGULAR_FILE_MODES:
            raise ProfileSourceError(
                f"only regular file modes 100644/100755 are allowed: {rel_path}"
            )
        return obj_id

    def profile_present(self) -> bool:
        oid = self._resolve_regular_blob(PROFILE_REL_PATH)
        return oid is not None

    def _read_blob_bytes(self, oid: str, rel_path: str) -> bytes:
        proc = subprocess.Popen(
            ["git", "-C", str(self.repo_root), "cat-file", "blob", oid],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=self._git_env(),
        )
        try:
            if proc.stdout is None:
                raise ProfileSourceError(f"failed to read blob at commit: {rel_path}")
            data = proc.stdout.read(MAX_FILE_BYTES + 1)
        finally:
            if proc.stdout is not None:
                proc.stdout.close()
            stderr = proc.stderr.read() if proc.stderr is not None else b""
            rc = proc.wait()
        if rc != 0:
            err = stderr.decode("utf-8", errors="replace").strip()
            raise ProfileSourceError(f"failed to read blob at commit: {rel_path} ({err})")
        if len(data) > MAX_FILE_BYTES:
            raise ProfileSourceError(
                f"file exceeds size limit ({MAX_FILE_BYTES} bytes): {rel_path}"
            )
        return data

    def read_regular_file(self, rel_path: str) -> bytes:
        oid = self._resolve_regular_blob(rel_path)
        if oid is None:
            raise ProfileSourceError(f"referenced path not found at commit: {rel_path}")
        return self._read_blob_bytes(oid, rel_path)

    def reference_status(self, rel_path: str) -> str | None:
        try:
            oid = self._resolve_regular_blob(rel_path)
        except ProfileSourceError as exc:
            return str(exc)
        if oid is None:
            return f"referenced path not found at commit: {rel_path}"
        return None


class SnapshotSource(ContentSource):
    mode = "snapshot"

    def __init__(self, snapshot_root: Path) -> None:
        resolved = snapshot_root.resolve()
        if not resolved.is_dir():
            raise FileNotFoundError(f"snapshot root is not a directory: {snapshot_root}")
        self.snapshot_root = resolved

    def _walk_components(self, rel_path: str) -> Path | None:
        """逐段 lstat（不跟随符号链接）；缺失返回 None，非法对象抛出 ProfileSourceError。"""
        parts = Path(rel_path).parts
        if not parts or ".." in parts:
            raise ProfileSourceError(f"path escapes snapshot root: {rel_path}")
        current = self.snapshot_root
        for i, part in enumerate(parts):
            is_last = i == len(parts) - 1
            candidate = current / part
            try:
                st = candidate.lstat()
            except FileNotFoundError:
                return None
            except OSError as exc:
                raise ProfileSourceError(f"failed to inspect path: {rel_path} ({exc})") from exc

            if candidate.is_symlink():
                if not candidate.exists():
                    raise ProfileSourceError(f"dangling symbolic link: {rel_path}")
                raise ProfileSourceError(f"symbolic links are not allowed: {rel_path}")

            if not is_last:
                if not stat.S_ISDIR(st.st_mode):
                    raise ProfileSourceError(f"parent path is not a directory: {candidate}")
                current = candidate
                continue

            if stat.S_ISDIR(st.st_mode):
                raise ProfileSourceError(f"referenced path is a directory, not a file: {rel_path}")
            if not stat.S_ISREG(st.st_mode):
                raise ProfileSourceError(f"only regular files are allowed: {rel_path}")
            try:
                candidate.resolve().relative_to(self.snapshot_root)
            except ValueError as exc:
                raise ProfileSourceError(f"path escapes snapshot root: {rel_path}") from exc
            return candidate
        return None

    def profile_present(self) -> bool:
        return self._walk_components(PROFILE_REL_PATH) is not None

    def _read_file_bounded(self, full: Path, rel_path: str) -> bytes:
        try:
            with full.open("rb") as handle:
                data = handle.read(MAX_FILE_BYTES + 1)
        except OSError as exc:
            raise ProfileSourceError(f"failed to read file: {rel_path} ({exc})") from exc
        if len(data) > MAX_FILE_BYTES:
            raise ProfileSourceError(f"file exceeds size limit ({MAX_FILE_BYTES} bytes): {rel_path}")
        return data

    def read_regular_file(self, rel_path: str) -> bytes:
        full = self._walk_components(rel_path)
        if full is None:
            raise ProfileSourceError(f"referenced file does not exist: {rel_path}")
        return self._read_file_bounded(full, rel_path)

    def reference_status(self, rel_path: str) -> str | None:
        try:
            full = self._walk_components(rel_path)
        except ProfileSourceError as exc:
            return str(exc)
        if full is None:
            return f"referenced file does not exist: {rel_path}"
        return None


def git_repo_root_from(target: Path) -> Path | None:
    """解析 Git 仓库根：工作树用 --show-toplevel；bare 仓用 --is-bare-repository + --absolute-git-dir。"""
    probe_dir = target.resolve() if target.is_dir() else target.resolve().parent
    git_top = subprocess.run(
        ["git", "-C", str(probe_dir), "rev-parse", "--show-toplevel"],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "GIT_NO_REPLACE_OBJECTS": "1"},
    )
    if git_top.returncode == 0 and git_top.stdout.strip():
        return Path(git_top.stdout.strip()).resolve()

    is_bare = subprocess.run(
        ["git", "-C", str(probe_dir), "rev-parse", "--is-bare-repository"],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "GIT_NO_REPLACE_OBJECTS": "1"},
    )
    if is_bare.returncode != 0 or is_bare.stdout.strip() != "true":
        return None

    git_dir = subprocess.run(
        ["git", "-C", str(probe_dir), "rev-parse", "--absolute-git-dir"],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "GIT_NO_REPLACE_OBJECTS": "1"},
    )
    if git_dir.returncode != 0 or not git_dir.stdout.strip():
        return None
    return Path(git_dir.stdout.strip()).resolve()


def git_verify_ref(repo_root: Path, ref: str) -> str:
    proc = subprocess.run(
        [
            "git",
            "-C",
            str(repo_root),
            "rev-parse",
            "--verify",
            "--end-of-options",
            f"{ref}^{{commit}}",
        ],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "GIT_NO_REPLACE_OBJECTS": "1"},
    )
    if proc.returncode != 0:
        stderr = proc.stderr.strip() or proc.stdout.strip()
        raise ValueError(f"invalid git ref {ref!r}: {stderr}")
    return proc.stdout.strip()


def resolve_content_source(
    repo_arg: Path,
    snapshot: str | None,
    ref: str | None,
) -> tuple[ContentSource, Path]:
    if not repo_arg.exists():
        raise FileNotFoundError(f"target repository path does not exist: {repo_arg}")

    if snapshot is not None and ref is not None:
        raise ValueError("--ref and --snapshot are mutually exclusive")

    if snapshot is not None:
        snap_root = Path(snapshot)
        if not snap_root.is_dir():
            raise FileNotFoundError(f"snapshot path is not a directory: {snapshot}")
        return SnapshotSource(snap_root), snap_root.resolve()

    git_root = git_repo_root_from(repo_arg)
    if git_root is not None:
        commit_ref = ref if ref is not None else "HEAD"
        commit_sha = git_verify_ref(git_root, commit_ref)
        return GitCommitSource(git_root, commit_sha), git_root

    if ref is not None:
        raise ValueError("--ref requires a Git repository (or use --snapshot for non-Git roots)")

    probe = repo_arg.resolve()
    snap_root = probe if probe.is_dir() else probe.parent
    return SnapshotSource(snap_root), snap_root


def load_kit_active_skills(kit_root: Path) -> set[str]:
    manifest = kit_root / "skills" / "manifest.tsv"
    if not manifest.is_file():
        return set()
    skills: set[str] = set()
    for raw in manifest.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        skill_id = line.split("\t", 1)[0].strip()
        if skill_id:
            skills.add(skill_id)
    return skills


def check_item_identity(item: dict[str, Any]) -> tuple[Any, ...]:
    cmd = item.get("command")
    cmd_key = None if cmd is None else str(cmd)
    return (
        item.get("id"),
        item.get("title"),
        item.get("severity"),
        cmd_key,
        item.get("readonly"),
    )


def validate_legacy_check_item(item: Any, prefix: str, errors: list[str]) -> None:
    if not isinstance(item, dict):
        errors.append(f"{prefix}: must be a mapping")
        return
    cid = item.get("id")
    if not isinstance(cid, str) or not ID_PATTERN.match(cid):
        errors.append(f"{prefix}.id: must match ^[a-z0-9][a-z0-9-]*$")
    if not isinstance(item.get("title"), str) or not item["title"].strip():
        errors.append(f"{prefix}.title: must be a non-empty string")
    sev = item.get("severity")
    if sev not in VALID_SEVERITIES:
        errors.append(f"{prefix}.severity: must be one of {', '.join(VALID_SEVERITIES)}")
    command = item.get("command")
    if command is not None:
        if not isinstance(command, str) or not command.strip():
            errors.append(f"{prefix}.command: must be a single-line string when present")
        elif "\n" in command or "\r" in command:
            errors.append(f"{prefix}.command: must be a single line")
    readonly = item.get("readonly")
    if readonly is not None and not isinstance(readonly, bool):
        errors.append(f"{prefix}.readonly: must be a boolean when present")


def validate_profile(
    profile: dict[str, Any], source: ContentSource, kit_root: Path | None = None
) -> list[str]:
    errors: list[str] = []

    schema_version = profile.get("schema_version")
    if isinstance(schema_version, bool) or not isinstance(schema_version, int) or schema_version != 1:
        errors.append("schema_version: must be integer 1")

    service = profile.get("service")
    if not isinstance(service, dict):
        errors.append("service: must be a mapping")
    else:
        name = service.get("name")
        if not isinstance(name, str) or not ID_PATTERN.match(name):
            errors.append("service.name: must match ^[a-z0-9][a-z0-9-]*$")
        if not isinstance(service.get("owner"), str) or not service["owner"].strip():
            errors.append("service.owner: must be a non-empty string")
        if not isinstance(service.get("stack"), str) or not service["stack"].strip():
            errors.append("service.stack: must be a non-empty string")
        domains = service.get("domains")
        if domains is not None and (
            not isinstance(domains, list) or not all(isinstance(d, str) and d.strip() for d in domains)
        ):
            errors.append("service.domains: must be a list of non-empty strings")

    kit_ext = profile.get("kit_extensions")
    if kit_ext is not None:
        if not isinstance(kit_ext, dict):
            errors.append("kit_extensions: must be a mapping")
        else:
            skills = kit_ext.get("recommended_skills", [])
            if not isinstance(skills, list) or not all(isinstance(s, str) and s.strip() for s in skills):
                errors.append("kit_extensions.recommended_skills: must be a list of strings")
            elif kit_root is not None:
                active_skills = load_kit_active_skills(kit_root)
                if not active_skills:
                    errors.append(f"kit_root: skills/manifest.tsv not found under {kit_root}")
                else:
                    for skill_id in skills:
                        if skill_id not in active_skills:
                            errors.append(
                                f"kit_extensions.recommended_skills: unknown or retired skill {skill_id!r}"
                            )

    rules = profile.get("rules")
    has_any_rule = False
    if rules is not None:
        if not isinstance(rules, dict):
            errors.append("rules: must be a mapping")
        else:
            unknown_rule_keys = set(rules.keys()) - {"always", "by_action"}
            for uk in sorted(unknown_rule_keys):
                errors.append(f"rules.{uk}: unsupported key (expected always/by_action)")
            always = rules.get("always", [])
            if always is not None:
                if not isinstance(always, list):
                    errors.append("rules.always: must be a list of relative file paths")
                else:
                    for item in always:
                        has_any_rule = True
                        if validate_rel_path(item, "rules.always", errors):
                            ref_err = source.reference_status(item)
                            if ref_err:
                                errors.append(f"rules.always: {ref_err}")
            by_action = rules.get("by_action", {})
            if by_action is not None:
                if not isinstance(by_action, dict):
                    errors.append("rules.by_action: must be a mapping")
                else:
                    for act, paths in by_action.items():
                        if act not in VALID_ACTIONS:
                            errors.append(f"rules.by_action.{act}: unsupported action")
                            continue
                        if paths is None:
                            continue
                        if not isinstance(paths, list):
                            errors.append(f"rules.by_action.{act}: must be a list of paths")
                            continue
                        for item in paths:
                            has_any_rule = True
                            field = f"rules.by_action.{act}"
                            if validate_rel_path(item, field, errors):
                                ref_err = source.reference_status(item)
                                if ref_err:
                                    errors.append(f"{field}: {ref_err}")
    if not has_any_rule:
        errors.append("rules: at least one rule path must be configured in rules.always or rules.by_action")

    checklists = profile.get("checklists")
    valid_checklist_scopes = set(VALID_GATES) | {"review"}
    if checklists is not None:
        if not isinstance(checklists, dict):
            errors.append("checklists: must be a mapping")
        else:
            for scope, paths in checklists.items():
                if scope not in valid_checklist_scopes:
                    errors.append(f"checklists.{scope}: unsupported scope")
                    continue
                if paths is None:
                    continue
                if not isinstance(paths, list):
                    errors.append(f"checklists.{scope}: must be a list of paths")
                    continue
                for item in paths:
                    field = f"checklists.{scope}"
                    if validate_rel_path(item, field, errors):
                        ref_err = source.reference_status(item)
                        if ref_err:
                            errors.append(f"{field}: {ref_err}")

    checks = profile.get("checks")
    valid_check_scopes = set(VALID_ACTIONS) | set(VALID_GATES)
    check_identities: dict[str, tuple[Any, ...]] = {}
    if checks is not None:
        if not isinstance(checks, dict):
            errors.append("checks: must be a mapping")
        else:
            for scope, items in checks.items():
                if scope not in valid_check_scopes:
                    errors.append(f"checks.{scope}: unsupported scope")
                    continue
                if items is None:
                    continue
                if not isinstance(items, list):
                    errors.append(f"checks.{scope}: must be a list of check objects")
                    continue
                for idx, item in enumerate(items):
                    prefix = f"checks.{scope}[{idx}]"
                    validate_legacy_check_item(item, prefix, errors)
                    if isinstance(item, dict):
                        cid = item.get("id")
                        if isinstance(cid, str) and ID_PATTERN.match(cid):
                            identity = check_item_identity(item)
                            prior = check_identities.get(cid)
                            if prior is not None and prior != identity:
                                errors.append(
                                    f"checks: conflicting definitions for check id {cid!r} "
                                    f"(scopes {scope} and an earlier scope)"
                                )
                            else:
                                check_identities[cid] = identity

    return errors


def dedup_preserve_order(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        if item not in seen:
            seen.add(item)
            out.append(item)
    return out


def checks_for_output(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen_ids: set[str] = set()
    out: list[dict[str, Any]] = []
    for item in items:
        cid = item["id"]
        if cid in seen_ids:
            continue
        seen_ids.add(cid)
        out.append(
            {
                "id": cid,
                "title": item["title"],
                "severity": item["severity"],
                "status": "not_run",
            }
        )
    return out


def resolve_for_action(profile: dict[str, Any], action: str) -> dict[str, Any]:
    base_actions: list[str] = []
    checklist_scopes: list[str] = []
    check_scopes: list[str] = []

    if action.startswith("gate:"):
        gate_id = action.split(":", 1)[1]
        if gate_id not in VALID_GATES:
            raise ValueError(f"unsupported gate action: {action}")
        base_actions = list(GATE_TO_BASE_ACTIONS.get(gate_id, []))
        checklist_scopes.append(gate_id)
        for base_act in base_actions:
            checklist_scopes.extend(ACTION_TO_CHECKLIST_SCOPES.get(base_act, []))
            check_scopes.append(base_act)
        check_scopes.append(gate_id)
    else:
        if action not in VALID_ACTIONS:
            raise ValueError(f"unsupported action: {action}")
        base_actions = [action]
        checklist_scopes = list(ACTION_TO_CHECKLIST_SCOPES.get(action, []))
        check_scopes = [action]

    rules_cfg = profile.get("rules") or {}
    merged_rules: list[str] = list(rules_cfg.get("always") or [])
    by_action = rules_cfg.get("by_action") or {}
    for act in base_actions:
        merged_rules.extend(by_action.get(act) or [])

    checklists_cfg = profile.get("checklists") or {}
    merged_checklists: list[str] = []
    for scope in dedup_preserve_order(checklist_scopes):
        merged_checklists.extend(checklists_cfg.get(scope) or [])

    checks_cfg = profile.get("checks") or {}
    merged_checks: list[dict[str, Any]] = []
    for scope in dedup_preserve_order(check_scopes):
        merged_checks.extend(checks_cfg.get(scope) or [])

    kit_ext = profile.get("kit_extensions") or {}
    recommended_skills = dedup_preserve_order(list(kit_ext.get("recommended_skills") or []))

    return {
        "recommended_skills": recommended_skills,
        "rules": dedup_preserve_order(merged_rules),
        "checklists": dedup_preserve_order(merged_checklists),
        "checks": checks_for_output(merged_checks),
    }


def digest_for_paths(
    source: ContentSource,
    rel_paths: list[str],
    preloaded: dict[str, bytes] | None = None,
) -> dict[str, str]:
    digests: dict[str, str] = {}
    cached = preloaded or {}
    for rel in rel_paths:
        if rel in digests:
            continue
        if rel in cached:
            digests[rel] = sha256_hex(cached[rel])
            continue
        data = source.read_regular_file(rel)
        digests[rel] = sha256_hex(data)
    return digests


def format_markdown(payload: dict[str, Any]) -> str:
    if not payload["found"]:
        lines = [
            "### 项目规范探测结果",
            f"- 仓库根目录：{markdown_inline_code(str(payload['repo_root']))}",
            f"- 数据源：{markdown_inline_code(str(payload['source_mode']))}",
            f"- 状态：未检测到 `{PROFILE_REL_PATH}`（沿用 AI Delivery Kit 默认规范）",
        ]
        if payload.get("repo_commit"):
            lines.insert(
                2,
                f"- Git 提交：{markdown_inline_code(str(payload['repo_commit']))}",
            )
        return "\n".join(lines) + "\n"

    svc = payload["service"]
    lines = [
        f"### 项目规范扩展上下文（{escape_markdown_plain(str(svc['name']))}）",
        f"- 数据源：{markdown_inline_code(str(payload['source_mode']))}",
        f"- 目标仓库：{markdown_inline_code(str(payload['repo_root']))}",
    ]
    if payload.get("repo_commit"):
        lines.append(
            f"- Git 提交：{markdown_inline_code(str(payload['repo_commit']))}"
            "（请按此提交内的 blob 核对内容，勿读取工作区未提交文件）"
        )
    lines.extend(
        [
            (
                f"- 清单文件：`{PROFILE_REL_PATH}`"
                f"（Owner: {markdown_inline_code(str(svc['owner']))}，"
                f"Stack: {markdown_inline_code(str(svc['stack']))}）"
            ),
            f"- 当前动作：{markdown_inline_code(str(payload['action']))}",
            (
                "- profile SHA-256："
                f"{markdown_inline_code(payload['file_sha256'].get(PROFILE_REL_PATH, ''))}"
            ),
        ]
    )
    if payload["recommended_skills"]:
        lines.append(
            "- 建议叠加 Kit 技能："
            + ", ".join(markdown_inline_code(str(s)) for s in payload["recommended_skills"])
        )
    lines.append("- 必读规范文件：")
    for path in payload["rules"]:
        digest = payload["file_sha256"].get(path, "")
        suffix = (
            f"（SHA-256: {markdown_inline_code(digest)}）" if digest else ""
        )
        lines.append(f"  - {markdown_inline_code(str(path))}{suffix}")
    if payload["checklists"]:
        lines.append("- 追加专项检查表：")
        for path in payload["checklists"]:
            digest = payload["file_sha256"].get(path, "")
            suffix = (
                f"（SHA-256: {markdown_inline_code(digest)}）" if digest else ""
            )
            lines.append(f"  - {markdown_inline_code(str(path))}{suffix}")
    if payload["checks"]:
        lines.append("- 声明的 advisory 检查（未执行，status=not_run）：")
        for chk in payload["checks"]:
            label = markdown_inline_code(f"[{chk['severity']}] {chk['id']}")
            title = escape_markdown_plain(str(chk["title"]))
            status = markdown_inline_code(str(chk["status"]))
            lines.append(f"  - {label}（{title}）— {status}")
    return "\n".join(lines) + "\n"


def not_found_payload(
    source: ContentSource,
    repo_root: Path,
    action: str,
    repo_commit: str,
) -> dict[str, Any]:
    return {
        "schema_version": 1,
        "found": False,
        "source_mode": source.mode,
        "repo_root": str(repo_root),
        "repo_commit": repo_commit,
        "profile_path": PROFILE_REL_PATH,
        "action": action or "",
        "service": {},
        "recommended_skills": [],
        "rules": [],
        "checklists": [],
        "checks": [],
        "file_sha256": {},
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Resolve or validate repo-level docs/standards/profile.yaml for AI Delivery Kit."
    )
    parser.add_argument("--repo", default=".", help="Target repository path (or any nested subdirectory).")
    parser.add_argument(
        "--ref",
        default=None,
        help="Git ref to resolve to an immutable commit (default: HEAD when the target is in a Git repo).",
    )
    parser.add_argument(
        "--snapshot",
        default=None,
        help="Explicit snapshot directory root; ignores Git worktree even when nested under a .git parent.",
    )
    parser.add_argument(
        "--action",
        help="Standard action: design, implement, review, bugfix, release, or gate:<GATE_ID>.",
    )
    parser.add_argument("--format", choices=("json", "markdown"), default="json")
    parser.add_argument("--validate", action="store_true", help="Validate docs/standards/profile.yaml.")
    parser.add_argument("--kit-root", help="Optional AI Delivery Kit root for validating recommended_skills.")
    args = parser.parse_args(argv)

    try:
        source, repo_root = resolve_content_source(
            Path(args.repo), snapshot=args.snapshot, ref=args.ref
        )
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    repo_commit = source.commit_sha if isinstance(source, GitCommitSource) else ""

    if not args.validate:
        if not args.action:
            print("--action is required unless --validate is specified", file=sys.stderr)
            return 2
        try:
            validate_action_name(args.action)
        except ValueError as exc:
            print(str(exc), file=sys.stderr)
            return 2

    try:
        profile_present = source.profile_present()
    except ProfileSourceError as exc:
        print(f"profile source error: {exc}", file=sys.stderr)
        return 1

    if not profile_present:
        if args.validate:
            print(
                f"validation failed: {PROFILE_REL_PATH} not found under {repo_root} "
                f"({source.mode})",
                file=sys.stderr,
            )
            return 1
        payload = not_found_payload(source, repo_root, args.action or "", repo_commit)
        print(format_markdown(payload) if args.format == "markdown" else json.dumps(payload, ensure_ascii=False, indent=2))
        return 0

    try:
        profile_bytes = source.read_regular_file(PROFILE_REL_PATH)
        profile_text = profile_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        print(f"profile decode error ({PROFILE_REL_PATH}): {exc}", file=sys.stderr)
        return 1
    except ProfileSourceError as exc:
        print(f"profile source error: {exc}", file=sys.stderr)
        return 1

    try:
        profile = parse_strict_yaml(profile_text)
    except ProfileParseError as exc:
        print(f"profile parse error ({PROFILE_REL_PATH}): {exc}", file=sys.stderr)
        return 1

    if args.kit_root:
        kit_root: Path | None = Path(args.kit_root).resolve()
    else:
        default_kit = Path(__file__).resolve().parent.parent
        kit_root = default_kit if (default_kit / "skills" / "manifest.tsv").is_file() else None

    errors = validate_profile(profile, source, kit_root=kit_root)
    if errors:
        print(f"profile validation failed ({PROFILE_REL_PATH}):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    if args.validate:
        print(f"Repo standards profile is valid: {repo_root / PROFILE_REL_PATH} ({source.mode})")
        return 0

    try:
        resolved = resolve_for_action(profile, args.action)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    paths_to_digest = [PROFILE_REL_PATH, *resolved["rules"], *resolved["checklists"]]
    try:
        file_sha256 = digest_for_paths(
            source, paths_to_digest, preloaded={PROFILE_REL_PATH: profile_bytes}
        )
    except ProfileSourceError as exc:
        print(f"profile source error: {exc}", file=sys.stderr)
        return 1

    payload = {
        "schema_version": profile["schema_version"],
        "found": True,
        "source_mode": source.mode,
        "repo_root": str(repo_root),
        "repo_commit": repo_commit,
        "profile_path": PROFILE_REL_PATH,
        "action": args.action,
        "service": profile["service"],
        "file_sha256": file_sha256,
        **resolved,
    }
    if args.format == "markdown":
        print(format_markdown(payload), end="")
    else:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
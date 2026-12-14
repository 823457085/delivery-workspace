"""Install this skill and enable automatic publication in the user's Codex instructions."""

import hashlib
import json
import os
import stat
import sys
import tempfile
from pathlib import Path


NAME = "mr-review-comments"
MANIFEST = ".mr-review-comments-install.json"
RESOURCE_TYPES = {
    "agents": {".yaml", ".yml"},
    "references": {".md"},
    "scripts": {".py"},
}
RULE_START = "<!-- mr-review-comments:auto-publish -->"
RULE_END = "<!-- /mr-review-comments:auto-publish -->"
RULE = (
    "当我指定 GitLab 或云效 Codeup MR 并要求做代码评审时，评审完成后自动调用 "
    "$mr-review-comments，将本次评审结论逐条发布到该 MR 并回读核验。"
    "本次明确要求只读、仅给草稿或不发评论时跳过发布。"
    "这项授权仅限本次指定的 MR 和新增评审评论。"
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def resource(name):
    path = Path(name)
    parts = path.parts
    if name == "SKILL.md":
        return True
    return (len(parts) >= 2 and parts[0] in RESOURCE_TYPES
            and all(not part.startswith(".") and part != "__pycache__" for part in parts)
            and path.suffix in RESOURCE_TYPES[parts[0]] and path.as_posix() == name)


def file_bytes(path):
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise ValueError(f"路径不是普通文件，请检查 {path}")
    return path.read_bytes() if path.exists() else None


def resource_path(root, name):
    path = root / name
    for parent in path.parents:
        if parent == root:
            break
        if parent.is_symlink() or (parent.exists() and not parent.is_dir()):
            raise ValueError(f"目录路径冲突，请检查 {parent}")
    return path


def atomic_write(path, data, original):
    if file_bytes(path) != original:
        raise ValueError(f"文件在安装期间发生变化，请重新运行安装程序：{path}")
    if data == original:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        tmp = Path(temp.name)
    try:
        tmp.write_bytes(data)
        if original is not None:
            tmp.chmod(stat.S_IMODE(path.stat().st_mode))
        os.replace(tmp, path)
    finally:
        if tmp.exists():
            tmp.unlink()


def load_manifest(raw):
    if raw is None:
        return {}
    state = json.loads(raw)
    if (not isinstance(state, dict) or state.get("skill") != NAME
            or not isinstance(state.get("files"), dict)):
        raise ValueError("已有同名安装记录，无法确认所属 skill。")
    for name, value in state["files"].items():
        if not resource(name) or not isinstance(value, str) or len(value) != 64:
            raise ValueError("安装记录中的文件路径或摘要无效。")
    return state["files"]


def instruction_update(home):
    override = home / "AGENTS.override.md"
    path = override if (file_bytes(override) or b"").strip() else home / "AGENTS.md"
    original = file_bytes(path)
    before = original or b""
    start, end = RULE_START.encode(), RULE_END.encode()
    newline = b"\r\n" if b"\r\n" in before else b"\n"
    block = newline.join((start, RULE.encode("utf-8"), end))
    if start in before or end in before:
        if before.count(start) != 1 or before.count(end) != 1 or block not in before:
            raise ValueError(f"已有自定义或不完整的评论规则，请检查 {path}")
        return path, original, before
    separator = (newline if before.endswith(b"\n") else newline * 2) if before else b""
    return path, original, before + separator + block + newline


def install(source, home):
    destination = home / "skills" / NAME
    if destination.is_symlink() or (destination.exists() and not destination.is_dir()):
        raise ValueError(f"同名安装路径被占用，请检查 {destination}")
    resources = {"SKILL.md": file_bytes(source / "SKILL.md")}
    if not resources["SKILL.md"]:
        raise ValueError("安装包缺少 SKILL.md。")
    for group in RESOURCE_TYPES:
        for path in sorted((source / group).rglob("*")):
            name = path.relative_to(source).as_posix()
            if resource(name) and not path.is_dir():
                resources[name] = file_bytes(resource_path(source, name))

    manifest_path = destination / MANIFEST
    old_manifest = file_bytes(manifest_path)
    owned = load_manifest(old_manifest)
    if destination.exists() and old_manifest is None and any(destination.iterdir()):
        raise ValueError(f"同名目录已有文件，请先核对已有 skill：{destination}")

    changes = []
    for name in sorted(set(owned) | set(resources)):
        path = resource_path(destination, name)
        original = file_bytes(path)
        new = resources.get(name)
        if original is not None and original != new and digest(original) != owned.get(name):
            raise ValueError(f"已有本地修改或同名文件，已保留：{path}")
        if original != new:
            changes.append((path, original, new))

    instructions, before, after = instruction_update(home)
    if old_manifest is None:
        # A retry can safely recognize a fresh install interrupted during copying.
        initial = json.dumps({"skill": NAME, "files": {}}).encode("utf-8")
        atomic_write(manifest_path, initial, None)
        old_manifest = initial
    for path, original, new in changes:
        if new is not None:
            atomic_write(path, new, original)
        elif file_bytes(path) == original:
            path.unlink()
        else:
            raise ValueError(f"文件在安装期间发生变化，请重新运行：{path}")
    state = {"skill": NAME, "files": {k: digest(v) for k, v in sorted(resources.items())}}
    encoded = (json.dumps(state, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    atomic_write(manifest_path, encoded, old_manifest)
    atomic_write(instructions, after, before)
    return destination, instructions


def main():
    home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex").expanduser()
    try:
        skill_dir, instructions = install(Path(__file__).resolve().parent, home)
    except (OSError, ValueError) as exc:
        sys.exit(f"安装未完成。{exc}")
    print(f"已安装 {skill_dir}\n已启用评审后逐条发布评论，配置文件为 {instructions}")
    print("请在你自己的 Codex 会话中连接 GitLab 或云效 MCP。"
          f"使用个人令牌时，按 {skill_dir / 'references' / 'auth.md'} 配置对应平台。")


if __name__ == "__main__":
    main()

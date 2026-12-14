#!/usr/bin/env python3
"""Publish completed review findings to one pinned MR, or render them for MCP."""
import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.parse import urlsplit

from codeup import Codeup
from gitlab import GitLab
from outcome import WriteRejected


def adapter(url):
    if not isinstance(url, str) or not url or any(ord(c) < 32 for c in url):
        raise ValueError("请提供目标 MR 的 HTTPS 链接。")
    if urlsplit(url).hostname == "codeup.aliyun.com":
        return Codeup(url)
    return GitLab(url)


def validate_path(value):
    if (not isinstance(value, str) or not value or "\\" in value
            or any(ord(c) < 32 for c in value)
            or any(part in ("", ".", "..") for part in value.split("/"))):
        raise ValueError("行评需要仓库相对路径。")


def prepare(plan, client):
    if not isinstance(plan, dict):
        raise ValueError("评审输入应为 JSON 对象。")
    fields = ("head", "base", "start") if isinstance(client, GitLab) else ("head", "base")
    refs = {}
    for field in fields:
        sha = plan.get(field)
        if not isinstance(sha, str) or not re.fullmatch(r"(?:[a-f0-9]{40}|[a-f0-9]{64})", sha):
            raise ValueError(f"{field} 必须是本次已评审版本的完整 SHA。")
        refs[field] = sha
    findings = plan.get("findings")
    if not isinstance(findings, list) or not findings:
        raise ValueError("请提供已确认的问题，或在审查完成且无发现时提供一条整体结论。")
    items = []
    keys = set()
    for finding in findings:
        if not isinstance(finding, dict):
            raise ValueError("每条评审结论应为 JSON 对象。")
        key, body = finding.get("key"), finding.get("body")
        if (not isinstance(key, str) or not re.fullmatch(r"[a-z0-9][a-z0-9._/-]{0,159}", key)
                or key in keys):
            raise ValueError("每项结论需要一个唯一且稳定的英文 key。")
        keys.add(key)
        if not isinstance(body, str) or not body.strip() or "mr-review-comments:" in body:
            raise ValueError(f"{key} 缺少有效的评审正文。")
        if isinstance(client, GitLab) and any(s.lstrip().startswith("/") for s in body.splitlines()):
            raise ValueError(f"{key} 含 GitLab 可能执行的行首斜杠指令，请将引用改为行内代码。")
        if {"path", "line", "old_path"}.intersection(finding):
            validate_path(finding.get("path"))
            if type(finding.get("line")) is not int or finding["line"] < 1:
                raise ValueError(f"{key} 需要对应新增行的正整数行号。")
            if "old_path" in finding:
                validate_path(finding["old_path"])
        identity = json.dumps([client.identity, refs, key], sort_keys=True, ensure_ascii=True)
        digest = hashlib.sha256(identity.encode()).hexdigest()[:32]
        marker = f"<!-- mr-review-comments:v1:{digest} -->"
        items.append((finding, marker, body.strip() + "\n\n" + marker))
    return refs, items


def check_version(client, expected):
    latest = client.snapshot()
    if any(latest.get(k) != v for k, v in expected.items()):
        raise RuntimeError("MR 版本与本次评审不一致。请先复核新 diff，再处理待发项。")
    return latest


@contextmanager
def single_writer(identity):
    # One writer per MR on this machine. Distinct MRs remain independent.
    uid = str(os.getuid()) if hasattr(os, "getuid") else "user"
    folder = Path(tempfile.gettempdir()) / ("mr-review-comments-" + uid)
    folder.mkdir(mode=0o700, exist_ok=True)
    if os.name == "posix":
        info = folder.lstat()
        if folder.is_symlink() or info.st_uid != os.getuid() or info.st_mode & 0o077:
            raise RuntimeError("无法取得当前用户专用的临时锁目录。")
    path = folder / hashlib.sha256(identity.encode()).hexdigest()
    with path.open("a+b") as stream:
        try:
            if os.name == "nt":
                import msvcrt
                if stream.tell() == 0:
                    stream.write(b"0")
                    stream.flush()
                stream.seek(0)
                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise RuntimeError("本机已有任务正在发布到同一 MR，待其完成后可重新核对。") from None
        yield folder


def publish(client, refs, items, emit, confirmed_absent=None):
    with single_writer(client.identity) as folder:
        for finding, marker, body in items:
            key = finding["key"]
            # Keep no comment content or credentials in the recovery record.
            pending = folder / (hashlib.sha256(marker.encode()).hexdigest() + ".pending")
            revision = check_version(client, refs)
            existing = client.existing(revision)
            plain_body = finding["body"].strip()
            if any(marker in old or old == plain_body for old in existing):
                expected_body = body if any(marker in old for old in existing) else plain_body
                previous = client.find_receipt(revision, expected_body, finding)
                if not previous:
                    raise RuntimeError(f"{key} 已有相同标记或正文，现有讨论与原计划不完全一致，请复核。")
                pending.unlink(missing_ok=True)
                emit({"key": key, "status": "already-present", "id": previous})
                continue
            if pending.exists() and confirmed_absent != key:
                raise RuntimeError(f"{key} 上次写入结果仍待核对，当前列表暂无回执。请从平台独立核对后续跑。")
            # Re-read after listing discussions, immediately before the write.
            if client.snapshot() != revision:
                raise RuntimeError("读取讨论期间 MR 版本发生变化，请复核剩余结论。")
            receipt = None
            pending.touch(mode=0o600)
            try:
                receipt = client.create(revision, finding, body)
                verified = client.verify(revision, receipt, body, finding)
            except WriteRejected:
                if receipt is None:
                    pending.unlink(missing_ok=True)
                raise
            except (RuntimeError, ValueError, OSError) as exc:
                # A failed response can hide a successful write. Read only.
                recovered = client.find_receipt(revision, body, finding)
                if not recovered or (receipt is not None and recovered != receipt):
                    raise RuntimeError(f"{key} 发布或回读未获确认，已停止此 MR 的后续写入。{exc}") from None
                receipt, verified = recovered, True
            if not verified:
                raise RuntimeError(f"{key} 的回执 {receipt} 与预期不符，请先核对该讨论。")
            pending.unlink(missing_ok=True)
            emit({"key": key, "status": "published", "id": receipt})
        check_version(client, refs)


def output(value):
    print(json.dumps(value, ensure_ascii=False), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("check", help="只读验证认证、MR 版本和讨论列表").add_argument("mr")
    sub.add_parser("inspect", help="只读获取讨论及其位置、处理状态").add_argument("mr")
    for cmd, help_text in (("render", "离线生成供 MCP 使用的独立评论"), ("publish", "逐条写入并回读")):
        command = sub.add_parser(cmd, help=help_text)
        command.add_argument("plan", type=Path)
        if cmd == "publish":
            command.add_argument("--confirmed-absent", metavar="KEY",
                                 help="已从平台独立核实上一次未写入后，允许重试这一项")
    args = parser.parse_args()
    if args.command in ("check", "inspect"):
        client = adapter(args.mr)
        revision = client.snapshot()
        details = ({"discussions": client.discussions()} if args.command == "inspect"
                   else {"comments_read": len(client.existing(revision))})
        if revision != client.snapshot():
            raise RuntimeError("读取讨论时 MR 版本已更新，请重新核对。")
        output({"mr": client.identity, **{k: revision[k] for k in ("head", "base", "start") if k in revision},
                **details})
        return
    plan = json.loads(args.plan.read_text(encoding="utf-8"))
    client = adapter(plan.get("mr") if isinstance(plan, dict) else None)
    refs, items = prepare(plan, client)
    if args.command == "render":
        output({"mr": client.identity, **refs,
                "findings": [dict(finding, marker=marker, body=body) for finding, marker, body in items]})
    else:
        publish(client, refs, items, output, args.confirmed_absent)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, RuntimeError) as error:
        sys.exit(str(error))

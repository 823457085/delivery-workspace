"""GitLab MR discussions via the installer's explicitly configured, host-bound PAT."""

import json
import os
import re
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import quote, unquote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from outcome import WriteRejected


PAT_SCOPE = "细粒度 PAT 选目标项目的 Merge Request → Read 和 Create；经典 PAT 选 api"


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _credential(host):
    token = os.getenv("MR_REVIEW_GITLAB_TOKEN")
    bound_host = os.getenv("MR_REVIEW_GITLAB_HOST")
    if not token or not bound_host:
        raise RuntimeError(
            f"请安装者在自己的 Codex 环境中设置 MR_REVIEW_GITLAB_HOST={host}，"
            f"并通过 MR_REVIEW_GITLAB_TOKEN 提供本人为该主机创建的 PAT。{PAT_SCOPE}。"
        )
    if bound_host.lower() != host:
        raise RuntimeError("MR_REVIEW_GITLAB_HOST 与目标 MR 的主机不匹配，请核对该主机对应的本人 PAT。")
    if not re.fullmatch(r"[!-~]+", token):
        raise RuntimeError("GitLab 凭据格式无效，请重新配置。")
    return token


class GitLab:
    def __init__(self, url):
        parsed = urlsplit(url)
        host = parsed.netloc.lower()
        if (parsed.scheme != "https" or not re.fullmatch(r"[a-z0-9][a-z0-9.-]*(?::[0-9]+)?", host)
                or (parsed.port is not None and parsed.port < 1)):
            raise ValueError("GitLab MR 需要含可信主机、无用户信息的 HTTPS 链接。")
        match = re.fullmatch(r"/(.+)/-/merge_requests/([1-9][0-9]*)(?:/(?:diffs|commits|pipelines))?/?",
                             parsed.path)
        if not match:
            raise ValueError("GitLab MR 链接应包含 /-/merge_requests/<编号>。")
        parts = [unquote(part) for part in match[1].split("/")]
        if (len(parts) < 2 or any(not re.fullmatch(r"[\w.\-]+", part)
                                  or part in (".", "..") for part in parts)):
            raise ValueError("GitLab 项目路径无效。")
        project = "/".join(parts)
        self.host = host
        self.iid = int(match[2])
        self.identity = f"https://{host}/{quote(project)}/-/merge_requests/{self.iid}"
        self.endpoint = f"https://{host}/api/v4/projects/{quote(project, safe='')}/merge_requests/{self.iid}"
        self._token = None
        self._opener = build_opener(_NoRedirect())

    def _request(self, suffix="", payload=None):
        if self._token is None:
            self._token = _credential(self.host)
        data = json.dumps(payload).encode() if payload is not None else None
        request = Request(self.endpoint + suffix, data=data, headers={
            "Accept": "application/json", "Content-Type": "application/json",
            "Authorization": "Bearer " + self._token,
        })
        try:
            with self._opener.open(request, timeout=30) as response:
                return json.load(response)
        except HTTPError as exc:
            hint = ""
            if exc.code in (401, 403, 404):
                hint = (f"。请核对 MR_REVIEW_GITLAB_HOST、MR_REVIEW_GITLAB_TOKEN 和本人在目标 MR 的评论权限。"
                        f"{PAT_SCOPE}")
            message = f"GitLab API 返回 HTTP {exc.code}{hint}。"
            if payload is not None and exc.code in (400, 401, 403, 404, 405, 409, 413, 415, 422, 429):
                raise WriteRejected(message) from None
            raise RuntimeError(message) from None
        except (HTTPException, OSError, URLError, ValueError):
            raise RuntimeError("未取得有效的 GitLab API 响应，请回读讨论核对发布结果。") from None

    def snapshot(self):
        mr = self._request()
        if not isinstance(mr, dict) or mr.get("iid") != self.iid:
            raise RuntimeError("无法确认 GitLab MR 编号。")
        refs = mr.get("diff_refs") or {}
        snapshot = {key: refs.get(key + "_sha") for key in ("head", "base", "start")}
        if any(not isinstance(sha, str) or not re.fullmatch(r"(?:[a-f0-9]{40}|[a-f0-9]{64})", sha)
               for sha in snapshot.values()) or mr.get("sha") != snapshot["head"]:
            raise RuntimeError("GitLab 尚未返回与当前 head 一致的完整 diff_refs。")
        return snapshot

    def _discussions(self):
        seen = set()
        page = 1
        # Read until an empty page, even if a proxy strips pagination headers
        # or the server caps per_page. Repeated IDs mean pagination is unstable.
        while True:
            items = self._request(f"/discussions?per_page=100&page={page}")
            if not isinstance(items, list):
                raise RuntimeError("GitLab 讨论列表数据不完整。")
            if not items:
                return
            for item in items:
                discussion_id = item.get("id") if isinstance(item, dict) else None
                if not isinstance(discussion_id, str) or not discussion_id or discussion_id in seen:
                    raise RuntimeError("GitLab 讨论分页缺少唯一标识或内容发生重叠。")
                seen.add(discussion_id)
                notes = item.get("notes")
                if not isinstance(notes, list) or not notes:
                    raise RuntimeError("GitLab 讨论缺少评论列表。")
                for note in notes:
                    if not isinstance(note, dict) or not isinstance(note.get("body"), str):
                        raise RuntimeError("GitLab 评论缺少正文。")
                yield item
            page += 1

    def existing(self, snapshot):
        return [note["body"] for thread in self._discussions()
                for note in thread["notes"] if not note.get("system")]

    def discussions(self):
        result = []
        for thread in self._discussions():
            root = thread["notes"][0]
            for note in thread["notes"]:
                if note.get("system"):
                    continue
                position = note.get("position") or root.get("position") or {}
                path, line = position.get("new_path"), position.get("new_line")
                if line is None and position.get("old_line") is not None:
                    path, line = position.get("old_path"), position["old_line"]
                result.append({
                    "id": note["id"], "body": note["body"], "path": path, "line": line,
                    "head": position.get("head_sha"), "resolved": note.get("resolved", root.get("resolved")),
                })
        return result

    @staticmethod
    def _position(snapshot, finding):
        path, line = finding.get("path"), finding.get("line")
        if path is None and line is None:
            return None
        if not path or not isinstance(path, str) or type(line) is not int or line < 1:
            raise ValueError("GitLab 行评需要变更后的相对路径和正整数行号。")
        return {
            "position_type": "text", "base_sha": snapshot["base"],
            "head_sha": snapshot["head"], "start_sha": snapshot["start"],
            "new_path": path, "old_path": finding.get("old_path", path), "new_line": line,
        }

    def create(self, snapshot, finding, body):
        if any(line.lstrip().startswith("/") for line in body.splitlines()):
            raise WriteRejected("GitLab 会解释行首的斜杠命令，请将引用的命令或绝对路径写成行内代码。")
        payload = {"body": body}
        try:
            position = self._position(snapshot, finding)
            current = self.snapshot()
        except (RuntimeError, ValueError, KeyError) as exc:
            raise WriteRejected(str(exc)) from None
        if position is not None:
            payload["position"] = position
        if current != snapshot:
            raise WriteRejected("GitLab MR 的 diff 已更新，请按新版本复核评审结论。")
        discussion = self._request("/discussions", payload)
        if not isinstance(discussion, dict) or not isinstance(discussion.get("id"), str) or not discussion["id"]:
            raise RuntimeError("GitLab 创建讨论后的响应缺少标识，请回读核对。")
        return discussion["id"]

    def _matches_root(self, discussion, snapshot, body, finding):
        notes = discussion.get("notes")
        if not isinstance(notes, list) or not notes or not isinstance(notes[0], dict):
            return False
        note = notes[0]
        if note.get("body") != body or note.get("system"):
            return False
        expected = self._position(snapshot, finding)
        actual = note.get("position")
        if expected is None:
            return actual is None
        return (isinstance(actual, dict) and actual.get("old_line") is None
                and all(actual.get(key) == value for key, value in expected.items()))

    def verify(self, snapshot, comment_id, body, finding):
        discussion = self._request("/discussions/" + quote(comment_id, safe=""))
        return (isinstance(discussion, dict) and discussion.get("id") == comment_id
                and self._matches_root(discussion, snapshot, body, finding))

    def find_receipt(self, snapshot, body, finding):
        receipt = None
        for discussion in self._discussions():
            root = discussion["notes"][0]
            if root.get("system") or root["body"] != body:
                continue
            if receipt or not self._matches_root(discussion, snapshot, body, finding):
                raise RuntimeError("GitLab 已有同正文讨论，数量或位置与预期不一致，请核对。")
            receipt = discussion["id"]
        return receipt

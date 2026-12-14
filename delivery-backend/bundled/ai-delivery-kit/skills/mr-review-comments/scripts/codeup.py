"""Publish MR findings through Alibaba Cloud DevOps (Codeup central edition)."""
import json
import os
import re
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import quote, unquote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from outcome import WriteRejected

GATEWAY = "https://openapi-rdc.aliyuncs.com"
SCOPE = "代码管理 → 合并请求 → 读写"


def _token():
    token = os.environ.get("MR_REVIEW_CODEUP_TOKEN")
    if not token:
        raise RuntimeError(
            f"请安装者用自己的云效账号创建权限为「{SCOPE}」的 PAT，"
            "并在运行此 skill 的环境中设置 MR_REVIEW_CODEUP_TOKEN。"
        )
    if not re.fullmatch(r"[!-~]+", token):
        raise RuntimeError("MR_REVIEW_CODEUP_TOKEN 格式有误，请安装者重新配置自己的 PAT。")
    return token


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _check_list(value, headers):
    if not isinstance(value, list):
        raise RuntimeError("云效列表响应格式异常，无法确认是否完整。")
    fields = {}
    for header in ("X-Page", "X-Total-Pages", "X-Total", "X-Per-Page", "X-Prev-Page", "X-Next-Page"):
        raw = headers.get(header)
        if raw is None or raw == "":
            fields[header] = None
        elif re.fullmatch(r"[0-9]+", raw):
            fields[header] = int(raw)
        else:
            raise RuntimeError("无法识别云效的分页信息。")
    page, pages, total = fields["X-Page"], fields["X-Total-Pages"], fields["X-Total"]
    per_page, next_page = fields["X-Per-Page"], fields["X-Next-Page"]
    # Central Codeup can clamp next=1 even on the final page.
    clamped = next_page == 1 and page == pages == 1 and total == len(value)
    if (page not in (None, 1) or pages not in (None, 1)
            or total not in (None, len(value)) or fields["X-Prev-Page"] not in (None, 0)
            or (per_page is not None and (per_page <= 0 or len(value) > per_page))
            or (next_page not in (None, 0) and not clamped)):
        raise RuntimeError("云效返回多页或不一致的结果；请用能完整枚举该列表的连接后继续。")


def _latest(patches, kind):
    candidates = []
    for patch in patches:
        if not isinstance(patch, dict):
            raise RuntimeError("云效版本列表格式异常。")
        if patch.get("relatedMergeItemType") != kind:
            continue
        number = str(patch.get("versionNo", ""))
        if not re.fullmatch(r"[0-9]+", number):
            raise RuntimeError("云效版本号缺失或格式异常。")
        candidates.append((int(number), patch))
    if not candidates:
        raise RuntimeError("缺少云效源或目标版本。")
    highest = max(number for number, _ in candidates)
    newest = [patch for number, patch in candidates if number == highest]
    if len(newest) != 1:
        raise RuntimeError("云效最新版本不唯一。")
    patch = newest[0]
    if (not re.fullmatch(r"[0-9a-f]{40}(?:[0-9a-f]{24})?", str(patch.get("commitId", "")))
            or not isinstance(patch.get("patchSetBizId"), str) or not patch["patchSetBizId"].strip()):
        raise RuntimeError("缺少云效版本对应的完整提交或版本 ID。")
    return patch


class Codeup:
    def __init__(self, url):
        parts = urlsplit(url)
        if parts.scheme != "https" or parts.netloc.lower() not in ("codeup.aliyun.com", "codeup.aliyun.com:443"):
            raise ValueError("请输入云效中心版的 HTTPS MR 链接。")
        segments = [unquote(p) for p in parts.path.rstrip("/").split("/")[1:]]
        if (len(segments) < 4 or segments[-2] != "change" or not re.fullmatch(r"[1-9][0-9]*", segments[-1])
                or any(p in ("", ".", "..") or "/" in p or "\\" in p or not p.isprintable() for p in segments)):
            raise ValueError("云效 MR 路径应为 /组织/代码库路径/change/编号。")
        project = "/".join(segments[:-2])
        self.number = int(segments[-1])
        self.identity = "https://codeup.aliyun.com/" + "/".join(quote(p, safe="") for p in segments)
        self.project = project
        self.endpoint = (GATEWAY + "/oapi/v1/codeup/organizations/" + quote(segments[0], safe="")
                         + "/repositories/" + quote(project, safe="") + "/changeRequests/" + segments[-1])
        self.opener = build_opener(_NoRedirect())
        self._credential = None

    def _request(self, suffix="", payload=None):
        if self._credential is None:
            self._credential = _token()
        try:
            data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        except (ValueError, TypeError):
            if suffix == "/comments":
                raise WriteRejected("云效评论格式有误，无法生成发布请求。") from None
            raise
        req = Request(self.endpoint + suffix, data=data, headers={
            "x-yunxiao-token": self._credential, "Accept": "application/json", "Content-Type": "application/json",
        })
        try:
            with self.opener.open(req, timeout=30) as response:
                value = json.load(response)
                if isinstance(value, dict) and value.get("errorCode"):
                    raise RuntimeError("云效 API 返回错误。请核对该 MR 与令牌权限。")
                if suffix in ("/diffs/patches", "/comments/list"):
                    _check_list(value, response.headers)
                return value
        except HTTPError as error:
            hints = {
                401: "请安装者检查自己的 MR_REVIEW_CODEUP_TOKEN 是否有效或已到期",
                403: f"请安装者确认自己的账号可在此 MR 评论，且 MR_REVIEW_CODEUP_TOKEN 具备「{SCOPE}」权限",
                404: "请检查 MR 链接和安装者账号的资源访问权限",
            }
            message = f"云效 HTTP {error.code}，{hints.get(error.code, '请求未得到确认')}。"
            if suffix == "/comments" and error.code in (400, 401, 403, 404, 405, 409, 413, 415, 422, 429):
                raise WriteRejected(message) from None
            raise RuntimeError(message) from None
        except (URLError, ValueError, OSError, HTTPException):
            raise RuntimeError("云效请求未得到有效响应。若已尝试发布，请回读评论再处理。") from None

    def snapshot(self):
        mr = self._request()
        if (not isinstance(mr, dict) or mr.get("localId") != self.number
                or not isinstance(mr.get("projectId"), int) or not mr.get("bizId")
                or (mr.get("targetProjectPathWithNamespace") and mr["targetProjectPathWithNamespace"] != self.project)):
            raise RuntimeError("云效返回的 MR 标识与输入链接不匹配。")
        patches = self._request("/diffs/patches")
        source = _latest(patches, "MERGE_SOURCE")
        target = _latest(patches, "MERGE_TARGET")
        if any(p.get("mrBizId", mr["bizId"]) != mr["bizId"] for p in (source, target)):
            raise RuntimeError("云效版本与当前 MR 不匹配。")
        # base is the MR target patchset commit, which may differ from Git's merge-base.
        return {"head": source["commitId"], "base": target["commitId"],
                "source_patchset": source["patchSetBizId"], "target_patchset": target["patchSetBizId"],
                "mr_id": mr["bizId"], "project_id": mr["projectId"]}

    def _comments(self):
        # No version/type/resolved filters: include older versions and resolved discussions.
        pending = list(reversed(self._request("/comments/list", {"state": "OPENED"})))
        rows = []
        while pending:
            row = pending.pop()
            if not isinstance(row, dict):
                raise RuntimeError("云效返回未展开的评论，无法核实完整列表。")
            children = row.get("child_comments_list") or []
            if not isinstance(children, list):
                raise RuntimeError("云效子评论列表格式异常。")
            pending.extend(reversed(children))
            if row.get("is_deleted") is True or row.get("state") == "DRAFT":
                continue
            if row.get("state") != "OPENED" or not isinstance(row.get("content"), str):
                raise RuntimeError("云效评论缺少可核对的状态或正文。")
            rows.append(row)
        return rows

    def existing(self, snapshot):
        return [row["content"] for row in self._comments()]

    def discussions(self):
        result = []
        for row in self._comments():
            path = row.get("filePath") or row.get("file_path")
            related = row.get("related_patchset") or {}
            result.append({"id": row.get("comment_biz_id"), "body": row["content"],
                           "path": path.lstrip("/") if path else None, "line": row.get("line_number"),
                           "resolved": row.get("resolved"), "head": related.get("commitId")})
        return result

    def create(self, snapshot, finding, body):
        if not isinstance(body, str) or not 1 <= len(body) <= 65535:
            raise WriteRejected("云效每条评论正文长度必须在 1 至 65535 字之间。")
        payload = {"comment_type": "GLOBAL_COMMENT", "content": body, "draft": False,
                   "resolved": False, "patchset_biz_id": snapshot["source_patchset"]}
        if finding.get("path") is not None or finding.get("line") is not None:
            path, line = finding.get("path"), finding.get("line")
            if (not isinstance(path, str) or not path or path.startswith("/") or
                    type(line) is not int or line < 1):
                raise WriteRejected("云效行内评论需要相对文件路径和正整数行号。")
            payload.update(comment_type="INLINE_COMMENT", file_path=path, line_number=line,
                           from_patchset_biz_id=snapshot["target_patchset"], to_patchset_biz_id=snapshot["source_patchset"])
        result = self._request("/comments", payload)
        if not isinstance(result, dict) or not isinstance(result.get("comment_biz_id"), str) or not result["comment_biz_id"]:
            raise RuntimeError("云效未返回评论 ID，请回读 MR 后再处理。")
        return result["comment_biz_id"]

    def verify(self, snapshot, comment_id, body, finding):
        matches = [row for row in self._comments() if row.get("comment_biz_id") == comment_id]
        return len(matches) == 1 and self._matches(matches[0], snapshot, body, finding)

    def find_receipt(self, snapshot, body, finding):
        matches = [row for row in self._comments() if row["content"] == body]
        if len(matches) > 1:
            raise RuntimeError("云效存在多条相同正文的评论，无法确定唯一发布回执。")
        if not matches or not self._matches(matches[0], snapshot, body, finding):
            return None
        receipt = matches[0].get("comment_biz_id")
        if not isinstance(receipt, str) or not receipt:
            raise RuntimeError("匹配到的云效评论缺少可核实的回执 ID。")
        return receipt

    @staticmethod
    def _matches(row, snapshot, body, finding):
        related = row.get("related_patchset") or {}
        if (row["content"] != body or row.get("project_id") != snapshot["project_id"]
                or (row.get("mr_biz_id") or related.get("mrBizId")) != snapshot["mr_id"]
                or related.get("patchSetBizId") != snapshot["source_patchset"]
                or related.get("commitId") != snapshot["head"] or row.get("out_dated") is True):
            return False
        if not finding.get("path"):
            return row.get("comment_type") == "GLOBAL_COMMENT"
        path = row.get("filePath") or row.get("file_path") or ""
        return (row.get("comment_type") == "INLINE_COMMENT" and path.lstrip("/") == finding["path"]
                and row.get("line_number") == finding["line"]
                and row.get("from_patchset_biz_id") == snapshot["target_patchset"]
                and row.get("to_patchset_biz_id") == snapshot["source_patchset"])

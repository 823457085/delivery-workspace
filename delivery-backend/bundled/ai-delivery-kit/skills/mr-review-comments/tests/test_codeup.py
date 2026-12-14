import io
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import codeup
from outcome import WriteRejected


URL = "https://codeup.aliyun.com/org/group/repo/change/22"
MR = {"localId": 22, "bizId": "mr-22", "projectId": 13, "targetProjectPathWithNamespace": "org/group/repo"}
HEAD = "a" * 40
BASE = "b" * 40
PATCHES = [
    {"relatedMergeItemType": "MERGE_SOURCE", "versionNo": 3, "patchSetBizId": "S", "commitId": HEAD},
    {"relatedMergeItemType": "MERGE_TARGET", "versionNo": 1, "patchSetBizId": "T", "commitId": BASE},
    {"relatedMergeItemType": "MERGE_SOURCE", "versionNo": 1, "patchSetBizId": "S1", "commitId": "0" * 40},
]


class Response(io.BytesIO):
    def __init__(self, data, headers=None):
        super().__init__(json.dumps(data).encode())
        self.headers = {} if headers is None else headers


class CodeupTests(unittest.TestCase):
    def setUp(self):
        self.client = codeup.Codeup(URL)
        token = patch("codeup._token", return_value="test-token")
        self.get_token = token.start()
        self.addCleanup(token.stop)
        self.client.opener = Mock()

    def snapshot(self):
        self.client.opener.open.side_effect = [Response(MR), Response(PATCHES)]
        return self.client.snapshot()

    def test_route_is_offline_and_binds_only_official_host(self):
        self.assertEqual(codeup.Codeup(URL + "?activity=ignored#notes").identity, URL)
        for bad in [URL.replace("https", "http"), URL.replace("org/", "%2e%2e/"),
                    URL.replace("codeup.aliyun.com", "codeup.aliyun.com.test"),
                    URL.replace("codeup.", "user@codeup.")]:
            with self.subTest(url=bad), self.assertRaises(ValueError):
                codeup.Codeup(bad)
        self.get_token.assert_not_called()
        self.assertEqual(self.client.endpoint,
                         "https://openapi-rdc.aliyuncs.com/oapi/v1/codeup/organizations/org"
                         "/repositories/org%2Fgroup%2Frepo/changeRequests/22")

    def test_snapshot_pairs_source_and_target_by_role(self):
        snapshot = self.snapshot()
        self.assertEqual((snapshot["head"], snapshot["base"]), (HEAD, BASE))
        self.assertEqual((snapshot["source_patchset"], snapshot["target_patchset"]), ("S", "T"))
        self.client.opener.open.side_effect = [Response(MR), Response(PATCHES + [dict(PATCHES[0], patchSetBizId="U")])]
        with self.assertRaisesRegex(RuntimeError, "不唯一"):
            self.client.snapshot()
        self.get_token.assert_called_once_with()

    def test_create_readback_round_trip_for_inline_and_global(self):
        snapshot = self.snapshot()
        body = "[P2] 行内文字"
        for finding in [{"path": "src/app.vue", "line": 8}, {}]:
            with self.subTest(finding=finding):
                self.client.opener.open.side_effect = [Response({"comment_biz_id": "id"})]
                self.assertEqual(self.client.create(snapshot, finding, body), "id")
                request = self.client.opener.open.call_args.args[0]
                self.assertEqual(request.full_url, self.client.endpoint + "/comments")
                self.assertEqual(request.get_method(), "POST")
                payload = json.loads(request.data)
                self.assertEqual((payload["resolved"], payload["draft"], payload["patchset_biz_id"]), (False, False, "S"))
                row = {"comment_biz_id": "id", "project_id": 13, "state": "OPENED",
                       "related_patchset": {"mrBizId": "mr-22", "patchSetBizId": "S", "commitId": HEAD},
                       "content": body, "comment_type": payload["comment_type"]}
                if finding:
                    self.assertEqual(payload["comment_type"], "INLINE_COMMENT")
                    self.assertEqual((payload["from_patchset_biz_id"], payload["to_patchset_biz_id"]), ("T", "S"))
                    row.update(filePath="/" + payload["file_path"], line_number=payload["line_number"],
                               from_patchset_biz_id="T", to_patchset_biz_id="S")
                else:
                    self.assertEqual(payload["comment_type"], "GLOBAL_COMMENT")
                    self.assertNotIn("file_path", payload)
                self.client.opener.open.side_effect = [Response([row]), Response([dict(row, out_dated=True)])]
                self.assertTrue(self.client.verify(snapshot, "id", body, finding))
                self.assertFalse(self.client.verify(snapshot, "id", body, finding))

    def test_listing_includes_resolved_older_comments_and_replies(self):
        rows = [{"state": "OPENED", "resolved": True, "out_dated": True, "content": "resolved",
                 "child_comments_list": [{"state": "OPENED", "content": "reply"}]},
                {"state": "DRAFT", "content": "draft"}, {"state": "OPENED", "is_deleted": True}]
        self.client.opener.open.side_effect = [Response(rows)]
        self.assertCountEqual(self.client.existing({}), ["reply", "resolved"])
        request = self.client.opener.open.call_args.args[0]
        self.assertEqual(request.full_url, self.client.endpoint + "/comments/list")
        self.assertEqual(json.loads(request.data), {"state": "OPENED"})

    def test_discussions_returns_inspectable_fields_for_roots_and_replies(self):
        row = {"comment_biz_id": "root", "state": "OPENED", "resolved": True, "content": "root text",
               "filePath": "/a.js", "line_number": 3, "related_patchset": {"commitId": HEAD},
               "child_comments_list": [{"comment_biz_id": "reply", "state": "OPENED", "content": "reply text"}]}
        self.client.opener.open.side_effect = [Response([row])]
        self.assertEqual(self.client.discussions(), [
            {"id": "root", "body": "root text", "path": "a.js", "line": 3, "resolved": True, "head": HEAD},
            {"id": "reply", "body": "reply text", "path": None, "line": None, "resolved": None, "head": None}])

    def test_find_receipt_recovers_only_one_exactly_located_marked_comment(self):
        snapshot = self.snapshot()
        marker = "<!-- mr-review-comments:v1:" + "4" * 32 + " -->"
        body = "评审正文\n\n" + marker
        finding = {"path": "a.js", "line": 3}
        row = {"comment_biz_id": "recovered", "project_id": 13, "state": "OPENED",
               "related_patchset": {"mrBizId": "mr-22", "patchSetBizId": "S", "commitId": HEAD},
               "content": body, "comment_type": "INLINE_COMMENT", "filePath": "a.js", "line_number": 3,
               "from_patchset_biz_id": "T", "to_patchset_biz_id": "S"}
        self.client.opener.open.side_effect = [
            Response([]), Response([dict(row, line_number=4)]), Response([dict(row, content="edited " + marker)]),
            Response([row]), Response([row, dict(row, comment_biz_id="other")]),
            Response([dict(row, content="旧版手工评论")])]
        for _ in range(3):
            self.assertIsNone(self.client.find_receipt(snapshot, body, finding))
        self.assertEqual(self.client.find_receipt(snapshot, body, finding), "recovered")
        with self.assertRaisesRegex(RuntimeError, "多条相同正文"):
            self.client.find_receipt(snapshot, body, finding)
        self.assertEqual(self.client.find_receipt(snapshot, "旧版手工评论", finding), "recovered")
        for call in self.client.opener.open.call_args_list[2:]:
            self.assertEqual(call.args[0].full_url, self.client.endpoint + "/comments/list")

    def test_listing_accepts_clamped_last_page_but_rejects_truncation(self):
        headers = {"X-Page": "1", "X-Total-Pages": "1", "X-Total": "0", "X-Next-Page": "1"}
        self.client.opener.open.side_effect = [Response([], headers), Response([], dict(headers, **{"X-Total": "2"})),
                                              Response([{"child_comments_list": ["unexpanded-id"]}])]
        self.assertEqual(self.client.existing({}), [])
        with self.assertRaisesRegex(RuntimeError, "多页或不一致"):
            self.client.existing({})
        with self.assertRaises(RuntimeError):
            self.client.existing({})

    def test_forbidden_response_gives_required_scope_without_token(self):
        self.client.opener.open.side_effect = HTTPError(self.client.endpoint, 403, "bad test-token", {}, None)
        with self.assertRaisesRegex(RuntimeError, "合并请求 → 读写") as result:
            self.client.snapshot()
        self.assertNotIn("test-token", str(result.exception))
        self.assertNotIsInstance(result.exception, WriteRejected)

    def test_write_rejections_are_distinct_from_uncertain_server_outcome(self):
        snapshot = self.snapshot()
        self.client.opener.open.reset_mock()
        with self.assertRaises(WriteRejected):
            self.client.create(snapshot, {}, "")
        with self.assertRaises(WriteRejected):
            self.client.create(snapshot, {"path": "a.js", "line": "wrong"}, "body")
        self.client.opener.open.assert_not_called()
        for status in (400, 401, 403, 404, 405, 409, 413, 415, 422, 429):
            self.client.opener.open.side_effect = HTTPError(self.client.endpoint, status, "", {}, None)
            with self.subTest(status=status), self.assertRaises(WriteRejected):
                self.client.create(snapshot, {}, "body")
        self.client.opener.open.side_effect = [HTTPError(self.client.endpoint, 502, "", {}, None), Response({})]
        for _ in range(2):
            with self.assertRaises(RuntimeError) as result:
                self.client.create(snapshot, {}, "body")
            self.assertNotIsInstance(result.exception, WriteRejected)


class CodeupCredentialTests(unittest.TestCase):
    def setUp(self):
        self.client = codeup.Codeup(URL)
        self.client.opener = Mock()
        env = {"YUNXIAO_ACCESS_TOKEN": "legacy", "CODEUP_TOKEN": "legacy",
               "MR_REVIEW_CODEUP_AUTH": "workbench", "MR_REVIEW_GITLAB_TOKEN": "different-provider"}
        credentials = patch.dict(os.environ, env, clear=True)
        credentials.start()
        self.addCleanup(credentials.stop)

    def test_missing_skill_token_ignores_other_credentials_before_request(self):
        with patch("subprocess.run") as cli, patch("os.open") as file_open:
            with self.assertRaisesRegex(RuntimeError, "合并请求 → 读写") as failure:
                self.client.snapshot()
        self.assertIn("MR_REVIEW_CODEUP_TOKEN", str(failure.exception))
        self.assertNotIn("legacy", str(failure.exception))
        cli.assert_not_called()
        file_open.assert_not_called()
        self.client.opener.open.assert_not_called()

    def test_dedicated_token_only_goes_to_official_api(self):
        with patch.dict(os.environ, {"MR_REVIEW_CODEUP_TOKEN": "installer-fixture"}):
            self.client.opener.open.side_effect = [Response(MR), Response(PATCHES)]
            self.client.snapshot()
        for call in self.client.opener.open.call_args_list:
            request = call.args[0]
            self.assertEqual(request.host, "openapi-rdc.aliyuncs.com")
            self.assertEqual(request.get_header("X-yunxiao-token"), "installer-fixture")

    def test_invalid_dedicated_token_fails_before_request_without_echoing_it(self):
        with patch.dict(os.environ, {"MR_REVIEW_CODEUP_TOKEN": "invalid fixture"}):
            with self.assertRaisesRegex(RuntimeError, "MR_REVIEW_CODEUP_TOKEN") as failure:
                self.client.snapshot()
        self.assertNotIn("invalid fixture", str(failure.exception))
        self.client.opener.open.assert_not_called()


if __name__ == "__main__":
    unittest.main()

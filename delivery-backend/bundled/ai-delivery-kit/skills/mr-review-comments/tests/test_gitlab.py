import io
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from gitlab import GitLab
from outcome import WriteRejected


URL = "https://git.example:8443/team/sub/repo/-/merge_requests/7"
SNAP = {"head": "a" * 40, "base": "b" * 40, "start": "c" * 40}
MR = {"iid": 7, "sha": SNAP["head"], "diff_refs": {k + "_sha": v for k, v in SNAP.items()}}


class GitLabTests(unittest.TestCase):
    def setUp(self):
        self.client = GitLab(URL + "?from=example#notes")

    def test_identity_and_endpoints(self):
        self.assertEqual(self.client.identity, URL)
        self.assertEqual(GitLab(URL + "/diffs#abc").identity, URL)
        self.assertIn("/projects/team%2Fsub%2Frepo/merge_requests/7", self.client.endpoint)
        with patch.object(self.client, "_request", return_value=MR):
            self.assertEqual(self.client.snapshot(), SNAP)

    def test_rejects_unsafe_or_ambiguous_target_without_fetching_credentials(self):
        for bad in ("http://git.example/x/y/-/merge_requests/7",
                    "https://foo@git.example/x/y/-/merge_requests/7",
                    "https://git.example/x/%2e%2e/-/merge_requests/7",
                    "https://git.example/x%2fy/z/-/merge_requests/7"):
            with self.subTest(url=bad), self.assertRaises(ValueError):
                GitLab(bad)

    def test_env_pat_only_for_exact_target(self):
        env = {"MR_REVIEW_GITLAB_HOST": "GIT.EXAMPLE:8443", "MR_REVIEW_GITLAB_TOKEN": "installer-fixture",
               "GITLAB_TOKEN": "other-fixture"}
        with patch.dict(os.environ, env, clear=True), \
             patch.object(self.client._opener, "open", return_value=io.BytesIO(b"{}")) as send:
            self.assertEqual(self.client._request(), {})
            request = send.call_args.args[0]
            self.assertEqual(request.full_url,
                             "https://git.example:8443/api/v4/projects/team%2Fsub%2Frepo/merge_requests/7")
            self.assertEqual(request.get_header("Authorization"), "Bearer installer-fixture")
            for other in ("git.example", "other.example:8443"):
                client = GitLab(URL.replace("git.example:8443", other))
                with self.subTest(host=other), patch.object(client._opener, "open") as attempted:
                    with self.assertRaisesRegex(RuntimeError, "MR_REVIEW_GITLAB_HOST"):
                        client.snapshot()
                    attempted.assert_not_called()

    def test_missing_skill_credentials_stops_before_http_or_credential_lookup(self):
        ambient = {"GITLAB_TOKEN": "other-fixture", "OAUTH_TOKEN": "other-fixture", "CI_JOB_TOKEN": "job-fixture"}
        for partial in ({}, {"MR_REVIEW_GITLAB_HOST": "git.example:8443"},
                        {"MR_REVIEW_GITLAB_TOKEN": "installer-fixture"}):
            with self.subTest(keys=list(partial)), patch.dict(os.environ, {**ambient, **partial}, clear=True), \
                 patch("subprocess.run") as cli, patch("builtins.open") as read, \
                 patch.object(self.client._opener, "open") as http:
                with self.assertRaises(RuntimeError) as failure:
                    self.client.snapshot()
                self.assertIn("MR_REVIEW_GITLAB_TOKEN", str(failure.exception))
                self.assertIn("Merge Request → Read 和 Create", str(failure.exception))
                self.assertNotIn("fixture", str(failure.exception))
                cli.assert_not_called()
                read.assert_not_called()
                http.assert_not_called()

    def test_fetches_all_pages_and_resolved_notes(self):
        pages = [[{"id": "one", "notes": [{"body": "first", "resolved": True},
                                           {"body": "system", "system": True}]}],
                 [{"id": "two", "notes": [{"body": "second"}, {"body": "reply"}]}], []]
        with patch.object(self.client, "_request", side_effect=pages) as request:
            self.assertEqual(self.client.existing(SNAP), ["first", "second", "reply"])
            self.assertEqual(request.call_count, 3)

    def test_unstable_or_partial_list_stops(self):
        page = [{"id": "one", "notes": [{"body": "first"}]}]
        for response in ([page, page], [[{"id": "one", "notes": []}]], [{"partial": True}]):
            with self.subTest(response=response), patch.object(self.client, "_request", side_effect=response), \
                 self.assertRaises(RuntimeError):
                self.client.existing(SNAP)

    def test_inspection_includes_replies_and_deleted_line_positions(self):
        position = {"old_path": "old.js", "old_line": 3, "head_sha": SNAP["head"]}
        items = [{"id": "one", "notes": [{"id": 1, "body": "finding", "resolved": True, "position": position},
                                         {"id": 2, "body": "reply", "author": {"name": "omitted"}},
                                         {"id": 3, "body": "system", "system": True}]}]
        with patch.object(self.client, "_request", side_effect=[items, []]):
            notes = self.client.discussions()
        self.assertEqual(len(notes), 2)
        self.assertEqual(notes[1], {"id": 2, "body": "reply", "head": SNAP["head"], "resolved": True,
                                    "path": "old.js", "line": 3})

    def test_write_rejection_is_distinguished_from_uncertain_server_failure(self):
        self.client._token = "fake"
        for status in (400, 401, 403, 404, 405, 409, 413, 415, 422, 429, 500):
            error = HTTPError("https://git.example", status, "", {}, None)
            with self.subTest(status=status), patch.object(self.client._opener, "open", side_effect=error), \
                 self.assertRaises(RuntimeError) as caught:
                self.client._request("/discussions", {"body": "a"})
            self.assertEqual(isinstance(caught.exception, WriteRejected), status != 500)
            if status == 403:
                self.assertIn("PAT", str(caught.exception))

    def test_stale_revision_prevents_write(self):
        for current in (dict(MR, sha="f" * 40), dict(MR, diff_refs=dict(MR["diff_refs"], start_sha="e" * 40))):
            with patch.object(self.client, "_request", return_value=current) as request, \
                 self.assertRaises(WriteRejected):
                self.client.create(SNAP, {}, "finding")
            self.assertEqual(request.call_args.args, ())

    def test_line_discussion_and_get_for_rename(self):
        finding = {"path": "new.js", "old_path": "old.js", "line": 4}
        with patch.object(self.client, "_request", side_effect=[MR, {"id": "thread"}]) as request:
            discussion_id = self.client.create(SNAP, finding, "finding")
            suffix, payload = request.call_args.args
            self.assertEqual(suffix, "/discussions")
            pos = payload["position"]
            self.assertEqual([pos[k] for k in ("old_path", "new_path", "new_line")], ["old.js", "new.js", 4])
            self.assertNotIn("old_line", pos)
        note = {"body": "finding", "position": pos}
        with patch.object(self.client, "_request", return_value={"id": "thread", "notes": [note]}) as request:
            self.assertTrue(self.client.verify(SNAP, discussion_id, "finding", finding))
            self.assertEqual(request.call_args.args, ("/discussions/thread",))
            note["position"] = dict(pos, head_sha="e" * 40)
            self.assertFalse(self.client.verify(SNAP, discussion_id, "finding", finding))

    def test_overview_discussion_has_no_position(self):
        with patch.object(self.client, "_request", side_effect=[MR, {"id": "thread"}]) as request:
            self.assertEqual(self.client.create(SNAP, {}, "global"), "thread")
            self.assertEqual(request.call_args.args[1], {"body": "global"})
        with patch.object(self.client, "_request", return_value={"id": "thread", "notes": [{"body": "global"}]}):
            self.assertTrue(self.client.verify(SNAP, "thread", "global", {}))
            self.assertFalse(self.client.verify(SNAP, "thread", "different", {}))

    def test_comment_cannot_trigger_gitlab_quick_actions(self):
        with patch.object(self.client, "_request") as request, self.assertRaises(WriteRejected):
            self.client.create(SNAP, {}, "风险说明\n/close")
        request.assert_not_called()

    def test_recovers_unique_root_after_an_uncertain_write(self):
        body = "finding\n<!-- review:example -->"
        finding = {"path": "fix.js", "line": 3}
        root = {"body": body, "position": self.client._position(SNAP, finding)}
        replies = [{"id": "reply-only", "notes": [{"body": "another"}, root]}]
        matching = [{"id": "created", "notes": [root]}]
        with patch.object(self.client, "_request", side_effect=[replies, matching, []]) as request:
            self.assertEqual(self.client.find_receipt(SNAP, body, finding), "created")
            self.assertTrue(all(len(call.args) == 1 for call in request.call_args_list))
        with patch.object(self.client, "_request", side_effect=[replies, []]):
            self.assertIsNone(self.client.find_receipt(SNAP, body, finding))
        for extra in ({"id": "duplicate", "notes": [root]}, {"id": "wrong-side", "notes": [{"body": body}]}):
            with patch.object(self.client, "_request", side_effect=[matching, [extra], []]), \
                 self.assertRaises(RuntimeError):
                self.client.find_receipt(SNAP, body, finding)


if __name__ == "__main__":
    unittest.main()

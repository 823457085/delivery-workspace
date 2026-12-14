import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from gitlab import GitLab
from publish import prepare, publish


URL = "https://gitlab.invalid/group/project/-/merge_requests/23"
REFS = {"head": "a" * 40, "base": "b" * 40, "start": "c" * 40}
INLINE = {"key": "retry-edit", "path": "src/page.js", "line": 8, "body": "重试时旧金额仍锁定。"}
GLOBAL = {"key": "shared-state", "body": "同一状态在 src/page.js 与 src/worker.js 的判断不一致。"}


class DiscussionServer:
    """The HTTP boundary is simulated. The real GitLab adapter builds and reads discussions."""

    def __init__(self):
        self.refs = REFS.copy()
        self.discussions = {}
        self.writes = 0
        self.visible = True
        self.after_write = None

    def request(self, suffix="", payload=None):
        if suffix == "":
            return {"iid": 23, "sha": self.refs["head"],
                    "diff_refs": {key + "_sha": value for key, value in self.refs.items()}}
        if suffix.startswith("/discussions?"):
            return list(self.discussions.values()) if self.visible and suffix.endswith("page=1") else []
        if suffix == "/discussions" and payload is not None:
            self.writes += 1
            receipt = str(self.writes)
            discussion = {"id": receipt, "notes": [payload]}
            self.discussions[receipt] = discussion
            if self.after_write:
                self.after_write(discussion)
            return discussion
        if suffix.startswith("/discussions/") and payload is None:
            return self.discussions[suffix.split("/")[-1]]
        raise AssertionError(f"Unexpected API request {suffix}")


class PublishTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        scratch = patch("publish.tempfile.gettempdir", return_value=folder.name)
        scratch.start()
        self.addCleanup(scratch.stop)
        self.server = DiscussionServer()
        self.plan = {"mr": URL, **REFS, "findings": [INLINE, GLOBAL]}
        self.events = []

    def run_plan(self, **kwargs):
        # Every invocation starts a fresh adapter, as it would on a CLI restart.
        client = GitLab(URL)
        with patch.object(client, "_request", side_effect=self.server.request):
            refs, items = prepare(self.plan, client)
            publish(client, refs, items, self.events.append, **kwargs)

    def test_inline_and_global_then_replay_same_plan(self):
        self.run_plan()
        self.run_plan()
        self.assertEqual(self.server.writes, 2)
        self.assertEqual([(e["key"], e["id"], e["status"]) for e in self.events], [
            ("retry-edit", "1", "published"), ("shared-state", "2", "published"),
            ("retry-edit", "1", "already-present"), ("shared-state", "2", "already-present"),
        ])
        inline = self.server.discussions["1"]["notes"][0]
        self.assertEqual((inline["position"]["new_path"], inline["position"]["new_line"]), ("src/page.js", 8))
        self.assertNotIn("position", self.server.discussions["2"]["notes"][0])

    def test_clean_review_posts_one_summary_once(self):
        self.plan["findings"] = [{"key": "summary", "body": "已检查提交范围和测试，未发现问题。"}]
        self.run_plan()
        self.run_plan()
        self.assertEqual(self.server.writes, 1)
        self.assertNotIn("position", self.server.discussions["1"]["notes"][0])
        self.assertEqual([e["status"] for e in self.events], ["published", "already-present"])

    def lose_first_response(self, discussion):
        self.server.after_write = None
        raise ConnectionError("disconnected after storing the comment")

    def test_lost_response_recovers_by_reading_the_stored_comment(self):
        self.server.after_write = self.lose_first_response
        self.run_plan()
        self.assertEqual(self.server.writes, 2)
        self.assertEqual([e["id"] for e in self.events], ["1", "2"])

    def test_unseen_pending_comment_blocks_restarts_until_it_appears(self):
        self.server.visible = False
        self.server.after_write = self.lose_first_response
        for _ in range(3):
            with self.assertRaises(RuntimeError):
                self.run_plan()
            self.assertEqual(self.server.writes, 1)
            self.assertEqual(self.events, [])
        self.server.visible = True
        self.run_plan()
        self.assertEqual(self.server.writes, 2)
        self.assertEqual([e["id"] for e in self.events], ["1", "2"])

    def test_confirmed_absent_pending_item_can_be_retried(self):
        def fail_without_storing(discussion):
            del self.server.discussions[discussion["id"]]
            self.lose_first_response(discussion)

        self.server.after_write = fail_without_storing
        with self.assertRaises(RuntimeError):
            self.run_plan()
        with self.assertRaises(RuntimeError):
            self.run_plan()
        self.assertEqual(self.server.writes, 1)
        self.run_plan(confirmed_absent="retry-edit")
        self.assertEqual(len(self.server.discussions), 2)
        self.assertEqual([e["id"] for e in self.events], ["2", "3"])

    def test_wrong_anchor_stops_this_mr_and_any_subsequent_retry(self):
        def move_line(discussion):
            discussion["notes"][0]["position"]["new_line"] = 99

        self.server.after_write = move_line
        for _ in range(2):
            with self.assertRaises(RuntimeError):
                self.run_plan()
            self.assertEqual(self.server.writes, 1)
            self.assertEqual(self.events, [])

    def test_version_change_after_first_write_preserves_only_first_receipt(self):
        def change_version(discussion):
            self.server.refs["head"] = "d" * 40

        self.server.after_write = change_version
        with self.assertRaises(RuntimeError):
            self.run_plan()
        self.assertEqual(self.server.writes, 1)
        self.assertEqual([e["key"] for e in self.events], ["retry-edit"])

    def test_duplicate_key_rejected_before_first_post(self):
        self.plan["findings"] = [INLINE, dict(GLOBAL, key=INLINE["key"])]
        with self.assertRaises(ValueError):
            self.run_plan()
        self.assertEqual(self.server.writes, 0)


if __name__ == "__main__":
    unittest.main()

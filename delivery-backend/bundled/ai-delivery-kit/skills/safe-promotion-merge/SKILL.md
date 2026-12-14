---
name: safe-promotion-merge
description: Safely promote an already-implemented branch or ref into an environment, integration, release, or production branch. Use when asked to merge, cherry-pick, or push feature/fix/PAT/pre/test/release refs across shared branches, including feature into pre/test/pat, pat into test, pre into prod, or multi-repo promotion.
---

# Safe Promotion Merge

Use this skill when the task is to move already-reviewed code between shared Git branches. It is for promotion, not implementation. Do not edit product code in a promotion worktree except for deterministic conflict resolution that the user has authorized and that you can verify.

## Promotion Boundary

Before any merge, make the direction explicit in the conversation and in your notes:

```text
source ref -> target branch
```

Examples:

- `feature/foo -> pre`
- `origin/pat -> origin/test`
- `release/2026-09-05 -> prod`

Do not infer that a request to "deploy", "sync", "merge to test", or "push pre" authorizes a different source branch, base branch, force push, or unrelated cleanup. If the source or target is ambiguous, stop and clarify.

When creating a promotion MR, use the `mr-title` skill to prepare its title from the changes this promotion carries.

## Required Checks

Work in a clean promotion worktree whenever the target is a shared branch such as `pre`, `test`, `i18n-test`, `pat`, `prod`, `main`, `master`, or `release/*`.

1. Fetch the relevant remotes before judging branch relationships.
2. Record current refs for source, target, and merge-base.
3. Confirm the target worktree is clean with `git status --short --branch`.
4. Confirm the source contains the intended committed work. Do not promote uncommitted local changes.
5. Compare `target...source` so ahead/behind is visible before merging.
6. Merge or cherry-pick only the agreed source into the agreed target.
7. If conflicts occur, do not guess through business logic. Resolve only obvious text/config conflicts when the user has authorized that scope; otherwise stop with the conflicted files and options.
8. Verify the result before push.
9. Push only the target branch requested by the user.
10. After push, fetch again and verify the remote target contains the promoted source.

Never use `git reset --hard`, `git push --force`, `git push --force-with-lease`, or history rewrite commands unless the user explicitly authorizes that exact operation and target ref.

## Review Findings on the Source Revision

For an MR with blocking review findings, record each finding, the resolving commit or approved exception, the latest MR source SHA, the target branch, and the focused regression evidence. Check the relevant code and test against that source SHA before merging. A reply that says the issue was fixed is a cue to verify the change.

When the source SHA changes, inspect the added diff and recheck any affected findings. If the same patch is promoted to several targets, reuse applicable test evidence after verifying patch equivalence and verify the actual source SHA and target for each MR. Stop before merging an MR with an unresolved blocker unless the repository records an approved exception.

## Merge Direction Evidence

For a merge commit, verify parent order before pushing:

- parent 1 should be the previous target tip;
- parent 2 should be the promoted source tip, for a normal `git merge <source>` performed while checked out on target.

If parent order or containment does not match the intended promotion, do not push. Explain the mismatch and prepare a safer recovery plan.

Useful read-only checks:

```bash
git rev-parse <target>
git rev-parse <source>
git merge-base <target> <source>
git rev-list --left-right --count <target>...<source>
git log --oneline --decorate --parents -n 5 HEAD
git branch -a --contains <source>
```

## Verification

Run verification proportional to the promoted change and repository conventions. Prefer existing project commands over invented checks.

Typical minimums:

- backend service: unit tests for changed packages, then broader test/build when feasible;
- frontend: `typecheck`, `lint`, tests, and build when available;
- query definition or config repo: schema/YAML parse, duplicate route/code checks, and SQL parse checks when available;
- multi-repo promotion: verify every repository separately and report each ref.

If a verification layer cannot run, state why and whether the push is still appropriate. Do not hide skipped checks behind a generic "validated" statement.

## Multi-Repo Promotions

For related repositories, promote each repository independently and report:

- repository path/name;
- source ref and target ref;
- previous target tip;
- promoted source tip;
- final target tip;
- verification commands and result.

Do not push repository A merely because repository B passed. If a repo fails, stop the remaining risky pushes unless the user has asked for partial promotion and the dependency boundary is clear.

## Final Report

Summarize the promotion in terms an engineering lead can audit later:

- exact `source -> target`;
- commits pushed;
- merge/cherry-pick method;
- checks run and skipped;
- residual risks;
- whether local promotion worktrees were left for inspection or cleaned up.

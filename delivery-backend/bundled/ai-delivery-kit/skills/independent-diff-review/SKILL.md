---
name: independent-diff-review
description: Independently review a completed code diff against acceptance criteria, project conventions, and verification evidence. Use after any feature, bug fix, refactor, test change, or AI-generated patch when the reviewer must challenge assumptions without relying on the implementer's narrative, identify concrete findings, and report residual risk.
---

# Independent Diff Review

Review from source artifacts: acceptance criteria, changed files, the actual diff, project rules, and command output. Do not accept an implementer summary as proof and do not edit the implementation during the review pass.

For a Go backend change, layer [Go service code review](../go-service-code-review/SKILL.md) where relevant. For release reviews, apply [release candidate verification](../../core/code-review-standard.md#42-发布内容与已验证版本一致) using the project's designated evidence. Neither follow-on review nor a finding implies permission to post comments or approve a merge.

## Choose the Review Scope

1. Resolve the actual repository with `git rev-parse --show-toplevel`. A multi-repository workspace is not a valid review scope by itself. For a bare review snapshot, verify `git rev-parse --is-bare-repository --absolute-git-dir` and resolve the exact base and source commits.
2. Identify the base ref from the user, merge request, or repository convention. If it is not explicit, state the inferred base and the merge-base used; do not silently review against an arbitrary `HEAD` or unrelated dirty files. If the repository opts into a standards profile, follow Kit's `core/repo-extension-standard.md` using the verified target commit for MR policy. Review incoming rules as changes, and do not execute declared checks.
3. Limit findings to the selected diff and its necessary contract consumers. Mark unreviewed sibling repositories and unexecuted commands as scope limits.
4. For MR reviews and follow-up on existing discussions, apply Kit's `core/code-review-standard.md` §4.1. Prefer local Git and read-only connectors, APIs, or CLIs. For each existing finding, verify the fix on the reviewed revision and check evidence for the original failure scenario before reporting its status.

## Review Sequence

1. Identify the base ref and inspect the actual diff, including tests, generated files, migrations, configuration, and lockfiles.
2. Map every acceptance statement to an implementation path and evidence. Treat missing evidence as a risk, not a pass.
3. Inspect changed code and its nearest comparable implementation for contract, error, permission, data, state, numeric/monetary precision, and compatibility regressions.
4. For money or other values whose contract requires exact decimal arithmetic, trace the input, domain calculations, queries, storage, and output. Verify exact decimal or sufficiently sized integer representation, declared units, scale, rounding, and range. Check whether float intermediates, truncation, or fixed multipliers break the contract. If an existing external contract requires floating point, verify it stays at a documented adapter boundary and does not reach domain calculations or authoritative monetary storage; conversion cannot recover lost precision. For Go, apply [Go coding standard §8.1](../../core/go-coding-standard.md#81-金额精度); for monetary storage, apply the [database change standard](../../core/db-change-standard.md).
5. Inspect test assertions for meaningful observable behavior, boundary cases, errors, and regression coverage. A test that merely starts the app or snapshots unrelated output is not sufficient evidence.
6. Confirm the stated verification results independently where practical. Read [review evidence](references/review-evidence.md) for the required output shape.

## Asynchronous Recovery

When a diff changes how an external write is coordinated with persisted state, retries, or callbacks, apply the [asynchronous recovery checks](references/review-evidence.md#asynchronous-recovery). Trace the actual entry point and keep following a failed request through retry exhaustion. Check both that a repeated request cannot cause a duplicate side effect and that the original work can reach a recoverable or final state.

## Findings

Report findings before summaries. Each finding must include severity, file and line evidence, impact, and a specific corrective action. Apply repository severity rules first and state merge eligibility separately. An unresolved P1 can block a merge.

- `P0`: data loss, security breach, release blocker, or guaranteed broken behavior.
- `P1`: likely production defect, incorrect contract, missing critical validation, or high-risk regression.
- `P2`: important correctness, maintainability, test, or observability issue.
- `P3`: narrow polish or optional improvement.

If no finding is supported, say `No supported findings`, then separately list verification not run and residual risk. Never say “looks correct” without identifying what was inspected.

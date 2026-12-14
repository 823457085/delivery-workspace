# Controlled Cursor Multitask

Use this reference only after `codex-cursor-handoff` selects multitask mode. Codex owns decomposition and verification. Cursor executes the resulting dependency graph.

## Eligibility

Use multitask only when at least two ready tasks satisfy all of these conditions:

- dependencies are already complete;
- allowed write paths do not overlap;
- shared API, DTO, schema, generated output, dependency files, lockfiles, and central configuration have one owner or are completed before the parallel wave;
- each task has an independently observable result and focused verification command;
- integration contracts are already fixed in `current-task.md`.

Use single or sequential mode when work shares files, changes an unfinished contract, requires ordered migrations or state transitions, or cannot be reviewed independently. Prefer two or three parallel tasks initially; add more only when ownership and integration remain clear.

## Manifest

Write `.ai-handoff/task-manifest.md` before invoking Cursor:

```yaml
mode: multitask
max_parallel: 3
workspace_strategy: shared-checkout
integration_owner: cursor-parent

tasks:
  - id: T01
    outcome: Implement domain validation
    wave: 1
    depends_on: []
    allowed_paths:
      - internal/domain/
    forbidden_paths:
      - go.mod
      - go.sum
    verification:
      - go test ./internal/domain/...

  - id: T02
    outcome: Add repository adapter tests
    wave: 1
    depends_on: []
    allowed_paths:
      - internal/adapter/
    forbidden_paths:
      - internal/domain/
      - go.mod
      - go.sum
    verification:
      - go test ./internal/adapter/...

  - id: T03
    outcome: Integrate the domain and adapter changes
    wave: 2
    depends_on: [T01, T02]
    execution: sequential
    allowed_paths:
      - internal/application/
    verification:
      - go test ./internal/application/...
```

Every task must name its outcome, dependencies, allowed and forbidden paths, verification, and execution wave. Do not turn every implementation step into a task: a task must be independently deliverable or verifiable.

## Workspace Strategy

Use `shared-checkout` when repository rules require all edits to remain in the current worktree. Assign exclusive paths and prohibit overlapping writes. Stop or serialize tasks when exclusive ownership cannot be guaranteed.

Use `isolated-worktrees` only when repository rules permit temporary worktrees or branches and the manifest defines how results return to the integration workspace. Cursor's isolated subagent changes remain outside the parent checkout until integrated. Do not select isolation without an allowed integration mechanism, and do not relax commit, merge, or branch rules merely to enable multitask.

## CLI Prompt

Use the configured implementation model from the parent skill:

```text
/multitask
Act as the parent implementation coordinator.

First read:
- .ai-handoff/current-task.md
- .ai-handoff/acceptance-checklist.md
- .ai-handoff/task-manifest.md

The Codex-produced manifest is authoritative. Do not invent additional implementation tasks or broaden their scope.

For each ready wave:
1. Validate dependencies and exclusive write paths.
2. Launch exactly one Task/subagent call per ready task.
3. Send all independent Task calls in the same parent turn; do not optimize the requested subagents away.
4. Explicitly use the configured non-fast implementation model for every subagent.
5. Require each subagent to stay inside its allowed paths, run its focused verification, and return changed files, results, and risks.
6. Wait for all subagents, inspect their actual changes, and run wave-level checks before starting dependent work.

Subagents must not create child implementation tasks, write .ai-handoff/cursor-result.md, or run git commit, push, merge, reset, clean, checkout, or restore.

Only the parent may integrate the work and write .ai-handoff/cursor-result.md. After all waves, inspect the combined diff and run integration verification. Record every task's status, changed files, checks, failures, skipped checks, model deviations, and residual risks.
```

The `/multitask` prefix is a hint, not evidence. The explicit Task/subagent instructions are required because Cursor may otherwise optimize small tasks into one parent response.

## Evidence

Codex must inspect `stream-json`. Confirm multitask only when it contains:

- at least two distinct `taskToolCall` events for a parallel wave;
- distinct subagent IDs;
- Task calls started in the same parent turn with overlapping execution intervals;
- a completed or failed result for every launched task;
- the approved model for every subagent;
- the requested workspace strategy rather than an unspecified or conflicting environment when isolation matters.

Do not accept the final Cursor summary as proof. If the stream has no Task calls, multitask did not occur even if Cursor says that it did.

## Failure and Fallback

If Cursor does not launch the required Task calls and has not modified files, retry once with the explicit orchestration prompt. If the retry still lacks Task events, switch to sequential mode and report the degradation.

If Cursor already modified files directly, inspect the diff before retrying. Do not start parallel agents over paths that now contain unreviewed changes.

If a subagent crosses its allowed paths, selects an unapproved model, or conflicts with another task, stop the affected wave. Preserve completed in-scope changes, report the deviation, and continue only after Codex has revised the manifest or converted the remaining work to sequential execution.

---
name: long-running-project-handoff
description: Preserve working memory for long-running engineering/product threads by maintaining concise handoff files. Use when a project conversation is long, context compaction is likely, a task spans Cursor/Codex/tool runs, or the user asks to continue in a new thread without losing state.
---

# Long Running Project Handoff

Use this skill when a task is likely to outlive the current context window. The goal is to make the next Codex turn or a new conversation able to continue without relying on chat history.

## Core Files

Create or update these files under the active workspace:

- `.ai-handoff/next-thread-brief.md`: stable entrypoint for a new thread.
- `.ai-handoff/session-state.md`: current execution state.
- `.ai-handoff/current-task.md`: active implementation or review task.
- `.ai-handoff/acceptance-checklist.md`: checks that define done.
- `.ai-handoff/decision-log.md`: durable decisions, rejected approaches, and current model boundaries for broad work.
- `.ai-handoff/risk-and-assumption-ledger.md`: verified facts, assumptions, unknowns, and release/runtime state that must not be blurred.

Do not create a sprawling diary. Keep each file concise and operational.

## When To Update

Update handoff state when:

- The user says context is getting compressed.
- A task is delegated to Cursor or another tool.
- A long-running command starts or finishes.
- The direction changes materially.
- A user rejects a previous assumption, model, or workflow.
- A data migration, release, deployment, or external configuration step is prepared but not executed by Codex.
- Before ending a turn with work still needing verification.
- Before suggesting a new thread.

## What To Record

Record only what helps continuation:

- Current goal in one or two sentences.
- Repositories and absolute paths.
- User decisions, constraints, and explicit non-goals.
- What has been done.
- What is currently running, including session IDs if any.
- Next verification commands.
- Known risks and unresolved questions.
- Where result files live.
- Decisions that future agents must preserve, such as canonical identifiers, compatibility posture, cache consistency rules, and ownership boundaries.
- Rejected assumptions and why they were rejected, especially when a later implementation worker might otherwise repeat them.
- Runtime state splits, for example code committed but SQL not executed, service deployed but configuration pending, or local tests passed but production behavior unverified.

Avoid copying long logs. Link to files or summarize key lines.

## Decision Log

Use `decision-log.md` for long product or architecture tasks where the same thread spans planning, Cursor implementation, review, SQL, release, and follow-up fixes.

Record decisions as short entries:

- `Decision`: what is now the source of truth.
- `Reason`: evidence or user direction.
- `Applies to`: files, APIs, tables, pages, or workers.
- `Do not repeat`: rejected alternatives or assumptions.

Do not use the decision log to hide unresolved questions. If the choice is still tentative, keep it in `risk-and-assumption-ledger.md`.

## Risk And Assumption Ledger

Use this file when a task has facts that can drift across code, data, and runtime:

- `Verified`: evidence checked in the current run.
- `Assumption`: plausible but not yet proven.
- `Unverified`: important checks not run.
- `Runtime split`: differences between repository state, deployed binary, executed SQL, external configuration, and live data.

Before finalizing a long task, update this ledger so the final answer does not present unexecuted migrations, unvisited UI, or unsent notifications as verified.

## New Thread Entry

`next-thread-brief.md` should include a copyable prompt:

```text
请先读取 /absolute/path/.ai-handoff/next-thread-brief.md，继续推进当前任务。
```

Also include links to deeper files such as `session-state.md`, result files, and long-term direction docs.

## Verification

Before claiming the handoff is ready:

- Read the generated handoff once.
- Check that paths are absolute or clearly rooted in the workspace.
- Check that the next action is explicit.
- Check that stale instructions are not presented as current truth.

## Pitfalls

- Do not store secrets, tokens, or private API keys in handoff files.
- Do not treat handoff files as formal product docs; they are working memory.
- Do not let handoff files replace real verification.
- Do not overwrite user-authored planning docs unless asked.

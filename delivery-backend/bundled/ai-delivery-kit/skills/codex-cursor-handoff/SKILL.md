---
name: codex-cursor-handoff
description: Plan engineering work in Codex, delegate implementation to Cursor Agent, and verify the result in Codex. Use when the user says to hand work to Cursor, let Cursor execute, use Cursor CLI/Agent, have Codex plan and Cursor implement, asks for controlled Cursor multitask or parallel subagents, or workspace/global instructions declare Cursor Agent as the default implementation worker for code changes. This is a convenience skill for development engineers, not a mandatory AI Delivery Kit review checkpoint.
---

# Codex Cursor Handoff

**AI Delivery Kit**: `ai-delivery-kit/core/local-ai-collaboration.md`

## Overview

Use Codex as the planner and reviewer. Use Cursor Agent as the implementation worker for code implementation, bug fixes, refactors, frontend/backend changes, and test-code changes by default, unless the user explicitly asks Codex to edit directly. Keep the workflow automatic when possible: do not stop after producing a prompt for manual copy/paste unless Cursor Agent is unavailable or the user asks for a manual handoff.

This skill is only for development engineers doing code work: implementation, defects, frontend interaction changes, refactors, or Cursor-result review. It is not a product/test workflow and is not a Gate hard requirement.

## Branch Baseline Gate

Before creating any branch, worktree, handoff packet, or Cursor task for code work, make the branch direction explicit:

- Record `base -> task branch` for implementation work and `source -> target` for promotion work.
- Run `git rev-parse --show-toplevel`, `git branch --show-current`, and `git status --short --branch` in the target repository before product/test edits.
- Treat `pre`, `test`, `i18n-test`, and `release/*` as integration targets, not default development bases. Do not create a feature/fix branch or scratch implementation worktree from them unless the user explicitly names that exact branch as the base in the current task.
- `prod`, `main`, and `master` may be valid development bases when that matches the repository or user workflow. Create a dedicated task branch from them; do not edit product/test code directly on `prod`, `main`, or `master`.
- Treat `pat` as an environment branch that also requires exact current-task confirmation before using it as a base. A request to "merge/push to pre" does not authorize using `pre` as the implementation base.
- When the user says to reuse an existing branch, switch to that branch and verify its upstream before invoking Cursor; do not create a parallel branch from an integration target.
- For `feature/fix -> pre/test/pat` promotion, use a clean promotion worktree only after the task branch is committed. Perform merge/cherry-pick/verification there; do not implement product-code changes in the promotion worktree.
- If a wrong-base branch or worktree is discovered, stop using it immediately, report the exact path/ref and evidence, and continue only from the confirmed task branch. Do not salvage or copy code from the wrong-base worktree without explicit review and user direction.

## Golden Path

1. Read the repository before planning. Identify the target repo, existing patterns, package manager, build/test commands, and likely files.
2. Write a concise implementation handoff under `.ai-handoff/` in the target repo:
   - `.ai-handoff/current-task.md`: scope, constraints, implementation steps, files likely involved, and forbidden changes.
   - `.ai-handoff/acceptance-checklist.md`: concrete checks Codex will use during review.
   - `.ai-handoff/task-manifest.md`: required only for multitask mode; defines Codex-owned task decomposition, dependencies, exclusive write scope, and per-task verification.
3. Select `single`, `sequential`, or `multitask` execution. Use `single` by default. Use `sequential` for dependency-ordered batches. Use `multitask` only for at least two independently writable and verifiable workstreams; when selected, read [references/multitask.md](references/multitask.md) completely before writing the manifest or invoking Cursor.
4. Before invoking Cursor Agent, run the Cursor CLI bootstrap/preflight in the same execution environment Codex will use. If it fails, guide the user through install/login instead of treating it as a task failure. A previous successful Cursor app login or Terminal login is not enough evidence when Codex will launch the CLI.
5. Run Cursor Agent directly when preflight passes. In workspaces that define Cursor as the default implementation worker, do this even if the user did not explicitly repeat "use Cursor" for the current coding task:
   ```bash
   cursor agent --print --trust --force --model composer-2.5 --output-format stream-json --stream-partial-output --workspace <repo> "<read .ai-handoff/current-task.md and .ai-handoff/acceptance-checklist.md; implement only the requested batch; do not commit or push; write .ai-handoff/cursor-result.md>"
   ```
6. Keep the Cursor session open until it exits. Poll output; do not leave a running agent session.
7. Review Cursor's result file and inspect the actual diff. Do not trust a success summary alone. For multitask mode, also verify the streamed Task events described in the reference.
8. Run Codex-side verification commands. Prefer the repo's commands; if package tools are missing, use the repo-compatible fallback, for example `npx pnpm <script>`.
9. In Cursor-default workspaces, send implementation fixes back through Cursor rather than editing product/test code directly. Codex may directly edit handoff files, review notes, workspace instructions, and planning documents. Outside Cursor-default workspaces, Codex may fix small issues directly if clearly within scope; otherwise produce a focused follow-up handoff for Cursor.
10. When the fix addresses a Jira issue and the developer self-tests pass, Codex uses the Bug-fix comment workflow in `jira-task-compliance`. Ask the developer whether to post the proposed Jira comment and wait for explicit confirmation before posting.
11. Final response must say what Cursor changed, what Codex verified, what warnings remain, whether multitask actually occurred when requested, and whether commit/push was intentionally skipped.

## Cursor CLI Bootstrap

Run these checks before the first automated handoff on a machine, and rerun them whenever `cursor agent` reports auth or Keychain errors.

1. Verify the CLI is installed:
   ```bash
   command -v cursor
   cursor --version
   ```
   If `cursor` is missing, ask the user to install Cursor and expose the shell command from the Cursor app command palette, typically `Shell Command: Install 'cursor' command in PATH`. Reopen the terminal after installation.
2. Verify the Agent subcommand exists:
   ```bash
   cursor agent --help
   ```
3. Log in from the same user account and environment that will run Cursor Agent:
   ```bash
   cursor agent login
   ```
   If the browser cannot open, use:
   ```bash
   NO_OPEN_BROWSER=1 cursor agent login
   ```
   Follow the printed login instructions. Do not paste tokens into `.ai-handoff/` or commit credentials.
4. Preflight authentication and models:
   ```bash
   cursor agent status
   cursor agent models
   ```
   Both commands must pass before Codex invokes `cursor agent --print ...`. Some Cursor CLI versions expose model listing as `cursor agent --list-models`; if `cursor agent models` is not recognized, try the version-appropriate list command. Authentication failures from either command are blocking.
5. For CI or non-interactive environments, prefer an approved secret mechanism with `CURSOR_API_KEY` or `cursor agent --api-key <key>` if the organization permits it. Never write the key into repo files, handoff files, shell history snippets, or logs.

## Model Selection

- Prefer `composer-2.5` for stable implementation work.
- Do not use `auto` for planned engineering handoffs; it makes results harder to reproduce.
- Do not use `composer-2.5-fast` by default. Use it only when the user explicitly asks for the fast model.
- Do not assume Cursor subagents inherit the parent model. In multitask mode, require the configured implementation model explicitly and verify each Task event's `model`; treat an unrequested fast or automatic model as a deviation.
- Check available models with `cursor agent models` when unsure.
- Confirm login with `cursor agent status` before automated handoff and when Cursor Agent fails unexpectedly.

## Handoff Rules

### Cursor-Default Workspaces

If the repository or global `AGENTS.md` says code changes default to Cursor, treat `codex-cursor-handoff` as active for all coding tasks in that workspace. Codex should read the repo, write `.ai-handoff/` packets, invoke Cursor Agent, inspect the resulting diff, and rerun verification. Cursor owns product code and test-code edits. Codex should not directly edit product/test code unless the user explicitly overrides the rule, Cursor Agent is unavailable and the user approves a fallback, or the edit is non-product generated artifact cleanup required for verification.

- Write handoff files before invoking Cursor so the plan can be reviewed in the local working tree.
- Keep `.ai-handoff/` files in the local working tree. Before an authorized commit, follow Kit's `core/local-ai-collaboration.md` §7 to inspect the index and unstage any handoff files while preserving the working copies and other staged changes.
- Make Cursor read the files instead of embedding a huge prompt in the CLI command.
- Use batches for large refactors. Example: Batch 1 = page structure and interaction fixes; Batch 2 = state-machine rewrite. Tell Cursor explicitly which batch to execute.
- Do not equate a large task with a parallel task. Use multitask only when Codex can assign non-overlapping write ownership and independent verification; otherwise use the long task loop.
- Keep each batch to one primary outcome and one primary model or contract decision. Do not bundle domain modeling, migration scripts, API changes, frontend UX, cache policy, and notification behavior into a single Cursor packet.
- For architecture-sensitive batches, write the key decision explicitly before implementation: domain model, ownership boundary, API/DTO contract, data migration posture, cache consistency rule, compatibility posture, and observability requirement.
- Each handoff must state the user-visible outcome, exact allowed scope, explicit non-goals, likely files, acceptance commands, and manual/browser checks when UI behavior is involved.
- When the user says the project is still in testing or has no historical burden, say so in the handoff and prefer one canonical model/name/API over compatibility shims for old behavior.
- For backend/frontend coupled changes, include the API/DTO path in the acceptance checklist so Cursor cannot finish after changing only one side.
- For dashboard, reporting, or operational metrics work, state whether each metric is served from detail queries, projection/aggregate tables, asynchronous jobs, or cache. Cursor must not infer the data strategy.
- Include hard constraints:
  - Do not commit.
  - Do not push.
  - Do not change backend API contracts unless requested.
  - Do not broaden scope into unrelated refactors.
  - Write `.ai-handoff/cursor-result.md` with changed files, checks run, skipped checks, and residual risks.

## Task Packet Template

Keep handoff files short, but make them concrete enough that Cursor can work without guessing.

`current-task.md` should include:

- Baseline fingerprint: current `git rev-parse --short HEAD` (or SHA-256 of in-scope files if no Git repository is available). Cursor checks it before editing.
- Goal: one or two sentences describing the user-visible outcome.
- Scope: exact in-scope file paths and the repos, modules, pages, packages, or APIs involved.
- Out of scope: explicitly list files and contracts Cursor must avoid.
- Compatibility posture: whether to preserve legacy contracts or remove old names/branches because the project is still in testing.
- Decision contract: the domain, API, data, cache, compatibility, and observability decisions that Cursor must preserve.
- Current observations: include exact `file:line` references, brief excerpts without secret values, and an example file that shows the project conventions.
- Implementation steps: use a short ordered list with a verification command for each step. Prefer one batch.
- STOP conditions: identify when Cursor should write `STOPPED` in `cursor-result.md`, such as when the baseline has changed, a step check fails twice, or a fix needs an out-of-scope file.
- Verification: list the commands Cursor should run before writing the result.

`acceptance-checklist.md` should include:

- Behavior checks that must be true after the change.
- Compatibility checks, including API contracts, data migrations, or UI states when relevant.
- Decision checks that map each important architecture decision to the files, tests, SQL, screenshots, or command output that prove it.
- Verification commands Codex will rerun, with expected exit codes or output.
- Test assertion review: inspect new or changed assertions for empty assertions or results supported only by mocks.
- Manual or visual checks that cannot be fully automated.
- Residual risks and deliberate tradeoffs Cursor should report.

Cursor's CLI prompt should tell it to read both files, implement only the batch, avoid commits/pushes, and write `cursor-result.md` with changed files, checks run, skipped checks, and residual risks.

For multitask mode, Codex must also write `task-manifest.md`. Cursor may execute the manifest but must not replace Codex's decomposition with its own implementation scope. The parent Cursor Agent alone integrates the work and writes `cursor-result.md`.

## Multitask Routing

Multitask is a controlled execution mode, not merely a `/multitask` prompt prefix. Codex must define the dependency graph and write ownership before invocation. The Cursor parent must launch one Task/subagent call for each ready independent task in the same parent turn, wait for the wave, inspect the combined diff, and only then start dependent work.

Read [references/multitask.md](references/multitask.md) for eligibility rules, manifest format, CLI prompt, workspace strategies, observable evidence, model checks, and fallback behavior. Workspace and repository rules override the reference; do not create isolated worktrees or branches where local rules require work to remain in an existing task worktree.

## Long Task Loop

For broad work, use small iterations instead of one giant handoff.

1. Codex reads the repo and writes a batch-level task packet.
2. Cursor implements exactly that batch.
3. Codex waits for Cursor to exit, reads `cursor-result.md`, inspects the diff, and reruns critical checks.
4. Codex fixes small obvious issues directly when they are inside the agreed scope.
5. If more work remains, Codex writes the next batch task packet and repeats.

Do not declare success until Codex has verified the final diff, not just Cursor's summary. If the user asks for a "long task, small steps" workflow, report progress by batch and keep the user informed after each verification point.

Multitask and the long task loop may be combined as dependency waves: parallelize only the ready independent tasks inside a wave, verify that wave, then continue sequentially to the next dependency gate.

For long productization work, define the whole target state once, then execute narrow batches. Each batch should have one observable outcome and one rollback/follow-up decision point. Avoid vague batches such as "optimize the page"; prefer "replace role task cards with backend-driven action queue and verify product/dev/QA roles render different next actions".

If Cursor misses the same requirement or model boundary in two consecutive batches, stop expanding the prompt. Codex should write a short discrepancy review that separates planning gaps from implementation defects, then either shrink the next batch or revise the decision contract before continuing.

## Pitfalls From Real Usage

- "交给 Cursor" means run Cursor Agent when possible, not merely generate text for the user to paste. In Cursor-default workspaces, this behavior applies to coding tasks even when the user does not repeat the phrase.
- Cursor may claim checks passed; Codex must rerun or independently verify critical checks.
- `pnpm` may not be globally installed. Try `npx pnpm <script>` before changing project tooling.
- Network sandboxing may block `npx`; request approval and rerun rather than treating it as a code failure.
- Cursor Agent commands may continue running after useful output. Always poll until the process exits.
- A `/multitask` prefix alone does not prove parallel execution. Cursor may answer or implement directly unless the prompt explicitly requires Task/subagent calls; verify the stream rather than the final claim.
- Some Cursor models can hit quota. Retrying with `composer-2.5` is usually better than stopping or switching to `auto`.
- If Cursor leaves child processes running, inspect process output and stop only the stuck child after confirming Cursor has finished writing its result.
- Keep `.ai-handoff/` concise. Overly long handoffs make Cursor drift.
- If the current worktree already has unrelated modified files, preserve them. Review only the files relevant to the batch and do not revert user or previous-session changes.
- Do not make the user manually shuttle prompts between apps unless automation is blocked.
- Do not assume Cursor's implementation matches the plan; inspect source files and tests.
- Do not leave the final answer at "Cursor has a plan"; the deliverable is implemented code plus Codex verification.
- Do not describe this as a team-wide mandatory AI Delivery Kit review checkpoint.

## Cursor Agent Sandbox/Auth Failures

If `cursor agent` fails with errors such as `SecItemCopyMatching failed -50`, treat it as a Cursor CLI/Agent login, macOS Keychain, or execution-environment mismatch issue. First guide the user through the Cursor CLI Bootstrap above. The failure usually means the process running `cursor agent` cannot read the Cursor credential stored by a previous login.

Preflight must be run in the same environment Codex will use:

```bash
cursor agent status
cursor agent models
```

If this machine has never used Cursor Agent successfully, do not start by asking an administrator for a new handoff process. First make the local CLI usable:

1. Install the `cursor` shell command from the Cursor app command palette, then reopen the terminal.
2. Run `cursor agent --help` to confirm the Agent subcommand exists.
3. Run `cursor agent login` from the same macOS user and execution context Codex will use. Approve the browser login and any Keychain prompt.
4. Run `cursor agent status` and the available model-list command.
5. Only after both pass should Codex invoke `cursor agent --print ...`.

If these commands fail, do not keep retrying `cursor agent --print ...` and do not present it as a business-task failure. Fix install/login first, or fall back to manual handoff.

### Terminal vs Codex Environment Check

If `cursor agent status` and `cursor agent models` pass in the user's normal Terminal or Cursor terminal but fail when Codex invokes the same commands, classify it as a Codex execution-environment credential access issue. The most common cause is that the Codex parent process cannot read the Cursor CLI credential stored in macOS Keychain, even though the user previously logged in from another terminal.

Check and recover in this order:

1. Confirm Codex is using the same macOS user, `HOME`, `PATH`, and `cursor` binary as the working terminal.
2. Run `cursor agent login`, `cursor agent status`, and `cursor agent models` from the same Codex execution path when permitted, and have the user approve any macOS Keychain prompt.
3. If login works only in Terminal but not from Codex, tell the user this is an app authorization / Keychain access boundary, not a Cursor skill or code failure.
4. Use an organization-approved `CURSOR_API_KEY` / `cursor agent --api-key <key>` for non-interactive execution when allowed, or fall back to manual Cursor execution against `.ai-handoff/`.

Follow the current sandbox escalation rules if direct Cursor execution is still appropriate.

If escalation is denied because Cursor Agent may read private repository files and send context to external Cursor services, do not keep retrying or invent a bypass. Explain that this is an execution-environment and data-governance boundary, not a skill failure.

Fallback options:

- Ask the user to run `cursor agent login`, then `cursor agent status` and `cursor agent models` in their normal terminal or Cursor terminal.
- Ask the user to run Cursor manually against `.ai-handoff/current-task.md` and `.ai-handoff/acceptance-checklist.md`, then have Codex review the diff and verify checks.
- Offer to have Codex implement the scoped task locally instead.
- If the user or organization later approves Cursor Agent execution for the repository, resume the normal Golden Path.

Do not confuse Cursor Agent authentication with Codex authorization. If the user can run Cursor in a normal terminal but Codex cannot, the likely boundary is macOS app/Keychain access for the Codex-launched process. If both Terminal and Codex fail, the local Cursor CLI login or organization entitlement is not ready yet.

## Verification Checklist

Use the acceptance checklist plus repo-specific commands. For frontend repos, typical checks are:

```bash
npx pnpm typecheck
npx pnpm lint
npx pnpm test
npx pnpm build
```

Also inspect:

- `git status --short`
- key changed files with `sed` or `rg`
- line counts for files that were supposed to shrink
- any result file Cursor wrote under `.ai-handoff/`
- DTO/API mapping paths when backend and frontend both changed; make sure data actually reaches the UI.
- generated artifacts, lockfiles, and build outputs so accidental churn is visible.

For UI work, verify the actual rendered page with a browser when browser tooling is available. Prefer Playwright or the in-app browser for screenshots and responsive checks. If browser execution needs elevated permissions, request them. If no browser tooling is available, state that visual verification remains for deployment/manual review.

For frontend UX work, acceptance should cover both code quality and user flow:

- key states: empty, loading, ready, error, degraded, and success;
- primary next action is visible without reading documentation;
- fallback/manual paths are valid when the automated path is optional;
- text fits at desktop and mobile widths;
- `lint`, `typecheck`, `test`, and `build` pass unless the repo has a different standard.

## Example User Requests

- "帮我规划 ai-delivery-hub-web 前端重构，交给 Cursor 做"
- "这次你直接让 Cursor 执行，完成后你来验收"
- "Codex 负责方案，Cursor 负责开发"
- "把这个修复下发给 Cursor Agent，别只给我提示词"

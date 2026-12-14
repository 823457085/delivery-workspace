# Changelog

## Unreleased

- Added `draft-mr-workflow` for pushing a newly requested task branch and opening or reusing its draft MR before the first code change.
- Added `dev-self-test-judgment` (SOP Confluence 57531457): from a PRD and/or technical design, judge 研发自闭环, 研测协作, or 测试全验 per sub-item, then one overall conclusion. Routing only selects a rule table once per sub-item; verification tiers live in the tables. Covers per-module rows (not merged to the strictest), WeCom/dashboard display vs business-processing chains, binlog and warehouse-to-display as developer self-test, finance/device/work-order/config/POS/algorithm boundaries, external vs internal and frontend routing, config value without prior same-kind verification, and专项-only output when the request is out of scope.
- Package validation fails when a file named in a skill's required-read section is missing. Record local self-test separately from environment regression, distinguish passed, failed and unexecuted checks, and do not close validation while required checks remain unexecuted.
- Reworked the bug and incident RCA output into a fixed five-block conclusion format — next action, root cause, fix plan, impact scope, and self-test conclusion — with `core/bug-analysis-report-format.md` as the output-format authority. An existing investigation chain is copied verbatim; otherwise it is written to the template. Evidence IDs attach to chain facts, the evidence index, and the cross-issue evidence column. The one-line conclusion does not repeat them. Impact scope is the blast radius of the change.
- Added the Codex and Cursor `mr-title` skill for explicit titles that describe what regular and promotion merge requests deliver.
- Added the Codex and Cursor `git-branch-name` skill to suggest and validate personal and shared task branches from Jira issues or requirement descriptions.
- Consolidated S4a execution, failure handling, and product bug recording into `test-automation-run`. A Hybrid case reports Pass only after both legs pass in the same complete run.
- Consolidated test plan and test case reviews into `test-design-review`, preserving separate G2b decisions and G5 sampling. Both use the shared B1–B13 catalog.
- Archive recognized legacy skill installations during upgrades while preserving edited or unrelated skills.
- Apply the same retired-skill handling on direct uninstall and validate skill references and migration fixtures from the package checks.
- Define single-leg Hybrid execution, consistent full-run status backfill, and read-only post-release verification in the existing skills.
- Added read-only MR review and finding rechecks, a staged-file check for local AI handoffs, project and user template precedence for API handoffs, and verification on the target database version for version-sensitive changes.
- Added a Jira Bug-fix handoff that asks the developer before posting a five-section comment after self-tests pass.
- Added G2a database design requirements for wide- and large-table DDL, SQL decomposition, production read-only evidence for key query decisions, and the benefits and costs of new indexes.
- Added the Codex `mr-review-comments` skill for publishing authorized review findings to GitLab and Codeup merge requests with inline comments, deduplication, and read-back verification.
- Fixed combined Codex and Cursor installation to honor each skill's manifest targets.
- Added the optional async-delivery-reliability skill for evidence-based design and assessment of durable asynchronous delivery, backlog, retries, and recovery.
- Synchronized the technical design template with SOP Confluence page 1212731 (version 4) and aligned S2a authoring, G2a review, and downstream section references.
- Added a Codex and Cursor skill and template for documenting new and changed server APIs for frontend integration, with task-based routing and an Apifox sync step for API handoffs.
- Flattened the package so `kit.yaml` is at repository root.
- Clarified AI Delivery Hub `kit_repo.path: "."` configuration.
- Added the AI Delivery Hub rollout checklist for pilot deployment and validation.
- Added Confluence Markdown publishing, Jira task compliance, and Go service code review skills.
- Added the Raytheon Go service engineering standard and safe Confluence Markdown publishing script.
- Added the team AI collaboration model and mapped business-facing stages to Gate codes.
- Added engineering quality standards for code review, API contracts, DB changes, self-test evidence, and frontend interaction quality.
- Strengthened Codex/Cursor collaboration rules: Cursor-default workspaces use Codex for planning and verification, Cursor Agent for product/test code edits.
- Added Cursor CLI install/login/preflight guidance for Codex-to-Cursor handoff, including `SecItemCopyMatching failed -50` recovery.
- Added Terminal-vs-Codex Cursor Agent credential diagnostics for macOS Keychain authorization mismatches.
- Added the Hub MCP tool boundary: product/QA self-service investigation uses local Codex + `ai-delivery-hub` MCP, while code snapshots and data queries stay Hub-controlled; Bridge/shared executors remain optional/admin paths.
- Strengthened Hub MCP read-only safety: business systems cannot be mutated, side-effect APIs and DML/DDL/admin SQL are forbidden, and only Hub task metadata writes are allowed.
- Strengthened the Jira task compliance skill with field-tested Jira Wiki formatting, Fix Version verification, explicit assignee rules, real issue-link requirements, and three-day executable-task splitting.
- Added the safe promotion merge skill for feature/pre/test/pat/release branch promotion with clean worktrees, merge-direction evidence, verification, and push discipline.
- Strengthened Codex/Cursor handoff preflight so Cursor CLI install/login, model listing, and macOS Keychain errors are diagnosed before implementation handoff.
- Strengthened Confluence Markdown publishing rules with short-link resolution, read-before-write safeguards, and a clearer review-vs-publish boundary.
- Added SOP delivery process rules and governance templates for demand pools, weekly planning, insertion assessment, Jira compliance, configurable release cadence, and iteration retrospectives.
- Added a shared bug and incident RCA evidence standard, Codex/Cursor skill, reusable report template, and execution prompt for code and data investigations.

## 1.0.0

- Introduced AI Delivery Kit as the shared package for public AI rules, templates, prompts, skills, and tool adapters.
- Consolidated earlier delivery-gate resources into the AI Delivery Kit package structure.
- Added Codex and Cursor adapter entrypoints.

---
name: jira-task-compliance
description: Create, revise, or review Haha Vending Jira work items and handle Jira Bug-fix comments. Use for work item descriptions, Fix Version, issue links, Wiki formatting, or when a developer completes a Jira-linked Bug fix and self-tests pass.
---

# Haha Jira Task Compliance

Use this skill to create, revise, or review Jira tasks that connect delivery artifacts to execution work. Prefer the Jira MCP connector when available. Inspect an issue with `jira_get_issue` before changing it; use `jira_update_issue` or `jira_create_issue` only for changes the user requested.

If MCP is unavailable, produce copy-ready Jira titles and descriptions and clearly state which fields still need manual setting.

When a create operation must use a connector that may normalize Markdown, immediately rewrite the final description with the stable Jira update connector, then re-read the issue. Treat the re-read raw `fields.description` as the source of truth, not the create response.

## Naming

Keep the title concrete:

```text
【模块】动作对象/结果
```

Examples:

- Requirement: `【支付】支持北美分期支付`
- Development: `【支付】实现分期订单状态机`
- Test: `【v1.x.x.x】版本功能测试`
- Release: `【发版】2026-03-15 支付分期上线`

Avoid vague words such as `优化`, `调整`, `相关`, and `处理一下` unless the object and outcome are still concrete.

## Required Fields

For a requirement, use these section titles in this order:

```text
*背景/问题*
*目标*
*需求范围*
*验收标准*
*相关文档*
```

For a development task, use these section titles in this order:

```text
*需求来源*
*实现说明*
*交付物*
*影响范围*
*相关文档*
```

For a test task, use these section titles in this order:

```text
*需求来源*
*测试范围*
*测试方式*
*风险点*
*测试结论*
```

For a release task, use these section titles in this order:

```text
*需求列表*
*发版时间*
*回滚方案*
*负责人和值班人*
```

Use the actual Jira issue link in source and related-document sections, for example:

```text
需求：[OSM-95|https://jira.hahabianli.com/browse/OSM-95]。
```

## Jira Wiki Formatting

This Jira instance uses Wiki-style rendering. Write every section title with one leading and trailing asterisk, for example `*实现说明*`.

Do not use `**标题**`: Jira can convert it to `*{*}标题{*}*`, which appears on the page as unwanted braces.

Do not trust Jira create responses for description formatting. Some create connectors convert `*标题*` into `_标题_`. After creating an issue or sub-task, always run a description-only update through the connector that preserves raw Jira wiki text, then re-read and verify the raw description still contains the required section titles exactly.

Prefer one short paragraph per point, separated by a blank line. Do not use Markdown `-` lists in task descriptions unless the user explicitly asks for a list; the renderer can create uneven nesting and indentation.

Avoid route placeholders such as `/buyvideo/{key}` in visible task text. Use business-facing wording such as `buyvideo 视频访问接口` or `访问视频地址`; braces can create awkward line breaks.

Keep wording direct. State the business reason, the changed behavior, and the observable result. Do not add generic process language or implementation detail that is irrelevant to the issue. For data repair or data logic tasks, keep `*实现说明*` to the matching rule, data source, target table/field, and processing boundary; do not paste investigation notes, SQL proof, branch history, or verification logs unless the user asks.

## Version And Scope Consistency

When creating or revising a requirement with development and test tasks:

1. Set or verify that all related issues use the same intended **Fix Version**. A label or a version name written in the description is not a replacement for the Jira `fixVersions` field.
2. Confirm the requirement, development, test, and release scope stay aligned. When countries, regions, providers, rollout scope, or version scope changes, update related tasks in the same request when authorized.
3. Keep task links in the descriptions. Create actual hierarchy or issue links only when the connector exposes the corresponding field; otherwise report the remaining manual action plainly.

If the connector does not expose `fixVersions`, do not claim the version is set. Re-read the issue and report whether its `fields.fixVersions` contains the intended version. Use the authenticated Jira page only if a supported browser connection is available.

Do not add labels to requirements, development tasks, test tasks, or release tasks by default. Labels are only used when the requester explicitly asks for a label-based classification; issue hierarchy, Fix Version, descriptions, and issue links must not be represented by labels.

## Assignee And Task Hierarchy

Set an explicit assignee for every requirement, development task, test task, and release task. Never rely on the project's default assignee. If the user has not identified a responsible person and no unambiguous owner exists in the request, ask before creating the issue.

When a new development or test task clearly belongs to a requirement, create it as a standard Jira `任务` and create an actual Jira issue link to the requirement. Do not make it a sub-task of the requirement by default. Use the project's ordinary association link type, such as `relates to`; use a blocking link only when the task is truly a delivery dependency.

Estimate the implementation or testing effort before creating or revising a task.

1. A single executable development or test task must not exceed three working days.
2. If the work is estimated to exceed three working days, create a standard parent `任务` linked to the requirement and split the executable work into real Jira `子任务` beneath that task. Each sub-task must have a bounded scope, an explicit assignee, and an estimate of no more than three working days.
3. If the available create operation exposes a parent field, create each sub-task directly with that parent. If it does not, create the standard task first, then use Jira `更多` > `转换为子任务` to assign the parent task and verify the parent appears on the issue.
4. If no supported page connection is available for the conversion, report the required conversion as the only remaining manual action. Do not represent a hierarchy with labels or description text.

When a task has no clear requirement source, create it as a standard `任务` with its explicit assignee and stop. Do not invent a requirement link or parent.

### Workbench scheduling when target dates are provided

Apply this guard when creating or checking a DEV parent task that has explicit target start and end dates:

- Calculate the inclusive working-day span from Jira target start `customfield_10109` through target end `customfield_10110`. Saturday and Sunday are rest days and do not count toward the span.
- When the span exceeds three working days, create or ensure requirement-based functional subtasks in consecutive working-day segments of no more than three days. Do not start, end, or assign work on Saturday or Sunday.
- Count technical design, each independently verifiable requirement function, integration/self-test, regression, and delivery preparation as functional slices. Reuse existing children before creating anything.
- Derive every title from the PRD, parent scope, or an existing functional deliverable and keep the normal `【模块】动作 对象/结果` pattern. Never expose mechanical titles such as `【3天进度切片 i/n】`.
- Keep child dates continuous across working days without gaps or overlap; weekend gaps are intentional rest days. Order technical design first, requirement implementation next, and integration/self-test or delivery verification last.
- Search by parent, business scope, date range, and the scheduling marker in the description; reruns must update or reuse the same child instead of creating duplicates.
- Inherit the parent, assignee, and required project fields such as Component. Set the segment start and end dates. Set Fix Version when the subtask screen permits it; otherwise state the inherited version in the description.
- Store the machine-readable scheduling marker in the description, never in the visible title.
- If Jira rejects a required field, inspect create metadata or the returned field error, inherit the corresponding parent value when valid, and read the created issue back. Do not retry blindly.
- When an authorized automation closes an ended functional subtask, follow the project's valid forward transitions, for example `待开始 -> 开发中 -> 测试中 -> 已完成`. Verify completion against its planned result; apply any date-triggered transition only when the corresponding automation is authorized. The DEV parent still requires all child results and delivery evidence before completion.

If the user explicitly asks for only one issue, create only that issue.

For a DEV parent scoped to full delivery, reuse existing solution and implementation subtasks where applicable. Keep design and implementation linked to their verified deliverables.

## Compliance Review

Check in order:

1. Title follows module/action/object-result naming.
2. Issue type is clear: requirement, development, test, or release.
3. Required section titles are present and ordered correctly.
4. A newcomer can understand the task without hidden context.
5. Links to AI Delivery artifacts, PRD, tech design, test plan, release plan, Confluence pages, or Jira source issues are valid when required.
6. `fields.fixVersions` contains the intended version when a version is in scope.
7. Requirement, development, test, and release descriptions describe the same rollout scope.
8. An explicit assignee is present on every created or changed issue.
9. A task with a clear requirement source has an actual Jira issue link to the requirement; a description link alone is insufficient.
10. Every executable development or test task is estimated at no more than three working days. If the scope exceeds three days, the parent task has real sub-tasks and each sub-task meets the three-day limit.

## Before Handoff

After every create or update, re-read every changed issue and check:

1. Required section titles are present and ordered correctly.
2. No `**标题**`, `_标题_`, `*{*}`, or `{*}*` conversion artifacts remain.
3. No unintended Markdown list indentation or route placeholder remains.
4. `fields.fixVersions` contains the intended version when applicable.
5. Scope, links, assignees, hierarchy, and estimates match the requested work.

For issue creation or field updates, report the issue links, the effective Fix Version, and any remaining manual action. Do not claim visual verification if only the API text was inspected.

## Bug 修复后的 Jira 评论

开发人员处理完 Jira 工单对应的 Bug，且自测通过后，在交付时主动询问是否同步处理这张 Jira。根据工单、实际改动和自测证据准备评论草稿，核对 Jira 工单号，向开发人员展示目标工单和拟发布的评论。收到明确确认后，用 Jira 评论接口 `jira_add_comment` 发布一条评论。确认范围仅包括这条评论，状态流转和字段变更各自需要明确授权。

评论沿用 Jira Wiki 格式，按下列顺序填写五项。

```text
*背景*
触发场景、用户看到的问题和预期行为。

*原因*
导致问题的机制及其证据。尚待核实的原因标为待确认。

*方案*
实际采用的修复方式和修复后的行为。已有 MR 或提交时可附链接。

*影响范围*
受影响的服务、页面、接口、业务场景或数据，以及需要复测的边界。

*自测结果*
自测环境和版本、原缺陷复测和关键回归场景的实际结果，以及用例、日志或 CI 等证据。未覆盖的场景写明。
```

发布后回读该条评论，核对工单和五个标题，回报评论链接或 ID。若发布结果不明确，先回读确认是否已写入，再决定是否重试。开发人员尚未确认或 Jira 写入能力不可用时，保留草稿并说明待处理事项。

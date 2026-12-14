---
name: delivery-gate-docs
description: AI Delivery Kit workflow and artifact entrypoint. Use when Codex works on PRD, requirements, prd-self-check, review-minutes, tech-design, frontend technical solution packages, AI Coding context, test-plan, implementation-plan, self-test-report, pr-checklist, test-report, acceptance-record, review checkpoints, R0/R1/G2/G3/G5/G8/G9, 发布后核验, AI Delivery Hub Work Items, AI document revision, or product/dev/test delivery documents. Routes to specialized skills, rules, prompts, and templates.
---

# 需求交付文档（AI Delivery Kit 总入口）

**AI Delivery Kit**: `kit.yaml`

## 包路径解析

先定位 AI Delivery Kit 包根目录，按顺序尝试：

1. 环境变量 `AI_DELIVERY_KIT_ROOT`
2. Codex 安装包：`${CODEX_HOME:-$HOME/.codex}/ai-delivery-kit`
3. 当前仓库根目录存在 `kit.yaml`
4. 当前仓库下 `ai-delivery-kit`
5. 当前仓库同级 `../ai-delivery-kit`
6. 本机常见路径 `$HOME/WorkSpace/raytheon/ai-delivery-kit`

后续所有 `core/`、`artifacts/templates/`、`prompts/`、`guides/` 路径都相对这个包根目录。找不到时先说明缺少 AI Delivery Kit 规范源，不要凭记忆编造模板。

推荐团队成员通过安装器安装完整规范源：

```bash
./install.sh codex --validate
./install.sh codex --write-codex-agents /path/to/workspace
```

## 路径

| 类型       | 目录                                     |
| ---------- | ---------------------------------------- |
| 规范       | `<AI_DELIVERY_KIT>/core/`                |
| 模板       | `<AI_DELIVERY_KIT>/artifacts/templates/` |
| 结构化契约 | `<AI_DELIVERY_KIT>/artifacts/schemas/`   |
| 提示词     | `<AI_DELIVERY_KIT>/prompts/`             |
| 指南       | `<AI_DELIVERY_KIT>/guides/`              |

## 专项 Skills

| Skill                       | Gate                                                                    |
| --------------------------- | ----------------------------------------------------------------------- |
| prd-prototype-challenge     | R1a/R1b                                                                 |
| tech-design-coverage-review | G2a                                                                     |
| frontend-tech-solution      | S2a/G2a 前端技术方案；按需生成专项方案包和准出参考                      |
| test-design-review          | G2b 方案/用例分阶段审核及 G5 用例抽查                                   |
| test-cases-generate         | S2b                                                                     |
| test-automation-run         | G3 通过后的 S4a 执行、失败诊断和缺陷登记                                |
| self-test-coverage-check    | G3                                                                      |
| dev-self-test-judgment      | 需求评审：研发自闭环 / 研测协作 / 测试全验                              |
| codex-cursor-handoff        | 开发协作；Cursor-default workspace 中代码修改默认使用                   |
| bug-root-cause-analysis     | 线上 BUG、故障、批量问题的代码/数据证据链与根因分析；输出五块结论式结构 |

前端技术方案的生成和修订（含 S2a/G2a）一律交给 `frontend-tech-solution`，按该技能确定版式。当前技能仅补充适用的覆盖和签审要求。

## 阶段 → 模板 → 提示词

| 阶段                       | 模板                                   | 提示词                                               |
| -------------------------- | -------------------------------------- | ---------------------------------------------------- |
| S0                         | PRD.md                                 | prompts/S0-PRD.md                                    |
| R0 自检                    | prd-self-check.md                      | prompts/R0-prd-self-check.md                         |
| R1a/R1b                    | dev/qa-prd-review.md                   | R1a/R1b + prd-prototype-challenge                    |
| S1                         | review-minutes.md                      | S1-review-minutes.md                                 |
| S2a / G2a 后端或全栈主方案 | tech-design.md（SOP 技术评审文档模板） | S2a-tech-design.md / tech-design-coverage-review     |
| S2a / G2a 前端技术方案     | 按 frontend-tech-solution 选择         | frontend-tech-solution / tech-design-coverage-review |
| S2b                        | test-plan.md                           | S2b-test-plan.md                                     |
| S2b                        | test-cases.md                          | S2b-test-cases.md                                    |
| 编码执行 / G3              | implementation-plan.md                 | prompts/G3-implementation-plan.md                    |
| 编码执行 / G3              | self-test-report.md                    | S3-self-test-report.md                               |
| 编码执行 / G3              | pr-checklist.md                        | 模板直填                                             |
| 验收发布 / G5              | test-report.md                         | S4-test-report.md                                    |
| 验收发布 / G5              | acceptance-record.md                   | S5-acceptance-record.md                              |
| G8                         | release-plan.md                        | prompts/G8-release-plan.md                           |
| G9                         | outcome-review.md                      | prompts/G9-outcome-review.md                         |

## 执行

1. 先按“包路径解析”定位 `<AI_DELIVERY_KIT>`。
2. 读取对应 `prompts/*.md`、`artifacts/templates/*.md`，必要时读取 `core/gates.md` 与 `core/gate-policy.md`。涉及具体业务仓库且采用仓库 profile 时，按 `core/repo-extension-standard.md` 从已核对的提交发现本仓规则和检查表；不执行 profile 声明的检查。
3. 编写或修订后端或全栈主方案时，使用 `prompts/S2a-tech-design.md` 和 `artifacts/templates/tech-design.md`。先核实受影响场景的代码与运行证据，再对照已确认的目标找出关键差距。以差距为依据比较路径、拆解行动、处理风险并设计验收，最后回填摘要。已有专项材料可在对应章节引用，篇幅按变更复杂度调整。
   评审使用 `tech-design-coverage-review`，核对模板、输入和证据，并沿现状、目标、差距、实施路径、风险和验收抽查关键改动。
4. 前端方案按 `frontend-tech-solution` 生成，默认使用团队 Confluence 最新模板输出单篇。仅在用户当次明确要求前端专项产物包时进入四文档流程；全栈主方案可在 §4.5、§7、§10 引用已提供的适用前端材料。
5. 生成或修订中文文档，沿用原需求编号。
6. 输出自检：覆盖率、问题数、未满足项、风险。
7. 提醒：须人工 Gate 签字。

### 线上 BUG / 事故分析

当任务目标是解释线上 BUG、事故或问题清单的成因时，调用 bug-root-cause-analysis；以 core/bug-analysis-evidence-standard.md 为分类与证据权威，以 core/bug-analysis-report-format.md 为输出格式权威，使用 artifacts/templates/bug-analysis-report.md 和 prompts/bug-root-cause-analysis.md。产出固定为「下一步动作 → 问题原因 → 修复方案 → 影响范围 → 自测结论」五块，下一步动作置顶。不要仅凭工单标签或描述统计根因。

### 发布后核验

当用户要确认是否上线、目标版本是否在运行、配置是否生效或业务是否通过时，用 `artifacts/templates/release-plan.md` §9 记录核验。先锁定实际环境、发布范围、目标版本和观察窗口，再用可访问的只读证据核对发布记录、实例版本、配置生效、关键场景及监控结果。每项引用观察时间和证据。取不到关键材料时，写明待核验项、负责人及所需证据，并继续已授权的其他核验。将该记录提供给发布负责人，供 G9 复盘引用。

## AI Delivery Hub / MCP Work Item

当用户要求处理 AI Delivery Hub Work Item 时：

1. 优先使用 `ai-delivery-hub` MCP 工具读取 work item。
2. 按 instruction、review_pack、findings 和 artifact base hash 修订。
3. 只提交 Draft Revision，不发布正式文档，不写 Confluence。
4. 执行过程中按 MCP 能力上报进度；MCP 不可用时不要假装成功。
5. 修订内容仍必须对齐 AI Delivery Kit 对应评审检查点与模板。

当用户通过 Hub 发起复杂数据分析、数据排查或代码/数据联合分析时：

1. 默认采用 `local_codex` 模式：本地 Codex 只配置 `ai-delivery-hub` MCP。
2. 使用 Hub MCP 获取 `run_id`、任务上下文、只读代码快照、受控数据查询能力、进度回传和结果提交。
3. 不要求产品、测试用户本地 clone 代码仓库、安装 `wework-sql`、配置 SQL 凭证、安装或运行 Local Bridge。
4. 如果 Hub MCP 暴露的代码快照或数据工具不可用，应报告为 Hub/平台能力缺口，请管理员补配置；不要把它伪装成用户本机环境问题。
5. 共享执行器、Bridge 或未来管理员托管工具只属于管理员/托管执行路径，不进入产品/测试个人安装提示词。
6. 业务系统和外部系统只能只读：不得发送消息、增删改数据、调用可能触发写入或副作用的 HTTP/API/浏览器操作，也不得执行 DML/DDL/admin/transaction/locking SQL。
7. 唯一允许写入的是 Hub 任务元数据，例如进度、澄清问题、最终分析结论和执行摘要。

详细边界见 `core/hub-mcp-tool-boundary.md`。

## 约束

- G2 PRD 覆盖率 MUST 100%。
- R0 Fail/Partial MUST 说明证据、问题解释、影响、改进方向。
- G3 P0 TC 覆盖率 MUST 100%。
- 不得编造 Pass/覆盖率。
- 不得跳过 Gate。
- 不得把本地 AI 便利流程当成评审检查点强制项。

本地文档须依据材料和代码证据，注明待确认事实。发布、修改 Jira 或部署须有用户授权，执行后回读结果。

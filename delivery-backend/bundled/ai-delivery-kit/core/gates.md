# 门禁标准（完整检查表）

> 审核人 AI 预检：`prompts/gate-review.md`。公共流水线/Agent 审核见 `core/ai-gate-engine.md`。

---

## 业务阶段映射

| 业务阶段     | 页面展示建议        | 对应 Gate        | 准出责任                           |
| ------------ | ------------------- | ---------------- | ---------------------------------- |
| 产品需求设计 | 需求审核 / 需求评审 | R0、R1a、R1b、G1 | 产品负责人、研发负责人、测试负责人 |
| 技术方案设计 | 方案审核            | G2a、G2b         | 研发负责人、测试负责人、产品       |
| 编码执行     | 提测准入 / PR 准备  | G3               | 代码 Owner、研发负责人、测试负责人 |
| 验收发布     | 验收准出 / 上线复盘 | G5、G8、G9       | 测试负责人、产品负责人、发布负责人 |

平台和团队沟通 SHOULD 使用业务阶段名称；规则、报告、自动化系统 MAY 使用 Gate Code 做精确定位。

---

## 需求上游

### G0 · Opportunity Brief

| 检查项               | Pass |
| -------------------- | :--: |
| 有真实来源与原始证据 |      |
| 描述问题而非仅方案   |      |
| 目标用户明确         |      |
| AI 已查重            |      |
| 产品 Owner 明确      |      |

签字：产品负责人 · 模板：`artifacts/templates/opportunity-brief.md`

### PDF-G1 · Discovery Report

| 检查项                     | Pass |
| -------------------------- | :--: |
| 痛点有访谈/数据/反馈证据   |      |
| 目标指标与「为什么现在做」 |      |
| 已讨论替代方案             |      |
| AI 反方观点已记录          |      |

签字：产品负责人 · 模板：`artifacts/templates/discovery-report.md`

---

## 交付主线

### R0 · PRD

| #     | 检查项                                                         | Pass |
| ----- | -------------------------------------------------------------- | :--: |
| R0-1  | 核心章节齐全（artifacts/templates/PRD.md）                     |      |
| R0-2  | 每条 US ≥1 可测试 AC                                           |      |
| R0-3  | In/Out Scope 清晰                                              |      |
| R0-4  | EX ≥5 或 N/A                                                   |      |
| R0-5  | EX/NFR 有 ID                                                   |      |
| R0-6  | CL 与 AC 对应                                                  |      |
| R0-7  | 单迭代可交付                                                   |      |
| R0-8  | 无敏感信息                                                     |      |
| R0-9  | 有指标时 §3.5 埋点非空                                         |      |
| R0-10 | 中高风险 §3.7 灰度非空                                         |      |
| R0-11 | 有 UI 时 §4 PG/UI 页面索引非空                                 |      |
| R0-12 | `prd-self-check.md` 非空，且 Fail/Partial 项解释充分           |      |
| R0-13 | PRD 五层结构完整：人读层、AI 读层、行为层、UI 层、验收层       |      |
| R0-14 | 原子项有来源或“待评审确认”，未把推断写成事实                   |      |
| R0-15 | 场景模板已选择且关键内容完整，或明确 N/A                       |      |
| R0-16 | 导出、埋点、通知、操作日志、多端适配等涉及项已明确或说明不涉及 |      |
| R0-17 | 设计/外部依赖有负责人、当前状态和是否影响产品准出              |      |
| R0-18 | 产品准出结论为通过，无阻断待确认                               |      |

签字：研发负责人 + 测试负责人 · 自检模板：`artifacts/templates/prd-self-check.md`

### R1a · 开发预研

R1a-1~9：按时、摘要≥200字、问题≥5、原型审查、Q 可追溯、非敷衍、AI 元信息、每个 Q 有问题解释/影响/改进建议、R1a 澄清率统计。
Blocker/Major 澄清率目标 ≤10%；>20% Fail；P0 主流程存在未确认 AC/BR/FR/SR/PERM/EX 时 Fail。
签字：产品 · Skill：`prd-prototype-challenge`

### R1b · 测试预研

同 R1a + 可测性分析表非空。每个 Q 必须说明为什么不可测或有风险、影响范围、改进建议，并统计 R1b 澄清率。
签字：产品 + 测试负责人

### G1 · 需求评审

G1-1~G1-9：范围、AC、排期、产品准出闭环、场景模板和涉及项规则完整、**Q-xxx 全部 Close**；R1 去重后 Blocker/Major 澄清率 ≤10% 或 ConditionalPass 问题已在 `review-minutes.md` 明确关闭。
签字：产品 + 开发 + 测试

### G2a · 技术方案

G2a-1~G2a-11：按 [技术评审文档模板](../artifacts/templates/tech-design.md) 核对章节、引用版本与适用范围。§10 覆盖率 100%、Gap=0，评审记录至少抽查 3 条需求细节。
§2 对齐产品准出和 G1 范围。抽查现状证据、可验收目标和关键差距，核对差距能追到 §4 的选定路径、§8 的实施顺序及 §7 的验证项。§4 和 §10 回应场景模板与涉及项规则，适用性和 N/A 依据须明确。
§6 核对风险触发条件、影响、处置和剩余风险。拟接受的风险应有明确边界、接受人及复核条件，阻断或豁免按 Gate 判定规则执行。
涉及接口、DB、前端时，分别对照 [api-contract-standard.md](api-contract-standard.md)、[db-change-standard.md](db-change-standard.md)、[frontend-quality-standard.md](frontend-quality-standard.md) 核查 §4.3–§4.5。按适用范围核查 §4.6 异步状态与补偿、§4.7 非功能要求与可观测性、§6 阻断项关闭证据及 §9 灰度、回滚和在途处理。

数据库设计按 `db-change-standard.md` §2.1 识别触发项。核对 §4.4 的表规模、DDL 必要性和影响、关键查询设计与生产取证、索引收益与代价，以及 §7 验证和 §9 DDL 处置。命中 [Gate 判定规则](gate-policy.md) 中的数据库专项阻断条件时，G2a 判定 Fail。
签字：研发 Leader · Skill：`tech-design-coverage-review`

### G2b · 测试方案

**Normative 顺序**：**① test-plan（策略）→ ② test-cases（用例）**；G2b Pass 须 **两阶段均通过**。

G2b-1~G2b-12：AC 追溯、PRD 矩阵 100%、边界、方案改动点；test-plan §3.2 规划与 §8 矩阵；test-cases 落实 §2–§6 与 §8 一致。
接口契约、DB 变更、前端关键状态、产品场景模板和涉及项规则必须有专项测试覆盖或明确 N/A。

| 阶段         | Skill                | 输入                               |
| ------------ | -------------------- | ---------------------------------- |
| **A · 方案** | `test-design-review` | `@test-plan.md`（可无 test-cases） |
| **B · 用例** | `test-design-review` | `@test-cases.md` + `@test-plan.md` |

签字：测试 Leader + 产品

### G3 · 提测准入

G3-1~G3-11：implementation-plan 清晰、pr-checklist 完整、P0 TC 覆盖率 100%、自测证据可抽查、CI/静态检查通过或说明例外。
涉及代码/MR 时，必测范围的单元测试、Bug Fix 复现用例、单测命令/CI/覆盖率和缺测例外说明按 [unit-test-standard.md](unit-test-standard.md) 审核。
MR 说明、变更范围、权限/幂等/错误处理/可观测性按 [code-review-standard.md](code-review-standard.md) 审核；自测证据质量按 [self-test-evidence-standard.md](self-test-evidence-standard.md) 审核。
签字：测试负责人 · Skill：`self-test-coverage-check`

### G5 · 验收准出

test-report 结论可信；P0 100% Pass；无 open **High** 级遗留缺陷（缺陷等级与 test-cases.csv 枚举一致）；acceptance-record 中 CL 100% Pass。
执行明细与 **test-cases.md** ID / 追溯列一致；策略与专项验证与 test-plan §9–§10 对齐。
签字：产品负责人 + 研发负责人 + 测试负责人

---

## 研发发布

### Backlog 拆解（Sprint Ready）

Story 有 AC；粒度 ≤1–2 人日；依赖清楚；Agent 范围标明。
模板：`artifacts/templates/jira-story.md`

implementation-plan、self-test-report、pr-checklist 统一纳入 G3 提测准入；代码评审与 CI 结果作为 G3 的证据，不再单独设置对外 Gate。

### G8 · Release Ready

灰度、回滚、监控、Release Notes、客户文案审核。
模板：`artifacts/templates/release-plan.md`

---

## 复盘闭环

### G9 · Outcome Review

指标对比、反馈、后续动作、知识库更新。上线后 2–4 周内。
模板：`artifacts/templates/outcome-review.md`

---

## 驳回升级

| 次数 | 处理                |
| ---- | ------------------- |
| 1    | 24h 内修订重提      |
| 2    | 48h + 负责人 1:1    |
| 3    | 升级产品/研发负责人 |

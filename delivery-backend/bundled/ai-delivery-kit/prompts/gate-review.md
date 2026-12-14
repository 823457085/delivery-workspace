# Gate 预检提示词（R0–G5）

| 项           | 内容                              |
| ------------ | --------------------------------- |
| 用途         | 审核人签字前用 AI 做合规预检      |
| 检查表权威源 | [core/gates.md](../core/gates.md) |
| 原则         | AI 输出预检意见，**不能代替签字** |

---

## R0 · PRD（研发负责人 + 测试负责人）

```
你是研发交付门禁审核人。请对 @PRD.md 和 @prd-self-check.md 做 R0 预检，
对照 ai-delivery-kit/core/gates.md 的 R0 检查表逐项 Pass/Fail。

额外检查 AI 友好（core/ai-friendly.md）：
- BG/OBJ/SCOPE/RISK/US/BR/FR/SR/PERM/EX/AC/PG/UI/NFR/CL/EVT ID 齐全
- 有 UI 时 §4 含 Figma AI 链接 + 页面索引 PG-xxx
- 有指标需求时 §3.5 埋点非空
- §3.6 导出、埋点、通知、操作日志、多端适配等涉及项明确或 N/A 有依据
- §5.0 场景模板选择正确且关键内容完整
- §5.5 产品准出结论为通过，无阻断待确认
- prd-self-check.md 中所有 Fail / Partial 是否解释充分

输出：
## R0 预检：通过 / 不通过
| R0-x | 结果 | 原文/原型证据 | 问题解释 | 评审影响 | 改进方向 | 是否阻塞 |

要求：
- Fail / Partial / Pass with Warning 不得只写一句话
- 必须说明为什么不通过
- 必须说明对产品、开发、测试、上线或验收的影响
- 必须给出可执行改进方向
- 自检报告解释不充分时，R0-12 判 Fail

必须修复项 / 建议优化项
不要代替人工签字。
```

---

## R1a · 开发预研（产品）

```
按 prd-prototype-challenge 标准对 @dev-prd-review.md 做 R1a 预检，
对照 core/gates.md R1a 检查表，输出 R1a-1~9 及通过/不通过。
检查每个 Q-xxx 是否包含问题解释、影响、改进建议、是否 Block G1。
检查 R1a 澄清率是否已统计；Blocker/Major 澄清率 >20% 或 P0 主流程存在未确认核心规则时判不通过。
```

---

## R1b · 测试预研（产品 + 测试负责人）

```
对 @qa-prd-review.md 做 R1b 预检，对照 core/gates.md R1b 检查表，
含可测性分析是否具体、问题是否≥5且引用 ID。
检查每个 Q-xxx 是否包含问题解释、影响、改进建议、是否 Block G1。
检查 R1b 澄清率是否已统计；Blocker/Major 澄清率 >20% 或 P0 主流程存在未确认核心规则时判不通过。
```

---

## G1 · 评审纪要（产品 + 开发 + 测试）

```
请对 @review-minutes.md、@PRD.md、@dev-prd-review.md、@qa-prd-review.md 做 G1 预检。
检查 G1-1~9、Q-xxx 是否关闭、产品准出闭环是否 Closed、是否跳过 R1、排期是否合理。
检查 R1 去重后 Blocker/Major 澄清率是否 ≤10%；若 >10%，必须在 review-minutes 中逐条关闭。
输出：通过 / 有条件通过 / 不通过 + 必须修复项。
```

---

## G2a · 技术方案（研发 Leader）

```
按 tech-design-coverage-review skill 审核 @tech-design.md @PRD.md @review-minutes.md。
用 artifacts/templates/tech-design.md 检查结构与版本，对照 core/gates.md 和 core/gate-policy.md 判定 G2a。
核对 §2/§3 的现状证据、确认目标和范围、关键差距及依赖。沿差距核对 §4 的选定路径、依据和专项设计，§8 的前置验证与实施顺序，以及 §7 的验收场景和通过标准。
检查 §5 的口径和假设确认、§6 的风险处置、剩余风险接受条件与阻断项关闭证据，以及 §9 的灰度与回滚。
§10 本期需求逐条链接设计及验证项，覆盖率 100%、Gap=0。至少抽查 3 条已确认的需求细节。缺 PRD 或 G1 纪要时，标记覆盖率待核验并列出文档内可确认的问题。
```

---

## G2b · 测试方案（测试 Leader + 产品）

**Normative 顺序**：**① test-plan（策略）→ ② test-cases（用例）**；G2b Pass 须 **两阶段均通过**。

### G2b 阶段 A · test-plan（可无 test-cases）

```
按 test-design-review 阶段 A 审核 @test-plan.md @PRD.md @review-minutes.md @tech-design.md
或对照 core/gates.md G2b：§3.2 规划索引、§8 覆盖 100%、Trace_AC = 100%、§1.5 M/R/H 与 §1.6 执行清单、§9/§10 方案改动点与专项。
额外检查边界目录 B1–B13 在方案层已规划 TC；接口/DB/前端/产品场景/涉及项有 TC 或明确 N/A。
无 test-cases 时不判「与 test-cases 不一致」类 Fail。
```

### G2b 阶段 B · test-cases（须 test-plan 已定稿）

```
按 test-design-review 阶段 B 审核 @test-cases.md @test-plan.md @PRD.md @tech-design.md
检查 Markdown 15 列、§0.7 追溯、§8 与 test-plan §8 一致、§3.2 规划已落实及 Coverage_PRD = Trace_AC = 100%。CSV 按测试用例模板核对。
test-plan §8 有 TC 但 test-cases 缺失 → 不通过。
输出：阶段 A / 阶段 B 分别结论；**G2b 总结论** = 两阶段均 Pass 才通过。
```

---

## G3 · 提测准入（研发负责人 + 测试负责人）

```
按 self-test-coverage-check skill 审核 @implementation-plan.md @self-test-report.md @pr-checklist.md @test-cases.md @test-plan.md。
implementation-plan 须清楚，PR checklist/CI 须有结果。
P0 清单以 test-cases.md（G2b 已定稿）为准：P0 覆盖率须 100%，Fail = 0，每条 P0 Pass 须有证据；TC ID、需求编号、Coverage、自动化测试编号与 test-cases 同行一致。
self-test-report 元信息须含 test-cases 版本。
若涉及代码/MR，必须同时对照 core/unit-test-standard.md 审核：必测范围是否补单测、Bug Fix 是否有复现用例、单测命令/CI/覆盖率是否可追溯，缺测例外是否有风险和关闭计划。
同时对照 core/code-review-standard.md 和 core/self-test-evidence-standard.md 审核：MR 说明、变更范围、产品场景模板和涉及项规则、权限/幂等/错误处理/可观测性、证据质量、未覆盖例外是否完整。
```

---

## G5 · 验收准出（测试 + 产品 + 研发）

```
对 @test-report.md 和 @acceptance-record.md 对照 @test-plan.md、@PRD.md 做 G5 预检：
P0 Pass 100%、缺陷闭环、CL Fail = 0、staging 演示项齐全。
抽查接口契约、DB/数据验证、前端关键状态、产品场景模板、涉及项规则和自测证据是否按 test-plan 完成。
对照 core/gates.md G5 检查表逐项输出。
```

---

## G8 · 发布（发布负责人）

```
对 @release-plan.md 对照 @test-report.md 做 G8 预检：灰度、回滚、监控、Release Notes。
```

---

## G9 · 复盘（产品负责人）

```
对 @outcome-review.md 对照 @PRD.md 目标指标做 G9 预检：指标对比、后续动作、知识库更新。
```

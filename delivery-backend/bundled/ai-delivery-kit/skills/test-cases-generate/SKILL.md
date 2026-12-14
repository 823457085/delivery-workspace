---
name: test-cases-generate
description: Generate test-cases.md from PRD, review-minutes, tech-design, and test-plan after plan §3.2/§8 are ready. Includes per-case automation scoring (附录 C) and 是否自动化/自动化方式 columns. Use when authoring 测试用例, test-cases, S2b 用例编写, 根据需求生成用例, CSV 工作稿导出前, or implementing test-plan §3.2 into executable cases.
---

# 测试用例生成（S2b · 测试）

## 何时使用

- **`test-plan.md` 已完成**（含 §3.2 用例规划索引、§8 PRD 覆盖度矩阵）后，生成或修订 `test-cases.md`
- 测试负责人 / 测试 AI 将 **需求 + 方案** 落实为 **15 列可执行用例**（含自动化评分与意图列）
- 导出 `test-cases.csv` 或维护 `cases.json` **之前**的工作稿编写

## 与相邻 Skill 的分工

| 阶段                            | 产物                                         | Skill                                                                          |
| ------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------ |
| 策略规划                        | `test-plan.md`                               | `delivery-gate-docs` + `prompts/S2b-test-plan.md`；`test-design-review` 阶段 A |
| **用例编写（本 Skill）**        | **`test-cases.md`**                          | **`test-cases-generate`**                                                      |
| 用例审核                        | 同上                                         | `test-design-review` 阶段 B                                                    |
| 自动化试跑与沉淀（G3 后 · S4a） | pytest 脚本、§7 和 `automation-readiness.md` | `test-automation-run`                                                          |

**Normative**：不得跳过 test-plan 直接凭空写用例；TC-xxx、需求编号、Coverage、优先级须与 test-plan **§3.2 / §8** 一致。

## 必填输入

1. `@PRD.md`（US / AC / EX / NFR / CL）
2. `@review-minutes.md`（本期 US 范围）
3. `@test-plan.md`（**§1 范围、§3.2 规划索引、§8 覆盖矩阵、§9–§10 专项**）
4. `@tech-design.md`（§3 影响范围、§4 接口/DB/前端变更）
5. 可选：`@prototype-notes.md`（页面/状态/字段）
6. 可选：现有 `test-cases.md`（修订模式）
7. 可选：历史 `cases.json` / 用例库（AI认知负担加分、相似 TC 参照）

## 执行步骤

### Step 1 · 读取规划基线

从 `test-plan.md` 提取并**不得改名**：

- **§3.2 用例规划索引**：TC-xxx、需求编号、Coverage、用例优先级、拟写入章节、用例标题（规划）、**计划自动化**
- **§8 PRD 覆盖度矩阵**：每个 PRD Item 的目标 TC、追溯列、状态
- **§1.5 M/R/H**：M → 须在 §2–§5 **修订步骤**；R → §6 回归引用；H → **不得**在本文件编造步骤（仅 test-plan §1.6）

若 test-plan §3.2 / §8 不完整或 Gap>0，**停止生成**，提示先补 test-plan。

### Step 2 · 导出本期需求集合 P

```
P = { US-xxx } ∪ { AC-xxx } ∪ { EX-xxx } ∪ { NFR-xxx }
```

范围以 `review-minutes.md` 本期 US 为准，与 test-plan §8 一致。

### Step 3 · 按模板章节编写用例（15 列）

输出须与 `artifacts/templates/test-cases.md` 结构一致：

| test-plan §3.2「拟写入章节」 | test-cases 章节     |
| ---------------------------- | ------------------- |
| §2                           | §2 用例矩阵（功能） |
| §3                           | §3 边界与异常专项   |
| §4                           | §4 接口 / 数据专项  |
| §5                           | §5 前端状态专项     |
| §6                           | §6 回归范围         |

**15 列**（见 template §0.1）：用例编号、需求编号、测试类型、用例标题、前置条件、执行步骤、预期结果、用例优先级、**自动化评分**、**是否自动化**、**自动化方式**、自动化测试编号、Status、Owner、Coverage。

**§0.7 追溯（Normative）**：

- **需求编号**：仅 `AC-xxx` / `US-xxx`；禁止 EX-/NFR-；禁止留空
- **Coverage**：仅 `EX-xxx` / `NFR-xxx` 或空；禁止 AC-/US-
- **用例标题**：`一级模块-二级模块-功能名`
- **步骤/预期**：`;` + 换行分隔；异常场景须写**错误数据构造方法**
- **预期结果**：须含接口字段/页面/DB/权限等**正确性验证**，禁止仅写「操作成功」
- **Status**：固定 `Approved`；**Owner** 留空
- **P0**：核心主链路、高风险、资金/权限/状态机；每条 **AC ≥1 条 P0**
- **自动化测试编号**：生成阶段 **Must 留空**（**G3 后 S4a** 由 run skill 回填）

对照 `core/boundaries.md` B1–B13：有 UI/输入/接口时须在 §2–§3 有对应用例或 test-plan §8 标 N/A。

对照 `tech-design.md`：接口/DB/前端变更须在 §4–§5 或 §2 有 TC，或矩阵 N/A。

### Step 3.5 · 自动化适用性评分与意图初填（Normative）

对 §2–§6 **每一行**（§6 与 §2–§5 同 TC 去重后仍须与主行 **评分/意图一致**）：

1. **六维子分**：按 template **附录 C.2** 对可断言性、执行路径清晰度、环境/数据可控性、稳定性、类型/章节匹配、AI认知负担各打 0–100
2. **加权总分**：按 **附录 C.3** 公式计算 **自动化评分**（0–100 整数）  
   `30% + 25% + 20% + 15% + 5% + 5%` → 可断言性 / 执行路径 / 环境数据 / AI认知负担 / 稳定性 / 类型章节
3. **档位**：派生 `automation_tier` A/B/C（写入 `cases.json`，可不占 Markdown 列）
4. **是否自动化 / 自动化方式**：按 **附录 C.4** 初填；继承 test-plan §3.2「计划自动化」
5. **回归行**：与 §2–§5 主行保持相同 TC 的评分与意图（或注明「同 §x TC-xxx」）

**输入参照**：

| 输入                             | 用途                         |
| -------------------------------- | ---------------------------- |
| test-plan §3.2 计划自动化        | 基线 Y/N                     |
| 拟写入章节 / 测试类型            | 自动化方式推断               |
| tech-design 的接口契约和前端交互 | 可断言性、路径、类型匹配     |
| prototype-notes                  | UI 路径、文案                |
| 历史 cases.json / 用例库         | AI认知负担加分（附录 C.2.6） |

**硬规则（生成阶段自检）**：

- P0 + 评分 ≥70 → 默认 `是否自动化=Y`
- 评分 <40 → 不得标 `Y`（除非拆 case 后重算）
- AI认知负担子分 <35 → 不得单独标 `自动化方式=UI`
- 与 test-plan 计划自动化 不一致的降级 → 记入 §10 说明
- **禁止**填写「自动化测试编号」

### Step 4 · 编写 §1 用例范围

摘要 test-plan §1.3–§1.8（A 新需求、B 回归 M/R/H、Out Scope、环境数据），与 plan 保持一致。

### Step 5 · 编写 §8 PRD 覆盖度矩阵

- 须与 **test-plan §8 逐项一致**（同一 PRD Item、同一 TC-xxx、同一追溯列）
- 显式输出：`|P|`、Covered、**Coverage_PRD %**、`|AC|`、AC 有 ≥1 P0 数、**Trace_AC %**
- **Coverage_PRD = 100%**、**Trace_AC = 100%** 为生成完成硬门槛

### Step 6 · §7 执行记录

生成阶段 **留空或仅占位**；不得编造 Pass/Fail（执行在 test-report / 测试管理系统）。

### Step 7 · §10 覆盖自检

填写 template §10，含：

- 自动化适用项已标记
- 自动化评分与意图一致
- G2b 人工定稿完成 → 生成阶段填 **Partial**（待 G2b）

### Step 8 · 生成后自检

生成完成后，**Must** 按 `test-design-review` 的阶段 B 规则做一次自检（可同会话），修订至 Gap=0 后提交用例审核。

可选：同步输出 `cases.json` 草案（含 `automation_score`、`automation_intent`、`automation_type`、`automation_tier`）。

## 输出格式

- 完整 `test-cases.md` Markdown，章节顺序与 template 一致
- 中文；ID 与 PRD / test-plan **扁平编号**（如 `AC-001`，非 `US-001-AC-001`）
- 可选：说明 P0 条数、Coverage_PRD、Trace_AC 统计；`是否自动化=Y` 条数 / Manual 条数

## 禁止

- 自造 test-plan §3.2 / §8 中不存在的 TC-xxx
- 修改已规划 TC ID、需求编号或 Coverage
- 为 **H · 用例待补充** 模块编造 15 列步骤
- 在 §7 或步骤中填写虚假执行结果
- 需求编号与 Coverage 混列（见 template §0.7.6）
- 用例仅存在于 Excel/禅道而不同步到 Markdown
- 生成阶段填写「自动化测试编号」
- 无附录 C 依据随意填自动化评分满分

## 模板与规范

- 模板：`artifacts/templates/test-cases.md`（§0.8、**附录 C**）
- 提示词入口：`prompts/S2b-test-cases.md`
- 覆盖公式：`core/coverage.md` §7.2–§7.3
- CSV 导出：template 附录 A（P0→High、P1→Normal、P2→Low；含自动化三列）
- cases.json：`artifacts/schemas/cases.json.example`

# 测试方案覆盖度审核（G2b 阶段 A）

## 何时使用

- 审核 `test-plan.md` 是否覆盖 PRD、常见边界测试、**tech-design 改动点**
- Gate **G2b** 策略层，可在 `test-cases.md` 尚未产出时完成本阶段审核
- 审核人：测试负责人 + 产品

`test-cases.md` 由 `test-cases-generate` 编写。阶段 B 按[用例审核](case-review.md)核对与 test-plan §8 矩阵的一致性。

**Normative**：G2b 分两阶段——**先**审 test-plan（可无 test-cases），**后**审 test-cases（须对照 test-plan §3.2 / §8）。

## 必填输入

1. `@PRD.md`
2. `@review-minutes.md`（本期 US）
3. `@test-plan.md`（含 §8 PRD 覆盖度矩阵、§3.2 用例规划、§11 待 test-cases 后填写）
4. `@tech-design.md`（影响范围、接口、回归面）
5. 可选：已有 `@test-cases.md` 时用于交叉核对

## 审核流程

### Step 1 · PRD 覆盖度

同 tech-design 审核：导出 US/AC/EX/NFR/CL 清单，对照 test-plan **§8** 矩阵：

| 检查         | 标准                                                                   |
| ------------ | ---------------------------------------------------------------------- |
| §8 矩阵存在  | 须列出 P 中每一项                                                      |
| 列结构       | 含 PRD Item、类型、摘要、TC-xxx、**追溯列**（需求编号/Coverage）、状态 |
| Gap = 0      |                                                                        |
| Coverage_PRD | 100%                                                                   |
| Trace_AC     | 每条 AC ≥1 条 P0 TC                                                    |
| §3.2 索引    | 每条 TC 有 用例编号、需求编号、优先级；符合 test-cases §0.7            |
| §11 自检     | 与 test-cases 的一致性项可留到阶段 B 填写                              |

### Step 1.5 · 与 test-cases 交叉核对（**仅当 test-cases 已产出**）

> test-plan **先于** test-cases；无 test-cases 时跳过本节，不判 Fail。

| 检查                               | 标准                                |
| ---------------------------------- | ----------------------------------- |
| test-plan §8 与 test-cases §8      | 同一 PRD Item 状态一致              |
| test-plan §3.2 与 test-cases §2–§6 | TC-xxx、需求编号、Coverage 一致     |
| 无方案有用例无                     | §8 中 TC 非空项须在 test-cases 存在 |

### Step 2 · 验收标准可测性

每条 AC：用例步骤能否验证 Given/When/Then 的 **Then**；预期结果是否可判定 Pass/Fail。

### Step 3 · 业内常见边界测试清单

逐项引用 Kit 的 `core/boundaries.md` B1–B13。核对方案中计划的 TC 或已确认的 N/A 依据，并输出类别、关联 TC、结果和缺项。

PRD 中每条 **EX-xxx** 须至少有 1 条 TC 对应。

### Step 4 · 技术方案改动点覆盖

从 tech-design **§3 影响范围** 提取改动项，逐项检查 test-plan：

| 改动项（服务/接口/表/MQ） | 回归/对应用例 TC | Pass |
| ------------------------- | ---------------- | :--: |

| 检查      | 标准                       |
| --------- | -------------------------- |
| 新接口    | 每个新/改接口 ≥1 用例      |
| 改表/字段 | 数据校验、迁移、旧数据兼容 |
| 配置/MQ   | 开关、消息消费、失败重试   |
| 回归范围  | 与 tech-design 一致        |

### Step 5 · Spot Check（≥3 条）

抽查至少 3 条规划中的 TC，检查设计意图是否能追到 PRD 中的字段、边界值、文案和错误提示。已有详细用例时可核对实际步骤。可抽查条数不足时如实记录。

### Step 6 · 可执行性

- 前置条件、环境、造数方案可行
- P0 步骤无歧义

## 输出格式

```markdown
## G2b 测试方案审核报告

**阶段 A 结论**：通过 / 不通过

### PRD 覆盖率

| 指标 | 值 |
| 覆盖率 | % |
| AC→TC 追溯率 | % |

### 边界测试覆盖

| 类别 | 覆盖 | 缺失 TC 建议 |
（表格 13 项）

### 技术方案改动点覆盖

| 改动项 | TC | Pass |

### 必须修复项

1. ...

### Spot Check 发现

1. ...
```

## 硬门槛

- PRD 覆盖率 < 100% → 不通过
- test-plan §8 与 test-cases §8 不一致（**已提供 test-cases 时**）→ 不通过
- 任一本期 AC 无 P0 用例 → 不通过
- tech-design 影响项无对应用例/回归 → 不通过
- EX 条目无对应用例 → 不通过

**AI Delivery Kit 边界目录**: `ai-delivery-kit/core/boundaries.md`

## 禁止

代替人工签字。

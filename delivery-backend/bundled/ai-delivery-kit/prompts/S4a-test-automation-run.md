# S4a · Agent 自动化提示词

> **业务阶段**：**S4a 自动化执行**（G3 提测通过后）  
> **Gate**：**G3 通过后 · G5 测试报告前**（先 S4a，再 `S4-test-report`）  
> **Skill**：`test-automation-run`（细则以 Skill 为准）
> **模板**：`artifacts/templates/automation-readiness.md`

---

## 何时使用

- **G3 提测准入已通过**（`self-test-report.md` P0 100%），测试环境有可测版本
- `test-cases.md` 已在 **G2b** 定稿「是否自动化 / 自动化方式」；**G2b 阶段不执行本步骤、不回填 nodeid**
- 在 **S4a** 对 **`是否自动化=Y`** 用例：**Agent 写脚本 → 执行 → heal → 沉淀 per-case pytest → 回填 §7**
- **不是** S2b 写用例、**不是** S3 研发自测、**不是** S4 测试报告汇总（见 `S4-test-report.md`）

---

## 主提示词

```
G3 已通过（已提测）。在 S4a 阶段，按 test-automation-run
对 Y 用例做 Agent 自动化：写脚本、单条 pytest 执行、heal、沉淀 nodeid。
仅填真实执行结果，禁止编造 Pass 或虚构 nodeid。

【前置】
- 已提测版本可访问（test-plan §4 环境、用例前置条件中的 URL/账号已就绪）
- G2b 仅定自动化意图；S4a 才落盘 tests/ 与 nodeid

【必读 Skill】
- test-automation-run，根据用例方式读取 API、UI 或 Hybrid 的执行细则
- 失败时读取失败分类与重试细则，确认 product_bug 后停止该用例并按缺陷登记细则处理

【必填 @ 引用】
- test-cases.md（筛 是否自动化=Y）
- test-plan.md §4 环境、§5 自动化计划
- tech-design.md 的「接口与跨团队契约」及「前端与多端交互」（涉及 UI 时）
- self-test-report.md（确认 G3 已 Pass）
- cases.json（可写回）
- 可选：prototype-notes.md、测试账号（环境变量，勿写入仓库）

【编排】
1. Hybrid：先 API 段（造数/token）→ 再 UI 段（复用 fixture）。同次完整执行两段均 Pass 才回填一条 Pass
2. 纯 API：只走 API 执行路径
3. 纯 UI：只走 UI 执行路径
4. 用户只要求 Hybrid 单段时，只运行指定段。UI 段验证已有 fixture，缺前置条件时记录分段 Blocked。只留分段证据并保留整条结果

【回填】完整用例按 test-automation-run 单条复跑并更新 §2–§6、§7、cases.json 和 readiness。单段结果只登记在 readiness §9，注明段名、环境、构建号、状态及证据

【输出】
- 完整用例：per-case 脚本、automation-readiness.md、test-cases §7 实际结果和证据、执行摘要
- 单段：readiness §9 的分段结果与证据
```

---

## 自检清单（Agent 结束前）

完整执行按下表核对。单段执行只核对授权范围、对应结果和 §9 证据是否一致。

| 项                                                                               | Pass |
| -------------------------------------------------------------------------------- | :--: |
| 已确认 G3 / 提测版本可测                                                         |  □   |
| 每个 Y 且 Pass 的 TC 在 `tests/api/` 或 `tests/ui/` 有对应文件                   |  □   |
| 每个 nodeid 单条 `pytest {nodeid} -v` 可复跑 Pass                                |  □   |
| 无虚构 nodeid                                                                    |  □   |
| cases.json 的 nodeid 与 §2–§6 一致，最近完整结果与 test-cases §7、readiness 一致 |  □   |
| automation-readiness §3「已沉淀」= 实际可单跑 nodeid 数                          |  □   |
| 凭证已脱敏（无生产密码入库）                                                     |  □   |

---

## 与 S4 测试报告的分工

| 顺序              | Prompt / Skill        | 产出                                                         |
| ----------------- | --------------------- | ------------------------------------------------------------ |
| **S4a（本文件）** | `test-automation-run` | 脚本、§7 自动化行、`automation-readiness.md`                 |
| **S4**            | `S4-test-report.md`   | `test-report.md`（消费 §7 + readiness + 手工/N/Manual 结果） |

---

## 示例触发语

- 「G3 已过，S4a 对登录 Y 用例做 Agent 自动化并沉淀脚本」
- 「提测后用 test-automation-run 执行已定稿的 API、UI 和 Hybrid 用例」

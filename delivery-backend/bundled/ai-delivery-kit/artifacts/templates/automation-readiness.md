# {{TITLE}} 自动化就绪与试跑交付说明

> **产出时机**：**G3 提测通过后**，在 **S4a** 按 `test-automation-run` 完成执行后填写。
> **关联 Skill**：`test-automation-run`
> **Normative**：P0 且 `是否自动化=Y` 的行在 **G5 测试报告前**须在 §3 有 **Pass + nodeid + 证据**（G2b 阶段 nodeid 留空）。

---

## 元信息

| 字段               | 内容           |
| ------------------ | -------------- |
| 需求 ID            | REQ-           |
| test-plan 版本     |                |
| test-cases 版本    |                |
| 试跑执行人 / Agent |                |
| 环境               | test / staging |
| 最后更新           | YYYY-MM-DD     |

---

## 1. 自动化意图统计（来自 test-cases）

| 指标                   | 值  |
| ---------------------- | --- |
| 用例总数（§2–§6 去重） |     |
| 是否自动化=Y           |     |
| 其中 API               |     |
| 其中 UI                |     |
| 其中 Hybrid            |     |
| Manual / N             |     |

---

## 2. 试跑范围与触发方式

| 项                | 内容                                                                             |
| ----------------- | -------------------------------------------------------------------------------- |
| 是否执行 API 试跑 | 是 / 否                                                                          |
| 是否执行 UI 试跑  | 是 / 否                                                                          |
| 跳过原因（若否）  | 环境未就绪 / 仅文档阶段 / …                                                      |
| 执行命令摘要      | `pytest tests/api/test_{module}.py::{nodeid}` · 全量 `pytest tests/api tests/ui` |

---

## 3. 脚本沉淀清单（实现态）

> 已沉淀脚本的 nodeid 与 `cases.json` 一致。已有脚本本轮失败或阻塞时，保留可追溯的脚本和既有证据，更新最近完整执行结果。
>
> **同步**　以 `test-cases.md` §7 的同次完整执行为准，S4 `test-report` §4.3 汇总时沿用该结果和证据。Hybrid 单段结果只进证据索引。
> **沉淀定义**：`pytest_nodeid` 指向的文件存在，且**单条 nodeid 命令可复跑 Pass**（见 `prompts/S4a-test-automation-run.md`）。

| case_id      | req_id | 自动化方式 | pytest_nodeid                                                  | 脚本文件存在 | 单条可复跑  | 最后执行（时间、环境、构建号） | 结果 | 证据链接 |
| ------------ | ------ | ---------- | -------------------------------------------------------------- | :----------: | :---------: | ------------------------------ | ---- | -------- |
| TC-LOGIN-001 | AC-001 | Hybrid     | tests/ui/test_thor_login_ui.py::test_tc_login_001_success      | Pass / Fail  | Pass / Fail |                                | Pass |          |
| TC-LOGIN-005 | AC-002 | UI         | tests/ui/test_thor_login_ui.py::test_tc_login_005_no_agreement | Pass / Fail  | Pass / Fail |                                | Pass |          |

| 指标             | 值                                                   |
| ---------------- | ---------------------------------------------------- |
| Y 用例总数       |                                                      |
| 已沉淀脚本数     | （= §3 表「脚本文件存在且单条可复跑」= Pass 的行数） |
| **自动化实现率** | % = 已沉淀 / Y 总数                                  |
| P0 且 Y 已沉淀   | / （G5 前须 100%）                                   |

---

## 4. 未沉淀 / 缺口清单

| case_id      | 是否自动化 | 方式 | 状态        | 原因                   | 下一步              |
| ------------ | ---------- | ---- | ----------- | ---------------------- | ------------------- |
| TC-LOGIN-003 | N          | —    | 计划内手工  | test-plan 计划自动化=N | 人工执行            |
| TC-LOGIN-006 | N          | —    | 计划内手工  | 评分低、Loading flaky  | 人工执行            |
| TC-XXX       | Y          | API  | heal 耗尽   | script 无法稳定        | 改 Manual 或拆 case |
| TC-YYY       | Y          | UI   | product_bug | 见 §5                  | 修 Bug 后重跑       |

**人工补测重点** = 本表 `Manual/N` + test-plan **H · 全手动** + 本表未沉淀的 Y。

---

## 5. 自动化发现缺陷（product_bug）

> 由 `test-automation-run` 的产品缺陷登记流程产出。详见 `automation-bugs/` 或下表。

| Bug ID           | case_id      | req_id | 严重程度 | 标题                   | 状态 | 证据 |
| ---------------- | ------------ | ------ | -------- | ---------------------- | ---- | ---- |
| BUG-TC-LOGIN-002 | TC-LOGIN-002 | AC-001 | High     | 密码错误返回 code 不符 | Open |      |

---

## 6. 环境与 Blocker

| 类型 | 描述         | 影响 case    | Owner | 计划关闭 |
| ---- | ------------ | ------------ | ----- | -------- |
| env  | API 网关 502 | 全部 API     |       |          |
| data | 测试账号锁定 | TC-LOGIN-001 |       |          |

---

## 7. Heal 汇总（可选）

| case_id      | heal 轮次 | 最终分类 | 说明             |
| ------------ | --------- | -------- | ---------------- |
| TC-LOGIN-001 | 2         | pass     | 补 Authorization |

---

## 8. S4a 自动化执行自检（G5 报告前）

| 项                            | 结果        | 说明           |
| ----------------------------- | ----------- | -------------- |
| G2b 是否自动化已人工定稿      | Pass / Fail |                |
| G3 已提测、环境可测           | Pass / Fail |                |
| P0 且 Y 均有 nodeid           | Pass / Fail |                |
| P0 且 Y 均有可复核证据        | Pass / Fail |                |
| 无未关闭 P0 product_bug       | Pass / Fail |                |
| cases.json 与 test-cases 同步 | Pass / Fail |                |
| 自动化实现率达标（团队约定）  | Pass / N/A  | 建议 P0 Y 100% |

**S4a 自动化结论**：通过 / 不通过（不通过则暂缓 `test-report.md` 中自动化相关 Pass）

---

## 9. 证据索引

| case_id      | 范围（整条 / API 段 / UI 段） | 环境 / 构建号 | 结果或阻断 | 证据类型         | 路径 / 链接                      |
| ------------ | ----------------------------- | ------------- | ---------- | ---------------- | -------------------------------- |
| TC-LOGIN-005 | 整条                          |               | Pass       | API 响应         | `evidence/api/TC-LOGIN-005.json` |
| TC-LOGIN-001 | UI 段                         |               | Fail       | Playwright trace | `evidence/ui/TC-LOGIN-001.zip`   |

---

## 附录：推荐执行顺序

```text
G2b 定稿 test-cases（Y/N · nodeid 留空）
  → S3 + G3 提测
  → S4a：test-automation-run（API / UI / Hybrid；Hybrid 先 API 后 UI）
  → 本文件定稿
  → S4 test-report.md
  → G5
```

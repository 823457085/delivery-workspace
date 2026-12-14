---
name: test-automation-run
description: 在 G3 提测通过后的 S4a 执行已定稿的 API、UI 或 Hybrid 自动化用例，沉淀可单跑的 pytest 用例、证据和执行记录。也用于单独诊断自动化失败或登记已确认的自动化产品缺陷。
---

# 自动化测试执行

## 选择任务

| 用户目标                        | 读取材料                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------- |
| 执行 API 用例                   | [API 执行](references/api.md)                                                               |
| 执行 UI 用例                    | [UI 执行](references/ui.md)                                                                 |
| 完整执行 Hybrid 用例            | 先读 API，再读 UI。API 准备的数据和登录状态由 UI 复用                                       |
| 仅执行 Hybrid 的 API 段或 UI 段 | 只读并执行指定段。UI 段使用已核对的同环境、同版本 fixture。缺少前置条件时记录该段 `Blocked` |
| 诊断失败或判断能否重试          | 读[失败分类与重试](references/failure-handling.md)，用已有证据完成诊断                      |
| 登记已确认的自动化产品缺陷      | 读[产品缺陷登记](references/product-bug.md)                                                 |

旧名称 `test-api-automation-run` 和 `test-ui-automation-run` 分别对应 API、UI 路径。指定旧名称处理 Hybrid 时，只运行对应段。`test-automation-heal` 对应失败诊断，`test-automation-bug-record` 对应产品缺陷登记。独立诊断或缺陷登记使用既有证据。重新执行、造数或写 Jira 需在已授权的范围内。

## S4a 执行

1. **核对前提。** 确认 G2b 已人工定稿「是否自动化 / 自动化方式」，G3 已通过且测试版本可访问。读取 `self-test-report.md`、`test-plan.md` §4/§5、`test-cases.md`、`cases.json` 和相关技术方案。按用例前置条件核对环境、账号及数据。缺项时停止受影响的试跑。完整执行的环境或数据阻断记到 `automation-readiness.md` §6。只跑单段时在 §9 记录该段阻断。凭证通过环境注入并从记录中脱敏。
2. **选择用例和执行范围。** 只取 `是否自动化=Y` 且与请求匹配的用例，按 P0 → P1 → P2 执行。完整 Hybrid 先跑 API 段，再把本次实际数据和登录状态传给 UI 段。被测断言失败时记 `Fail`，前置条件未具备导致无法执行时记 `Blocked`。只跑单段时沿用所请求的范围，UI 缺少适用 fixture 时停止该段并记录 `Blocked`。
3. **复用或沉淀脚本。** 完整用例每个 `case_id` 对应一个可单独复跑的 pytest nodeid。优先复用已验证完整场景的真实脚本。API 放在 `tests/api/`，UI 放在 `tests/ui/`，共享 fixture 可放在 `tests/helpers/` 或 `conftest.py`。完整 Hybrid 用一个可独立运行且覆盖两段的入口，例如在 UI 测试中调用 API fixture。聚合 runner 可用于套件执行，每个完整 case 仍须可单跑。单段使用独立测试入口或对应命令，避免触发自动运行另一段的 fixture。
4. **单跑并留证。** 运行实际用例或单段命令，记录版本、环境、命令、退出码及脱敏证据。完整用例成功后再次执行 `pytest <nodeid> -v`，核对准备沉淀的文件和测试函数。每次失败先用[失败分类与重试](references/failure-handling.md)，证实是产品 Bug 时停止相关重试并[登记缺陷](references/product-bug.md)。重试继续遵循本次授权范围。
5. **按执行范围回填。** 完整结果按 `case_id` 和本次环境、版本记录。完整 Hybrid 的 `Pass` 需要同一次运行的 API 和 UI 都通过，完整的 `Fail` 和 `Blocked` 也须如实回填。单段执行只在证据索引记录段名、实际结论、环境、版本和证据链接。保留该用例原有的整条结果和实现态。

## 回填和交付

| 位置                      | Pass                                                                              | Fail / Blocked                                                                             |
| ------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `test-cases.md` §2–§6     | 对应行的自动化测试编号填入已复跑的 nodeid                                         | 本次不新增或替换 nodeid                                                                    |
| `cases.json`              | 更新 `pytest_nodeid`、`automated: true`、`last_run_status: "pass"`                | 更新 `last_run_status` 为 `fail`、`blocked` 或 `product_bug`。保留已验证的 nodeid 和实现态 |
| `test-cases.md` §7        | 写执行人（Agent、CI 或指定测试人）、环境、Pass、证据路径，备注记录构建号及 nodeid | 写环境、Fail 或 Blocked、实际证据，备注记录构建号及失败分类或 blocker                      |
| `automation-readiness.md` | §3 更新最近执行结果，§9 索引 `evidence/{case_id}/`                                | §3 已有脚本行更新最后结果和证据，§4/§5 记录缺口或产品缺陷，§6 记录环境与数据阻断           |

`last_run_status` 是最近一次完整执行的可选镜像。`product_bug` 对应 §7 的 `Fail`，缺陷分类写在备注。三个文件使用同一次执行的环境、版本和证据。原缺陷的复现路径复测通过后，用 `pass` 替换旧 `product_bug`，在 readiness 中标记复测结果并保留原始失败及关联工单记录。Jira 状态按工单流程核对。

提交自动化脚本、脱敏证据和执行记录供 S4 测试报告复用。执行摘要写 `case_id`、方式、nodeid、结果、重试轮次及证据。G2b 定稿时 nodeid 留空，G5 前按已确认自动化的 P0 用例核查脚本与可复跑证据。通过条件以完整用例的真实结果为准。

配套材料为 Kit 的 `prompts/S4a-test-automation-run.md` 和 `artifacts/templates/automation-readiness.md`。

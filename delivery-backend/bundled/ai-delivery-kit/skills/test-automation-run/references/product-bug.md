# 自动化发现的产品缺陷登记

只登记已核实的 `product_bug`。收集用例的 `case_id`、需求编号、Coverage、步骤与预期，已确认的 AC/EX，环境与版本，实际响应、截图、trace 或日志，以及用于排除脚本和环境问题的诊断记录。

- 标题使用 `[case_id] 用例标题 - 实际与预期不符`。记录预期、实际、最小复现步骤、脱敏证据、执行命令及适用的重试记录。优先级沿用 P0 → High、P1 → Normal、P2 → Low。
- 写入 `automation-bugs/BUG-{case_id}-{date}.md`，或记录到 `automation-readiness.md` §5，并在 §4 标为阻塞 Bug。证据属于新的整条用例执行时，按统一回填规则记录 `last_run_status: "product_bug"`。分段缺陷登记关联段名和证据，保留整条用例的最新结果及实现态。
- 停止该用例的自动化修复或重试，按统一执行入口记录结果。P0 产品缺陷按现有 G5 规则列为阻断项。
- 只有明确获准创建 Jira 时才调用 `jira-task-compliance` 创建 Bug。开发修复后在已有 Jira 回填评论的流程由该技能处理。

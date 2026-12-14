# S3 · 自测报告提示词

Skill：**`self-test-coverage-check`** · 模板：`artifacts/templates/self-test-report.md` · Gate：**G3**

```
根据自测结果生成 self-test-report.md。

【前置 · Normative】
- G2b 已通过；`test-cases.md` 已定稿
- 产出顺序：test-plan → test-cases → 本报告
- P0 清单唯一权威源 = `test-cases.md`（「用例优先级 = P0」的全部 TC）
- 自测阶段不得修改 TC ID、需求编号、Coverage 或自动化测试编号

【硬性要求】
1. 格式与 ai-delivery-kit/artifacts/templates/self-test-report.md 一致（§0–§7 + G3 审核表）
2. 元信息须回填 test-plan / test-cases / tech-design 版本
3. §1 P0 总数 = test-cases 中 P0 条数；P0 覆盖率须 100%
4. §2 每个 P0 TC 一行：TC ID、需求编号、Coverage、自动化测试编号、结果、证据链接；与 test-cases 同行一致
5. §3 每个 AC 一行，Fail = 0；与 §2 需求编号交叉核对
6. §3.1 产品场景与涉及项（PRD §5.0 / §3.6）逐项 Pass/Fail/N/A + 证据
7. §4 单元测试：命令、CI、覆盖率、AC/EX/NFR → 测试文件映射；未达标按 core/unit-test-standard.md 写例外
8. §5 证据清单对照 core/self-test-evidence-standard.md；接口/DB/前端分别对照 api-contract、db-change、frontend-quality 标准
9. §6 未覆盖项须写风险、补偿、Owner、关闭时间
10. §7 与 tech-design 差异如实填写
11. 只填写实际提供或已执行的结果，并注明证据来自本地检查、浏览器、接口、CI 或生产环境。说明缺失、失败、跳过和 N/A 的原因、影响和后续措施。根据可复核的数据统计覆盖率。报告用于 G3 审核，审批结果以正式记录为准。
12. 中文

【test-cases】【test-plan】【tech-design】【自测结果表】【单测结果/CI 链接】【PR 信息】
```

提测前：`按 self-test-coverage-check skill 自查 @test-cases.md @self-test-report.md`

# S2b · 测试用例生成提示词

Skill：**`test-cases-generate`** · 模板：`artifacts/templates/test-cases.md` · Gate：**G2b 阶段 B**（生成后须 `test-design-review`）

```
按 test-cases-generate skill 生成或修订 test-cases.md。

【前置】
- test-plan.md 已完成且 §3.2 / §8 可读（G2b 阶段 A 建议已通过）
- 不得跳过 test-plan 自造 TC 编号

【硬性要求】
1. 格式与 ai-delivery-kit/artifacts/templates/test-cases.md 一致（§0–§10 + 附录 A/C）
2. 落实 test-plan §3.2：每个规划 TC 在对应 §2–§6 有一行 15 列明细
3. §0.7：需求编号仅 AC/US；Coverage 仅 EX/NFR；禁止混填
4. 每条 AC ≥1 条 P0；EX/NFR 有 TC 或 §8 标 N/A
5. 步骤/预期可执行：异常须写数据构造；预期须验证接口/页面/DB/权限
6. §8 与 test-plan §8 一致；Coverage_PRD = Trace_AC = 100%
7. §7 执行记录不编造结果
8. 附录 C：每行六维子分 + C.3 加权（30/25/20/15/5/5）；初填是否自动化(Y/N/Manual)与自动化方式(API/UI/Hybrid/—)
9. 继承 test-plan §3.2 计划自动化；生成阶段自动化测试编号留空
10. P0+评分≥70 默认是否自动化=Y；AI认知负担<35 不得单独标 UI
11. 中文

【PRD】【review-minutes】【test-plan】【tech-design】【prototype-notes（可选）】【cases.json（可选）】
```

G2b 审核：`按 test-design-review skill 审核 @test-cases.md @test-plan.md @PRD.md`

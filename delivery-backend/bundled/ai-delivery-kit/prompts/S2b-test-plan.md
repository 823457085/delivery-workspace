# S2b · 测试方案提示词

模板：`artifacts/templates/test-plan.md` · Gate：**G2b 阶段 A**（方案定稿后须 `test-design-review`；用例由 S2b-test-cases 承接）

```
你是资深测试工程师。根据 PRD、评审纪要、tech-design 生成 test-plan.md（策略层，先产出）。

【前置 · Normative】
- tech-design.md 已产出且 §3 影响范围、§4 接口/DB/前端变更可读
- 产出顺序：① test-plan（本方案）→ ② test-cases → ③ test-report
- 本方案只规划范围、策略、§3.2 索引与 §8 矩阵。用例步骤与预期由 test-cases 承接

【硬性要求】
1. 格式与 ai-delivery-kit/artifacts/templates/test-plan.md 一致
2. §1 范围：§1.2 本期 US；§1.3 新需求（A）；§1.4 受影响旧功能回归（B，模块路径须「系统-一级-二级」）
3. §1.5 M/R/H 三种处置必做：M 需修改纳入编写、R 无需修改直接执行、H 用例待补充手动覆盖；§1.6 执行清单汇总 A+M+R+H
4. §2 测试目标与 §2.3 策略表（功能/接口/边界/回归/专项等）与 test-cases 章节对应
5. §3.2 用例规划索引：TC-xxx、需求编号（仅 AC/US）、Coverage（仅 EX/NFR）、P0/P1/P2、拟写入章节、计划自动化
6. §3.3 Trace_AC = 100%；每条 AC ≥1 条 P0 规划 TC
7. §3.4 产品场景与涉及项（§5.0 / §3.6）有 TC 或 N/A
8. §5 自动化计划：P0 须规划 pytest_nodeid，与后续 test-cases「自动化测试编号」、cases.json 一致
9. §6 回归按 M/R/H 落 §6.1–§6.3；§7 【H】风险登记
10. §8 PRD 覆盖度矩阵：Gap = 0，Coverage_PRD = 100%
11. §9 对照 tech-design §3 改动点；§10 专项（接口/DB/前端/场景模板/涉及项）有 TC 或 N/A
12. 边界覆盖对照 core/boundaries.md B1–B13（在方案层规划 TC，步骤细节留给 test-cases）
13. tech-design 模块路径模糊时 §1.4 标「待研发补充」，暂缓定稿
14. 中文

【PRD】【review-minutes】【tech-design】
（@ 引用）
```

G2b 阶段 A：`按 test-design-review skill 审核 @test-plan.md @PRD.md @tech-design.md`

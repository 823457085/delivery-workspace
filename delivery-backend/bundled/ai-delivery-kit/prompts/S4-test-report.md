# S4 · 测试报告提示词

Skill：**`delivery-gate-docs`** · 模板：`artifacts/templates/test-report.md` · Gate：**G5**

```
根据测试执行结果生成 test-report.md（长报告）。

【前置 · Normative】
- G3 已 Pass（已提测）；被测版本与 test-plan §4 环境一致
- 产出顺序：test-plan（策略）→ test-cases（用例定义）→ **S4a 自动化（Y 用例，若有）** → test-report（执行结果）
- 用例 ID、需求编号、Coverage、优先级以 test-cases.md §0.7 为准；范围与 §8 矩阵以 test-plan 为规划基线
- 执行阶段不得修改 TC ID 或混填追溯列
- **S4 执行顺序**：
  1. 手工 / N / Manual 用例已执行并填 test-cases §7
  2. Y 用例须先完成 **S4a**（`prompts/S4a-test-automation-run.md` + run skills），沉淀 `tests/`、`automation-readiness.md`、§7 自动化行
  3. 再生成 test-report（消费 §7 + readiness，不重复执行用例）

【硬性要求】
1. 格式与 ai-delivery-kit/artifacts/templates/test-report.md 一致（§0–§7 + G5 审核表）
2. §0 / §0.1 追溯字段与 test-cases 一致；缺陷等级仅允许 High / Normal / Low（禁止 Block/Major/Minor 或 P0/P1/P2 作缺陷等级）
3. §1 背景与范围：与 PRD、review-minutes、test-plan §1、test-cases §1 一致；§1.5 回填关联文档版本
4. §2–§3 摘要引用 test-plan §2 / §4 环境与策略；不重复用例步骤正文
5. §4 执行核心：
   - §4.2 按模块 + 按 P0/P1/P2 统计；P0 Pass 率须 100%（G5 硬门槛）
   - §4.3 每个 TC-xxx 一行执行明细（从 test-cases §7 展开；需求编号/Coverage/优先级/测试类型与 test-cases §2–§6 同源）
   - §4.4–§4.5 按需求编号、Coverage 汇总
   - §4.8 回归对应 test-cases §6
   - §4.10 专项验证 + 自测证据抽查（引用 self-test-report）
   - §4.11 与 test-cases §8 覆盖矩阵执行核对
6. §5 Bug：汇总/状态/详情/遗留清单；缺陷等级 High/Normal/Low；无 open High 遗留（G5）；无缺陷时 §5 显式写 0
7. §6 风险：与 test-plan §7 交叉引用；§6.5 【H】手动覆盖模块逐行登记（来自 test-plan §1.5.3）
8. §7 结论：P0 100% Pass、遗留 High、§6.5 残余风险须明确；与 acceptance-record 对齐
9. 自动化（如有 Y 用例）：
   - §4.3 的完整自动化结果与同环境、同构建的 test-cases §7、readiness §3、cases.json 核对
   - 按报告的目标环境和构建号核对完整用例证据。只有旧构建结果或 §9 分段证据时，目标构建的整条用例按 `Skip` 记录并说明待完整验证，§9 的分段失败或阻塞另在备注体现
   - 已自动化：备注或证据填 pytest_nodeid / `evidence/` 路径 / CI 链接；与 test-cases「自动化测试编号」、test-plan §5 一致
   - 未沉淀或未执行的 Y/P0：在 §4.2 执行说明或 §6 登记原因与补偿；**禁止编造自动化 Pass 或虚构 nodeid**
10. 仅填真实执行结果，禁止编造 Pass、缺陷或证据
11. 中文

【PRD】【review-minutes】【test-plan】【test-cases】【self-test-report】【automation-readiness（若有 Y）】【acceptance-record】【执行结果+缺陷列表】【tech-design（可选）】【automation-run-report.json / evidence/（可选）】
```

G5 预检：`对照 core/gates.md G5 检查表；执行明细与 test-cases ID 一致；Y 用例须先完成 S4a 再写本报告`

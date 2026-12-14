# 04 · 产出物规范

| 文件                   | 阶段                | 负责人        | Gate     | 模板                                       |
| ---------------------- | ------------------- | ------------- | -------- | ------------------------------------------ |
| PRD.md                 | S0                  | 产品          | R0       | artifacts/templates/PRD.md                 |
| prd-self-check.md      | R0 提交前 / R0 审核 | 产品 / 审核人 | R0       | artifacts/templates/prd-self-check.md      |
| prototype-notes.md     | S0 / R1             | 产品          | R0 / R1  | artifacts/templates/prototype-notes.md     |
| dev-prd-review.md      | R1a                 | 开发主程      | R1a      | artifacts/templates/dev-prd-review.md      |
| qa-prd-review.md       | R1b                 | 测试主测      | R1b      | artifacts/templates/qa-prd-review.md       |
| review-minutes.md      | S1                  | 产品          | G1       | artifacts/templates/review-minutes.md      |
| tech-design.md         | S2a                 | 开发          | G2a      | artifacts/templates/tech-design.md         |
| test-plan.md           | S2b                 | 测试          | G2b      | artifacts/templates/test-plan.md           |
| test-cases.md          | S2b / G5            | 测试          | G2b / G5 | artifacts/templates/test-cases.md          |
| self-test-report.md    | S3                  | 开发          | G3       | artifacts/templates/self-test-report.md    |
| implementation-plan.md | 编码执行            | 开发 Owner    | G3       | artifacts/templates/implementation-plan.md |
| pr-checklist.md        | 编码执行            | 代码 Owner    | G3       | artifacts/templates/pr-checklist.md        |
| test-report.md         | 验收发布            | 测试          | G5       | artifacts/templates/test-report.md         |
| acceptance-record.md   | S5                  | 产品          | G5       | artifacts/templates/acceptance-record.md   |

### 全链路扩展产出物

| 文件                   | Gate                        | 负责人                  | 模板                                                                                                             |
| ---------------------- | --------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| opportunity-brief.md   | G0                          | 产品                    | artifacts/templates/opportunity-brief.md                                                                         |
| discovery-report.md    | PDF-G1                      | 产品                    | artifacts/templates/discovery-report.md                                                                          |
| jira-story.md          | G5 拆解                     | PM/Tech Lead            | artifacts/templates/jira-story.md                                                                                |
| release-plan.md        | G8                          | 发布负责人              | artifacts/templates/release-plan.md                                                                              |
| outcome-review.md      | G9                          | 产品                    | artifacts/templates/outcome-review.md                                                                            |
| bug-analysis-report.md | 线上问题分析 / 复盘引用     | 问题 Owner / 分析人     | artifacts/templates/bug-analysis-report.md（五块结论式：下一步动作 / 问题原因 / 修复方案 / 影响范围 / 自测结论） |
| gate-report.md         | 公共 AI Delivery checkpoint | AI Delivery Gate Engine | artifacts/templates/gate-report.md                                                                               |
| gate-waiver.md         | Gate 豁免                   | Gate 对应 A 角色        | artifacts/templates/gate-waiver.md                                                                               |

### 流程治理产出物

| 文件                       | 场景           | 负责人                  | 模板                                           |
| -------------------------- | -------------- | ----------------------- | ---------------------------------------------- |
| demand-intake.md           | 需求进入需求池 | 产品负责人 / 研发负责人 | artifacts/templates/demand-intake.md           |
| weekly-planning-record.md  | 周排期         | 产品负责人              | artifacts/templates/weekly-planning-record.md  |
| insertion-assessment.md    | 插入评估       | 研发负责人 / 决策人     | artifacts/templates/insertion-assessment.md    |
| iteration-retrospective.md | 迭代复盘       | PM / 流程负责人         | artifacts/templates/iteration-retrospective.md |

## 关键章节（不可省略）

| 文件                 | 强制章节                                                                                                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PRD                  | 五层结构；BG/OBJ/SCOPE/RISK/US/BR/FR/SR/PERM/EX/AC/PG/UI/NFR/CL/EVT ID；§3.5 埋点；§3.6 涉及项；§3.7 灰度；§4 UI 层；§5.0 场景模板；§5.3 AI 留痕；§5.5 产品准出                                                           |
| prd-self-check       | R0 逐项结果；产品准出补充检查；Fail/Partial 的证据、解释、影响、改进方向；Q-xxx 问题清单                                                                                                                                  |
| prototype-notes      | 页面索引、页面流转、关键状态、表单校验、权限可见性、原型链接/截图索引、Q-xxx 问题清单                                                                                                                                     |
| dev/qa-prd-review    | 摘要、产品准出与场景模板审查、Q-xxx≥5、问题解释/影响/改进建议、AI 元信息                                                                                                                                                  |
| tech-design          | [SOP 技术评审文档模板](../artifacts/templates/tech-design.md)。元信息记录 PRD/G1 和代码基线。§2 范围与场景、§3 影响与依赖、§4 详细设计、§5 差异、§6 待决策、§7 验收、§8 协作、§9 发布与回滚、§10 需求覆盖、评审结论及附录 |
| test-plan            | §1 M/R/H 与 §1.6 执行清单；§3.2 用例规划索引（**非** 12 列步骤）；§3.4 产品场景与涉及项；§8 PRD 覆盖矩阵；§9 方案改动点；§10 接口/DB/前端专项；**禁止**在 plan 维护可执行步骤/预期                                        |
| test-cases           | §0.7 追溯约定；§2–§6 十二列用例明细（落实 test-plan §3.2）；§8 与 test-plan 一致；§9–§10 专项与覆盖自检；**自动化评分/是否自动化/自动化方式**（附录 C）；G3 P0 自测 **权威源**                                            |
| automation-readiness | G3 后 S4a Agent 自动化沉淀清单、实现率、缺口、product_bug、G5 前自检；skill：`test-automation-run`                                                                                                                        |
| self-test-report     | §1 P0 TC 覆盖数据；§2 P0 明细；§4 单测命令、CI、覆盖率和 AC/EX/NFR 映射；§5 证据清单；§6 例外                                                                                                                             |
| pr-checklist         | 需求链接、AI 使用、风险、代码评审检查、接口/DB/前端专项、单测结果、证据检查、灰度回滚                                                                                                                                     |
| test-report          | P0/P1 执行摘要、用例明细、探索性测试、回归结果、专项验证结果、遗留缺陷、结论                                                                                                                                              |
| gate-report          | Gate 结果、阻断项、证据、指标、结构化 `json gate-result`                                                                                                                                                                  |
| gate-waiver          | 规则 ID、批准人、有效期、风险、补偿措施、关闭计划                                                                                                                                                                         |

AI 友好写法详见 [ai-friendly.md](ai-friendly.md)。

## 版本与链接

每份文档元信息 Must 含：需求 ID、版本、最后更新。  
review-minutes Must 链接 dev/qa-prd-review。

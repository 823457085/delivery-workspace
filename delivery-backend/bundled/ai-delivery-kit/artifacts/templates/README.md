# 产出模板

## 交付主线

| 模板                                             | Gate      |
| ------------------------------------------------ | --------- |
| [PRD.md](PRD.md)                                 | R0        |
| [prd-self-check.md](prd-self-check.md)           | R0        |
| [prototype-notes.md](prototype-notes.md)         | R0 / R1   |
| [dev-prd-review.md](dev-prd-review.md)           | R1a       |
| [qa-prd-review.md](qa-prd-review.md)             | R1b       |
| [review-minutes.md](review-minutes.md)           | G1        |
| [tech-design.md](tech-design.md)                 | S2a / G2a |
| [test-plan.md](test-plan.md)                     | G2b       |
| [test-cases.md](test-cases.md)                   | G2b / G5  |
| [self-test-report.md](self-test-report.md)       | G3        |
| [implementation-plan.md](implementation-plan.md) | G3        |
| [pr-checklist.md](pr-checklist.md)               | G3        |
| [test-report.md](test-report.md)                 | G5        |
| [acceptance-record.md](acceptance-record.md)     | G5        |

`tech-design.md` 同步自 [SOP 技术评审文档模板](https://confluence.hahabianli.com/pages/viewpage.action?pageId=1212731)（Confluence 第 5 版，2026-11-30）。标题中的 `[需求名称]` 供 AI Delivery Hub 创建文档时替换。

## 全链路扩展

| 模板                                         | Gate                         |
| -------------------------------------------- | ---------------------------- |
| [opportunity-brief.md](opportunity-brief.md) | G0                           |
| [discovery-report.md](discovery-report.md)   | PDF-G1                       |
| [jira-story.md](jira-story.md)               | G5 拆解                      |
| [release-plan.md](release-plan.md)           | G8                           |
| [outcome-review.md](outcome-review.md)       | G9                           |
| [gate-report.md](gate-report.md)             | 公共 AI Delivery Gate Engine |
| [gate-waiver.md](gate-waiver.md)             | Gate 豁免                    |

## 流程治理模板

| 模板                                                     | 用途                                 |
| -------------------------------------------------------- | ------------------------------------ |
| [demand-intake.md](demand-intake.md)                     | 需求进入产品/技术需求池前的信息检查  |
| [weekly-planning-record.md](weekly-planning-record.md)   | 周排期会议记录、资源线和主 R 决策    |
| [insertion-assessment.md](insertion-assessment.md)       | 插入需求影响评估、成本计算和决策留痕 |
| [iteration-retrospective.md](iteration-retrospective.md) | 迭代复盘、流程指标和改进行动         |

## 线上问题分析

| 模板                                             | 用途                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| [bug-analysis-report.md](bug-analysis-report.md) | 单个或批量线上 BUG 的证据链、根因判断和可验证改进措施；五块结论式结构 |

## 片段

| [_ai-usage-block.md](_ai-usage-block.md) | 所有 AI 产出 Must 含 |

## 研发质量规范映射

| 规范                                                                                   | 主要模板                                                 |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| [core/code-review-standard.md](../../core/code-review-standard.md)                     | implementation-plan、pr-checklist                        |
| [core/unit-test-standard.md](../../core/unit-test-standard.md)                         | implementation-plan、self-test-report、pr-checklist      |
| [core/api-contract-standard.md](../../core/api-contract-standard.md)                   | tech-design、test-plan、pr-checklist、test-report        |
| [core/db-change-standard.md](../../core/db-change-standard.md)                         | tech-design、test-plan、pr-checklist、test-report        |
| [core/self-test-evidence-standard.md](../../core/self-test-evidence-standard.md)       | self-test-report、pr-checklist、test-report              |
| [core/frontend-quality-standard.md](../../core/frontend-quality-standard.md)           | tech-design、test-plan、pr-checklist、test-report        |
| [core/bug-analysis-evidence-standard.md](../../core/bug-analysis-evidence-standard.md) | bug-analysis-report、线上问题复盘、代码与数据联合分析    |
| [core/bug-analysis-report-format.md](../../core/bug-analysis-report-format.md)         | bug-analysis-report 的输出格式：五块结论式结构与取值口径 |

见 [core/artifacts.md](../../core/artifacts.md)

# 规范索引

| 文档                                                                     | 内容                                                                                                 |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| [glossary.md](glossary.md)                                               | 术语、阶段代号、ID 体系、PDF Gate 对照                                                               |
| [team-collaboration-model.md](team-collaboration-model.md)               | 团队 AI 协作总模型：标准产物、AI 生成、AI 审核、人工准出、持续优化                                   |
| [lifecycle.md](lifecycle.md)                                             | 全链路、串行/并行、时限、阶段交接                                                                    |
| [sop-delivery-process.md](sop-delivery-process.md)                       | 产研需求交付流程 SOP：需求池、周排期、插入、Jira、发布、复盘                                         |
| [sop-delivery-process.yaml](sop-delivery-process.yaml)                   | Hub / Agent 可消费的流程治理元数据                                                                   |
| [gates.md](gates.md)                                                     | **所有 Gate 检查表**（权威）                                                                         |
| [checkpoints.yaml](checkpoints.yaml)                                     | 业务阶段与检查点元数据（产品展示名、角色、产物）                                                     |
| [deliverables.yaml](deliverables.yaml)                                   | 阶段 -> 角色 -> 交付物映射（角色工作台与需求交付看板）                                               |
| [artifacts.md](artifacts.md)                                             | 产出物与模板映射                                                                                     |
| [ai-governance.md](ai-governance.md)                                     | AI 强制点、留痕、A/B/C/D 分级、Agent 权限                                                            |
| [ai-friendly.md](ai-friendly.md)                                         | AI 友好文档、Figma AI 双轨、Context 可读链                                                           |
| [hub-mcp-tool-boundary.md](hub-mcp-tool-boundary.md)                     | Hub MCP 工具边界：本机 Codex、受控代码快照、受控数据查询、Bridge/共享执行器边界                      |
| [local-ai-collaboration.md](local-ai-collaboration.md)                   | 开发工程师 Codex 规划、Cursor 执行、Codex 验收的本地 AI 协作协议                                     |
| [ai-gate-engine.md](ai-gate-engine.md)                                   | 公共 AI Delivery Gate Engine 触发、输入输出、落地阶段                                                |
| [gate-policy.md](gate-policy.md)                                         | 公共 Gate Pass/Fail/豁免判定策略                                                                     |
| [gate-result-schema.md](gate-result-schema.md)                           | Gate 结构化结果 Schema                                                                               |
| [go-coding-standard.md](go-coding-standard.md)                           | Go 编程规范、工具链、G3 提测准入接入                                                                 |
| [go-service-engineering-standard.md](go-service-engineering-standard.md) | Raytheon Go 服务工程分层、Bootstrap、Nacos、Makefile/Docker 与审查清单                               |
| [unit-test-standard.md](unit-test-standard.md)                           | 单元测试分层、必测范围、覆盖率、G3/PR/MR 证据与 GitLab Hook Review 口径                              |
| [code-review-standard.md](code-review-standard.md)                       | 代码评审维度、MR 必备信息、自动 Review finding 分级                                                  |
| [api-contract-standard.md](api-contract-standard.md)                     | HTTP/gRPC/Webhook 接口契约、错误码、鉴权、幂等和兼容性                                               |
| [db-change-standard.md](db-change-standard.md)                           | DDL/DML/migration、索引、历史数据修复、回滚和校验证据                                                |
| [self-test-evidence-standard.md](self-test-evidence-standard.md)         | G3 自测证据类型、质量要求、例外说明和复核口径                                                        |
| [frontend-quality-standard.md](frontend-quality-standard.md)             | 前端 Loading/Empty/Error/Disabled、任务状态、分页折叠和可读性                                        |
| [bug-analysis-evidence-standard.md](bug-analysis-evidence-standard.md)   | BUG/线上问题的证据链、代码与数据根因分类、结论置信度和预防闭环                                       |
| [bug-analysis-report-format.md](bug-analysis-report-format.md)           | 线上问题分析的输出格式权威：五块结论式结构（下一步动作 / 问题原因 / 修复方案 / 影响范围 / 自测结论） |
| [roles.md](roles.md)                                                     | 角色职责与 RACI                                                                                      |
| [coverage.md](coverage.md)                                               | PRD / P0 覆盖率计算                                                                                  |
| [boundaries.md](boundaries.md)                                           | 边界测试目录 B1–B13                                                                                  |
| [compliance.md](compliance.md)                                           | 合规与驳回                                                                                           |
| [metrics.md](metrics.md)                                                 | 效能指标                                                                                             |
| [context-pack.md](context-pack.md)                                       | Context Pack 目录与 Agent 读取顺序                                                                   |
| [repo-extension-standard.md](repo-extension-standard.md)                 | 按动作发现业务仓库规范与检查表，核对来源；不执行声明的检查                                           |

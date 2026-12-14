# Go 服务工程规范

> 适用范围：Raytheon Go 后端服务、BFF、worker、cron、consumer、内部工具。通用 Go 语言规则见 [go-coding-standard.md](go-coding-standard.md)。

## 1. 分层架构

| 层             | 目录建议                   | 职责                                             |
| -------------- | -------------------------- | ------------------------------------------------ |
| Domain         | `internal/domain/`         | 领域实体、仓储接口、领域服务；不依赖基础设施     |
| Service        | `internal/service/`        | 应用用例与完整业务流程；协调领域与基础设施       |
| Application    | `internal/application/`    | HTTP/gRPC/Cron/Consumer 接入；只做协议转换与分发 |
| Infrastructure | `internal/infrastructure/` | 数据库、Redis、MQ、外部服务客户端等实现          |
| Bootstrap      | `internal/bootstrap/`      | 配置加载、依赖组装、资源初始化与关闭             |

Cron 和 Consumer 只负责调度或消息分发；业务逻辑应通过 service 或 gRPC 用例执行，不应直接散落在调度入口中。

## 1.1 领域建模与数据访问

中后台、告警、工单、运营平台等服务 SHOULD 明确区分领域对象、资源目录、事件明细、处置流程和统计投影：

- 核心实体使用稳定 ID 关联；名称、展示文案、外部账号、团队名等可变文本只作为属性或历史快照。
- 领域状态变化 SHOULD 有明确状态机或用例方法；ACK、关闭、重开、分派、静默、合并、审批等动作 SHOULD 记录 timeline/audit。
- 仓储接口表达领域需要，不暴露传输层结构；Infrastructure 实现数据库、Redis、MQ、外部服务细节。
- 列表和详情查询 MUST 使用明确 SQL 条件、排序和分页，不应依赖加载全量对象后在内存中过滤。
- 统计、趋势、SLA、排行榜和看板数据 SHOULD 通过投影表、聚合表、异步清洗或事件驱动更新提供；不要默认每个请求实时扫描明细表。
- Redis/cache 只能作为加速层；设计 MUST 说明 DB 事实源、失效时机、TTL、降级行为和一致性边界。
- 避免将普通写操作实现为“大 Store / 全量对象图 / Mutate everything”。批量迁移、重建投影等离线任务也应有独立路径和资源边界。

Repository 层 SHOULD 统一项目标准 ORM、中间件、日志和事务管理。确需使用 raw SQL 时，必须封装在 Infrastructure 层，说明原因，并保持字段扫描、错误包装、超时、日志字段和事务边界一致。

## 2. Bootstrap Adapter

Go 服务 SHOULD 使用 Bootstrap Adapter 集中完成：

- 加载配置并支持 `-f` 参数；
- 初始化数据库、Redis、MQ、外部客户端；
- 组装 repository、domain service、application service；
- 提供资源关闭能力；
- 让 `cmd/*/main.go` 保持简洁。

`main.go` 建议只保留：创建 Bootstrap、取出业务组件、启动服务、等待优雅关闭。

## 3. 配置规范

所有服务 MUST 支持：

```text
命令行 -f > CONFIG_PATH 环境变量 > 默认 config/config.yaml
```

配置结构 SHOULD 定义在组件内部，例如 `internal/infrastructure/database.Config`，并带 `yaml` 标签。可选组件 MUST 有 `enabled` 字段，未启用时不应导致服务启动失败。

业务运行配置（包括按环境变化的地址、开关及凭据）优先由受控 Nacos 管理，不以 Kubernetes 环境变量或 Secret 注入作为默认方案。不得将真实敏感信息提交到仓库或打入镜像；使用 Nacos 存放敏感配置时，应落实访问控制、审计、脱敏和轮换。

连接 Nacos 本身所需的地址、命名空间及必要认证属于启动引导，可以通过本地配置或平台机制提供，避免循环依赖。确有重大收益或无法使用 Nacos 时可采用 K8s Secret、环境变量等方式；方案需说明具体原因、收益与代价、配置来源与优先级、交付依赖、变更及回滚方式。不能仅因方便部署就新增注入依赖。

设计须说明各环境 Data ID、配置发布与服务发布顺序、加载和生效方式、缺失或 Nacos 不可用时的启动/降级策略，以及旧版本兼容和验证方法。已存密文依赖的加密密钥必须规划稳定使用和轮换迁移，不能因重启或滚动发布随意更换。

## 4. Nacos 多 DataID

复杂服务 SHOULD 使用多 DataID 并采用顶级前缀：

```yaml
main:
  mysql:
    enabled: true

feature:
  some_flag: true
```

要求：

- DataID 的 `type` 与顶级前缀一致；
- 不同 DataID 不共享裸顶级键，避免合并冲突；
- 热更新回调只更新可热变更配置，不重建不可热替换资源；
- 本地配置只保留 Nacos 连接与非敏感默认项。

## 5. Makefile 与 Docker

Makefile 只负责本地开发与开发环境镜像构建，SHOULD 包含：

- `build`, `build-linux`
- `test`, `fmt`, `vet`, `lint`
- `run` 或服务粒度 `run-http`, `run-worker`
- `build-docker`, `build-docker-push`

测试、预发、生产部署由 CI/Jenkins/运维流水线处理，不在 Makefile 中堆叠复杂环境分支。

Docker/Jenkins 镜像 SHOULD：

- 使用预编译二进制与明确配置入口；
- 支持 `./main -f ./conf/config.yaml`；
- 包含必要调试工具；
- 设置时区；
- 在 K8s 中配置健康检查。

## 6. 本地开发依赖

本地 Docker Compose 依赖放在 `local/` 目录，不作为线上部署配置：

- `local/docker-compose.yml`
- `local/docker/mysql/init.sql`

MySQL、Redis 等依赖需要健康检查和 volume 持久化。测试配置与本地 compose 的账号、端口、库名要保持一致。

## 7. 禁止事项

- 不在业务层依赖传输层实现细节。
- 不在仓库中提交真实密码、Token、Cookie、JWT 密钥。
- 不在普通服务代码中使用标准库 `log` 替代统一日志库。
- 不创建跨项目相对路径 `replace`，除非正在调试该共享库且不会提交。
- 不在 `main.go` 中写复杂初始化逻辑。
- 不创建循环导入；子包不导入父包。
- 不用粗粒度分布式锁包住完整业务执行。

## 8. Review Checklist

| 检查项     | 口径                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| 架构分层   | Domain 不依赖 Infrastructure/Application                                                             |
| 领域模型   | 核心实体、稳定 ID、状态机、timeline/audit 清晰                                                       |
| 用例封装   | Service 层表达完整业务流程                                                                           |
| 数据访问   | Repository 边界清楚，无全量对象图写路径；列表/详情有稳定 SQL 约束                                    |
| 统计投影   | 看板、趋势、SLA 等指标有聚合/投影策略，不依赖高频实时扫明细                                          |
| 缓存一致性 | Redis/cache 有事实源、失效、TTL 和降级说明                                                           |
| 启动入口   | `main.go` 简洁，Bootstrap 可测试                                                                     |
| 配置       | 支持 `-f`，敏感信息不在仓库                                                                          |
| Nacos      | 多 DataID 有顶级前缀，热更新边界清楚                                                                 |
| 可选组件   | `enabled=false` 时服务可启动                                                                         |
| 日志       | 统一日志库，无敏感信息                                                                               |
| 错误       | 不静默丢弃关键错误，跨层保留根因                                                                     |
| 测试       | 核心领域/服务逻辑有表驱动测试；必测范围与例外说明符合 [unit-test-standard.md](unit-test-standard.md) |
| 部署       | Makefile/Docker/健康检查符合约定                                                                     |

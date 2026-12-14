# AI Delivery Kit

AI Delivery Kit 是公司级的 AI 交付规范包，用来沉淀产品、研发、测试在需求协作过程中的公共规则、模板、提示词、Skills 和工具适配配置。

它不是单独的业务系统，也不是某个 AI 工具的私有配置。它的定位是：

```text
一套公司级交付标准，多种 AI 工具和平台统一消费。
```

AI Delivery Hub 负责承载需求流转、文档协作、本地 Codex Bridge、MCP 进度回传和人工确认；AI Delivery Kit 负责定义“每个阶段、每个角色、每类交付物应该怎么做、怎么检查、用什么模板和提示词”。

当前仓库仍处于试点建设阶段，可以快速迭代，不需要背历史包袱。但新增规则、模板、提示词和适配器时，应统一在本仓库内沉淀，避免散落在个人提示词、Hub 前端代码或某个项目目录里。

## 解决什么问题

传统的 Jira、TAPD、Confluence 更擅长记录任务和文档，但很难把页面上的需求流转和每个人本地 AI 工具的工作过程打通。AI Delivery Kit + AI Delivery Hub 的目标是：

- 让产品、研发、测试围绕同一个“需求”协作，而不是各写各的文档。
- 明确每个阶段要交付什么内容、由谁负责、怎么检查。
- 让 AI 不是自由发挥，而是按统一模板、统一规则、统一提示词生成和审查。
- 支持本地 Codex / Cursor 等工具读取同一套规范。
- 支持 AI Delivery Hub 根据 Kit 配置动态展示阶段、角色交付物和检查规则。
- 持续沉淀优秀样例、常见问题和团队最佳实践。

## 仓库地址

```text
git@gitlab.hahabianli.com:raytheon-middleware/ai-delivery-kit.git
```

包根目录就是仓库根目录。

运行时约定：

| 配置项                 | 推荐值            |
| ---------------------- | ----------------- |
| `kit_repo.path`        | `.`               |
| `kit_repo.target_path` | `ai-delivery-kit` |
| 运行时 `kit_path`      | `ai-delivery-kit` |

后续不要在新规则、提示词、模板或适配器中继续引入旧的产品化包名。

## 快速开始

### 安装到 Codex

```bash
./install.sh codex --validate
./install.sh codex --write-codex-agents /path/to/workspace
```

安装后：

- Skills 会安装到 `~/.codex/skills`
- Kit 包会安装到 `~/.codex/ai-delivery-kit`
- 指定工作区会生成或更新 `AGENTS.md`，让 Codex 能定位 Kit

### 安装到 Cursor

```bash
./install.sh cursor --validate
./install.sh cursor --write-cursor-rules /path/to/workspace
```

安装后：

- Cursor 规则会写入 `/path/to/workspace/.cursor/rules/ai-delivery-kit.mdc`
- 项目本地会保留可读的 Kit 副本，方便 Cursor 引用规范、模板和提示词

### 同时安装 Codex 和 Cursor

```bash
./install.sh both --validate --workspace /path/to/workspace
```

这是项目工作区推荐用法。它会同时写入 Codex 的 `AGENTS.md` 和 Cursor 的项目规则。

从旧版升级时，测试方案与用例审核统一用 `test-design-review`，S4a 执行、失败诊断和缺陷登记统一用 `test-automation-run`。[旧名称映射](skills/retired-skills.tsv)记录各自对应的入口。升级或直接卸载旧版时，安装器将能确认属于 Kit 的退役技能移到 skills 目录旁的 `*-retired-backup`，并打印备份路径。无法确认来源、内容已改动或存在备份冲突的目录会保留并提示。用 `--dry-run` 可查看处理范围。

### 仅校验仓库

```bash
./tests/validate-package.sh
```

每次调整 Kit 后都建议执行一次。

## 目录结构

```text
ai-delivery-kit/
├── kit.yaml                         # 包元信息和入口声明
├── core/                            # 核心规则、阶段、角色、检查点、工程质量标准
│   ├── checkpoints.yaml             # 面向产品化展示的阶段和检查点元数据
│   ├── deliverables.yaml            # 阶段 -> 角色 -> 交付物配置，Hub 工作台消费
│   ├── sop-delivery-process.yaml    # 需求池、排期、插入、Jira、发布、复盘的机器可读 SOP
│   ├── sop-delivery-process.md      # 产研需求交付流程 SOP 说明
│   ├── gates.md                     # 检查点规则说明
│   ├── gate-policy.md               # 检查点判定策略
│   ├── team-collaboration-model.md  # 团队协作模型
│   └── *-standard.md                # 工程、测试、前端、接口、数据库等质量标准
├── artifacts/
│   ├── templates/                   # PRD、技术方案、测试方案、自测报告等模板
│   ├── schemas/                     # 结构化结果和契约
│   └── examples/                    # 优秀样例和反例
├── prompts/                         # AI 生成、修订、自检、评审提示词
├── skills/                          # Codex Skills 源文件
├── adapters/
│   ├── codex/                       # Codex AGENTS 模板和安装说明
│   ├── cursor/                      # Cursor Rules 模板和安装说明
│   ├── ai-delivery-hub/             # Hub 消费 Kit 的契约说明
│   └── gate-engine/                 # 内置检查引擎消费 Kit 的契约说明
├── governance/                      # 贡献、Owner、评审策略
├── guides/                          # 团队落地指南、角色指南、试点指南
├── tests/                           # 包结构校验
└── install.sh                       # 安装器
```

## 团队协作主线

Hub 的主线是“需求”，不是“某一份 PRD”。产品、研发、测试都围绕同一个需求工作区协作。

当前 Kit 定义的主流程：

| 阶段         | 主要目标                                           | 典型交付物                                                                                                        |
| ------------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 产品需求设计 | 把需求讲清楚、边界讲清楚、验收口径讲清楚           | `PRD.md`、`prd-self-check.md`、`prototype-notes.md`、`dev-prd-review.md`、`qa-prd-review.md`、`review-minutes.md` |
| 技术方案设计 | 研发明确实现方案，测试明确测试策略                 | `tech-design.md`、`test-plan.md`、`test-cases.md`                                                                 |
| 编码执行     | 研发按方案实现并提供可检查的自测证据               | `implementation-plan.md`、`self-test-report.md`、`pr-checklist.md`                                                |
| 验收发布     | 测试给出结果，产品确认验收，团队沉淀发布和复盘材料 | `test-report.md`、`acceptance-record.md`、`release-plan.md`、`outcome-review.md`                                  |

检查点内部仍可以保留稳定 ID，例如 `R0`、`G1`、`G2a`、`G2b`、`G3`、`G5`，但对外展示应优先使用 `core/checkpoints.yaml` 中的中文名称，例如“需求完整性检查”“需求共识评审”“技术方案审核”“提测准入”。

## 各角色怎么用

### 产品

产品侧重点是把需求变成可评审、可实现、可测试的标准材料：

- 使用 `artifacts/templates/PRD.md` 编写产品需求文档。
- 使用 `artifacts/templates/prd-self-check.md` 完成 PRD 自检。
- 必要时补充 `prototype-notes.md`。
- 根据研发、测试预审问题补齐范围、用户故事、AC、边界、风险和验收口径。

常用入口：

- `prompts/S0-PRD.md`
- `prompts/R0-prd-self-check.md`
- `skills/delivery-gate-docs`

### 研发

研发侧重点是从需求出发，确认能不能做、怎么做、怎么自测、怎么提测：

- 使用 `dev-prd-review.md` 挑出需求中的技术疑问和不明确点。
- 使用 `tech-design.md` 输出技术方案。
- 使用 `implementation-plan.md` 规划实现。
- 使用 `self-test-report.md` 和 `pr-checklist.md` 给出提测前证据。
- 对 Go 服务、接口、数据库、前端交互、单元测试等质量要求，参考 `core/*-standard.md`。

常用入口：

- `skills/prd-prototype-challenge`
- `skills/tech-design-coverage-review`
- `skills/self-test-coverage-check`
- `skills/dev-self-test-judgment`，根据 PRD 和/或技术方案判定能否研发自闭环
- `skills/go-service-code-review`
- 根据 Jira 任务或中文需求推荐并校验个人或汇总分支名。[git-branch-name](skills/git-branch-name/SKILL.md)
- 创建任务分支时立即推送并建立或复用草稿 MR，提测时沿用同一条 MR。[draft-mr-workflow](skills/draft-mr-workflow/SKILL.md)
- 创建开发或晋级 MR 时，按实际交付内容生成并检查标题。[mr-title](skills/mr-title/SKILL.md)
- `mr-review-comments` 随 Codex Skills 安装，可按次授权或通过个人指令自动回写 GitLab 和云效 Codeup 的 MR 评审结论。[安装与启用](skills/mr-review-comments/SKILL.md#安装与启用)
- `skills/codex-cursor-handoff`，开发工程师本地协作流程；Cursor-default workspace 中代码修改默认走 Codex 规划、Cursor 执行、Codex 验收，但不是 Gate 强制检查点

服务端 HTTP 接口改完准备提联调时，用自然语言交代改动范围与交付目标。已安装的 `server-api-integration-doc` 会作为候选工作流。例如「这次后端接口改完了，准备提联调。请对比需求分支和基线，整理给前端的接口变更、入参出参和请求响应样例。」

文档生成后会检查 Apifox 同步能力。有可写工具时，确认目标项目和接口范围后执行同步。缺少可写工具时，说明未同步并提示构建或接入同步工具。

### 线上问题分析

研发、产品和测试共同分析线上 BUG、事故或重复问题时，使用 bug-root-cause-analysis Skill、core/bug-analysis-evidence-standard.md、core/bug-analysis-report-format.md 和 artifacts/templates/bug-analysis-report.md。分类结果必须逐条绑定证据；无法确认的保留为待验证，不根据标签推断全量原因。产出固定为五块结论式结构：下一步动作 → 问题原因 → 修复方案 → 影响范围 → 自测结论，下一步动作置顶。已有排查链路原样搬入，没有则按模板写。

### 测试

测试侧重点是让需求可测、方案可覆盖、用例可追踪、验收可闭环：

- 使用 `qa-prd-review.md` 在需求阶段提前发现不可测、边界缺失和验收口径不清。
- 使用 `test-plan.md` 和 `test-cases.md` 输出测试方案和用例。
- 使用 `test-report.md` 输出测试结果。
- 使用 `acceptance-record.md` 支持最终验收。

常用入口：

- `skills/prd-prototype-challenge`
- `skills/test-design-review`
- `skills/test-cases-generate`
- `skills/test-automation-run`
- `skills/dev-self-test-judgment`，根据 PRD 和/或技术方案判定研发自闭环、研测协作或测试全验
- `prompts/S4-test-report.md`

## AI 工具如何消费 Kit

### Codex

Codex 通过三部分使用 Kit：

1. `~/.codex/ai-delivery-kit` 中的完整规范包。
2. `~/.codex/skills` 中安装的 Skills。
3. 项目工作区的 `AGENTS.md`，用于告诉 Codex 本项目使用 AI Delivery Kit。

当任务涉及 PRD、技术方案、测试方案、检查点、Hub Work Item 或文档修订时，Codex 应优先读取 Kit 中的模板、提示词和规则，不应凭记忆生成。

### Cursor

Cursor 通过项目内 `.cursor/rules/ai-delivery-kit.mdc` 和本地 Kit 副本读取规则。

在 Cursor-default workspace 中，研发实现类代码修改默认由 Codex 输出计划和验收清单，Cursor 执行，Codex 复审。这个流程属于开发者本地协作规范，不是团队 Gate 强制检查点。

自动联动前必须先在同一执行环境完成 Cursor Agent 登录与预检：

```bash
cursor agent login
cursor agent status
cursor agent models
```

如果出现 `SecItemCopyMatching failed -50`，先处理 Cursor CLI 登录态、macOS Keychain 或执行环境不一致问题，再重试自动联动。

如果普通 Terminal 中预检通过，但 Codex 拉起 Cursor Agent 失败，通常是 Codex 所在执行环境无法访问 Cursor CLI 写入 macOS Keychain 的登录态。应优先在 Codex 将要调用 Cursor 的同一环境重新登录并批准 Keychain 访问；仍不行时，按组织策略使用 `CURSOR_API_KEY` / `cursor agent --api-key <key>`，或退回手工 Cursor 执行 `.ai-handoff/`。

### AI Delivery Hub

Hub 应把 Kit 当作配置源和规则源，而不是在前端或后端硬编码流程：

- 流程治理、需求池、排期、插入、Jira、发布和复盘读取 `core/sop-delivery-process.yaml`
- 阶段和检查点读取 `core/checkpoints.yaml`
- 角色交付物读取 `core/deliverables.yaml`
- 模板读取 `artifacts/templates/`
- 提示词读取 `prompts/`
- 检查规则读取 `core/gates.md` 和 `core/gate-policy.md`

复杂数据分析和本地 Codex 工具协作应遵循 `core/hub-mcp-tool-boundary.md`：

- 产品、测试默认只配置 `ai-delivery-hub` MCP，在本机 Codex 中继续分析。
- 代码上下文由 Hub 云端代码快照提供，不要求个人本地 clone 仓库。
- 数据查询由 Hub 受控工具代理，不要求个人本地安装 `wework-sql` 或持有数据库凭证。
- 业务系统和外部系统只能只读；不得发送消息、增删改数据、调用可能写入或触发副作用的接口，也不得执行 DML/DDL/admin/锁定读 SQL。
- 唯一允许写入的是 Hub 任务元数据，例如进度、澄清问题和最终分析结果。
- Local Bridge / 共享执行器是自动派单和托管执行路径，不是个人自助分析前置条件。

### Gate Engine

检查引擎应读取 Kit 中的规则、模板和结果 Schema，输出可追踪的结构化检查结果。

权威入口：

- `core/gates.md`
- `core/gate-policy.md`
- `artifacts/schemas/gate-result-schema.md`
- `prompts/gate-review.md`

## 维护约定

### 修改规范

如果要调整阶段、角色、检查点或质量规则，优先修改：

- `core/checkpoints.yaml`
- `core/deliverables.yaml`
- `core/gates.md`
- `core/gate-policy.md`
- `core/*-standard.md`

### 修改模板

如果要调整某类文档应该怎么写，优先修改：

- `artifacts/templates/`

模板应尽量做到：

- 标题稳定
- 字段可复制
- ID 可追踪
- 能被 AI 和人类同时理解
- 能被 Hub 和 Gate Engine 读取或检查

### 修改提示词

如果要调整 AI 如何生成、修订、自检或评审文档，优先修改：

- `prompts/`

提示词不要散落在 Hub 前端、后端代码或个人笔记里。需要产品化复用的提示词，应沉淀回本仓库。

### 修改 Skills

如果要新增或调整 Codex Skills：

- 修改 `skills/<skill-name>/SKILL.md`
- 同步更新 `skills/manifest.tsv`
- 执行 `./install.sh codex --validate`

更名或退役时，同步更新旧名称映射和工作流引用，并运行 `./tests/validate-package.sh --with-skill-upgrades`。该命令同时检查注册、引用及旧安装的升级和卸载行为。

### 修改工具适配

如果要调整 Codex、Cursor、Hub 或 Gate Engine 的接入方式：

- 修改 `adapters/`
- 必要时同步更新 `install.sh`
- 更新对应目录下的 `README.md`

## 贡献流程

推荐流程：

1. 先明确要解决的问题：模板不够用、规则不清楚、提示词不好用，还是 Hub 消费契约要变。
2. 修改 Kit 源文件。
3. 更新 `CHANGELOG.md`。
4. 执行校验：

```bash
./tests/validate-package.sh
```

5. 如果影响 Codex 或 Cursor 使用方式，执行安装器验证：

```bash
./install.sh both --validate --dry-run --workspace /path/to/workspace
```

6. 合并后通知团队重新安装或让 Hub 拉取最新 Kit。

## 常用文件索引

| 目标             | 文件                                                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 包元信息         | `kit.yaml`                                                                                                                                                       |
| 阶段和检查点     | `core/checkpoints.yaml`                                                                                                                                          |
| 角色交付物配置   | `core/deliverables.yaml`                                                                                                                                         |
| 检查点规则       | `core/gates.md`                                                                                                                                                  |
| 检查策略         | `core/gate-policy.md`                                                                                                                                            |
| 团队协作模型     | `core/team-collaboration-model.md`                                                                                                                               |
| 工程质量标准     | `core/code-review-standard.md`、`core/unit-test-standard.md`、`core/api-contract-standard.md`、`core/db-change-standard.md`、`core/frontend-quality-standard.md` |
| 文档模板         | `artifacts/templates/`                                                                                                                                           |
| AI 提示词        | `prompts/`                                                                                                                                                       |
| Codex 适配       | `adapters/codex/`                                                                                                                                                |
| Cursor 适配      | `adapters/cursor/`                                                                                                                                               |
| Hub 适配         | `adapters/ai-delivery-hub/`                                                                                                                                      |
| Gate Engine 适配 | `adapters/gate-engine/`                                                                                                                                          |
| 贡献说明         | `governance/contribution.md`                                                                                                                                     |
| 规划路线         | `ROADMAP.md`                                                                                                                                                     |

## 常见问题

### AI Delivery Kit 和 AI Delivery Hub 是什么关系？

Kit 是规则、模板、提示词和 Skills 的源头；Hub 是需求协作和流转平台。Hub 应消费 Kit，而不是把 Kit 的规则硬编码在系统里。

### 是否必须使用 Codex 或 Cursor？

不是。Kit 是工具无关的规范包。Codex 和 Cursor 只是当前优先适配的本地 AI 工具。

### 开发一定要使用 Codex -> Cursor 联动吗？

它不是团队 Gate 强制检查点，也不要求产品、测试使用 `.ai-handoff/`。但如果团队或 workspace 声明 Cursor-default 模式，开发类代码修改默认按“Codex 做规划、Cursor 做实现、Codex 做验收”执行。

### 为什么要把模板和提示词放在仓库里？

因为团队需要共同维护、共同迭代、可审查、可回滚的公共知识。个人提示词无法形成组织能力。

### Hub 页面上应该展示 R0、G1 这些代号吗？

对用户优先展示中文名称，例如“需求完整性检查”“技术方案审核”。代号可以作为内部稳定 ID 保留，但不应成为主要产品文案。

## 当前状态

当前版本：`1.0.0`

当前状态：`experimental`

这意味着本仓库仍在试点中，欢迎快速调整。但所有调整都应回到同一个源头：AI Delivery Kit。

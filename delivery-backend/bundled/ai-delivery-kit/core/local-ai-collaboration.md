# 本地 AI 工具协作便利规范

> **定位**：定义开发工程师本地 AI 工具之间的协作协议，让 Codex、Cursor、Claude Code 等工具可以基于同一份 AI Delivery Kit 任务上下文协作。  
> **边界**：这是 AI Delivery Kit 规范，不是 `ai-delivery-hub` 必须实现的产品能力；平台可以提供辅助入口，但不得成为该流程的唯一依赖。
> **适用对象**：面向开发工程师在代码实现、缺陷修复、前端交互调整、重构、测试代码修改等开发任务中的本地 AI 协作；产品、测试不需要按本流程操作。
> **强制性**：该流程不是 Gate 硬门槛；但当团队或 workspace 明确采用 Cursor-default 模式时，开发类代码修改默认由 Cursor Agent 执行，Codex 负责规划与验收。

---

## 1. 目标

本规范面向开发工程师，在需要多 AI 工具协作时提供统一协议，解决三个问题：

1. **Codex 规划清楚**：先把任务目标、范围、验收标准和风险写成可执行计划。
2. **Cursor 执行可控**：Cursor 根据计划改代码，并留下执行结果、验证命令和未完成项。
3. **Codex 验收闭环**：Codex 基于 diff、测试结果和执行记录做二次审核，确认是否满足 AI Delivery checkpoint。

Cursor-default workspace 中的开发任务默认分工：

| 阶段     | 主工具 | 产出                               |
| -------- | ------ | ---------------------------------- |
| 规划     | Codex  | 任务计划、验收清单、风险约束       |
| 开发执行 | Cursor | 代码改动、执行结果、验证记录       |
| 验收     | Codex  | Code Review、Gate 对齐结论、返工项 |
| 人工确认 | Owner  | 是否提交、合并、发布               |

产品和测试仍按 `PRD.md`、`prd-self-check.md`、`test-plan.md`、`test-report.md` 等 AI Delivery artifact 工作，不要求维护 `.ai-handoff/`。

---

## 2. 非目标

以下事项不属于本规范的强制要求：

- 不要求 AI Delivery Hub 或 `ai-delivery-hub` 编排 Cursor。
- 不要求平台读取员工本地 Codex / Cursor 会话内容。
- 不要求产品、测试、运营等非开发角色使用本流程。
- 不要求团队统一使用某一个本地 AI 工具。
- 不要求自动提交 git commit、push、merge 或发布。
- 不要求跳过人工 Review、Gate 签字或发布确认。
- 不要求把 `.ai-handoff/` 的存在作为 Gate Pass 前置条件。

AI Delivery Kit 在这里提供 **交接物、状态口径、验收标准** 的推荐模板；具体用复制粘贴、CLI、Bridge、脚本或 IDE 插件实现，由团队和个人自行选择。

---

## 3. 协作模式

| 模式                | 说明                                                                                           | 适用                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Cursor-default 模式 | Codex 默认不直接改产品/测试代码；Codex 写任务包并调用 Cursor 执行，完成后 Codex 审 diff 与验收 | 推荐用于开发工程师代码实现、缺陷修复、重构、测试代码修改 |
| 手工模式            | Codex 输出计划，用户复制给 Cursor，Cursor 执行后再让 Codex 验收                                | Cursor Agent 不可用或用户选择手工时                      |
| 本地自动模式        | 本地脚本或个人工具读取计划并调用 Cursor CLI / Cursor Agent                                     | 个人提效、团队试点                                       |
| 受控 Multitask 模式 | Codex 预先拆分无依赖、无写入冲突的任务，Cursor 父 Agent 通过并行子 Agent 分波执行              | 大型任务中可独立实现和验证的工作流                       |
| 平台辅助模式        | AI Delivery Hub 生成 Work Item / AI 执行提示词，员工本地 Codex 拉取处理                        | 文档协作与 Draft Revision                                |
| 团队工具模式        | 团队自建 Bridge / Bot / CI 执行 AI Delivery Kit 交接协议                                       | 规模化试点                                               |

无论使用哪种模式，建议按 §4 保持交接物结构一致。

### 3.1 Cursor-default 规则

当全局或仓库 `AGENTS.md`、团队约定、或用户明确说明 workspace 采用 Cursor-default 模式时：

1. 代码实现、缺陷修复、重构、前后端调整、测试代码修改默认交给 Cursor Agent。
2. Codex 负责读仓库、技术设计、任务拆分、`.ai-handoff/` 任务包、Cursor 调用、diff 审查和独立验证。
3. Cursor 负责实际编辑产品代码和测试代码。
4. Codex 可以直接编辑 workspace 指令、handoff 文件、评审记录、规划文档和验收文档。
5. Codex 不应直接编辑产品/测试代码，除非用户明确覆盖该规则，或 Cursor Agent 不可用且用户同意 fallback。
6. Cursor 不得 commit、push、merge，除非用户明确要求。

### 3.2 受控 Multitask 规则

Multitask 是本地自动模式的可选执行方式，不是大型任务的默认选择。Codex 必须先读取代码、固定集成契约并形成任务依赖图；Cursor 负责执行，不得自行扩大 Codex 已定义的实现范围。

只有同时满足以下条件的任务才能进入同一并行波次：

1. 前置依赖已经完成。
2. 允许写入的目录或文件互不重叠。
3. 共享 API、DTO、数据库结构、生成文件、依赖文件、锁文件和中心配置已有单一负责人，或已在前置波次完成。
4. 每个任务都有独立可观察结果和验证命令。

不满足这些条件时使用单 Agent 或串行小批次。仓库及 workspace 的 worktree、分支、模型和 Git 安全规则始终优先；不得为了并行而绕过现有开发目录或分支规范。

### 3.3 分支基线门禁

创建开发分支、scratch worktree、`.ai-handoff/` 任务包或调用 Cursor Agent 前，必须先明确分支方向：

1. 实现任务记录 `base -> task branch`；提测/合并/发布记录 `source -> target`。
2. 在目标仓库执行 `git rev-parse --show-toplevel`、`git branch --show-current`、`git status --short --branch`，确认仓库、当前分支和脏文件。
3. `pre`、`test`、`i18n-test`、`release/*` 是集成/验收分支，不是默认开发基线；除非用户在当前任务中明确指定该精确分支为基线，否则不得从这些分支创建 feature/fix 分支或 scratch implementation worktree。
4. `prod`、`main`、`master` 可以按仓库或用户工作流作为开发基线，但必须从它们创建专用任务分支；不得直接在 `prod`、`main`、`master` 上修改产品/测试代码。
5. `pat` 属于环境分支，作为开发基线也需要当前任务的精确确认；“合并/push 到 pre”不等于授权“从 pre 拉开发分支”。
6. 用户要求复用已有分支时，必须切换到该分支并确认 upstream，不得另起一个从集成目标派生的平行分支。
7. `feature/fix -> pre/test/pat` 推进时，只能在任务分支完成提交后使用干净 promotion worktree 执行 merge/cherry-pick/验证；promotion worktree 不得承担产品代码实现。
8. 发现 wrong-base 分支或 worktree 时，立即停止使用，报告路径、ref 和证据；后续只能从已确认的任务分支继续。未经显式 review 和用户指示，不得从 wrong-base worktree 抢救或复制代码。

---

## 4. 标准交接物

开发工程师推荐在目标代码仓库中使用 `.ai-handoff/` 作为本地 AI 协作目录。

```text
.ai-handoff/
├── current-task.md              # Codex 输出：当前任务计划
├── acceptance-checklist.md      # Codex 输出：验收清单
├── task-manifest.md             # Codex 输出：仅 Multitask 使用的依赖图和写入边界
├── cursor-result.md             # Cursor 输出：执行结果
├── codex-review.md              # Codex 输出：验收结论
└── runs/                        # 可选：命令日志、diff 摘要、截图
```

### 4.1 `current-task.md`

建议包含：

| 字段     | 要求                                          |
| -------- | --------------------------------------------- |
| 任务背景 | 引用 PRD / tech-design / Gate finding / issue |
| 目标     | 明确本次要达成什么                            |
| 范围     | 列出允许修改的模块、文件或页面                |
| 非范围   | 明确不做什么，防止 Cursor 扩散                |
| 实施步骤 | 可执行拆分，建议 3-8 步                       |
| 风险     | 数据、安全、兼容、回滚或体验风险              |
| 验证     | 必跑命令、手工检查点、截图要求                |

### 4.2 `acceptance-checklist.md`

建议包含可逐项判断的验收项：

```markdown
# Acceptance Checklist

- [ ] AC-001 ...
- [ ] AC-002 ...
- [ ] TEST-001 运行 `...` 通过
- [ ] UI-001 页面在 desktop/mobile 下无重叠
```

### 4.3 任务包强制要素

交给 Cursor / 其他本地实现 Agent 的任务包必须足够具体，至少包含：

| 要素          | 要求                                                         |
| ------------- | ------------------------------------------------------------ |
| 用户可见目标  | 说明完成后用户能看到、点到或验证到什么                       |
| 允许修改范围  | 写明仓库、模块、页面、服务、接口或文件夹                     |
| 明确非目标    | 写明本批不处理的内容，防止扩散重构                           |
| 当前事实      | 只写 Codex 已从代码或文档读到的事实，不写猜测                |
| 兼容策略      | 明确保留历史兼容，或因测试阶段移除旧命名/旧枚举/旧 API       |
| 分步计划      | 3-8 个可执行步骤，每步有可观察结果                           |
| 验收命令      | Codex 会复跑的 lint / test / build / go test / browser check |
| 人工/视觉检查 | UI、交互、部署态或第三方系统无法自动判断时必须列出           |

如果用户明确说明「测试阶段、没有历史包袱」，任务包应采用单一新模型，不为旧字段、旧枚举、旧 UI 文案增加兼容分支；需要删除旧逻辑时，应把删除范围和验证方式写清。

### 4.4 `cursor-result.md`

Cursor 执行完成后建议写明：

| 字段       | 要求                                |
| ---------- | ----------------------------------- |
| 修改摘要   | 改了哪些模块和行为                  |
| 文件列表   | 关键文件路径                        |
| 验证结果   | 命令、结果、失败原因                |
| 未完成项   | 明确 TODO、风险、需要人工确认的地方 |
| 与计划偏差 | 如果偏离 Codex 计划，建议解释       |

Multitask 模式还应逐项记录任务 ID、子 Agent 状态、实际模型、修改范围和验证结果。只有 Cursor 父 Agent 可以写最终 `cursor-result.md`，子 Agent 不得并发修改该文件。

### 4.5 `codex-review.md`

Codex 验收时建议写明：

| 字段      | 要求                                  |
| --------- | ------------------------------------- |
| 结论      | Pass / ConditionalPass / Fail         |
| Findings  | 按严重级别列出问题                    |
| 验证      | 实际执行或未执行的命令                |
| Gate 对齐 | 是否满足 AI Delivery Kit 当前阶段要求 |
| 后续动作  | 合并、返工、补测或人工确认            |

### 4.6 长任务小步迭代

大型建设任务应先由 Codex 定义整体目标和验收标准，再拆成小批次交给 Cursor 执行。推荐节奏：

1. Codex 读取代码与规范，写出整体目标、边界和批次清单。
2. 每批只解决一个产品化能力或一个明确缺陷簇。
3. Cursor 完成后必须写 `cursor-result.md`。
4. Codex 读取 diff、结果文件和测试输出，复跑关键验证。
5. 只有当前批次通过后，才进入下一批。

批次命名应表达可验收结果，例如「后端 action queue API」、「角色工作台前端接入」、「Draft 审批入口补齐」，避免使用「优化页面」「整理代码」这类不可验收描述。

大型任务不等于并行任务。存在多个无依赖且写入范围互斥的任务时，可以在一个批次内部形成 Multitask 波次；当前波次完成并验收后，才能执行依赖它的下一波。Multitask 模式必须增加 `task-manifest.md`，至少记录任务 ID、结果、依赖、波次、允许/禁止路径和验证命令。详细执行方式以 `codex-cursor-handoff` skill 的 `references/multitask.md` 为准。

---

## 5. 推荐流程

### 5.1 Codex 规划

在 Cursor-default workspace 中，开发工程师可以直接向 Codex 描述代码任务；Codex 应默认写 `.ai-handoff/` 并调用 Cursor Agent，不需要用户每次重复「交给 Cursor」。例如：

```text
修复需求详情页阶段进度错位问题，并完成验收
```

非 Cursor-default workspace 中，也可以向 Codex 发起：

```text
帮我规划 ai-delivery-hub-web 前端重构，交给 Cursor 做
```

如果希望 Codex 直接调用本机 Cursor CLI / Cursor Agent：

```text
帮我规划 ai-delivery-hub-web 前端重构，并直接让 Cursor 执行，你来验收
```

Codex 应先读代码与 AI Delivery Kit 上下文，再按 `codex-cursor-handoff` skill 生成交接计划。`.ai-handoff/` 是内部交接物，用户不需要在指令里显式声明。

### 5.2 Cursor 执行

自动模式下由 Codex 调用本机 Cursor CLI / Cursor Agent。首次使用或遇到认证错误时，必须先完成 Cursor CLI bootstrap：

```bash
command -v cursor
cursor --version
cursor agent --help
cursor agent login
cursor agent status
cursor agent models
```

如果 `cursor` 命令不存在，应先在 Cursor App 中安装 shell command（通常是 Command Palette 中的 `Shell Command: Install 'cursor' command in PATH`），然后重新打开终端。

如果 `cursor agent login` 无法打开浏览器，可以使用：

```bash
NO_OPEN_BROWSER=1 cursor agent login
```

`cursor agent status` 和 `cursor agent models` 必须在 Codex 将要调用 Cursor Agent 的同一执行环境中通过，才允许自动执行。若出现 `SecItemCopyMatching failed -50`，应视为 Cursor CLI/Agent 登录态、macOS Keychain 或执行环境不一致问题，先引导用户重新登录和预检，不应继续重试 `cursor agent --print ...`，也不应把它判定为业务任务失败。

如果普通 Terminal / Cursor terminal 中 `cursor agent status` 与 `cursor agent models` 通过，但 Codex 拉起同样命令失败，应判定为 Codex 执行环境无法读取 Cursor CLI 保存在 macOS Keychain 中的登录态。排障顺序：

1. 确认 Codex 与可用终端使用同一个 macOS 用户、`HOME`、`PATH` 和 `cursor` 二进制。
2. 尽量在 Codex 将要调用 Cursor Agent 的同一执行路径下运行 `cursor agent login`，并让用户批准 macOS Keychain 访问提示。
3. 如果只能在普通终端成功，说明这是 App 授权 / Keychain 访问边界，不是业务代码失败，也不是 skill 失效。
4. 在组织允许时改用 `CURSOR_API_KEY` / `cursor agent --api-key <key>`；否则退回手工 Cursor 执行 `.ai-handoff/`，Codex 继续负责 diff 审查和验收。

手工模式下，给 Cursor 的执行提示词建议包含：

```text
请读取 .ai-handoff/current-task.md 和 .ai-handoff/acceptance-checklist.md 执行开发。

约束：
- 只修改计划允许范围内的文件。
- 不要 git commit、push、merge。
- 执行并记录验证命令。
- 完成后写入 .ai-handoff/cursor-result.md。
- 如果计划不可执行，停止并说明阻塞原因，不要猜测扩散。
```

Multitask 模式下，提示词开头可以保留 `/multitask`，但不能把它作为已并行的证据。必须明确要求 Cursor 父 Agent 读取 `task-manifest.md`，在同一父轮次中为当前波次同时发起多个 Task/subagent 调用，并禁止 Cursor 省略子 Agent 或重新拆分实现范围。

Codex 必须检查 `stream-json`：同一并行波次至少应出现两个不同的 `taskToolCall`、不同的子 Agent ID、重叠的执行时间，以及每个任务的完成或失败事件。若只有父 Agent 直接回答或修改，则本次没有进入 Multitask。子 Agent 模型不保证自动继承父 Agent；需要显式指定并核对，未经要求不得自动使用 fast 或 auto 模型。

### 5.3 Codex 验收

Cursor 完成后，用户向 Codex 发起：

```text
请验收 Cursor 的实现。
读取 .ai-handoff/current-task.md、.ai-handoff/acceptance-checklist.md、.ai-handoff/cursor-result.md，
结合 git diff 和测试结果做 Code Review，并写入 .ai-handoff/codex-review.md。
```

Codex 验收应以 Review 姿态输出问题，不能只复述 Cursor 结果。

### 5.4 返工

如果 Codex 验收 Fail 或 ConditionalPass：

1. Codex 在 `codex-review.md` 写清返工项。
2. Cursor-default workspace 中，Codex 应生成新的返工任务包并再次调用 Cursor；不应直接编辑产品/测试代码。
3. Cursor 再执行一轮。
4. Codex 再验收。

---

## 6. 与 AI Delivery checkpoint 的关系

| AI Delivery 阶段               | 本规范作用                                                                              |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| G3 实施计划                    | `current-task.md` 可作为实现计划的本地执行补充，但不能替代正式 `implementation-plan.md` |
| G3 PR 证据                     | `cursor-result.md` 和 `codex-review.md` 可作为 PR Review 辅助证据                       |
| G2/G3                          | 技术方案、测试方案、自测报告仍以 AI Delivery artifact 为准                              |
| AI Delivery Hub Draft Revision | 平台 Work Item 可以生成 AI 执行提示词，但本地 Cursor 编排仍属于个人或团队工具实现       |

**铁律**：本地 AI 协作结果不能自动等价于 Gate Pass；Gate 仍以 AI Delivery artifact、结构化结果和人工签字为准。本流程缺失不应直接导致 Gate Fail。

---

## 7. 安全与审计

1. `.ai-handoff/` 中不得写入密钥、生产 token、真实用户 PII 或未脱敏生产数据。
2. `.ai-handoff/` 是本地交接目录，文件不得暂存、提交、随分支推送或进入 PR/MR。内部实现细节按 B 级资料在受控本地工作区留存。每次获准提交前，在仓库根目录运行 `git diff --cached --name-only -- .ai-handoff/`。若返回路径，先仅取消暂存这些路径，保留工作区的文件和其他已暂存内容。复查暂存列表确认没有交接文件后再提交，并报告本次排除的路径。
3. Cursor / Codex 可以改工作分支，不得直接写主干。
4. 自动化脚本不得默认执行破坏性命令。
5. AI 执行失败时应留下失败原因，不得假装成功。
6. 并行子 Agent 默认共享 checkout 时必须拥有互斥写入范围；使用隔离 worktree 时，必须先确认仓库允许临时 worktree/分支，并定义结果如何回到集成工作区。

---

## 8. 最小可用模板

### 8.1 `current-task.md`

```markdown
# Current Task

## 背景

## 目标

## 允许修改范围

## 不做范围

## 实施步骤

## 风险与注意事项

## 验证命令
```

### 8.2 `cursor-result.md`

```markdown
# Cursor Result

## 修改摘要

## 修改文件

## 验证结果

## 未完成项 / 风险

## 与计划偏差
```

### 8.3 `codex-review.md`

```markdown
# Codex Review

## 结论

## Findings

## 验证

## Gate 对齐

## 后续动作
```

# 仓库规范 Profile

在业务仓库根目录下使用 `docs/standards/profile.yaml`。工作方式、来源选择和安全边界见 [仓库规范发现](../../core/repo-extension-standard.md)。

## 格式与字段

解析器只支持 UTF-8 的 YAML 子集：用空格缩进，可写注释、标量、字符串列表（块或行内）、映射及 `checks` 对象列表。不支持 YAML 锚点、别名、标签、多行标量或多文档。

```yaml
schema_version: 1
service:
  name: sample-service
  owner: sample-team
  stack: go
  domains: [catalog]
kit_extensions:
  recommended_skills: [go-service-code-review]
rules:
  always:
    - ARCHITECTURE.md
  by_action:
    review:
      - docs/standards/rules/write-boundaries.md
checklists:
  review:
    - docs/standards/checklists/review.md
checks:
  review:
    - id: verify-write-boundaries
      title: 核对写入边界
      severity: P1
```

| 字段                                | 约束                                                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `schema_version`                    | 必填，固定为整数 `1`                                                                                             |
| `service`                           | `name`、`owner`、`stack` 必填；`name` 使用小写字母、数字和连字符，以字母或数字开头；`domains` 可选，为字符串列表 |
| `kit_extensions.recommended_skills` | 可选，Kit 技能 ID 列表；传 `--kit-root` 时校验 manifest 中的注册状态                                             |
| `rules.always` / `rules.by_action`  | 至少登记一个仓库内相对文件路径；动作仅限 `design`、`implement`、`review`、`bugfix`、`release`                    |
| `checklists`                        | 可选；按 `review` 或 Gate ID 列出仓库内的相对文件路径                                                            |
| `checks`                            | 可选；作用域为上述动作或 Gate ID；每项必填 `id`、`title` 和 `severity`（`P0` 至 `P3`），ID 格式同 `service.name` |

相同 ID 的检查定义一致时合并，否则报错，即使声明位于不同作用域。旧声明中的 `command` 和 `readonly` 可作为兼容字段读入，但不会作为可执行内容输出、验证或运行。路径必须存在并满足来源边界，不能用绝对路径或 `..`。Git 只支持提交内的普通文件；快照不可引用根目录之外的文件。

## 解析结果

- 动作收集 `rules.always`、对应动作规则和检查；检查表对应 `design → G2a`、`implement → G3`、`review → review`、`release → G8`。 `bugfix` 无默认检查表。
- `gate:<ID>` 仅作本地预览。收集 Gate 自身的检查表与检查；`G2a`、`G3`、`G8` 额外纳入 `design`、`implement + review`、`release` 对应内容。有效 Gate ID：`R0`、`R1a`、`R1b`、`G1`、`G2a`、`G2b`、`G3`、`G5`、`G8`、`G9`。
- JSON 的 `source_mode` 为 `git_commit` 或 `snapshot`；`repo_commit` 为完整 Git 提交 SHA（快照为空）。`file_sha256` 将 profile、选中规则和检查表的相对路径映射到内容摘要。每个 `checks[]` 只输出 `id`、`title`、`severity` 和 `status: not_run`。
- 发现模式下没有 profile 返回 `found: false`；非法 profile 或读取失败返回非零退出码。可用 `--validate` 仅校验结构和引用，无需指定动作，此时缺少 profile 也会报错。

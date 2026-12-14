# 本地 PHP 扫描工具适配

仅在使用 `php-check` / `php-critical-scan` 时读取。此文件记录 2026-10-26 核对的本地实现行为，不是所有同名工具的保证；调用前检查当前版本。

## 来源与可用性

工具来源：[php-check 仓库](http://gitlab.hahabianli.com/wanglei/php-check)。所查仓库 HEAD 为 `0ae31ca2bdb45c205de74896eca0131cad72158d`，但工作区有改动，`php-critical-scan` 与其测试尚未跟踪，不能声称该提交已发布此 CLI。

本次核对文件 SHA-256：

| 文件                | SHA-256                                                            |
| ------------------- | ------------------------------------------------------------------ |
| `php-check`         | `2e2bcfa4a88fdd5a89182481a67c32fd9625056dbefabb104fce48b272f6a595` |
| `php-critical-scan` | `a1887cac2e597702aaf66c563aaac5f694f25cf910bdf3ae3719ed107c29863e` |

Kit 不复制此工具、个人 wrapper、扫描报告或配置。工具稳定发布地址、版本、维护人和团队获取验证尚待确认；缺少工具时可以读取已有报告并审代码，但不得声称已执行该工具。

## 已核对的行为及对应约束

| 行为                                                                                                 | 使用时如何处理                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `php-check` 可做语法/自定义分析并可选调用 PHPStan；自定义分析会加载 vendor autoload                  | 先审查 autoload 副作用；不是纯文本搜索。按当前帮助及源码确定模式，不默认运行风格或修复选项                                                              |
| `php-critical-scan` 自动创建 detached worktree，结束时清理自己创建的临时目录                         | 先确认任务允许该隔离方式；业务 checkout 保持原状。禁止创建 worktree 时不得直接调用                                                                      |
| `resolve_branch_ref()` 优先解析 `refs/heads/<name>`，其次 `refs/remotes/origin/<name>`，不负责 fetch | 裸分支名可能命中过期本地分支。先刷新远端并记录目标 SHA，再确认实际解析 ref；扫描后核对报告 SHA。不假定 `--branch origin/<name>` 或原始 SHA 被此版本支持 |
| `--env-file` 复制整个文件，`--db-host` 只覆盖 `DB_HOST`                                              | 仅提供无真实凭证的专用扫描配置；同时检查多连接、URL、缓存、队列、邮件、HTTP、配置缓存和继承环境。不得复制生产 `.env` 再只改 host                        |
| `--reuse-repo-vendor` 软链原仓库 vendor                                                              | 核对锁文件、已安装依赖、autoload 生成路径与扫描目标一致；不得把“存在 phpstan”当兼容性证明，或经软链更改原 vendor                                        |
| `--install-larastan` 调用 Composer require，固定请求 `^2.7`，且未关闭 scripts                        | 不能默认启用。按项目实际 PHP/Laravel 版本审核依赖兼容与 scripts；不要自动更新依赖、忽略扩展要求或绕过安全检查来完成扫描                                 |
| 已有 `phpstan.neon` 时复用；否则生成配置及分组                                                       | 分别记录实际生效配置、paths、excludes、level、bootstrap 和规则。生成配置上的 schema/migration 开关不证明整个应用不会访问外部系统                        |
| 筛选七类关键告警，并有源码上下文过滤、动态调用/常量与文档注释相关处理                                | 原始输出和过滤后结果都保留在获准位置；特例按当前依赖版本与入口重新核实，不能推广为全项目豁免                                                            |
| 内部分析可带 `Result is incomplete` warnings，包装器最后仍返回 0                                     | 必查 warnings、raw output 和分组完成性；零退出码不是完整扫描证明                                                                                        |
| 报告 file 链接映射回原仓库等价路径                                                                   | 用报告提交定位源码，不直接引用当前 checkout 的行号作为历史证据                                                                                          |

[Larastan 官方说明](https://github.com/larastan/larastan/blob/3.x/README.md)明确分析会启动应用容器。依赖兼容以当前锁文件和相应版本官方文档为准；上述本地工具固定版本不能作为团队统一版本要求。

## 调用准备与示意

先运行工具帮助确认参数：`python3 "$PHP_CRITICAL_SCAN" --help`。变量由本机适配提供，不在共享文件内填写个人绝对路径。

以下只是**满足前置条件后的调用形式**，不是可直接照抄的安装或授权流程：

```bash
python3 "$PHP_CRITICAL_SCAN" \
  --repo "$SCAN_REPO" \
  --branch "$SCAN_BRANCH" \
  --paths "$SCAN_PATHS" \
  --env-file "$SCAN_ENV" \
  --reuse-repo-vendor \
  --output-dir "$SCAN_OUTPUT"
```

执行前必须已经确认：

- 解析后的分支 SHA 与目标一致，现有本地分支不会遮蔽远端；目标固定方式符合任务规则。无法保证时，使用经审核的隔离适配或停止运行，不能 reset 业务工作区解决。
- 创建临时 worktree 已在授权范围；`SCAN_OUTPUT` 是本次独立、非公开目录，已有结果不会被覆盖。
- `SCAN_REPO` 的依赖可复用且 autoload 来源正确；扫描配置和 bootstrap 已隔离业务系统。若条件不满足，示意中的复用方式不适用。
- `SCAN_ENV` 是专用合成配置，且已检查仓库跟踪文件/配置缓存中是否残留真实连接。不得回显或提交配置内容。

记录命令的脱敏参数、工具 hash、目标 SHA、配置/依赖标识和覆盖清单。完成后核对 `critical-report.json` 的 `metadata.commit`、`paths`、`warnings`，再进入 Skill 的源码复核与基线比较。包装器没有自动提供的字段由本地运行记录补充，不把人工补充伪装成内置能力。

不要照搬示例里的资源规模、某次运行的临时脚本或“只改 host 就安全”的做法。没有有效运行环境时，报告工具适配缺口；不要安装工具、开放网络或执行业务命令来隐式补齐。

# 安装者的 GitLab 与云效认证

每位同事在自己运行评审的 Codex 会话中使用自己的平台身份。若该同事的 MCP 已连接目标实例，并能创建和回读评论，直接使用该连接即可。缺少这样的 MCP 时，由这位同事创建本人的个人访问令牌（PAT），为自己的 Codex 进程配置下列专用变量。安装包仅分发程序与说明。

| 平台               | 为本 skill 设置的变量                             | 发表评论所需的 PAT 权限                                                                        |
| ------------------ | ------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| GitLab             | `MR_REVIEW_GITLAB_HOST`、`MR_REVIEW_GITLAB_TOKEN` | 支持细粒度 PAT 时，选目标项目的 **Merge Request → Read + Create**。使用经典 PAT 时，选 **api** |
| 云效 Codeup 中心版 | `MR_REVIEW_CODEUP_TOKEN`                          | **代码管理 → 合并请求 → 读写**                                                                 |

## 创建个人令牌

- **GitLab**　登录目标 GitLab 实例，从头像进入 Edit profile → Access → Personal access tokens。设置到期时间，并按上表授权。主机变量填 MR 链接中的主机名，如 `gitlab.example.com`，非标准端口也要填入。脚本在发送请求前核对该主机。[GitLab 个人令牌](https://docs.gitlab.com/user/profile/personal_access_tokens/) · [细粒度权限](https://docs.gitlab.com/auth/tokens/fine_grained_access_tokens_rest/#merge-request) · [经典令牌权限](https://docs.gitlab.com/security/tokens/access_token_scopes/)
- **云效**　用自己的账号登录云效工作台，打开头像 → 个人设置 → 个人访问令牌 → 新建访问令牌。指定到期时间，勾选上表中的权限。令牌只在创建时完整显示。用于发表评论的账号还需有目标 MR 的访问和评论权限。[云效个人令牌](https://help.aliyun.com/zh/yunxiao/developer-reference/obtain-personal-access-token/) · [云效创建评论权限](https://help.aliyun.com/zh/yunxiao/developer-reference/createchangerequestcomment)

## 在自己的 Codex 环境使用

可通过自己的密钥管理器，将对应的专用变量注入运行 Codex 的进程。也可在自己的 **Bash** 终端中，选择需要的平台，按提示隐藏输入。令牌只输入到终端提示或密钥管理器中，避免粘贴进聊天、shell 命令、仓库或分享包。

GitLab 示例，先把示例主机替换为自己的 GitLab 主机。

```bash
export MR_REVIEW_GITLAB_HOST=gitlab.example.com
read -rs -p 'GitLab PAT: ' MR_REVIEW_GITLAB_TOKEN
echo
export MR_REVIEW_GITLAB_TOKEN
```

云效示例。

```bash
read -rs -p 'Codeup PAT: ' MR_REVIEW_CODEUP_TOKEN
echo
export MR_REVIEW_CODEUP_TOKEN
```

在同一终端执行只读验证，将参数换成自己有权访问的 MR 链接。

```bash
python3 "${CODEX_HOME:-$HOME/.codex}/skills/mr-review-comments/scripts/publish.py" check '实际MR链接'
```

在该终端启动的 Codex CLI 会继承专用变量。使用 Codex 桌面版时，通过自己的启动环境向桌面进程提供变量，再重新启动。需要更换账号时，从自己的 Codex 运行环境更新对应变量。

验证成功会显示目标 MR、版本和评论数量。出现 401 时核对令牌的有效期、来源和 GitLab 主机。出现 403 时核对账号的项目权限及上表所需的 PAT 权限。首次实际写入的结果以评论回读为准。

# 发布计划及回执

每个 MR 使用独立的临时 UTF-8 JSON 文件。文件只含发布目标、版本和应发给 MR 读者的正文。建议放在当前用户的私有临时目录，留到所有回执核对完毕，以便中断后复用。不要把 PAT 放进计划。以下使用虚构链接和版本。

```json
{
  "mr": "https://gitlab.example.com/team/web/-/merge_requests/23",
  "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "base": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "start": "cccccccccccccccccccccccccccccccccccccccc",
  "findings": [
    {
      "key": "withdrawal-retry-lock",
      "path": "src/pages/withdrawal.vue",
      "line": 88,
      "body": "**[P2] 重试失败后金额一直无法修改**\n\n余额降低后，旧金额会反复校验失败，输入框仍被锁定。建议服务端确认未受理后恢复金额编辑。"
    }
  ]
}
```

- `head` 对应评审过的源提交。GitLab 的 `base`、`start` 分别对应 diff_refs 的 base_sha、start_sha。云效中心版的 `base` 对应 MERGE_TARGET 版本的提交，省略 `start`。两个平台的基准含义可能不同。只读 check 输出可与评审证据交叉核对；不能用当前值替换旧结论的版本。
- `key` 是同一 MR/评审版本中稳定的根因标识，使用英文小写、数字及 . _ / - 。多个评论不得共用序号式 key。已发布内容中可读到同一版本的标记时跳过该项。标记由 MR、版本和 key 派生，MCP 和 API 一致。换版本时要读历史讨论，保留仍适用的已有讨论。
- 行评同时传 `path` 与 `line`；GitLab 重命名文件可加 `old_path`。普通讨论和整体结论都省略这三个字段，必要位置放进正文。
- API 模式以 JSON 行输出各项回执。`published` 表示本次新建且已回读，`already-present` 表示已有正文或标记。错误时保留此前已确认回执。render 只生成计划，不使用凭据或发送网络请求。
- 若写入响应丢失，脚本先只读检索唯一匹配的正文及位置。本机在用户专用临时目录留下待核对标记，重跑时如果平台还未显示该评论就暂停。使用原计划、同一台机器和同一用户续跑。仅在独立核对确认平台确实未写入后，使用 `publish plan.json --confirmed-absent 对应key` 重试该条。多台机器或 MCP 与 API 混用时，由同一名发布者核对回执并接续。

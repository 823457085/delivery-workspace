/** 工具标识用于动作标签；命令、路径及查询仍保留工具提供的原文。 */
const toolLabels: Record<string, string> = {
  run_command: '执行命令',
  command_status: '查看命令结果',
  manage_task: '管理后台任务',
  send_command_input: '发送命令输入',
  view_file: '读取文件',
  read_file: '读取文件',
  view_file_outline: '查看文件大纲',
  view_code_item: '查看代码符号',
  list_dir: '浏览目录',
  grep_search: '搜索代码',
  find_by_name: '查找文件',
  edit_file: '修改文件',
  notebook_edit: '修改笔记本',
  write_to_file: '写入文件',
  write_file: '写入文件',
  replace_file_content: '修改文件',
  multi_replace_file_content: '修改文件',
  read_url_content: '读取网页',
  search_web: '搜索网页',
  invoke_subagent: '委派子代理',
  define_subagent: '定义子代理',
  manage_subagents: '管理子代理',
  send_message: '发送代理消息',
  call_mcp_tool: '调用扩展工具',
  list_resources: '读取扩展资源列表',
  read_resource: '读取扩展资源',
  schedule: '设置定时任务',
  search_marketplace: '检索插件市场',
  list_plugin_accounts: '检查插件账号',
  ask_question: '向用户提问'
}
export function agentToolLabel(name: string) {
  return Object.hasOwn(toolLabels, name) ? toolLabels[name] : name
}

const shellPreambleBuiltins = new Set([
  'set',
  'cd',
  'pushd',
  'popd',
  'export',
  'unset',
  'local',
  'readonly',
  'umask',
  'source',
  '.',
  'true',
  'false',
  'echo',
  'printf',
  'mkdir',
  'sleep',
  'test',
  '['
])
const shellWrapperPrefixes = new Set([
  'env',
  'nohup',
  'time',
  'nice',
  'command',
  'builtin',
  'exec',
  'sudo'
])

function extractPrimaryExecutable(command: string): string {
  const priorityMatch = command.match(
    /\b(curl|wget|ssh|scp|rsync|sftp|docker|kubectl|systemctl|pm2|nginx|cloudflared|python\d*|node|tsx|ruby|go|cargo|pnpm|npm|yarn|bun|git)\b/
  )
  if (priorityMatch?.[1]) return priorityMatch[1]
  const clauses = command.split(/(?:&&|\|\||;|\r?\n|\|)/)
  let fallback = ''
  for (const rawClause of clauses) {
    const tokens = rawClause.trim().split(/\s+/).filter(Boolean)
    let idx = 0
    while (idx < tokens.length) {
      const token = tokens[idx]!
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token) || shellWrapperPrefixes.has(token)) {
        idx++
        continue
      }
      break
    }
    const candidate = tokens[idx]?.replace(/^["']|["']$/g, '')
    if (!candidate || !/^[\w./+-]+$/.test(candidate)) continue
    const base = candidate.split('/').at(-1) || candidate
    if (!fallback) fallback = base
    if (!shellPreambleBuiltins.has(base)) return base
  }
  return (
    fallback ||
    command.match(/\b(bash|zsh|sh)\b/)?.[1] ||
    command.match(/^\s*([\w./-]+)(?:\s|$)/)?.[1] ||
    ''
  )
}

function sanitizeToolSummary(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  if (
    /https?:\/\/|\b(?:authorization|cookie|password|passwd|pwd|token|secret|bearer|api[_-]?key|private[_-]?key|credential)\b|\b[A-Z][A-Z0-9_]{2,}=|\S+:\S+@|\broot\/\S+/i.test(
      clean
    )
  ) {
    return ''
  }
  const stripped = clean
    .replace(/[（）()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return stripped.length > 72 ? `${stripped.slice(0, 71)}…` : stripped
}

export function agentToolDescription(name: string, parameters: unknown = {}) {
  const input =
    parameters && typeof parameters === 'object' && !Array.isArray(parameters)
      ? (parameters as Record<string, unknown>)
      : {}
  const text = (key: string) => (typeof input[key] === 'string' ? input[key].trim() : '')
  const bounded = (value: string) => (value.length > 210 ? `${value.slice(0, 209)}…` : value)
  if (name === 'run_command') {
    const command = text('CommandLine')
    const summary = sanitizeToolSummary(text('toolSummary'))
    const label = summary ? `${agentToolLabel(name)}（${summary}）` : agentToolLabel(name)
    // HTTP 客户端的任意参数都可能含正文、Cookie 或凭据；不逐个猜测参数名。
    const httpExecutable =
      command.match(/\b(curl|wget|httpie|https?)(?=["']?\s)/i)?.[1] ||
      command.match(/^\s*["']?(?:[^\s"']*\/)?(curl|wget|httpie|https?)["']?\s*$/i)?.[1]
    if (httpExecutable) return `${label}：${httpExecutable} [参数已隐藏]`
    // 带请求正文、凭据或内联脚本时只显示执行器，不把参数写入公开进度和历史。
    const hidden =
      /[\r\n]|<<|\b(?:authorization|cookie|password|token|secret|bearer|api[_-]?key)\b|\b[A-Z][A-Z0-9_]*=|(?:^|\s)-[uU]|(?:^|\s)(?:-[a-z]*[cHep][a-z]*|--(?:data\S*|header|user|proxy-user|eval|execute|print))(?:\s|=|["'])|https?:\/\/[^\s]+(?:@|\?)/i.test(
        command
      )
    const executable = extractPrimaryExecutable(command)
    const target = hidden ? `${executable ? `${executable} ` : ''}[参数已隐藏]` : command
    return label + (target ? `：${bounded(target)}` : '')
  }
  if (name === 'read_url_content') {
    let target = ''
    try {
      const url = new URL(text('Url'))
      if (['https:', 'http:'].includes(url.protocol)) target = `${url.origin}${url.pathname}`
    } catch {
      /* 无效地址不公开原始输入。 */
    }
    return agentToolLabel(name) + (target ? `：${bounded(target)}` : '')
  }
  if (name === 'manage_task') {
    const actionMap: Record<string, string> = {
      list: '任务列表',
      status: '查看状态',
      kill: '停止任务',
      send_input: '发送输入'
    }
    const action = actionMap[text('Action')] || text('Action')
    const taskId = text('TaskId').split('/').at(-1) || ''
    const detail = [action, taskId].filter(Boolean).join(' · ')
    return agentToolLabel(name) + (detail ? `：${bounded(detail)}` : '')
  }
  if (name === 'invoke_subagent' || name === 'define_subagent') {
    const detail = text('Role') || text('Name') || text('TypeName')
    return agentToolLabel(name) + (detail ? `：${bounded(detail)}` : '')
  }
  if (name === 'call_mcp_tool' || name === 'list_resources' || name === 'read_resource') {
    const detail = [text('ServerName'), text('ToolName') || text('Uri')].filter(Boolean).join(' / ')
    return agentToolLabel(name) + (detail ? `：${bounded(detail)}` : '')
  }
  // 只取动作目标，不把文件内容、工具输出或其他参数作为公开进度。
  const target = [
    'CommandLine',
    'AbsolutePath',
    'TargetFile',
    'Path',
    'File',
    'Query',
    'query',
    'Pattern',
    'DirectoryPath',
    'SearchDirectory',
    'SearchPath',
    'CommandId'
  ]
    .map((key) => input[key])
    .find((value) => typeof value === 'string' && value.trim())
  return (
    agentToolLabel(name) +
    (typeof target === 'string' && target ? `：${bounded(target.trim())}` : '')
  )
}

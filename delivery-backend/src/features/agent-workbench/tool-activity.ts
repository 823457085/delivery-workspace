import {
  agentProviderLabels,
  type AgentRun,
  type AgentRunEvent
} from '../../../shared/agent-runtime'
import { agentToolLabel } from '../../../shared/agent-tool-progress'

export interface ReadableToolEvent {
  id: string
  createdAt: string
  status: 'running' | 'finished' | 'failed' | 'recorded'
  title: string
  target: string
  events: AgentRunEvent[]
}

export interface LiveRunBannerState {
  prefix: string
  title: string
  target: string
}

interface Action {
  title: string
  targets: string[]
  preamble?: boolean
}

// 仅拆分展示所需的 shell 单词，复杂展开和 here-document 保留为普通命令。
function shellCommands(source: string): string[][] | undefined {
  const commands: string[][] = []
  let words: string[] = [],
    word = '',
    started = false,
    quote = ''
  const flushWord = () => {
    if (started) words.push(word)
    word = ''
    started = false
  }
  const flushCommand = () => {
    flushWord()
    if (words.length) commands.push(words)
    words = []
  }
  for (let index = 0; index < source.length; index++) {
    const character = source[index]!
    if (quote === "'") {
      if (character === "'") quote = ''
      else word += character
    } else if (character === '\\') {
      if (index + 1 >= source.length) return undefined
      const escaped = source[++index]!
      if (quote === '"' && !['$', '`', '"', '\\', '\n'].includes(escaped)) word += '\\'
      if (escaped !== '\n') {
        word += escaped
        started = true
      }
    } else if (character === '`' || (character === '$' && source[index + 1] === '(')) {
      return undefined
    } else if (quote === '"') {
      if (character === '"') quote = ''
      else word += character
    } else if (character === "'" || character === '"') {
      quote = character
      started = true
    } else if (character === '#' && !started) {
      while (index + 1 < source.length && source[index + 1] !== '\n') index++
    } else if (character === '\n' || character === ';' || character === '&' || character === '|') {
      flushCommand()
      if (source[index + 1] === character) index++
    } else if (/\s/.test(character)) {
      flushWord()
    } else {
      if (character === '<' && source[index + 1] === '<') return undefined
      if (character === '>' || character === '<') {
        flushWord()
        words.push(character)
      } else {
        word += character
        started = true
      }
    }
  }
  if (quote) return undefined
  flushCommand()
  return commands
}

function fileTarget(value: string) {
  return value.replace(/\/$/, '').split('/').at(-1) || value
}
function uniqueTargets(values: string[]) {
  return [...new Set(values.filter((value) => value && !/[$`\n\r]/.test(value)))]
}

function positionalArguments(words: string[], valueOptions: string[] = []) {
  const values: string[] = []
  let positional = false
  for (let index = 0; index < words.length; index++) {
    const word = words[index]!
    if (word === '>' || word === '<') break
    if (!positional && word === '--') {
      positional = true
      continue
    }
    if (!positional && valueOptions.includes(word)) {
      index++
      continue
    }
    if (positional || !word.startsWith('-')) values.push(word)
  }
  return values
}

function commandAction(words: string[], depth = 0): Action[] {
  if (words[0] === 'exec') words = words.slice(1)
  const command = words[0]?.split('/').at(-1) || ''
  const args = words.slice(1)
  if (/^(?:zsh|bash|sh)$/.test(command) && depth < 2) {
    const option = args.findIndex((value) => /^-[a-z]*c[a-z]*$/.test(value))
    const nested = option >= 0 ? shellCommands(args[option + 1] || '') : undefined
    if (nested?.length) return nested.flatMap((value) => commandAction(value, depth + 1))
  }
  if (['cat', 'head', 'tail', 'sed'].includes(command)) {
    if (
      command === 'sed' &&
      args.some((value) => /^-[^-]*i/.test(value) || /^--in-place(?:=|$)/.test(value))
    ) {
      return [{ title: '执行命令', targets: ['sed'] }]
    }
    const options =
      command === 'sed'
        ? ['-e', '--expression', '-f', '--file']
        : ['-n', '-c', '--lines', '--bytes']
    const values = positionalArguments(args, options)
    if (
      command === 'sed' &&
      !args.some((value) => ['-e', '--expression', '-f', '--file'].includes(value))
    )
      values.shift()
    return [{ title: '读取文件', targets: values.map(fileTarget) }]
  }
  if (command === 'rg' || command === 'grep') {
    const options = [
      '-g',
      '--glob',
      '-t',
      '--type',
      '-T',
      '--type-not',
      '-m',
      '--max-count',
      '-A',
      '-B',
      '-C',
      '--context',
      '--encoding'
    ]
    const values = positionalArguments(args, options)
    return [
      {
        title: '搜索代码',
        targets: values.map((value) => (/\.[a-z\d]+$/i.test(value) ? fileTarget(value) : value))
      }
    ]
  }
  if (command === 'git') {
    let index = 0
    while (args[index]?.startsWith('-')) {
      const option = args[index++]!
      if (['-C', '-c', '--git-dir', '--work-tree'].includes(option)) index++
    }
    const operation = args[index]
    const rest = args.slice(index + 1)
    const titles: Record<string, string> = {
      diff: '对比代码差异',
      'rev-parse': '核对版本',
      status: '检查代码状态',
      log: '查看提交记录',
      show: '查看版本内容'
    }
    if (operation && Object.hasOwn(titles, operation)) {
      const separator = rest.indexOf('--')
      const refs = positionalArguments(separator < 0 ? rest : rest.slice(0, separator), [
        '--format',
        '--pretty',
        '--output'
      ])
      const paths = separator < 0 ? [] : rest.slice(separator + 1).map(fileTarget)
      return [{ title: titles[operation]!, targets: [...refs, ...paths] }]
    }
  }
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(command)) {
    const operation = args[0] === 'run' ? args[1] : args[0]
    if (operation === 'test' || operation === 'build')
      return [
        { title: operation === 'test' ? '运行测试' : '构建项目', targets: [command, operation] }
      ]
  }
  if (command === 'curl') {
    const url = args.find((value) => /^https?:\/\//.test(value))
    let target = ''
    try {
      if (url) {
        const parsed = new URL(url)
        target = parsed.origin + parsed.pathname
      }
    } catch {
      /* 目标不明确时只显示动作。 */
    }
    return [{ title: '请求接口', targets: target ? [target] : [] }]
  }
  if (command === 'ls') return [{ title: '浏览目录', targets: positionalArguments(args) }]
  if (command === 'pwd') return [{ title: '核对工作目录', targets: [] }]
  const redacted = args.some((arg) => arg.includes('参数已隐藏'))
  if (command === 'set') {
    return [
      {
        title: '执行命令',
        targets: redacted ? ['多行脚本 (参数已保护)'] : ['set'],
        preamble: !redacted
      }
    ]
  }
  if (command === 'cd') {
    const dir = positionalArguments(args)[0]
    return [
      {
        title: '切换目录',
        targets: dir && !dir.includes('参数已隐藏') ? [fileTarget(dir)] : [],
        preamble: true
      }
    ]
  }
  if (command === 'ssh') {
    const safeHost = redacted
      ? ''
      : positionalArguments(args, ['-p', '-i', '-l', '-o', '-F', '-J', '-L', '-R', '-D'])[0] || ''
    const hostOnly =
      safeHost && !/[:/?#\\]/.test(safeHost)
        ? safeHost.includes('@')
          ? safeHost.split('@').at(-1)!
          : safeHost
        : ''
    return [
      {
        title: '远程连接执行',
        targets: [redacted ? 'ssh (参数已保护)' : hostOnly ? `ssh · ${hostOnly}` : 'ssh']
      }
    ]
  }
  if (command === 'scp' || command === 'rsync') {
    return [{ title: '同步远程文件', targets: [redacted ? `${command} (参数已保护)` : command] }]
  }
  if (['lsof', 'ps', 'pgrep', 'netstat', 'ss'].includes(command)) {
    const safeArg = redacted
      ? ''
      : args.find((arg) => /^[\w.:+-]+$/.test(arg) && !arg.includes('=')) || ''
    return [{ title: '检查进程与端口', targets: [safeArg ? `${command} ${safeArg}` : command] }]
  }
  if (['docker', 'kubectl', 'systemctl', 'pm2', 'nginx', 'cloudflared'].includes(command)) {
    const sub = redacted ? '' : positionalArguments(args)[0] || ''
    const safeSub = sub && /^[\w.:-]+$/.test(sub) ? `${command} ${sub}` : command
    return [{ title: '服务与容器管理', targets: [redacted ? `${command} (参数已保护)` : safeSub] }]
  }
  if (redacted && /^[\w.+-]+$/.test(command)) {
    return [{ title: '执行命令', targets: [`${command} (参数已保护)`] }]
  }
  return [{ title: '执行命令', targets: /^[\w.+-]+$/.test(command) ? [command] : [] }]
}

const knownChineseToolNames = new Set([
  '执行命令',
  '查看命令结果',
  '管理后台任务',
  '发送命令输入',
  '读取文件',
  '查看文件大纲',
  '查看代码符号',
  '浏览目录',
  '搜索代码',
  '搜索文本',
  '查找文件',
  '修改文件',
  '修改笔记本',
  '写入文件',
  '读取网页',
  '搜索网页',
  '委派子代理',
  '定义子代理',
  '管理子代理',
  '发送代理消息',
  '调用扩展工具',
  '读取扩展资源列表',
  '读取扩展资源',
  '设置定时任务',
  '检索插件市场',
  '检查插件账号',
  '向用户提问'
])

function describeTool(message: string) {
  let payload = message.trim()
  let status: ReadableToolEvent['status'] = 'recorded'
  const lifecycle = payload.match(
    /^(?:(?:Codex|Cursor|Claude Code|Antigravity CLI) 正在(执行工作区命令|执行只读检查|调用工作区工具)|(工作区命令|只读检查)(已完成|未通过))$/
  )
  if (lifecycle) {
    const title = payload.includes('只读检查')
      ? '执行检查'
      : payload.includes('工作区工具')
        ? '调用工具'
        : '执行命令'
    return {
      status: lifecycle[1]
        ? ('running' as const)
        : lifecycle[3] === '未通过'
          ? ('failed' as const)
          : ('finished' as const),
      key: payload,
      title,
      target: ''
    }
  }
  const prefix = payload.match(
    /^(正在执行|执行完成|调用完成|执行失败|执行未通过|开始|完成|失败)[:：]\s*/
  )
  if (prefix) {
    status = /失败|未通过/.test(prefix[1]!)
      ? 'failed'
      : /完成/.test(prefix[1]!)
        ? 'finished'
        : 'running'
    payload = payload.slice(prefix[0].length).trim()
  }
  if (payload === '工具调用') {
    return { status, key: 'generic-tool', title: '调用工具', target: '' }
  }
  const named = payload.match(
    /^([\w]+|[\u4e00-\u9fa5]{2,10})(?:（([^）]{1,80})）)?(?:[:：]\s*([\s\S]*))?$/
  )
  const name = named?.[1] || ''
  const summary = named?.[2]?.trim() || ''
  const rawBody = named?.[3] ?? ''
  const label = agentToolLabel(name)
  const known = label !== name || knownChineseToolNames.has(name)
  if (
    name &&
    name !== 'run_command' &&
    name !== '执行命令' &&
    (known || name.includes('_') || (!prefix && /^[a-z][a-z0-9_-]*$/i.test(name) && !rawBody))
  ) {
    const target = known ? rawBody.trim() : name
    const baseTitle = known ? label : '调用工具'
    const isFileLabel = [
      '读取文件',
      '查看文件大纲',
      '查看代码符号',
      '修改文件',
      '修改笔记本',
      '写入文件'
    ].includes(label)
    return {
      status,
      key: payload,
      title: summary ? `${baseTitle} · ${summary}` : baseTitle,
      target: isFileLabel && target ? fileTarget(target) : target
    }
  }
  const isNamedRunCommand = Boolean(named && (name === 'run_command' || name === '执行命令'))
  const command = isNamedRunCommand ? rawBody : payload
  const parsed = shellCommands(command)
  const rawActions = parsed?.length
    ? parsed.flatMap((words) => commandAction(words))
    : [{ title: '执行命令', targets: [] }]
  const nonPreamble = rawActions.filter((item) => !item.preamble)
  const actions = nonPreamble.length ? nonPreamble : rawActions
  const baseTitle = [...new Set(actions.map((action) => action.title))].join('、')
  return {
    status,
    key: command
      ? `command:${summary ? `${summary}:` : ''}${command}`
      : summary
        ? `command-summary:${summary}`
        : '',
    title: summary ? `${baseTitle} · ${summary}` : baseTitle,
    target: uniqueTargets(actions.flatMap((action) => action.targets)).join('、')
  }
}

export function readableToolEvents(events: AgentRunEvent[]): ReadableToolEvent[] {
  const result: ReadableToolEvent[] = []
  let previousKey = ''
  for (const event of events) {
    const description = describeTool(event.message)
    const previous = result.at(-1)
    const matchesSameCommand =
      previous && previous.status === 'running' && previousKey && previousKey === description.key
    const upgradesBareActive =
      previous &&
      previous.status === 'running' &&
      !previous.target &&
      Boolean(description.target) &&
      description.title.startsWith(previous.title)
    if (
      previous &&
      ['finished', 'failed'].includes(description.status) &&
      (matchesSameCommand || upgradesBareActive)
    ) {
      previous.status = description.status
      previous.createdAt = event.createdAt
      if (upgradesBareActive) {
        previous.title = description.title
        previous.target =
          description.target.length > 220
            ? `${description.target.slice(0, 219)}…`
            : description.target
      }
      previous.events.push(event)
    } else if (previous && description.status === 'running' && upgradesBareActive) {
      previous.title = description.title
      previous.target =
        description.target.length > 220
          ? `${description.target.slice(0, 219)}…`
          : description.target
      previous.createdAt = event.createdAt
      previous.events.push(event)
    } else {
      result.push({
        id: event.id,
        createdAt: event.createdAt,
        status: description.status,
        title: description.title,
        target:
          description.target.length > 220
            ? `${description.target.slice(0, 219)}…`
            : description.target,
        events: [event]
      })
    }
    previousKey = description.key
  }
  return result
}

const effortDisplayNames: Record<string, string> = {
  low: '快速思考',
  medium: '标准思考',
  high: '深度思考',
  xhigh: '超高思考',
  max: '极高思考',
  ultra: '最高思考'
}

function inferStreamingLine(rawResult: string): string {
  const withoutReport = rawResult.split('```delivery-report')[0] || ''
  const lines = withoutReport
    .split(/\r?\n/)
    .map((line) => line.replace(/^[#>*`\-\s]+/, '').trim())
    .filter(Boolean)
  const last = lines.at(-1) || ''
  if (!last) return ''
  return last.length > 76 ? `${last.slice(0, 75)}…` : last
}

/** 为运行中卡片生成始终可读的单行实时状态摘要，杜绝空白或无目标的“最近动作 执行命令”。 */
export function describeLiveRunBanner(
  run: Pick<AgentRun, 'provider' | 'model' | 'reasoningEffort' | 'sessionId' | 'status' | 'result'>,
  allSteps: readonly ReadableToolEvent[],
  effectiveState: string,
  activityText = '',
  fallbackProgress = ''
): LiveRunBannerState {
  if (effectiveState === 'saving') {
    return { prefix: '正在保存', title: '执行器已完成输出，正在保存本轮结果…', target: '' }
  }
  if (effectiveState === 'queued') {
    return {
      prefix: '排队等待',
      title: activityText || fallbackProgress || '已进入队列，等待前序任务完成…',
      target: ''
    }
  }

  // 1. 优先展示当前仍在执行中的工具动作
  let runningIdx = -1
  for (let index = allSteps.length - 1; index >= 0; index -= 1) {
    if (allSteps[index]?.status === 'running') {
      runningIdx = index
      break
    }
  }
  if (runningIdx >= 0) {
    const step = allSteps[runningIdx]!
    return {
      prefix: allSteps.length > 1 ? `正在执行 · 第 ${runningIdx + 1} 步` : '正在执行',
      title: step.title,
      target: step.target
    }
  }

  // 2. 模型正在流式输出正文回复
  const streamingPreview = inferStreamingLine(run.result || '')
  if (streamingPreview) {
    return {
      prefix: allSteps.length > 0 ? `正在生成回复 · 已完成 ${allSteps.length} 步` : '正在生成回复',
      title: streamingPreview,
      target: ''
    }
  }

  // 3. 上一步工具刚结束，CLI 正在后台思考分析工具结果或准备下一步动作
  const lastStep = allSteps.at(-1)
  if (lastStep) {
    const failed = lastStep.status === 'failed'
    return {
      prefix: failed
        ? `正在分析异常 · 第 ${allSteps.length} 步未通过`
        : `正在思考下一步 · 已完成 ${allSteps.length} 步`,
      title: `${failed ? '刚执行' : '刚完成'}：${lastStep.title}`,
      target: lastStep.target
    }
  }

  // 4. 尚未产生工具调用：区分“正在启动”与“已建立会话、正在深度思考规划”
  if (activityText && activityText !== '等待执行器返回状态') {
    return { prefix: '正在准备', title: activityText, target: '' }
  }
  const providerName = agentProviderLabels[run.provider] || run.provider
  const effortKey =
    run.reasoningEffort ||
    (/-xhigh$/i.test(run.model) ? 'xhigh' : /-high$/i.test(run.model) ? 'high' : '')
  const effortBadge =
    effortKey && effortDisplayNames[effortKey] ? `（${effortDisplayNames[effortKey]}）` : ''
  if (run.sessionId) {
    return {
      prefix: '正在思考与规划',
      title: `${providerName}${effortBadge} 已连接会话，正在分析上下文与规划执行步骤…`,
      target: ''
    }
  }
  return {
    prefix: '正在启动',
    title: fallbackProgress || `正在启动 ${providerName} 并初始化本地会话…`,
    target: ''
  }
}

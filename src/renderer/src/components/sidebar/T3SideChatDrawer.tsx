import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, LoaderCircle, MessageSquarePlus, Send, Sparkles, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import { useAppStore } from '@/store/index'
import { useAllWorktrees } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { deliveryGet, deliveryMutate } from '../delivery/lib/delivery-client'
import { copyToClipboard, launchOrcaAgentTask } from '../delivery/lib/orca-bridge'

type SideChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  provider?: string
  status?: 'running' | 'completed' | 'failed'
}

type RunPollItem = {
  id: string
  status?: string
  result?: string
  error?: string
}

function extractCleanReply(raw: string): string {
  const trimmed = raw.trim()
  const match = trimmed.match(/```delivery-report\s*([\s\S]*?)```/i)
  if (match?.[1]) {
    try {
      const parsed = JSON.parse(match[1]) as {
        conversationReply?: { text?: string }
        summary?: string
      }
      if (parsed.conversationReply?.text) {
        return parsed.conversationReply.text.trim()
      }
      if (parsed.summary) {
        return parsed.summary.trim()
      }
    } catch {
      // fall through
    }
  }
  return trimmed
}

export function T3SideChatDrawer({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element | null {
  const allWorktrees = useAllWorktrees()
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const activeWorktree = allWorktrees.find((w) => w.id === activeWorktreeId) ?? allWorktrees[0]
  const [provider, setProvider] = useState<'codex' | 'antigravity' | 'cursor'>('codex')
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<SideChatMessage[]>([])
  const [busy, setBusy] = useState(false)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current)
      }
    }
  }, [])

  if (!open) {
    return null
  }

  const startPolling = (runId: string, assistantMsgId: string): void => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
    }
    let ticks = 0
    pollRef.current = setInterval(() => {
      ticks += 1
      if (ticks > 120) {
        if (pollRef.current) {
          clearInterval(pollRef.current)
          pollRef.current = null
        }
        setBusy(false)
        return
      }
      void deliveryGet<{ runs?: RunPollItem[] }>('/api/agent-runtimes?status=0')
        .then((res) => {
          const hit = (res.runs ?? []).find((r) => r.id === runId)
          if (!hit) {
            return
          }
          const done =
            hit.status === 'completed' || hit.status === 'failed' || hit.status === 'stopped'
          if (done) {
            if (pollRef.current) {
              clearInterval(pollRef.current)
              pollRef.current = null
            }
            setBusy(false)
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      status: hit.status === 'completed' ? 'completed' : 'failed',
                      text:
                        extractCleanReply(hit.result || '') ||
                        hit.error ||
                        (hit.status === 'completed' ? '已完成（无正文输出）' : '执行失败')
                    }
                  : m
              )
            )
          }
        })
        .catch(() => {})
    }, 1500)
  }

  const handleSend = async (): Promise<void> => {
    const question = input.trim()
    if (!question || busy) {
      return
    }
    const userMsgId = `u-${Date.now()}`
    const assistantMsgId = `a-${Date.now() + 1}`
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', text: question },
      {
        id: assistantMsgId,
        role: 'assistant',
        text: '正在快速思考...',
        provider,
        status: 'running'
      }
    ])
    setInput('')
    setBusy(true)
    try {
      const payload: Record<string, unknown> = {
        provider,
        mode: 'ask',
        accessMode: 'workspace',
        model: '',
        reasoningEffort: '',
        objective: question,
        attachmentIds: [],
        workspacePath: activeWorktree?.path || ''
      }
      if (conversationId) {
        payload.continueConversationId = conversationId
      }
      const res = await deliveryMutate<{ run?: { id: string; conversationId?: string } }>(
        '/api/agent-runtimes/runs',
        { body: payload }
      )
      const run = res?.run
      if (!run?.id) {
        throw new Error('后端未返回支线运行 ID')
      }
      if (run.conversationId) {
        setConversationId(run.conversationId)
      }
      startPolling(run.id, assistantMsgId)
    } catch (error) {
      setBusy(false)
      const msg = error instanceof Error ? error.message : '支线提问发送失败'
      toast.error(msg)
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMsgId ? { ...m, status: 'failed', text: msg } : m))
      )
    }
  }

  return createPortal(
    <div
      data-t3-side-chat=""
      className="fixed top-9 right-3 bottom-9 z-50 flex w-[380px] max-w-[92vw] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card/70 px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <MessageSquarePlus className="size-3.5 shrink-0 text-foreground" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">
              Side Chat 支线提问（/btw）
            </p>
            <p className="truncate font-mono text-[10px] text-muted-foreground">
              {activeWorktree?.displayName || '不污染主会话上下文'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <T3Select
            value={provider}
            onValueChange={(v) => setProvider(v as 'codex' | 'antigravity' | 'cursor')}
            variant="compact"
            searchable={false}
            align="end"
            options={[
              { value: 'codex', label: 'Codex' },
              { value: 'antigravity', label: 'Antigravity' },
              { value: 'cursor', label: 'Cursor' }
            ]}
            className="h-6 w-[104px] font-mono text-[10.5px]"
            contentClassName="w-[140px]"
          />
          {messages.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              title="清空支线记录"
              onClick={() => {
                setMessages([])
                setConversationId(null)
              }}
            >
              <Trash2 className="size-3.5" />
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="icon-xs" onClick={onClose} title="关闭 (Esc)">
            <X className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-3">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
            <MessageSquarePlus className="size-6 text-muted-foreground/50" />
            <p className="text-xs font-medium text-foreground">快速查报错、问原理、看方案</p>
            <p className="text-[11px] text-muted-foreground">
              支线对话完全独立，不会打断或污染你当前的主 Agent
              对话；得出结论后可一键复制或带入主对话。
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === 'user'
                    ? 'ml-8 rounded-lg bg-accent px-3 py-2 text-xs text-accent-foreground'
                    : 'rounded-lg border border-border bg-card/50 px-3 py-2 text-xs text-foreground'
                }
              >
                {msg.status === 'running' ? (
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <LoaderCircle className="size-3.5 animate-spin" />
                    <span>{msg.text}</span>
                  </div>
                ) : (
                  <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed">
                    {msg.text}
                  </pre>
                )}
                {msg.role === 'assistant' && msg.status === 'completed' ? (
                  <div className="mt-2 flex items-center justify-end gap-1 border-t border-border/60 pt-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 gap-1 px-1.5 text-[10px]"
                      onClick={() => void copyToClipboard(msg.text, '已复制支线结论')}
                    >
                      <Copy className="size-3" />
                      复制引用
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-6 gap-1 px-1.5 text-[10px]"
                      onClick={() => {
                        onClose()
                        void launchOrcaAgentTask({
                          name: 'side-chat-followup',
                          prompt: `参考支线讨论结论继续处理：\n\n${msg.text}`,
                          repoPath: activeWorktree?.path
                        })
                      }}
                    >
                      <Sparkles className="size-3" />
                      带入主对话
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-end gap-1.5 border-t border-border bg-card/50 p-2.5">
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault()
              void handleSend()
            }
          }}
          placeholder="问个支线问题（⌘+Enter 发送）..."
          className="min-h-[54px] resize-none text-xs"
        />
        <Button
          type="button"
          size="sm"
          className="h-8 shrink-0 px-2.5"
          disabled={!input.trim() || busy}
          onClick={() => void handleSend()}
        >
          <Send className="size-3.5" />
        </Button>
      </div>
    </div>,
    document.body
  )
}

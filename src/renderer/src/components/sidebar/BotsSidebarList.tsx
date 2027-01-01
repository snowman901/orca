import React, { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bot, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { useAppStore } from '@/store'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { launchAgentInNewTab } from '@/lib/launch-agent-in-new-tab'
import { newAgentLaunchRequestId } from '@/lib/agent-launch-request-id'
import { translate } from '@/i18n/i18n'

type OpenCodeAgent = {
  id: string
  name: string
  description: string
  filePath: string
}

/**
 * Sidebar "Bots" view: lists OpenCode custom agents (from ~/.config/opencode/agents/*.md)
 * and launches an OpenCode chat with that agent on click. Supports creating / editing /
 * deleting bots directly from the UI.
 */
export default function BotsSidebarList(): React.JSX.Element {
  useTranslation()
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const [agents, setAgents] = useState<OpenCodeAgent[]>([])
  const [loading, setLoading] = useState(true)
  const [launchingId, setLaunchingId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [newId, setNewId] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [creating, setCreating] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const list = (await window.api.openCodeAgents.list()) ?? []
      setAgents(list)
    } catch (error) {
      console.error('Failed to list OpenCode agents', error)
      setAgents([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const handleLaunch = useCallback(
    (agent: OpenCodeAgent) => {
      if (!activeWorktreeId) {
        toast.error(
          translate('sidebar.bots.selectWorkspace', '请先在左侧选择一个工作区，再点击 Bot 启动对话。')
        )
        return
      }
      setLaunchingId(agent.id)
      const result = launchAgentInNewTab({
        requestId: newAgentLaunchRequestId(),
        agent: 'opencode',
        worktreeId: activeWorktreeId,
        agentArgs: `--agent ${agent.id}`,
        launchSource: 'sidebar'
      })
      if (!result) {
        toast.error(
          translate('sidebar.bots.launchFailed', '无法启动 {{name}}，请确认 OpenCode 已安装。', {
            name: agent.name
          })
        )
      }
      setLaunchingId(null)
    },
    [activeWorktreeId]
  )

  const handleCreate = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault()
      const id = newId.trim()
      if (!id) {
        toast.error(translate('sidebar.bots.needName', '请填写 Bot 名称（英文或数字）'))
        return
      }
      const description = newDescription.trim()
      if (!description) {
        toast.error(translate('sidebar.bots.needDesc', '请填写 Bot 描述（将作为该 Bot 的定义）'))
        return
      }
      setCreating(true)
      try {
        await window.api.openCodeAgents.create({ id, description })
        setCreateOpen(false)
        setNewId('')
        setNewDescription('')
        toast.success(translate('sidebar.bots.created', 'Bot 已创建'))
        await refresh()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '创建 Bot 失败')
      } finally {
        setCreating(false)
      }
    },
    [newId, newDescription, refresh]
  )

  const handleDelete = useCallback(
    async (id: string) => {
      try {
        const ok = await window.api.openCodeAgents.remove(id)
        if (ok) {
          setConfirmDeleteId(null)
          toast.success(translate('sidebar.bots.deleted', '已删除 Bot'))
          await refresh()
        } else {
          toast.error(translate('sidebar.bots.deleteFailed', '删除 Bot 失败'))
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '删除 Bot 失败')
      }
    },
    [refresh]
  )

  const handleEdit = useCallback((id: string) => {
    void window.api.openCodeAgents.openFile(id).then((error) => {
      if (error) toast.error(error)
    })
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between px-3 pb-1 pt-1">
        <span className="text-xs font-semibold text-muted-foreground/80">
          {translate('sidebar.bots.title', 'Bots')}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            title={translate('sidebar.bots.create', '新建 Bot')}
            aria-label={translate('sidebar.bots.create', '新建 Bot')}
            className="rounded p-1 text-muted-foreground/60 hover:bg-worktree-sidebar-foreground/8 hover:text-worktree-sidebar-foreground"
          >
            <Plus className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void refresh()}
            aria-label={translate('sidebar.bots.refresh', '重新读取')}
            className="rounded p-1 text-muted-foreground/60 hover:bg-worktree-sidebar-foreground/8 hover:text-worktree-sidebar-foreground"
          >
            <RefreshCw className="size-3.5" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-4 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            {translate('sidebar.bots.loading', '正在读取 Bot 列表…')}
          </div>
        ) : agents.length === 0 ? (
          <div className="px-2 py-3 text-xs text-muted-foreground">
            {translate(
              'sidebar.bots.empty',
              '还没有 Bot。点击右上角 + 新建，或在 ~/.config/opencode/agents/ 里添加 .md 文件。'
            )}
          </div>
        ) : (
          agents.map((agent) => (
            <div
              key={agent.id}
              className={cn(
                'group mb-0.5 flex items-center gap-1 rounded-md transition-colors',
                confirmDeleteId === agent.id
                  ? 'bg-destructive/10'
                  : 'hover:bg-worktree-sidebar-foreground/8'
              )}
            >
              {confirmDeleteId === agent.id ? (
                <div className="flex min-w-0 flex-1 items-center justify-between gap-1 px-2 py-1.5">
                  <span className="truncate text-[12px]">删除「{agent.name}」?</span>
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => void handleDelete(agent.id)}
                      className="rounded bg-destructive px-1.5 py-0.5 text-[11px] text-destructive-foreground"
                    >
                      删除
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-worktree-sidebar-foreground/10"
                    >
                      取消
                    </button>
                  </span>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleLaunch(agent)}
                    disabled={launchingId === agent.id}
                    title={agent.description}
                    className="flex min-w-0 flex-1 items-start gap-2 rounded-md px-2 py-1.5 text-left text-worktree-sidebar-foreground/80"
                  >
                    <Bot
                      className="mt-0.5 size-4 shrink-0 text-worktree-sidebar-foreground/50"
                      strokeWidth={1.75}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium leading-5">
                        {agent.name}
                      </span>
                      <span className="block truncate text-[11px] leading-4 text-muted-foreground/70">
                        {agent.description}
                      </span>
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => handleEdit(agent.id)}
                      title="编辑 Bot 的 md 定义"
                      aria-label="编辑 Bot 的 md 定义"
                      className="rounded p-1 text-muted-foreground/60 hover:bg-worktree-sidebar-foreground/10 hover:text-worktree-sidebar-foreground"
                    >
                      <Pencil className="size-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(agent.id)}
                      title="删除 Bot"
                      aria-label="删除 Bot"
                      className="rounded p-1 text-muted-foreground/60 hover:bg-destructive/15 hover:text-destructive"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>

      {createOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCreateOpen(false)
          }}
        >
          <form
            onSubmit={(event) => void handleCreate(event)}
            className="w-full max-w-sm rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-floating"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {translate('sidebar.bots.createTitle', '新建 Bot')}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="关闭"
                className="rounded p-1 text-muted-foreground hover:bg-foreground/10"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              <label className="block">
                <span className="text-xs text-muted-foreground">
                  名称（英文/数字，如 architect）
                </span>
                <input
                  value={newId}
                  onChange={(event) => setNewId(event.target.value)}
                  placeholder="architect"
                  autoFocus
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
                />
              </label>
              <label className="block">
                <span className="text-xs text-muted-foreground">
                  描述 / Bot 定义（这段内容会作为该 Bot 的角色设定）
                </span>
                <textarea
                  value={newDescription}
                  onChange={(event) => setNewDescription(event.target.value)}
                  rows={4}
                  placeholder="你是一名资深系统架构师，负责技术方案设计与评审；先澄清需求，再给出可落地的方案……"
                  className="mt-1 w-full resize-none rounded-md border border-border bg-background px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-md px-3 py-1.5 text-xs text-muted-foreground hover:bg-foreground/10"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {creating ? '创建中…' : '创建'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  )
}

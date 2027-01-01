import React, { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bot, Loader2, RefreshCw } from 'lucide-react'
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
 * and launches an OpenCode chat with that agent on click.
 */
export default function BotsSidebarList(): React.JSX.Element {
  useTranslation()
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const [agents, setAgents] = useState<OpenCodeAgent[]>([])
  const [loading, setLoading] = useState(true)
  const [launchingId, setLaunchingId] = useState<string | null>(null)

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

  if (loading) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center gap-2 p-4 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        {translate('sidebar.bots.loading', '正在读取 Bot 列表…')}
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between px-3 pb-1 pt-1">
        <span className="text-xs font-semibold text-muted-foreground/80">
          {translate('sidebar.bots.title', 'Bots')}
        </span>
        <button
          type="button"
          onClick={() => void refresh()}
          aria-label={translate('sidebar.bots.refresh', '重新读取')}
          className="rounded p-1 text-muted-foreground/60 hover:bg-worktree-sidebar-foreground/8 hover:text-worktree-sidebar-foreground"
        >
          <RefreshCw className="size-3.5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {agents.length === 0 ? (
          <div className="px-2 py-3 text-xs text-muted-foreground">
            {translate(
              'sidebar.bots.empty',
              '未找到 Bot。请在 ~/.config/opencode/agents/ 里添加 .md 文件（每个文件定义一个 Bot）。'
            )}
          </div>
        ) : (
          agents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              onClick={() => handleLaunch(agent)}
              disabled={launchingId === agent.id}
              title={agent.description}
              className={cn(
                'group mb-0.5 flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors',
                'text-worktree-sidebar-foreground/80 hover:bg-worktree-sidebar-foreground/8'
              )}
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
          ))
        )}
      </div>
    </div>
  )
}

import { ipcMain, shell } from 'electron'
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'

export type OpenCodeAgentSummary = {
  /** Agent id — the markdown filename without extension, or explicit `name:` frontmatter. */
  id: string
  /** Display name from frontmatter `name:` if present, otherwise the id. */
  name: string
  /** One-line description from frontmatter `description:`, or first heading/line of the body. */
  description: string
  /** Absolute path to the markdown definition (so the renderer can open/edit it). */
  filePath: string
}

/** Parse the small YAML-ish frontmatter block at the top of an agent markdown file. */
function parseFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
  const meta: Record<string, string> = {}
  const text = raw.replace(/\r\n/g, '\n')
  if (!text.startsWith('---\n')) {
    return { meta, body: text }
  }
  const end = text.indexOf('\n---', 4)
  if (end === -1) {
    return { meta, body: text }
  }
  const head = text.slice(4, end)
  for (const line of head.split('\n')) {
    const m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line)
    if (m) {
      let value = m[2].trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      meta[m[1]] = value
    }
  }
  const bodyStart = text.indexOf('\n', end + 1)
  const body = bodyStart === -1 ? '' : text.slice(bodyStart + 1)
  return { meta, body: body.trim() }
}

function firstMeaningfulLine(body: string): string {
  for (const rawLine of body.split('\n')) {
    const line = rawLine.trim().replace(/^#+\s*/, '')
    if (line && line !== '---') {
      return line.length > 120 ? `${line.slice(0, 117)}...` : line
    }
  }
  return ''
}

async function listOpenCodeAgents(): Promise<OpenCodeAgentSummary[]> {
  const dir = join(homedir(), '.config', 'opencode', 'agents')
  let entries: { name: string; isDirectory: boolean; isSymlink: boolean }[]
  try {
    entries = await readdir(dir, { withFileTypes: true }).then((list) =>
      list.map((e) => ({ name: e.name, isDirectory: e.isDirectory(), isSymlink: e.isSymbolicLink() }))
    )
  } catch {
    return []
  }
  const agents: OpenCodeAgentSummary[] = []
  for (const entry of entries) {
    if (entry.isDirectory || !entry.name.endsWith('.md')) continue
    const filePath = join(dir, entry.name)
    let raw = ''
    try {
      raw = await readFile(filePath, 'utf8')
    } catch {
      continue
    }
    const { meta, body } = parseFrontmatter(raw)
    const id = (meta.name || entry.name.replace(/\.md$/i, '')).trim()
    if (!id) continue
    agents.push({
      id,
      name: (meta.name || id).trim(),
      description: (meta.description || firstMeaningfulLine(body) || 'OpenCode agent').trim(),
      filePath
    })
  }
  agents.sort((a, b) => a.name.localeCompare(b.name))
  return agents
}

function agentsDir(): string {
  return join(homedir(), '.config', 'opencode', 'agents')
}

function normalizeAgentId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

function safeAgentFilePath(id: string): string | null {
  const dir = resolve(agentsDir())
  const filePath = resolve(dir, `${id}.md`)
  if (!filePath.startsWith(dir + sep)) return null
  return filePath
}

export type CreateOpenCodeAgentArgs = {
  id: string
  description: string
  prompt?: string
}

export function registerOpenCodeAgentsHandlers(): void {
  ipcMain.handle('opencode:listAgents', async (): Promise<OpenCodeAgentSummary[]> => {
    return listOpenCodeAgents()
  })

  ipcMain.handle(
    'opencode:createAgent',
    async (_event, args: CreateOpenCodeAgentArgs): Promise<OpenCodeAgentSummary> => {
      const id = normalizeAgentId(args?.id ?? '')
      if (!id) {
        throw new Error('Bot 名称不能为空，请使用英文或数字（例如 architect）')
      }
      const filePath = safeAgentFilePath(id)
      if (!filePath) {
        throw new Error('无效的 Bot 名称')
      }
      await mkdir(agentsDir(), { recursive: true })
      try {
        await readFile(filePath)
        throw new Error(`同名 Bot「${id}」已存在`)
      } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error
      }
      const definition = (args?.description ?? '').trim()
      if (!definition) {
        throw new Error('请填写 Bot 描述（这段描述会作为该 Bot 的角色定义）')
      }
      const summary = definition.split('\n')[0].trim().slice(0, 120)
      const prompt = (args?.prompt ?? '').trim() || definition
      const safeSummary = summary.replace(/"/g, "'")
      const content = `---\ndescription: "${safeSummary}"\nmode: primary\n---\n\n${prompt}\n`
      await writeFile(filePath, content, 'utf8')
      return { id, name: id, description: summary, filePath }
    }
  )

  ipcMain.handle('opencode:deleteAgent', async (_event, args: { id: string }): Promise<boolean> => {
    const id = normalizeAgentId(args?.id ?? '')
    const filePath = id ? safeAgentFilePath(id) : null
    if (!filePath) return false
    try {
      await unlink(filePath)
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle('opencode:openAgentFile', async (_event, args: { id: string }): Promise<string> => {
    const id = normalizeAgentId(args?.id ?? '')
    const filePath = id ? safeAgentFilePath(id) : null
    if (!filePath) return 'Invalid agent id'
    return shell.openPath(filePath)
  })
}

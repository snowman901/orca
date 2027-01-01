import { ipcMain } from 'electron'
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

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

export function registerOpenCodeAgentsHandlers(): void {
  ipcMain.handle('opencode:listAgents', async (): Promise<OpenCodeAgentSummary[]> => {
    return listOpenCodeAgents()
  })
}

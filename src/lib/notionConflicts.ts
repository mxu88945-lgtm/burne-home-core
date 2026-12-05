/**
 * Notion 冲突检测（纯函数）。
 *
 * 核实结论：src/api/notion.ts 里拉取（pullFromNotion）和推送（pushToNotion）
 * 两个函数都有，但全仓库没有任何一处调用，设置页也只存配置，
 * settingsStore 注释明说“真正的同步逻辑第三轮实现”——同步根本没接通，
 * 冲突处理是明确 TODO。所以这一层先把“对出冲突、列出来、采纳/忽略”做出来，
 * 采纳时走现成的 pull/push plumbing。
 *
 * 配对规则：先按 notionPageId 配对，配不上再按标题配对。
 * - 都有且标题或正文不同 → both-changed
 * - 只在 Notion 有 → remote-only
 * - 本地有 notionPageId、Notion 里没有 → local-deleted-remotely（可能在那边被删了）
 */

import type { MemoryItem } from '@/types/memory'

export type NotionConflictKind =
  | 'both-changed'
  | 'remote-only'
  | 'local-deleted-remotely'

export interface NotionConflict {
  kind: NotionConflictKind
  title: string
  local?: MemoryItem
  remote?: MemoryItem
}

function normTitle(t: string): string {
  return t.trim().toLocaleLowerCase()
}

export function detectNotionConflicts(
  local: MemoryItem[],
  remote: MemoryItem[],
): NotionConflict[] {
  const conflicts: NotionConflict[] = []
  const remoteByPageId = new Map<string, MemoryItem>()
  const remoteByTitle = new Map<string, MemoryItem>()
  for (const r of remote) {
    if (r.notionPageId) remoteByPageId.set(r.notionPageId, r)
    const t = normTitle(r.title)
    if (t && !remoteByTitle.has(t)) remoteByTitle.set(t, r)
  }
  const matchedRemote = new Set<string>()
  for (const m of local) {
    if (m.deletedAt) continue
    const byPage = m.notionPageId ? remoteByPageId.get(m.notionPageId) : undefined
    const byTitle =
      !byPage && m.title ? remoteByTitle.get(normTitle(m.title)) : undefined
    const r = byPage ?? byTitle
    if (!r) {
      if (m.notionPageId) {
        conflicts.push({
          kind: 'local-deleted-remotely',
          title: m.title || '未命名记忆',
          local: m,
        })
      }
      continue
    }
    matchedRemote.add(r.id)
    if (r.content.trim() !== m.content.trim() || r.title.trim() !== m.title.trim()) {
      conflicts.push({
        kind: 'both-changed',
        title: m.title || r.title || '未命名记忆',
        local: m,
        remote: r,
      })
    }
  }
  for (const r of remote) {
    if (matchedRemote.has(r.id)) continue
    conflicts.push({ kind: 'remote-only', title: r.title || '未命名记忆', remote: r })
  }
  return conflicts
}

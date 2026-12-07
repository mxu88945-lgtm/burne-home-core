/** 记忆相关的展示/筛选小工具 */

import type { MemoryHistoryEntry, MemoryItem } from '@/types/memory'
import type { TlMemoryDate } from '@/lib/timeLabels'

export type KindFilter = 'all' | 'long' | 'short' | 'archived'

export const KIND_FILTERS: { id: KindFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'long', label: '长期' },
  { id: 'short', label: '短期' },
  { id: 'archived', label: '已归档' },
]

/** 编辑版本历史最多留几版 */
export const MEMORY_HISTORY_LIMIT = 5

/** 把一条记忆当前的可编辑字段快照成一个历史版本 */
export function snapshotMemoryVersion(m: MemoryItem): MemoryHistoryEntry {
  return {
    title: m.title,
    content: m.content,
    tags: [...m.tags],
    kind: m.kind,
    starred: m.starred,
    updatedAt: m.updatedAt,
  }
}

/**
 * 改前先把旧版推进 history（新版在前，最多留 5 版）。
 * 纯函数：不改原对象，返回带新 history 的副本。
 */
export function pushMemoryHistory(m: MemoryItem): MemoryItem {
  const prev = [...(m.history ?? [])]
  prev.unshift(snapshotMemoryVersion(m))
  return { ...m, history: prev.slice(0, MEMORY_HISTORY_LIMIT) }
}

/** 是否已归档（健康检查归档后不再参与召回与默认列表） */
export function isArchived(m: MemoryItem): boolean {
  return Boolean(m.archivedAt)
}

export function kindLabel(k: MemoryItem['kind']): string {
  return k === 'long' ? '长期' : '短期'
}

/** 是否置顶（标星） */
export function isCore(m: MemoryItem): boolean {
  return m.starred
}

export function matchKind(m: MemoryItem, f: KindFilter): boolean {
  if (f === 'archived') return isArchived(m)
  // 已归档的条目只在「已归档」里出现，默认列表不再展示
  if (isArchived(m)) return false
  switch (f) {
    case 'all':
      return true
    case 'long':
      return m.kind === 'long'
    case 'short':
      return m.kind === 'short'
  }
}

/** 关键词匹配：标题 / 正文 / 标签 */
export function matchKeyword(m: MemoryItem, kw: string): boolean {
  const q = kw.trim().toLowerCase()
  if (!q) return true
  return (
    m.title.toLowerCase().includes(q) ||
    m.content.toLowerCase().includes(q) ||
    m.tags.some((t) => t.toLowerCase().includes(q))
  )
}

/** 核心置顶 + 按更新时间倒序 */
export function sortForDisplay(list: MemoryItem[]): MemoryItem[] {
  return [...list].sort((a, b) => {
    const ca = isCore(a) ? 1 : 0
    const cb = isCore(b) ? 1 : 0
    if (ca !== cb) return cb - ca
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}

/** 友好时间：今天显示时分，否则显示日期 */
export function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  return sameDay
    ? d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
}

/**
 * 0.8.6 这条记忆发生在哪天：happenedAt（[记忆:]/管家给的）→ 创建时间 → 日期未知。
 * Notion 同步来的条目创建时间是同步那刻，不是事情发生的日子，没有 happenedAt 就标「日期未知」。
 */
export function memoryDate(m: Pick<MemoryItem, 'happenedAt' | 'createdAt' | 'source'>): TlMemoryDate {
  const given = m.happenedAt ? new Date(m.happenedAt).getTime() : 0
  if (given > 0) return { start: given, source: 'given' }
  if (m.source === 'notion') return { start: 0, source: 'unknown' }
  const created = m.createdAt ? new Date(m.createdAt).getTime() : 0
  return created > 0 ? { start: created, source: 'recorded' } : { start: 0, source: 'unknown' }
}

/** 解析标签输入（逗号/空格分隔） */
export function parseTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean)
    )
  )
}

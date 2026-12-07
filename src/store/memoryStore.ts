/**
 * 记忆库状态管理（Zustand）。
 *
 * 这一轮提供「地基级」状态与动作（增删改查、标星、摘要聚合），
 * 数据持久化到 localStorage。具体页面交互（搜索/编辑面板等）第二轮接。
 */

import { create } from 'zustand'
import type {
  MemoryDiagnostic,
  MemoryItem,
  MemoryRollingSummary,
  MemorySummary,
  NewMemoryInput,
} from '@/types/memory'
import { readJSON, writeJSON } from '@/api/storage'
import { STORAGE_KEYS, CURRENT_WINDOW_ID } from '@/lib/constants'
import { markMemoriesUsed } from '@/lib/memoryRecall'
import { pushMemoryHistory } from '@/lib/memory'

interface MemoryState {
  memories: MemoryItem[]
  /** 记忆摘要概述（AI 生成或手写，单独持久化） */
  overview: string
  /** 总览是否过期：记忆改过之后置 true，重新生成/保存总览后清掉 */
  overviewStale: boolean
  /** 连续性总览（rolling summary 六段结构 + 按日时间线锚点） */
  rollingSummary: MemoryRollingSummary | null
  /** 最近几轮召回的元数据，用于诊断页；不保存消息正文。 */
  diagnostics: MemoryDiagnostic[]
  addMemory: (input: NewMemoryInput) => MemoryItem
  updateMemory: (id: string, patch: Partial<MemoryItem>) => void
  removeMemory: (id: string) => void
  toggleStar: (id: string) => void
  /** 整体替换（恢复备份用） */
  replaceAll: (memories: MemoryItem[]) => void
  setOverview: (text: string) => void
  setRollingSummary: (text: string, days: string[]) => void
  /** 归档（健康检查建议后）：不再参与召回与默认列表，可恢复 */
  archiveMemory: (id: string) => void
  restoreMemory: (id: string) => void
  recordDiagnostic: (diagnostic: MemoryDiagnostic) => void
  /** 本轮被召回注入的记忆：hitCount +1、记录 lastUsedAt（不改 updatedAt，不影响排序/近期度） */
  markUsed: (ids: string[]) => void
  clearDiagnostics: () => void
  getSummary: () => MemorySummary
}

function newId(): string {
  return 'randomUUID' in crypto ? crypto.randomUUID() : `mem-${Date.now()}`
}

function persist(memories: MemoryItem[]) {
  writeJSON(STORAGE_KEYS.memories, memories)
}

// 近期状态默认保留两天；旧条目不回写过期时间，避免无提示地改动已有资料。
const SHORT_MEMORY_TTL_MS = 2 * 24 * 60 * 60 * 1000

/** 旧分类迁移：core→long，normal/auto→short */
function migrate(list: MemoryItem[]): MemoryItem[] {
  let changed = false
  const next = list.map((m) => {
    const k = m.kind as string
    if (k === 'long' || k === 'short') return m
    changed = true
    return { ...m, kind: k === 'core' ? 'long' : 'short' } as MemoryItem
  })
  if (changed) persist(next)
  return next
}

export const useMemoryStore = create<MemoryState>((set, get) => ({
  memories: migrate(readJSON<MemoryItem[]>(STORAGE_KEYS.memories, [])),
  overview: readJSON<string>(STORAGE_KEYS.memoryOverview, ''),
  overviewStale: readJSON<boolean>(STORAGE_KEYS.memoryOverviewStale, false),
  rollingSummary: readJSON<MemoryRollingSummary | null>(
    STORAGE_KEYS.memoryRollingSummary,
    null,
  ),
  diagnostics: readJSON<MemoryDiagnostic[]>(STORAGE_KEYS.memoryDiagnostics, []),

  addMemory: (input) => {
    const now = new Date().toISOString()
    const item: MemoryItem = {
      id: newId(),
      title: input.title,
      content: input.content,
      kind: input.kind ?? 'long',
      source: input.source ?? 'manual',
      starred: input.starred ?? false,
      tags: input.tags ?? [],
      windowId: input.windowId ?? CURRENT_WINDOW_ID,
      scope: input.scope ?? 'global',
      subject: input.subject,
      expiresAt:
        input.expiresAt ??
        (input.kind === 'short'
          ? new Date(Date.now() + SHORT_MEMORY_TTL_MS).toISOString()
          : undefined),
      supersedesId: input.supersedesId,
      sourceMessageIds: input.sourceMessageIds,
      notionPageId: input.notionPageId,
      ...(input.happenedAt ? { happenedAt: input.happenedAt } : {}),
      createdAt: now,
      updatedAt: now,
    }
    const next = [item, ...get().memories]
    persist(next)
    writeJSON(STORAGE_KEYS.memoryOverviewStale, true)
    set({ memories: next, overviewStale: true })
    return item
  },

  updateMemory: (id, patch) => {
    // 改前先把旧版推进 history（最多 5 版），改错了还能在编辑器里看到旧版
    const next = get().memories.map((m) =>
      m.id === id
        ? { ...pushMemoryHistory(m), ...patch, updatedAt: new Date().toISOString() }
        : m
    )
    persist(next)
    writeJSON(STORAGE_KEYS.memoryOverviewStale, true)
    set({ memories: next, overviewStale: true })
  },

  removeMemory: (id) => {
    const next = get().memories.filter((m) => m.id !== id)
    persist(next)
    writeJSON(STORAGE_KEYS.memoryOverviewStale, true)
    set({ memories: next, overviewStale: true })
  },

  toggleStar: (id) => {
    const next = get().memories.map((m) =>
      m.id === id ? { ...m, starred: !m.starred } : m
    )
    persist(next)
    set({ memories: next })
  },

  replaceAll: (memories) => {
    const next = migrate(memories)
    persist(next)
    writeJSON(STORAGE_KEYS.memoryOverviewStale, true)
    set({ memories: next, overviewStale: true })
  },

  setOverview: (text) => {
    writeJSON(STORAGE_KEYS.memoryOverview, text)
    writeJSON(STORAGE_KEYS.memoryOverviewStale, false)
    set({ overview: text, overviewStale: false })
  },

  setRollingSummary: (text, days) => {
    const summary: MemoryRollingSummary = {
      text,
      generatedAt: new Date().toISOString(),
      days,
    }
    writeJSON(STORAGE_KEYS.memoryRollingSummary, summary)
    set({ rollingSummary: summary })
  },

  archiveMemory: (id) => {
    const next = get().memories.map((m) =>
      m.id === id ? { ...m, archivedAt: new Date().toISOString() } : m
    )
    persist(next)
    writeJSON(STORAGE_KEYS.memoryOverviewStale, true)
    set({ memories: next, overviewStale: true })
  },

  restoreMemory: (id) => {
    const next = get().memories.map((m) => {
      if (m.id !== id) return m
      const { archivedAt: _archived, ...rest } = m
      return rest
    })
    persist(next)
    writeJSON(STORAGE_KEYS.memoryOverviewStale, true)
    set({ memories: next, overviewStale: true })
  },

  recordDiagnostic: (diagnostic) => {
    const next = [diagnostic, ...get().diagnostics].slice(0, 40)
    writeJSON(STORAGE_KEYS.memoryDiagnostics, next)
    set({ diagnostics: next })
  },

  markUsed: (ids) => {
    const next = markMemoriesUsed(get().memories, ids)
    if (next === get().memories) return
    persist(next)
    set({ memories: next })
  },

  clearDiagnostics: () => {
    writeJSON(STORAGE_KEYS.memoryDiagnostics, [])
    set({ diagnostics: [] })
  },

  getSummary: () => {
    const list = get().memories
    return {
      total: list.length,
      longCount: list.filter((m) => m.kind === 'long').length,
      shortCount: list.filter((m) => m.kind === 'short').length,
      lastUpdatedAt: list[0]?.updatedAt,
    }
  },
}))

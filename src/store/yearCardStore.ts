/**
 * 0.8.21 年末回顾卡（Zustand）。和信箱、愿望清单一样存在大仓库（IndexedDB），localStorage 只留 `idb:` 引用，
 * 整包备份按 `idb:` 引用自动带上、恢复时写回。
 */
import { create } from 'zustand'
import { loadLargeJSON, readLargeJSONSync, writeLargeJSON } from '@/api/largeStorage'
import { STORAGE_KEYS } from '@/lib/constants'
import {
  applyYearCardOps,
  buildYearCardPrompt,
  herAddEntry,
  herDeleteEntry,
  herEditEntry,
  herSetSummary,
  normalizeYearCardState,
  unreadYearCardCount,
  yearOf,
  type HerEditResult,
  type YearCardKind,
  type YearCardOp,
  type YearCardSettings,
  type YearCardState,
} from '@/lib/yearCard'

interface YearCardStore extends YearCardState {
  hydrated: boolean
  /** 他在主聊天回复里写的 [回顾卡:…]，落到今年；开关关着 / 还没读回不生效。返回生效条数 */
  applyOps: (ops: YearCardOp[], now?: number) => number
  addEntry: (year: number, kind: YearCardKind, text: string, now?: number) => NonNullable<HerEditResult['reason']> | null
  editEntry: (id: string, text: string, now?: number) => NonNullable<HerEditResult['reason']> | null
  deleteEntry: (id: string) => void
  setSummary: (year: number, text: string, now?: number) => void
  /** 她打开了某年的卡 */
  markSeen: (year: number, now?: number) => void
  updateSettings: (patch: Partial<YearCardSettings>) => void
}

const init = normalizeYearCardState(readLargeJSONSync<unknown>(STORAGE_KEYS.yearCards, null))

// 读回大仓库之前不许写盘，免得空状态盖掉 IDB 里的卡。
let hydrated = false

function snapshot(s: YearCardState): YearCardState {
  return { entries: s.entries, summaries: s.summaries, nextId: s.nextId, seen: s.seen, settings: s.settings }
}

function persist(s: YearCardState) {
  if (!hydrated) {
    try {
      window.dispatchEvent(new CustomEvent('bw:storage-write-failed', { detail: { key: STORAGE_KEYS.yearCards } }))
    } catch {
      /* noop */
    }
    return
  }
  writeLargeJSON(STORAGE_KEYS.yearCards, snapshot(s))
}

export const useYearCardStore = create<YearCardStore>((set, get) => {
  const commit = (next: YearCardState) => {
    set(next)
    persist(get())
  }
  const her = (fn: (base: YearCardState) => HerEditResult) => {
    const base = snapshot(get())
    const r = fn(base)
    if (r.ok && r.state !== base) commit(r.state)
    return r.ok ? null : (r.reason ?? null)
  }
  return {
    ...init,
    hydrated: false,

    applyOps: (ops, now = Date.now()) => {
      const s = get()
      if (!s.hydrated || !s.settings.allowHim || !ops.length) return 0
      const { state, applied } = applyYearCardOps(snapshot(s), ops, yearOf(now), now)
      if (applied) commit(state)
      return applied
    },

    addEntry: (year, kind, text, now = Date.now()) => her((b) => herAddEntry(b, year, kind, text, now)),
    editEntry: (id, text, now = Date.now()) => her((b) => herEditEntry(b, id, text, now)),
    deleteEntry: (id) => void her((b) => herDeleteEntry(b, id)),
    setSummary: (year, text, now = Date.now()) => {
      const cur = snapshot(get())
      const next = herSetSummary(cur, year, text, now)
      if (next !== cur) commit(next)
    },

    markSeen: (year, now = Date.now()) => {
      const s = get()
      const key = String(year)
      const latest = Math.max(
        0,
        ...s.entries.filter((e) => e.year === year && e.author === 'him').map((e) => e.createdAt),
        s.summaries[key]?.author === 'him' ? s.summaries[key].at : 0,
      )
      if (latest <= (s.seen[key] ?? 0)) return
      commit({ ...snapshot(s), seen: { ...s.seen, [key]: Math.max(now, latest) } })
    },

    updateSettings: (patch) => commit({ ...snapshot(get()), settings: { ...get().settings, ...patch } }),
  }
})

/** 启动时调用一次（main.tsx 渲染前）：读回大仓库里的卡 */
export async function hydrateYearCardStore(): Promise<void> {
  if (hydrated) return
  try {
    const raw = await loadLargeJSON<unknown>(STORAGE_KEYS.yearCards, null)
    const s = normalizeYearCardState(raw)
    hydrated = true
    useYearCardStore.setState({ ...s, hydrated: true })
  } catch (err) {
    console.warn('[year-card] 从大仓库读取年末回顾卡失败，本次不写盘以免覆盖：', err)
  }
}

/* ---------- 主聊天用（Chat.tsx 只碰这几个） ---------- */

/** 「允许他往卡里写」开着吗 */
export function yearCardTagEnabled(): boolean {
  const s = useYearCardStore.getState()
  return s.hydrated && s.settings.allowHim
}

/** 主聊天系统提示里的那段（开关关着返回空串） */
export function yearCardPromptForChat(herName = '惟惟', now = Date.now()): string {
  return yearCardTagEnabled() ? buildYearCardPrompt(useYearCardStore.getState(), yearOf(now), herName) : ''
}

/** 回复收尾时落标签（开关关着只剥不生效） */
export function applyYearCardTagsFromReply(ops: YearCardOp[]): number {
  return yearCardTagEnabled() ? useYearCardStore.getState().applyOps(ops) : 0
}

/** 他新写、她还没看过的条数：⋯ 菜单项和 ⋯ 按钮角标 */
export const useUnreadYearCardCount = () => useYearCardStore((s) => unreadYearCardCount(s))

/** 测试用 */
export function __markYearCardHydratedForTest() {
  hydrated = true
  useYearCardStore.setState({ hydrated: true })
}

/**
 * 0.8.18 信箱（Zustand）。和主聊天一样存在大仓库（IndexedDB），localStorage 只留 `idb:` 引用，
 * 整包备份按 `idb:` 引用自动带上、恢复时写回。信只在这里，不进主聊天上下文。
 */
import { create } from 'zustand'
import { loadLargeJSON, readLargeJSONSync, writeLargeJSON } from '@/api/largeStorage'
import { STORAGE_KEYS } from '@/lib/constants'
import {
  LETTER_BODY_MAX,
  LETTER_TITLE_MAX,
  PROACTIVE_HINT_MAX,
  canStartProactive,
  normalizeLetterSettings,
  normalizeLetterState,
  proactiveDeliverDelayMs,
  replyDelayMs,
  unreadCount,
  type Letter,
  type LetterSettings,
  type LetterState,
} from '@/lib/letters'

function uid(prefix: string) {
  const r = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  return `${prefix}-${r}`
}

interface LetterStore extends LetterState {
  hydrated: boolean
  /** 她寄出一封信；返回新信，正文为空返回 null */
  sendLetter: (input: { title?: string; body: string }, now?: number, rand?: () => number) => Letter | null
  /** 送达他的信（回信或主动来信） */
  deliverLetter: (input: { title?: string; body: string; replyTo?: string; proactive?: boolean; createdAt: number }) => Letter
  setReplyError: (letterId: string, error: string | undefined) => void
  setProactiveError: (error: string | undefined) => void
  /** 他在主聊天里决定写信（[写信] 标签）；不接（关了 / 已有一封在路上 / 12 小时内来过）返回 false */
  requestProactive: (hint?: string, now?: number) => boolean
  /** 那封信写好了：存起来，隔 5–60 分钟再送达 */
  stageProactive: (letter: { title?: string; body: string }, now?: number, rand?: () => number) => void
  markRead: (id: string, now?: number) => void
  removeLetter: (id: string) => void
  setDraft: (draft: { title: string; body: string } | undefined) => void
  updateSettings: (patch: Partial<LetterSettings>) => void
}

const init = normalizeLetterState(readLargeJSONSync<unknown>(STORAGE_KEYS.letters, null))

// 读回大仓库之前不许写盘，免得空状态盖掉 IDB 里的信。
let hydrated = false

function snapshot(s: LetterState): LetterState {
  return {
    letters: s.letters,
    settings: s.settings,
    ...(s.proactivePending ? { proactivePending: s.proactivePending } : {}),
    ...(s.lastProactiveAt ? { lastProactiveAt: s.lastProactiveAt } : {}),
    ...(s.proactiveError ? { proactiveError: s.proactiveError } : {}),
    ...(s.draft ? { draft: s.draft } : {}),
  }
}

function persist(s: LetterState) {
  if (!hydrated) {
    try {
      window.dispatchEvent(new CustomEvent('bw:storage-write-failed', { detail: { key: STORAGE_KEYS.letters } }))
    } catch {
      /* noop */
    }
    return
  }
  writeLargeJSON(STORAGE_KEYS.letters, snapshot(s))
}

export const useLetterStore = create<LetterStore>((set, get) => {
  const commit = (patch: Partial<LetterState>) => {
    set(patch)
    persist(get())
  }
  return {
    ...init,
    hydrated: false,

    sendLetter: (input, now = Date.now(), rand = Math.random) => {
      const body = input.body.trim().slice(0, LETTER_BODY_MAX)
      if (!body) return null
      const title = (input.title ?? '').trim().slice(0, LETTER_TITLE_MAX)
      const letter: Letter = {
        id: uid('lt'),
        from: 'her',
        ...(title ? { title } : {}),
        body,
        createdAt: now,
        replyDueAt: now + replyDelayMs(get().settings, rand),
      }
      commit({ letters: [...get().letters, letter], draft: undefined })
      return letter
    },

    deliverLetter: (input) => {
      const letter: Letter = {
        id: uid('lt'),
        from: 'him',
        ...(input.title ? { title: input.title } : {}),
        body: input.body,
        createdAt: input.createdAt,
        ...(input.replyTo ? { replyTo: input.replyTo } : {}),
        ...(input.proactive ? { proactive: true } : {}),
      }
      const letters = get().letters.map((l) =>
        l.id === input.replyTo ? { ...l, replyId: letter.id, replyError: undefined } : l,
      )
      const patch: Partial<LetterState> = { letters: [...letters, letter] }
      if (input.proactive) {
        patch.proactiveError = undefined
        patch.proactivePending = undefined
      }
      commit(patch)
      return letter
    },

    setReplyError: (letterId, error) =>
      commit({ letters: get().letters.map((l) => (l.id === letterId ? { ...l, replyError: error } : l)) }),

    setProactiveError: (error) => commit({ proactiveError: error }),

    requestProactive: (hint, now = Date.now()) => {
      if (!get().hydrated || !canStartProactive(get(), now)) return false
      const h = (hint ?? '').replace(/\s+/g, ' ').trim().slice(0, PROACTIVE_HINT_MAX)
      commit({ proactivePending: { requestedAt: now, ...(h ? { hint: h } : {}) }, lastProactiveAt: now, proactiveError: undefined })
      return true
    },

    stageProactive: (letter, now = Date.now(), rand = Math.random) => {
      const p = get().proactivePending
      if (!p || p.body) return
      commit({
        proactivePending: { ...p, ...(letter.title ? { title: letter.title } : {}), body: letter.body, dueAt: now + proactiveDeliverDelayMs(rand) },
        proactiveError: undefined,
      })
    },

    markRead: (id, now = Date.now()) => {
      const l = get().letters.find((x) => x.id === id)
      if (!l || l.from !== 'him' || l.readAt) return
      commit({ letters: get().letters.map((x) => (x.id === id ? { ...x, readAt: now } : x)) })
    },

    removeLetter: (id) => {
      // 删她的信：还在路上的回信一起作废；删他的回信：原信断开引用，不会再重写一封。
      const letters = get()
        .letters.filter((l) => l.id !== id)
        .map((l) => (l.replyId === id ? { ...l, replyId: undefined, replyDueAt: undefined } : l))
      commit({ letters })
    },

    setDraft: (draft) => commit({ draft: draft && (draft.title.trim() || draft.body.trim()) ? draft : undefined }),

    updateSettings: (patch) => {
      const settings = normalizeLetterSettings({ ...get().settings, ...patch })
      // 关掉「允许他主动写信」：还没送到的那封作废
      commit({ settings, ...(settings.proactive ? {} : { proactivePending: undefined, proactiveError: undefined }) })
    },
  }
})

/** 启动时调用一次（main.tsx 渲染前）：读回大仓库里的信。0.8.18 定时主动来信的旧字段读回时丢掉。 */
export async function hydrateLetterStore(): Promise<void> {
  if (hydrated) return
  try {
    const raw = await loadLargeJSON<unknown>(STORAGE_KEYS.letters, null)
    const s = normalizeLetterState(raw)
    hydrated = true
    useLetterStore.setState({ ...s, proactivePending: s.proactivePending, lastProactiveAt: s.lastProactiveAt, proactiveError: s.proactiveError, draft: s.draft, hydrated: true })
    const old = raw as { nextProactiveAt?: unknown; settings?: { proactiveDays?: unknown } } | null
    if (raw == null || old?.nextProactiveAt !== undefined || old?.settings?.proactiveDays !== undefined) persist(useLetterStore.getState())
  } catch (err) {
    console.warn('[letters] 从大仓库读取信箱失败，本次不写盘以免覆盖：', err)
  }
}

/** 未读来信数（主页横幅、主聊天 ⋯ 按钮和菜单的角标） */
export const useUnreadLetterCount = () => useLetterStore((s) => unreadCount(s.letters))

/** 测试用 */
export function __markLettersHydratedForTest() {
  hydrated = true
  useLetterStore.setState({ hydrated: true })
}

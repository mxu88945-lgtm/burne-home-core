/**
 * 0.8.20 他的愿望清单（Zustand）。和信箱一样存在大仓库（IndexedDB），localStorage 只留 `idb:` 引用，
 * 整包备份按 `idb:` 引用自动带上、恢复时写回。
 */
import { create } from 'zustand'
import { loadLargeJSON, readLargeJSONSync, writeLargeJSON } from '@/api/largeStorage'
import { STORAGE_KEYS } from '@/lib/constants'
import {
  WISH_NOTE_MAX,
  applyWishOps,
  buildWishTagPrompt,
  normalizeWishState,
  setHerStatus,
  unreadWishCount,
  type HerWishStatus,
  type WishOp,
  type WishSettings,
  type WishState,
} from '@/lib/wishes'

interface WishStore extends WishState {
  hydrated: boolean
  /** 他在主聊天回复里写的 [愿望:…]；开关关着 / 还没读回不生效。返回生效条数 */
  applyOps: (ops: WishOp[], now?: number) => number
  /** 她标状态（再点同一个 = 回到「新的」） */
  setStatus: (id: string, status: HerWishStatus, now?: number) => void
  /** 她的一句批注（空 = 删掉） */
  setNote: (id: string, note: string, now?: number) => void
  /** 她打开了这条 */
  markSeen: (id: string, now?: number) => void
  updateSettings: (patch: Partial<WishSettings>) => void
}

const init = normalizeWishState(readLargeJSONSync<unknown>(STORAGE_KEYS.wishes, null))

// 读回大仓库之前不许写盘，免得空状态盖掉 IDB 里的清单。
let hydrated = false

function snapshot(s: WishState): WishState {
  return { wishes: s.wishes, nextId: s.nextId, settings: s.settings }
}

function persist(s: WishState) {
  if (!hydrated) {
    try {
      window.dispatchEvent(new CustomEvent('bw:storage-write-failed', { detail: { key: STORAGE_KEYS.wishes } }))
    } catch {
      /* noop */
    }
    return
  }
  writeLargeJSON(STORAGE_KEYS.wishes, snapshot(s))
}

export const useWishStore = create<WishStore>((set, get) => {
  const commit = (patch: Partial<WishState>) => {
    set(patch)
    persist(get())
  }
  const patchWish = (id: string, fn: (w: WishState['wishes'][number]) => WishState['wishes'][number]) => {
    const cur = get().wishes.find((w) => w.id === id)
    if (!cur) return
    const next = fn(cur)
    if (next === cur) return
    commit({ wishes: get().wishes.map((w) => (w.id === id ? next : w)) })
  }
  return {
    ...init,
    hydrated: false,

    applyOps: (ops, now = Date.now()) => {
      const s = get()
      if (!s.hydrated || !s.settings.enabled || !ops.length) return 0
      const { state, applied } = applyWishOps(snapshot(s), ops, now)
      if (applied) commit({ wishes: state.wishes, nextId: state.nextId })
      return applied
    },

    setStatus: (id, status, now = Date.now()) => patchWish(id, (w) => setHerStatus(w, status, now)),

    setNote: (id, note, now = Date.now()) =>
      patchWish(id, (w) => {
        const t = Array.from(note.trim()).slice(0, WISH_NOTE_MAX).join('')
        if (t === (w.note ?? '')) return w
        const { note: _n, noteAt: _a, ...rest } = w
        return t ? { ...rest, note: t, noteAt: now } : rest
      }),

    markSeen: (id, now = Date.now()) =>
      patchWish(id, (w) => (w.hisAt > (w.seenAt ?? 0) ? { ...w, seenAt: Math.max(now, w.hisAt) } : w)),

    updateSettings: (patch) => commit({ settings: { ...get().settings, ...patch } }),
  }
})

/** 启动时调用一次（main.tsx 渲染前）：读回大仓库里的清单 */
export async function hydrateWishStore(): Promise<void> {
  if (hydrated) return
  try {
    const raw = await loadLargeJSON<unknown>(STORAGE_KEYS.wishes, null)
    const s = normalizeWishState(raw)
    hydrated = true
    useWishStore.setState({ ...s, hydrated: true })
  } catch (err) {
    console.warn('[wishes] 从大仓库读取愿望清单失败，本次不写盘以免覆盖：', err)
  }
}

/* ---------- 主聊天用（Chat.tsx 只碰这几个） ---------- */

/** 「允许他记愿望」开着吗（主聊天决定要不要放那段说明、标签生不生效） */
export function wishTagEnabled(): boolean {
  const s = useWishStore.getState()
  return s.hydrated && s.settings.enabled
}

/** 主聊天系统提示里的那段（开关关着返回空串） */
export function wishPromptForChat(herName = '惟惟'): string {
  return wishTagEnabled() ? buildWishTagPrompt(useWishStore.getState().wishes, herName) : ''
}

/** 回复收尾时落标签（开关关着只剥不生效） */
export function applyWishTagsFromReply(ops: WishOp[]): number {
  return wishTagEnabled() ? useWishStore.getState().applyOps(ops) : 0
}

/** 有新愿望（他新增 / 修改、她还没看过）的条数：⋯ 菜单项和 ⋯ 按钮角标 */
export const useUnreadWishCount = () => useWishStore((s) => unreadWishCount(s.wishes))

/** 测试用 */
export function __markWishesHydratedForTest() {
  hydrated = true
  useWishStore.setState({ hydrated: true })
}

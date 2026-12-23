/**
 * 0.8.22 他的代码台（Zustand）。和信箱、愿望清单、年末回顾卡一样存在大仓库（IndexedDB），localStorage 只留 `idb:` 引用，
 * 整包备份按 `idb:` 引用自动带上、恢复时写回。读回之前不写盘。
 */
import { create } from 'zustand'
import { loadLargeJSON, readLargeJSONSync, writeLargeJSON } from '@/api/largeStorage'
import { STORAGE_KEYS } from '@/lib/constants'
import {
  FONT_MAX,
  FONT_MIN,
  applyHisOps,
  buildCodeDeskPrompt,
  deleteProject as deleteProjectFn,
  deskBadgeCount,
  herAddFile,
  herCreateProject,
  herDeleteFile,
  herEditFile,
  herRenameFile,
  herRenameProject,
  herReview,
  markProjectSeen,
  normalizeDeskState,
  restoreSnapshot,
  setRunInfo,
  type DeskFile,
  type DeskOp,
  type DeskProject,
  type DeskRunInfo,
  type DeskSettings,
  type DeskState,
  type HerReason,
  type HisOpsResult,
} from '@/lib/codeDesk'

interface CodeDeskStore extends DeskState {
  hydrated: boolean
  /** 他的代码台标记落到项目。还没读回返回 null */
  applyHisOps: (ops: DeskOp[], sessionId?: string, now?: number) => Omit<HisOpsResult, 'state'> | null
  createProject: (name: string, files?: DeskFile[], now?: number, reason?: 'create' | 'import') => { project: DeskProject | null; reason?: HerReason }
  editFile: (id: string, path: string, content: string, now?: number) => void
  addFile: (id: string, path: string) => { path?: string; reason?: HerReason }
  renameFile: (id: string, from: string, to: string) => { path?: string; reason?: HerReason }
  deleteFile: (id: string, path: string) => void
  renameProject: (id: string, name: string) => HerReason | null
  deleteProject: (id: string) => void
  restore: (id: string, snapshotId: string, now?: number) => void
  review: (id: string, verdict: 'accepted' | 'returned', note: string, now?: number) => void
  setRunResult: (id: string, info: DeskRunInfo) => void
  markSeen: (id: string, now?: number) => void
  updateSettings: (patch: Partial<DeskSettings>) => void
}

const init = normalizeDeskState(readLargeJSONSync<unknown>(STORAGE_KEYS.codeDesk, null))

let hydrated = false

function snapshot(s: DeskState): DeskState {
  return { projects: s.projects, nextId: s.nextId, settings: s.settings }
}

function persist(s: DeskState) {
  if (!hydrated) {
    try {
      window.dispatchEvent(new CustomEvent('bw:storage-write-failed', { detail: { key: STORAGE_KEYS.codeDesk } }))
    } catch {
      /* noop */
    }
    return
  }
  writeLargeJSON(STORAGE_KEYS.codeDesk, snapshot(s))
}

export const useCodeDeskStore = create<CodeDeskStore>((set, get) => {
  const commit = (next: DeskState) => {
    set(next)
    persist(get())
  }
  const apply = (fn: (b: DeskState) => DeskState) => {
    const base = snapshot(get())
    const next = fn(base)
    if (next !== base) commit(next)
  }
  return {
    ...init,
    hydrated: false,

    applyHisOps: (ops, sessionId, now = Date.now()) => {
      const s = get()
      if (!s.hydrated) return null
      const base = snapshot(s)
      const r = applyHisOps(base, ops, now, sessionId)
      if (r.state !== base) commit(r.state)
      return { runIds: r.runIds, views: r.views, chip: r.chip }
    },

    createProject: (name, files, now = Date.now(), reason = 'create') => {
      const r = herCreateProject(snapshot(get()), name, files, now, reason)
      if (r.project) commit(r.state)
      return { project: r.project, reason: r.reason }
    },
    editFile: (id, path, content, now = Date.now()) => apply((b) => herEditFile(b, id, path, content, now)),
    addFile: (id, path) => {
      const r = herAddFile(snapshot(get()), id, path, Date.now())
      if (r.path) commit(r.state)
      return { path: r.path, reason: r.reason }
    },
    renameFile: (id, from, to) => {
      const base = snapshot(get())
      const r = herRenameFile(base, id, from, to, Date.now())
      if (r.state !== base) commit(r.state)
      return { path: r.path, reason: r.reason }
    },
    deleteFile: (id, path) => apply((b) => herDeleteFile(b, id, path, Date.now())),
    renameProject: (id, name) => {
      const base = snapshot(get())
      const r = herRenameProject(base, id, name)
      if (!r.reason && r.state !== base) commit(r.state)
      return r.reason ?? null
    },
    deleteProject: (id) => apply((b) => deleteProjectFn(b, id)),
    restore: (id, snapshotId, now = Date.now()) => apply((b) => restoreSnapshot(b, id, snapshotId, now)),
    review: (id, verdict, note, now = Date.now()) => apply((b) => herReview(b, id, verdict, note, now)),
    setRunResult: (id, info) => apply((b) => setRunInfo(b, id, info)),
    markSeen: (id, now = Date.now()) => apply((b) => markProjectSeen(b, id, now)),
    updateSettings: (patch) => {
      const next = { ...get().settings, ...patch }
      next.fontSize = Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(next.fontSize)))
      commit({ ...snapshot(get()), settings: next })
    },
  }
})

/** 启动时调用一次（main.tsx 渲染前）：读回大仓库里的项目 */
export async function hydrateCodeDeskStore(): Promise<void> {
  if (hydrated) return
  try {
    const raw = await loadLargeJSON<unknown>(STORAGE_KEYS.codeDesk, null)
    const s = normalizeDeskState(raw)
    hydrated = true
    useCodeDeskStore.setState({ ...s, hydrated: true })
  } catch (err) {
    console.warn('[code-desk] 从大仓库读取代码台失败，本次不写盘以免覆盖：', err)
  }
}

/* ---------- 主聊天用 ---------- */

/** 主聊天系统提示里的那段：读回之后总是放（说明已连接）；「允许他自己用」关着时不放主动使用那半段 */
export function codeDeskPromptForChat(herName = '惟惟'): string {
  const s = useCodeDeskStore.getState()
  if (!s.hydrated) return ''
  return buildCodeDeskPrompt(s, s.settings.allowHim, herName)
}

/** ⋯ 菜单项和 ⋯ 按钮角标：他新建 / 改动她还没看的 + 交给她看还没回应的 */
export const useCodeDeskBadgeCount = () => useCodeDeskStore((s) => deskBadgeCount(s))

/** 测试用 */
export function __markCodeDeskHydratedForTest() {
  hydrated = true
  useCodeDeskStore.setState({ hydrated: true })
}

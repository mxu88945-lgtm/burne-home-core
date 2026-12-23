/**
 * 聊天记录（Zustand，本地持久化）——多会话。
 * 退出/刷新都保留；只存本设备 localStorage。旧的单会话数据会自动迁移成第一个会话。
 */

import { create } from 'zustand'
import { loadLargeJSON, readLargeJSONSync, writeLargeJSON } from '@/api/largeStorage'
import { STORAGE_KEYS } from '@/lib/constants'
import { isFailedTransportMessage } from '@/lib/chatTransportError'

export interface ChatMsg {
  id: string
  role: 'me' | 'companion'
  text: string
  at: string
  /** 创建时间戳 ms（2026-11-06 起新消息才有；跨窗口回忆用它认日期） */
  ts?: number
  /** 图片（压缩后的 dataURL，只存本地） */
  image?: string
  /** 同一条消息里的其余图片（第一张仍在 image 里，旧数据兼容） */
  images?: string[]
  /** 他在这条回复里点的歌（[点歌:歌名] 标记已从正文去掉，这里留歌名给「🎵 他点了《X》」小条） */
  songPick?: string
  /** 他在这条回复里改了「他自己写的卡」的哪一栏（[自我卡:栏目|…] 已从正文去掉，这里留栏目 key 给「✎ 他改了自己的「X」」小条） */
  selfCardEdit?: string
  /** 回复中途失败（留着给她看原因，不发给模型） */
  failed?: boolean
  /** 0.8.1：失败时渠道给的原始报错（气泡下方小字显示；正文是翻译后的中文说明） */
  errorRaw?: string
  /** 这条 AI 回复消耗的总 token（有就显示） */
  tokens?: number
  /** 思考过程（开启 reasoning 时，折叠展示） */
  reasoning?: string
  /** 思考耗时（ms）：流式思考结束→出正文时记录，收起后显示「深度思考 (x.xs)」 */
  thinkMs?: number
  /** 感知互动：正文只显示一行灰字，真实事件提示单独隐藏发给模型。 */
  sensorEvent?: boolean
  sensorPrompt?: string
  /** 0.8.22 代码台回传事件（也是 sensorEvent：一行灰字 + 隐藏提示） */
  codeDeskEvent?: boolean
  /** 0.8.22 他在这条回复里用 [代码台运行:…] 放进代码台的项目（代码块在气泡里收成小卡片） */
  codeDesk?: { projectId: string; name: string; kind?: 'write' | 'deliver' | 'view' }
  /** 后台主动消息来源及服务端唯一 ID；只用于本地去重，不触发自动回复。 */
  proactiveSource?: 'push' | 'role-wake'
  proactiveId?: string
  /** 文件附件（只存本地） */
  file?: {
    name: string
    size: number
    /** dataURL，用于下载 */
    url: string
    /** 文本类文件的内容（会一起发给模型；二进制文件不存） */
    text?: string
  }
  /** TA 下的任务（带倒计时，嵌在对话里） */
  task?: {
    text: string
    minutes: number
    /** 起始时间戳 ms */
    startedAt: number
    /** 截止时间戳 ms */
    deadline: number
    status: 'active' | 'done' | 'cancelled'
    /** 完成时间戳 ms */
    doneAt?: number
    /** 取消时间戳 ms */
    cancelledAt?: number
  }
}

/** Rolling context summary used only when building the next API request. */
export interface ChatContextSummary {
  text: string
  /** The last raw message represented by this summary. */
  coveredThroughId: string
  updatedAt: string
  version: number
}

export interface ChatSession {
  id: string
  title: string
  messages: ChatMsg[]
  /** Raw messages remain intact; this is a separate, replaceable API aid. */
  contextSummary?: ChatContextSummary
  createdAt: string
  updatedAt: string
  /** 本窗口选用的渠道 id；不填 = 跟随全局激活渠道（老对话默认） */
  channelId?: string
  /** 本窗口选用的模型；不填 = 用渠道自己的默认模型 */
  model?: string
}

function uid(prefix: string) {
  return 'randomUUID' in crypto ? crypto.randomUUID() : `${prefix}-${Date.now()}`
}
function freshSession(): ChatSession {
  const t = new Date().toISOString()
  return { id: uid('chat'), title: '新对话', messages: [], createdAt: t, updatedAt: t }
}

const DEFAULT_TITLE = '新对话'

interface Persisted {
  sessions: ChatSession[]
  activeId: string
}

function load(): Persisted {
  return normalize(readLargeJSONSync<unknown>(STORAGE_KEYS.chat, null))
}

function normalize(raw: unknown): Persisted {
  // 新结构。activeId 为空（''）= 空白新对话，尚未落库
  if (raw && typeof raw === 'object' && Array.isArray((raw as Persisted).sessions)) {
    const p = raw as Persisted
    // 打开应用时直接回到最近的会话，不再停在空白页
    const validActive =
      p.activeId && p.sessions.some((s) => s.id === p.activeId) ? p.activeId : latestSessionId(p.sessions)
    return {
      sessions: p.sessions.map((session) => ({
        ...session,
        messages: session.messages.filter((message) => !isFailedTransportMessage(message)),
      })),
      activeId: validActive,
    }
  }
  // 旧结构：单会话 ChatMsg[]
  if (Array.isArray(raw) && raw.length) {
    const t = new Date().toISOString()
    const s: ChatSession = { id: uid('chat'), title: '对话', messages: (raw as ChatMsg[]).filter((message) => !isFailedTransportMessage(message)), createdAt: t, updatedAt: t }
    return { sessions: [s], activeId: s.id }
  }
  // 全新：无任何会话，从空白开始（不预先生成空会话）
  return { sessions: [], activeId: '' }
}

interface ChatState {
  sessions: ChatSession[]
  activeId: string
  setMessages: (m: ChatMsg[] | ((prev: ChatMsg[]) => ChatMsg[])) => void
  appendToSession: (sessionId: string, message: ChatMsg) => void
  setContextSummary: (summary: ChatContextSummary | undefined) => void
  setSessionContextSummary: (sessionId: string, summary: ChatContextSummary | undefined) => void
  /** 进入空白新对话（不落库，发第一条消息时才真正创建会话） */
  startBlank: () => void
  /** 进主聊天：打开最近聊过的会话；一个都没有才是空白 */
  openLatest: () => void
  createSession: () => void
  switchSession: (id: string) => void
  removeSession: (id: string) => void
  renameSession: (id: string, title: string) => void
  /** 给指定会话设置渠道+模型（只影响该窗口）；传 undefined 清除覆盖、回到全局默认 */
  setSessionChannel: (sessionId: string, channelId: string | undefined, model: string | undefined) => void
  /** 整体替换会话列表（图片迁移到 IndexedDB 用） */
  replaceSessions: (sessions: ChatSession[]) => void
  /** 若标题仍是默认，则用首句话自动命名 */
  autoTitle: (text: string) => void
}

/** 最近更新的会话 id；没有会话返回 ''（空白态） */
export function latestSessionId(sessions: ChatSession[]): string {
  let best: ChatSession | undefined
  for (const s of sessions) {
    if (!best || (s.updatedAt || s.createdAt || '') > (best.updatedAt || best.createdAt || '')) best = s
  }
  return best?.id ?? ''
}

const init = load()

// 0.8.13：主聊天记录搬进大仓库（IndexedDB），localStorage 只留一个 `idb:` 引用，不再吃 5MB 额度。
// 已迁移的数据要等启动时 hydrateChatStore() 读回来；读回来之前不许写盘，免得空状态盖掉 IDB 里的完整记录。
let hydrated = false

function persist(sessions: ChatSession[], activeId: string) {
  if (!hydrated) {
    try {
      window.dispatchEvent(new CustomEvent('bw:storage-write-failed', { detail: { key: STORAGE_KEYS.chat } }))
    } catch {
      /* noop */
    }
    return
  }
  // 0.8.13：流式回复每来一小段都会 setMessages，以前每段都把整份聊天记录（1MB+，传过大文件后更大）
  // 序列化写盘，手机上直接卡住。现在合并写：最多每 700ms 落一次盘，切后台/关页面时立刻补写最后一份。
  pendingSnapshot = { sessions, activeId }
  if (pendingTimer == null) pendingTimer = setTimeout(flushChatPersist, 700)
}

let pendingSnapshot: Persisted | null = null
let pendingTimer: ReturnType<typeof setTimeout> | null = null

export function flushChatPersist() {
  if (pendingTimer != null) {
    clearTimeout(pendingTimer)
    pendingTimer = null
  }
  const snap = pendingSnapshot
  pendingSnapshot = null
  if (snap) writeLargeJSON(STORAGE_KEYS.chat, snap)
}

try {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', flushChatPersist)
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushChatPersist()
      })
    }
  }
} catch {
  /* noop */
}

/** 启动时调用一次（main.tsx 渲染前）：旧的 localStorage 记录先安全搬进 IDB，再把完整会话放回内存。 */
export async function hydrateChatStore(): Promise<void> {
  if (hydrated) return
  try {
    const raw = await loadLargeJSON<unknown>(STORAGE_KEYS.chat, null)
    const p = normalize(raw)
    useChatStore.setState({ sessions: p.sessions, activeId: p.activeId })
    hydrated = true
  } catch (err) {
    console.warn('[chat] 从大仓库读取聊天记录失败，本次不写盘以免覆盖：', err)
  }
}

/** 测试用 */
export function __markChatHydratedForTest() {
  hydrated = true
}

export const useChatStore = create<ChatState>((set, get) => ({
  sessions: init.sessions,
  activeId: init.activeId,

  setMessages: (m) => {
    const { sessions, activeId } = get()
    let curId = activeId
    let curSessions = sessions
    // 空白状态（activeId 无对应会话）→ 此刻懒创建会话
    if (!sessions.some((s) => s.id === activeId)) {
      const s = freshSession()
      curId = s.id
      curSessions = [s, ...sessions]
    }
    const next = curSessions.map((s) => {
      if (s.id !== curId) return s
      const raw = typeof m === 'function' ? m(s.messages) : m
      // 新出现的消息补创建时间戳（旧消息不回填，免得日期被写错）
      const known = new Set(s.messages.map((x) => x.id))
      const stamp = Date.now()
      const messages = raw.map((x) => (x.ts || known.has(x.id) ? x : { ...x, ts: stamp }))
      return { ...s, messages, updatedAt: new Date().toISOString() }
    })
    persist(next, curId)
    set({ sessions: next, activeId: curId })
  },

  appendToSession: (sessionId, message) => {
    const { sessions, activeId } = get()
    let changed = false
    const next = sessions.map((s) => {
      if (s.id !== sessionId) return s
      if (message.proactiveId && s.messages.some((item) => item.proactiveId === message.proactiveId)) return s
      changed = true
      return {
        ...s,
        messages: [...s.messages, { ...message, ts: message.ts ?? Date.now() }],
        updatedAt: new Date().toISOString(),
      }
    })
    if (!changed) return
    persist(next, activeId)
    set({ sessions: next })
  },

  setContextSummary: (summary) => {
    const { sessions, activeId } = get()
    if (!sessions.some((s) => s.id === activeId)) return
    const next = sessions.map((s) =>
      s.id === activeId
        ? { ...s, contextSummary: summary, updatedAt: new Date().toISOString() }
        : s,
    )
    persist(next, activeId)
    set({ sessions: next })
  },

  setSessionContextSummary: (sessionId, summary) => {
    const { sessions, activeId } = get()
    if (!sessions.some((s) => s.id === sessionId)) return
    const next = sessions.map((s) =>
      s.id === sessionId
        ? { ...s, contextSummary: summary, updatedAt: new Date().toISOString() }
        : s,
    )
    persist(next, activeId)
    set({ sessions: next })
  },

  openLatest: () => {
    const id = latestSessionId(get().sessions)
    persist(get().sessions, id)
    set({ activeId: id })
  },

  startBlank: () => {
    persist(get().sessions, '')
    set({ activeId: '' })
  },

  // 「＋ 新对话」：进入空白态即可，不预先生成空会话（发消息时才落库）
  createSession: () => {
    persist(get().sessions, '')
    set({ activeId: '' })
  },

  switchSession: (id) => {
    if (!get().sessions.some((s) => s.id === id)) return
    persist(get().sessions, id)
    set({ activeId: id })
  },

  removeSession: (id) => {
    const sessions = get().sessions.filter((s) => s.id !== id)
    // 删的是当前会话 → 回到最近的会话（没有了才空白）
    const activeId = get().activeId === id ? latestSessionId(sessions) : get().activeId
    persist(sessions, activeId)
    set({ sessions, activeId })
  },

  renameSession: (id, title) => {
    const t = title.trim()
    if (!t) return
    const sessions = get().sessions.map((s) => (s.id === id ? { ...s, title: t } : s))
    persist(sessions, get().activeId)
    set({ sessions })
  },

  setSessionChannel: (sessionId, channelId, model) => {
    const { sessions, activeId } = get()
    if (!sessions.some((s) => s.id === sessionId)) return
    // 只改该窗口的渠道/模型，不动 updatedAt（换模型不该把会话顶到列表最前面）
    const next = sessions.map((s) => (s.id === sessionId ? { ...s, channelId, model } : s))
    persist(next, activeId)
    set({ sessions: next })
  },

  replaceSessions: (sessions) => {
    persist(sessions, get().activeId)
    set({ sessions })
  },

  autoTitle: (text) => {
    const { sessions, activeId } = get()
    const cur = sessions.find((s) => s.id === activeId)
    if (!cur || cur.title !== DEFAULT_TITLE) return
    const title = text.trim().slice(0, 16) || DEFAULT_TITLE
    const next = sessions.map((s) => (s.id === activeId ? { ...s, title } : s))
    persist(next, activeId)
    set({ sessions: next })
  },
}))

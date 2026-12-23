/**
 * 0.8.18 信箱：惟惟和伯恩互相写信的私密房间（纯函数部分，便于测试）。
 *
 * - 她寄出一封信 → 记下 replyDueAt（寄出时间 + 随机 20 分钟到几小时，可在房间设置里调）。
 *   到期前信「在路上」；打开 App 时（或 App 开着、每分钟检查一次）发现到期，才真正生成回信。
 * - 0.8.19：不再定时主动来信。他在主聊天里自己决定要不要写（回复末尾隐藏标签 [写信] / [写信:大意]），
 *   前端在后台写好，再隔 5–60 分钟随机才送达；同一时间只有一封在路上，12 小时内来过就不再写。
 * - 信只存在这个房间，不进主聊天上下文；他写信时只读参考主聊天最近内容和记忆库。
 */

import type { ChatApiMessage } from '@/api/chat'

export type LetterFrom = 'her' | 'him'

export interface Letter {
  id: string
  from: LetterFrom
  /** 可选标题 */
  title?: string
  body: string
  /** 写下/送达的时间戳 ms（她的信＝寄出时间；他的信＝送达时间） */
  createdAt: number
  /** 她的信：回信预计送达时间 */
  replyDueAt?: number
  /** 她的信：已收到的回信 id */
  replyId?: string
  /** 她的信：最近一次生成回信失败的原因（下次检查会再试） */
  replyError?: string
  /** 他的信：回的是哪一封 */
  replyTo?: string
  /** 他的信：主动来信 */
  proactive?: boolean
  /** 他的信：她打开读过的时间 */
  readAt?: number
}

export interface LetterSettings {
  /** 回信最快多少分钟送达 */
  minDelayMin: number
  /** 回信最慢多少分钟送达 */
  maxDelayMin: number
  /** 允许他主动写信（主聊天里自己决定，默认开） */
  proactive: boolean
}

/** 他在主聊天里决定要写的一封信：先写好（body），到 dueAt 才送达 */
export interface ProactivePending {
  /** 标签里写的大意（可空） */
  hint?: string
  /** 他决定写信的时间 */
  requestedAt: number
  /** 写好之后定下的送达时间 */
  dueAt?: number
  title?: string
  body?: string
}

export interface LetterState {
  letters: Letter[]
  settings: LetterSettings
  /** 他决定要写、还没送达的那一封（同一时间最多一封） */
  proactivePending?: ProactivePending
  /** 最近一次他决定主动写信的时间（删信也不重置，防短时间重复） */
  lastProactiveAt?: number
  /** 主动来信最近一次失败原因 */
  proactiveError?: string
  /** 写信页草稿（离开页面也留着） */
  draft?: { title: string; body: string }
}

export const DEFAULT_LETTER_SETTINGS: LetterSettings = {
  minDelayMin: 20,
  maxDelayMin: 240,
  proactive: true,
}

/** 主动来信写好后，再隔多久送达（分钟） */
export const PROACTIVE_DELIVER_MIN = 5
export const PROACTIVE_DELIVER_MAX = 60
/** 这么久之内来过主动信，新标签就忽略 */
export const PROACTIVE_COOLDOWN_MS = 12 * 3600_000
export const PROACTIVE_HINT_MAX = 120

const MAX_DELAY_MIN = 72 * 60
export const LETTER_BODY_MAX = 6000
export const LETTER_TITLE_MAX = 40

const num = (v: unknown, fallback: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

export function normalizeLetterSettings(raw: unknown): LetterSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<LetterSettings>
  const min = Math.round(Math.min(Math.max(num(r.minDelayMin, DEFAULT_LETTER_SETTINGS.minDelayMin), 1), MAX_DELAY_MIN))
  const max = Math.round(Math.min(Math.max(num(r.maxDelayMin, DEFAULT_LETTER_SETTINGS.maxDelayMin), min), MAX_DELAY_MIN))
  return {
    minDelayMin: min,
    maxDelayMin: max,
    proactive: typeof r.proactive === 'boolean' ? r.proactive : DEFAULT_LETTER_SETTINGS.proactive,
  }
}

export function normalizeLetterState(raw: unknown): LetterState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<LetterState>
  const letters = Array.isArray(r.letters)
    ? r.letters.filter((l): l is Letter => !!l && typeof l.id === 'string' && typeof l.body === 'string' && (l.from === 'her' || l.from === 'him'))
    : []
  const settings = normalizeLetterSettings(r.settings)
  // 0.8.18 的 nextProactiveAt / proactiveDays（定时主动来信）直接丢掉
  const pending = normalizePending(r.proactivePending)
  const last = Number(r.lastProactiveAt)
  return {
    letters,
    settings,
    ...(settings.proactive && pending ? { proactivePending: pending } : {}),
    ...(Number.isFinite(last) && last > 0 ? { lastProactiveAt: last } : {}),
    ...(typeof r.proactiveError === 'string' && r.proactiveError ? { proactiveError: r.proactiveError } : {}),
    ...(r.draft && typeof r.draft === 'object'
      ? { draft: { title: String(r.draft.title ?? ''), body: String(r.draft.body ?? '') } }
      : {}),
  }
}

function normalizePending(raw: unknown): ProactivePending | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Partial<ProactivePending>
  const at = Number(r.requestedAt)
  if (!Number.isFinite(at) || at <= 0) return undefined
  const due = Number(r.dueAt)
  const body = typeof r.body === 'string' && r.body.trim() ? r.body : undefined
  return {
    requestedAt: at,
    ...(typeof r.hint === 'string' && r.hint.trim() ? { hint: r.hint.trim().slice(0, PROACTIVE_HINT_MAX) } : {}),
    ...(body ? { body } : {}),
    ...(body && typeof r.title === 'string' && r.title ? { title: r.title } : {}),
    ...(body && Number.isFinite(due) && due > 0 ? { dueAt: due } : {}),
  }
}

/** 回信送达的随机延迟（ms），在 [min, max] 分钟之间 */
export function replyDelayMs(settings: LetterSettings, rand: () => number = Math.random): number {
  const s = normalizeLetterSettings(settings)
  const minutes = s.minDelayMin + (s.maxDelayMin - s.minDelayMin) * rand()
  return Math.round(minutes * 60_000)
}

/** 主动来信写好后再隔 5–60 分钟随机送达（ms） */
export function proactiveDeliverDelayMs(rand: () => number = Math.random): number {
  const minutes = PROACTIVE_DELIVER_MIN + (PROACTIVE_DELIVER_MAX - PROACTIVE_DELIVER_MIN) * rand()
  return Math.round(minutes * 60_000)
}

/**
 * 他在聊天里写了 [写信] 标签：这次能不能接。关掉了不接；已经有一封在路上不接；
 * 12 小时内来过（或决定写过）主动信也不接。
 */
export function canStartProactive(state: Pick<LetterState, 'letters' | 'settings' | 'proactivePending' | 'lastProactiveAt'>, now = Date.now()): boolean {
  if (!state.settings.proactive) return false
  if (state.proactivePending) return false
  const lastLetter = state.letters.reduce((m, l) => (l.from === 'him' && l.proactive ? Math.max(m, l.createdAt) : m), 0)
  const last = Math.max(lastLetter, state.lastProactiveAt ?? 0)
  return !(last && now - last < PROACTIVE_COOLDOWN_MS)
}

/** 还在路上的回信（她寄出、回信没到） */
export function pendingReplies(letters: Letter[]): Letter[] {
  return letters.filter((l) => l.from === 'her' && !l.replyId && typeof l.replyDueAt === 'number')
}

export function isInTransit(letter: Letter, now = Date.now()): boolean {
  return letter.from === 'her' && !letter.replyId && typeof letter.replyDueAt === 'number' && now < letter.replyDueAt
}

export function unreadCount(letters: Letter[]): number {
  return letters.filter((l) => l.from === 'him' && !l.readAt).length
}

export type LetterDue =
  | { kind: 'reply'; letterId: string; dueAt: number }
  /** 他决定写的信还没写出来：现在去写 */
  | { kind: 'proactive-write' }
  /** 写好了、到时间了：送达 */
  | { kind: 'proactive'; dueAt: number }

/** 这一刻该做的事。回信按到期先后；他主动要写的那封：没写就去写，写好到点就送。 */
export function dueLetters(state: LetterState, now = Date.now()): LetterDue[] {
  const pending = pendingReplies(state.letters)
  const out: LetterDue[] = pending
    .filter((l) => (l.replyDueAt as number) <= now)
    .sort((a, b) => (a.replyDueAt as number) - (b.replyDueAt as number))
    .map((l) => ({ kind: 'reply' as const, letterId: l.id, dueAt: l.replyDueAt as number }))
  const p = state.proactivePending
  if (state.settings.proactive && p) {
    if (!p.body) out.push({ kind: 'proactive-write' })
    else if (typeof p.dueAt === 'number' && p.dueAt <= now) out.push({ kind: 'proactive', dueAt: p.dueAt })
  }
  return out
}

/** 列表顺序：新的在上 */
export function sortLetters(letters: Letter[]): Letter[] {
  return [...letters].sort((a, b) => b.createdAt - a.createdAt)
}

export function letterPreview(letter: Letter, n = 34): string {
  const t = letter.body.replace(/\s+/g, ' ').trim()
  const c = Array.from(t)
  return c.length > n ? `${c.slice(0, n).join('')}…` : t
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const p2 = (n: number) => String(n).padStart(2, '0')

/** 信上的日期：12月23日 周三 09:40（跨年带年份） */
export function letterDate(ts: number, now = Date.now()): string {
  const d = new Date(ts)
  const y = d.getFullYear() !== new Date(now).getFullYear() ? `${d.getFullYear()}年` : ''
  return `${y}${d.getMonth() + 1}月${d.getDate()}日 ${WEEK[d.getDay()]} ${p2(d.getHours())}:${p2(d.getMinutes())}`
}

/** 列表上的短日期：12月23日（跨年带年份） */
export function letterDay(ts: number, now = Date.now()): string {
  const d = new Date(ts)
  const y = d.getFullYear() !== new Date(now).getFullYear() ? `${d.getFullYear()}年` : ''
  return `${y}${d.getMonth() + 1}月${d.getDate()}日`
}

/* ===================== 写信提示词 ===================== */

export interface LetterPromptInput {
  /** 她的名字（惟惟） */
  herName: string
  /** 他的名字（伯恩） */
  hisName: string
  /** 原卡（人设 systemPrompt） */
  persona: string
  /** 系统指令 + 启用预设 */
  personaExtras?: string
  /** 他自己写的卡（只读，不允许改卡） */
  selfCard?: string
  /** 记忆召回块（只读） */
  memory?: string
  /** 主聊天最近内容（只读参考） */
  recentChat?: { role: 'me' | 'companion'; text: string; ts?: number }[]
  /** 这次的信：回哪一封；不给就是主动来信 */
  replyTo?: Letter
  /** 主动来信：他在聊天里想写的大意 */
  hint?: string
  /** 之前的往来信件（按时间，旧的在前） */
  history: Letter[]
  now: number
}

const clip = (text: string, n: number) => {
  const c = Array.from(text.trim())
  return c.length > n ? `${c.slice(0, n).join('')}…` : c.join('')
}

export const LETTER_STYLE_RULE =
  '用写信的口吻：开头先称呼她，然后像认真坐下来写的一封信那样，分几段慢慢写，真诚、具体、有温度；' +
  '篇幅长一些（大约 400–900 字），不要聊天式的短句，不要动作描写、括号旁白或舞台说明，不要堆 emoji，不要任何 [标记] 或标签；' +
  '结尾另起一行落款你的名字。只写信本身，不要解释、不要前言后语。' +
  '如果想给这封信起个标题，可以在第一行写「标题：……」（不超过 16 个字），不写也可以。'

function formatLetterForPrompt(l: Letter, herName: string, now: number): string {
  const who = l.from === 'her' ? `${herName}写给你的信` : `你写给${herName}的信`
  const title = l.title ? `《${l.title}》` : ''
  return `〔${letterDate(l.createdAt, now)}·${who}${title}〕\n${clip(l.body, l.from === 'her' ? 3000 : 1500)}`
}

export function buildLetterSystem(input: LetterPromptInput): string {
  const { herName, hisName, now } = input
  const parts: string[] = []
  if (input.persona.trim()) parts.push(input.persona.trim())
  if (input.selfCard?.trim()) parts.push(input.selfCard.trim())
  if (input.personaExtras?.trim()) parts.push(input.personaExtras.trim())
  if (input.memory?.trim()) parts.push(`【你记得的你们的事（只读参考）】${input.memory.trim()}`)
  const recent = (input.recentChat ?? []).filter((m) => m.text?.trim()).slice(-14)
  if (recent.length) {
    let used = 0
    const rows: string[] = []
    for (const m of [...recent].reverse()) {
      const row = `${m.role === 'me' ? herName : hisName}：${clip(m.text.replace(/\s+/g, ' '), 140)}`
      if (used + row.length > 1600) break
      used += row.length
      rows.unshift(row)
    }
    parts.push(
      `【你们最近在主聊天里聊的（只读参考，帮你知道她最近怎么样；信里不要逐句复述，也不要说「刚才聊天里」）】\n${rows.join('\n')}`,
    )
  }
  const scene = input.replyTo
    ? `${herName}给你寄了一封信（最后一条就是），你隔了一阵才收到、坐下来给她回信。认真回应她信里写到的每一件事和情绪。`
    : `这次她没有来信，是你自己决定给她写一封信：写那些当面不好说、想认真写下来的话，或者最近想到她的事、你们聊过却没说透的话，别像例行问候。` +
      (input.hint?.trim() ? `你想写的大意：${clip(input.hint, PROACTIVE_HINT_MAX)}（按这个意思写，不用照抄这句）。` : '')
  parts.push(
    `【信箱 · 写信（只在这个房间）】这里不是聊天，是你和${herName}之间互相寄的信，只存在信箱里。现在是 ${letterDate(now, now)}。${scene}\n${LETTER_STYLE_RULE}`,
  )
  return parts.join('\n\n')
}

/** 往来信件 → 多轮消息：她的信＝user，他的信＝assistant；最后一条一定是 user。 */
export function buildLetterMessages(input: LetterPromptInput): ChatApiMessage[] {
  const { herName, now } = input
  const history = [...input.history]
    .filter((l) => !input.replyTo || l.id !== input.replyTo.id)
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-6)
  const raw: ChatApiMessage[] = history.map((l) => ({
    role: l.from === 'her' ? 'user' : 'assistant',
    content: formatLetterForPrompt(l, herName, now),
  }))
  raw.push({
    role: 'user',
    content: input.replyTo
      ? formatLetterForPrompt(input.replyTo, herName, now)
      : `（这次没有${herName}的来信。请你主动给她写一封信。）`,
  })
  const merged: ChatApiMessage[] = []
  for (const m of raw) {
    const last = merged[merged.length - 1]
    if (last && last.role === m.role) last.content = `${last.content as string}\n\n${m.content as string}`
    else merged.push({ ...m })
  }
  while (merged.length && merged[0].role !== 'user') merged.shift()
  return merged
}

const TAG_NAMES = '代码台运行|代码台|工作台运行|回顾卡|愿望|写信|记忆|私记|私人日记|角色日记|自我卡|点歌|搜索|相册|人物|任务|心声'

/** 模型回信 → 标题 + 正文：去掉标签、思考残留、本轮背景、名字前缀。 */
export function parseLetterReply(raw: string, hisName = ''): { title?: string; body: string } {
  let t = (raw || '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/【本轮背景[\s\S]*?【\/本轮背景】/g, '')
    .replace(new RegExp(`\\[\\s*(?:${TAG_NAMES})\\s*[:：][\\s\\S]*?\\]`, 'g'), '')
    .replace(new RegExp(`【\\s*(?:${TAG_NAMES})\\s*[:：][\\s\\S]*?】`, 'g'), '')
    .replace(/[\[【［]\s*写信\s*[\]】］]/g, '')
    .replace(/\r/g, '')
    .trim()
  if (hisName) t = t.replace(new RegExp(`^${hisName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[：:]\\s*`), '')
  let title: string | undefined
  const m = t.match(/^\s*(?:标题|题目)\s*[:：]\s*(.+)\n/)
  if (m) {
    title = clip(m[1].replace(/^[《「『"“]+|[》」』"”]+$/g, '').trim(), LETTER_TITLE_MAX) || undefined
    t = t.slice(m[0].length)
  }
  const body = t.replace(/\n{3,}/g, '\n\n').trim().slice(0, 12000)
  return { ...(title ? { title } : {}), body }
}

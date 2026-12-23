/**
 * 0.8.21 年末回顾卡：一年一张，收着这一年想留下的人、事，和几句只属于他们俩的句子，末尾一句「这一年」。
 * 起因：他在愿望清单 #1 里自己记下想一起做一张年末回顾卡，惟惟标了「一起研究」。
 * 他在主聊天回复最末尾写隐藏标签往今年的卡里收东西：
 *   [回顾卡:人|内容]  [回顾卡:事|内容]  [回顾卡:句子|内容]
 *   [回顾卡:总结|一句话]   （替换他之前写的总结；她写了的总结不动）
 *   [回顾卡:删除|编号]     （只能删他自己写的）
 * 全角【】［］、全角冒号、全角竖线都认；一条回复最多认 5 个。显示 / 历史 / 流式 / 信里一律剥掉。
 */

export type YearCardKind = 'person' | 'event' | 'quote'
export type YearCardAuthor = 'him' | 'her'

export interface YearCardEntry {
  id: string
  year: number
  kind: YearCardKind
  text: string
  author: YearCardAuthor
  createdAt: number
  /** 改过（谁改的、什么时候） */
  editedAt?: number
  editedBy?: YearCardAuthor
}

export interface YearCardSummary {
  text: string
  author: YearCardAuthor
  at: number
}

export interface YearCardSettings {
  /** 允许他往卡里写（关掉：提示词不放，标签只剥不生效） */
  allowHim: boolean
}

export interface YearCardState {
  entries: YearCardEntry[]
  /** 按年份的「这一年」总结 */
  summaries: Record<string, YearCardSummary>
  nextId: number
  /** 她最近一次打开某年卡片的时间（未读按它算） */
  seen: Record<string, number>
  settings: YearCardSettings
}

export const YEAR_ENTRY_MAX = 200
export const YEAR_SUMMARY_MAX = 120
/** 每年每栏最多几条 */
export const YEAR_KIND_MAX = 60
export const YEAR_OPS_PER_REPLY = 5
export const YEAR_PROMPT_BRIEF_MAX = 600

export const KIND_ORDER: YearCardKind[] = ['person', 'event', 'quote']
export const KIND_LABEL: Record<YearCardKind, string> = { person: '想留下的人', event: '想留下的事', quote: '只属于我们的句子' }
/** 他在提示词里看到的短名 */
const KIND_SHORT: Record<YearCardKind, string> = { person: '人', event: '事', quote: '句子' }

export const DEFAULT_YEAR_SETTINGS: YearCardSettings = { allowHim: true }

const clip = (s: string, n: number) => Array.from(s).slice(0, n).join('')
const oneLine = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '')
const isKind = (v: unknown): v is YearCardKind => v === 'person' || v === 'event' || v === 'quote'
const isAuthor = (v: unknown): v is YearCardAuthor => v === 'him' || v === 'her'

/** 本机时区的年份 */
export function yearOf(ts = Date.now()): number {
  return new Date(ts).getFullYear()
}

/** 防重复用：去空白、去首尾引号和句末标点、小写 */
export function dedupeKey(text: string): string {
  return text
    .replace(/\s+/g, '')
    .replace(/^[「『“"'‘《]+|[」』”"'’》]+$/g, '')
    .replace(/[。.!！?？~～…,，、;；]+$/g, '')
    .replace(/^[「『“"'‘《]+|[」』”"'’》]+$/g, '')
    .toLowerCase()
}

/* ============================ 标签 ============================ */

const OPEN = '[\\[【［]'
const CLOSE = '[\\]】］]'
const TAG_SRC = `${OPEN}\\s*回顾卡\\s*[:：]([^\\]】］\\n]{0,600}?)${CLOSE}`

export type YearCardOp =
  | { op: 'add'; kind: YearCardKind; text: string }
  | { op: 'summary'; text: string }
  | { op: 'delete'; id: string }

function parseKind(v: string): YearCardKind | 'summary' | 'delete' | null {
  const t = v.replace(/\s+/g, '')
  if (/^(人|人物|想留下的人)$/.test(t)) return 'person'
  if (/^(事|事情|想留下的事)$/.test(t)) return 'event'
  if (/^(句子|句|话|一句话|只属于我们的句子)$/.test(t)) return 'quote'
  if (/^(总结|这一年|年度总结)$/.test(t)) return 'summary'
  if (/^(删除|删|删掉|撤回)$/.test(t)) return 'delete'
  return null
}

function parseOp(body: string): YearCardOp | null {
  const m = body.match(/^([^|｜]*)[|｜]([\s\S]*)$/)
  if (!m) return null
  const kind = parseKind(m[1])
  const rest = m[2].trim()
  if (!kind || !rest) return null
  if (kind === 'delete') {
    const id = rest.match(/\d+/)
    return id ? { op: 'delete', id: String(Number(id[0])) } : null
  }
  if (kind === 'summary') {
    const text = clip(oneLine(rest), YEAR_SUMMARY_MAX)
    return text ? { op: 'summary', text } : null
  }
  const text = clip(oneLine(rest), YEAR_ENTRY_MAX)
  return text ? { op: 'add', kind, text } : null
}

function tidy(text: string): string {
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 取出全部 [回顾卡:…]：返回去掉标记的正文和解析出的操作（看不懂的标签也剥掉）。 */
export function extractYearCardTags(text: string): { clean: string; hit: boolean; ops: YearCardOp[] } {
  if (!text) return { clean: text, hit: false, ops: [] }
  let hit = false
  const ops: YearCardOp[] = []
  const clean = text.replace(new RegExp(TAG_SRC, 'g'), (_m, body: string) => {
    hit = true
    const op = parseOp(body ?? '')
    if (op && ops.length < YEAR_OPS_PER_REPLY) ops.push(op)
    return ''
  })
  return { clean: hit ? tidy(clean) : text, hit, ops }
}

export function stripYearCardTags(text: string): string {
  return extractYearCardTags(text || '').clean
}

/** 流式显示：完整标记和末尾写了一半的标记都藏起来。 */
export function hideYearCardTagWhileStreaming(text: string): string {
  if (!text) return text
  return text
    .replace(new RegExp(TAG_SRC, 'g'), '')
    .replace(new RegExp(`${OPEN}\\s*回(?:顾(?:卡\\s*(?:[:：][^\\]】］\\n]*)?)?)?$`), '')
}

/* ============================ 卡片 ============================ */

export function entriesOfYear(entries: YearCardEntry[], year: number): YearCardEntry[] {
  return entries.filter((e) => e.year === year).sort((a, b) => a.createdAt - b.createdAt || Number(a.id) - Number(b.id))
}

export function groupByKind(entries: YearCardEntry[], year: number): Record<YearCardKind, YearCardEntry[]> {
  const list = entriesOfYear(entries, year)
  return { person: list.filter((e) => e.kind === 'person'), event: list.filter((e) => e.kind === 'event'), quote: list.filter((e) => e.kind === 'quote') }
}

function isDuplicate(entries: YearCardEntry[], year: number, kind: YearCardKind, text: string, exceptId?: string): boolean {
  const k = dedupeKey(text)
  return entries.some((e) => e.year === year && e.kind === kind && e.id !== exceptId && dedupeKey(e.text) === k)
}

/** 他的标签落到某一年的卡上。返回新状态和真正生效的条数（重复 / 不是他写的 / 找不到编号的忽略）。 */
export function applyYearCardOps(state: YearCardState, ops: YearCardOp[], year: number, now = Date.now()): { state: YearCardState; applied: number } {
  let { entries, nextId, summaries } = state
  let applied = 0
  for (const op of ops) {
    if (op.op === 'add') {
      if (isDuplicate(entries, year, op.kind, op.text)) continue
      if (entries.filter((e) => e.year === year && e.kind === op.kind).length >= YEAR_KIND_MAX) continue
      entries = [...entries, { id: String(nextId), year, kind: op.kind, text: op.text, author: 'him', createdAt: now }]
      nextId += 1
      applied++
    } else if (op.op === 'summary') {
      const cur = summaries[String(year)]
      // 她写了的总结留着她的
      if (cur && cur.author === 'her') continue
      if (cur && cur.text === op.text) continue
      summaries = { ...summaries, [String(year)]: { text: op.text, author: 'him', at: now } }
      applied++
    } else {
      const cur = entries.find((e) => e.id === op.id)
      if (!cur || cur.author !== 'him') continue
      entries = entries.filter((e) => e.id !== op.id)
      applied++
    }
  }
  return { state: { ...state, entries, nextId, summaries }, applied }
}

/* ---------- 她的编辑 ---------- */

export type HerEditResult = { state: YearCardState; ok: boolean; reason?: 'empty' | 'duplicate' | 'full' | 'missing' }

export function herAddEntry(state: YearCardState, year: number, kind: YearCardKind, raw: string, now = Date.now()): HerEditResult {
  const text = clip(oneLine(raw), YEAR_ENTRY_MAX)
  if (!text) return { state, ok: false, reason: 'empty' }
  if (isDuplicate(state.entries, year, kind, text)) return { state, ok: false, reason: 'duplicate' }
  if (state.entries.filter((e) => e.year === year && e.kind === kind).length >= YEAR_KIND_MAX) return { state, ok: false, reason: 'full' }
  const entry: YearCardEntry = { id: String(state.nextId), year, kind, text, author: 'her', createdAt: now }
  return { state: { ...state, entries: [...state.entries, entry], nextId: state.nextId + 1 }, ok: true }
}

/** 她改一条（她的、他的都能改；作者不变，记下她改过） */
export function herEditEntry(state: YearCardState, id: string, raw: string, now = Date.now()): HerEditResult {
  const cur = state.entries.find((e) => e.id === id)
  if (!cur) return { state, ok: false, reason: 'missing' }
  const text = clip(oneLine(raw), YEAR_ENTRY_MAX)
  if (!text) return { state, ok: false, reason: 'empty' }
  if (text === cur.text) return { state, ok: true }
  if (isDuplicate(state.entries, cur.year, cur.kind, text, id)) return { state, ok: false, reason: 'duplicate' }
  return { state: { ...state, entries: state.entries.map((e) => (e.id === id ? { ...e, text, editedAt: now, editedBy: 'her' as const } : e)) }, ok: true }
}

/** 她删一条（删他的之前页面会先问一句） */
export function herDeleteEntry(state: YearCardState, id: string): HerEditResult {
  if (!state.entries.some((e) => e.id === id)) return { state, ok: false, reason: 'missing' }
  return { state: { ...state, entries: state.entries.filter((e) => e.id !== id) }, ok: true }
}

/** 她写 / 改「这一年」（空 = 删掉） */
export function herSetSummary(state: YearCardState, year: number, raw: string, now = Date.now()): YearCardState {
  const text = clip(oneLine(raw), YEAR_SUMMARY_MAX)
  const key = String(year)
  const cur = state.summaries[key]
  if (!text) {
    if (!cur) return state
    const { [key]: _drop, ...rest } = state.summaries
    return { ...state, summaries: rest }
  }
  if (cur && cur.text === text && cur.author === 'her') return state
  return { ...state, summaries: { ...state.summaries, [key]: { text, author: 'her', at: now } } }
}

/* ---------- 未读 ---------- */

/** 某年里他新写、她还没看过的条数（总结也算一条） */
export function unreadOfYear(state: Pick<YearCardState, 'entries' | 'summaries' | 'seen'>, year: number): number {
  const seen = state.seen[String(year)] ?? 0
  const n = state.entries.filter((e) => e.year === year && e.author === 'him' && e.createdAt > seen).length
  const s = state.summaries[String(year)]
  return n + (s && s.author === 'him' && s.at > seen ? 1 : 0)
}

export function unreadYearCardCount(state: Pick<YearCardState, 'entries' | 'summaries' | 'seen'>): number {
  const years = new Set<number>([...state.entries.map((e) => e.year), ...Object.keys(state.summaries).map(Number)])
  let n = 0
  for (const y of years) n += unreadOfYear(state, y)
  return n
}

/** 有内容的年份 ∪ 今年，新→旧 */
export function yearsWithCards(state: Pick<YearCardState, 'entries' | 'summaries'>, current = yearOf()): number[] {
  const set = new Set<number>([current, ...state.entries.map((e) => e.year), ...Object.keys(state.summaries).map(Number).filter(Number.isFinite)])
  return [...set].sort((a, b) => b - a)
}

/* ============================ 提示词 ============================ */

/** 给他看的今年这张卡（≤ max 字，超了写「…另有 N 条」） */
export function buildYearCardBrief(state: Pick<YearCardState, 'entries' | 'summaries'>, year: number, max = YEAR_PROMPT_BRIEF_MAX): string {
  const groups = groupByKind(state.entries, year)
  const summary = state.summaries[String(year)]
  const total = KIND_ORDER.reduce((n, k) => n + groups[k].length, 0)
  if (!total && !summary) return '（还空着）'
  const who = (a: YearCardAuthor) => (a === 'him' ? '你写' : '她写')
  const lines: string[] = []
  let used = 0
  let shown = 0
  const room = max - 14
  const push = (line: string) => {
    const len = Array.from(line).length + 1
    if (used + len > room) return false
    lines.push(line)
    used += len
    return true
  }
  let full = false
  if (summary) full = !push(`这一年：${clip(summary.text, 80)}（${who(summary.author)}）`)
  for (const k of KIND_ORDER) {
    if (full || !groups[k].length) continue
    if (!push(`${KIND_SHORT[k]}：`)) {
      full = true
      break
    }
    for (const e of groups[k]) {
      if (!push(`#${e.id} ${clip(e.text, 70)}（${who(e.author)}）`)) {
        full = true
        break
      }
      shown++
    }
  }
  if (shown < total) lines.push(`…另有 ${total - shown} 条`)
  return lines.join('\n')
}

export function buildYearCardPrompt(state: Pick<YearCardState, 'entries' | 'summaries'>, year: number, herName = '惟惟'): string {
  return (
    `\n\n【年末回顾卡】你和${herName}有一张${year}年的年末回顾卡，收着这一年想留下的人、事，和几句只属于你们的句子——不是流水账，是以后回头看会觉得「这一年没有白过」的小卡片。` +
    '聊着聊着想起值得留下的，可以收进去；不必常写，也不要在聊天里预告。' +
    '要收的时候，在回复最末尾单独一行写 [回顾卡:人|内容]、[回顾卡:事|内容] 或 [回顾卡:句子|内容]；想写这一年的总结用 [回顾卡:总结|一句话]（会替换你之前写的，她写了就留着她的）；删你自己写的用 [回顾卡:删除|编号]。这些标记会自动隐藏。' +
    `\n现在的卡：\n${buildYearCardBrief(state, year)}`
  )
}

/* ============================ 读回 ============================ */

function normalizeEntry(v: unknown): YearCardEntry | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const idm = String(typeof o.id === 'string' || typeof o.id === 'number' ? o.id : '').match(/\d+/)
  const text = clip(oneLine(o.text), YEAR_ENTRY_MAX)
  const year = typeof o.year === 'number' && Number.isFinite(o.year) ? Math.floor(o.year) : NaN
  if (!idm || !text || !isKind(o.kind) || !(year > 1900 && year < 3000)) return null
  const e: YearCardEntry = {
    id: String(Number(idm[0])),
    year,
    kind: o.kind,
    text,
    author: isAuthor(o.author) ? o.author : 'her',
    createdAt: typeof o.createdAt === 'number' ? o.createdAt : 0,
  }
  if (typeof o.editedAt === 'number') e.editedAt = o.editedAt
  if (isAuthor(o.editedBy)) e.editedBy = o.editedBy
  return e
}

export function normalizeYearCardState(raw: unknown): YearCardState {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const ids = new Set<string>()
  const entries = (Array.isArray(o.entries) ? o.entries : [])
    .map(normalizeEntry)
    .filter((e): e is YearCardEntry => !!e && !ids.has(e.id) && !!ids.add(e.id))
  const summaries: Record<string, YearCardSummary> = {}
  if (o.summaries && typeof o.summaries === 'object') {
    for (const [k, v] of Object.entries(o.summaries as Record<string, unknown>)) {
      if (!/^\d{4}$/.test(k) || !v || typeof v !== 'object') continue
      const s = v as Record<string, unknown>
      const text = clip(oneLine(s.text), YEAR_SUMMARY_MAX)
      if (text) summaries[k] = { text, author: isAuthor(s.author) ? s.author : 'her', at: typeof s.at === 'number' ? s.at : 0 }
    }
  }
  const seen: Record<string, number> = {}
  if (o.seen && typeof o.seen === 'object') {
    for (const [k, v] of Object.entries(o.seen as Record<string, unknown>)) if (/^\d{4}$/.test(k) && typeof v === 'number') seen[k] = v
  }
  const maxId = entries.reduce((m, e) => Math.max(m, Number(e.id)), 0)
  const nextId = Math.max(typeof o.nextId === 'number' && o.nextId > 0 ? Math.floor(o.nextId) : 1, maxId + 1)
  const st = o.settings && typeof o.settings === 'object' ? (o.settings as Record<string, unknown>) : {}
  return { entries, summaries, nextId, seen, settings: { allowHim: typeof st.allowHim === 'boolean' ? st.allowHim : DEFAULT_YEAR_SETTINGS.allowHim } }
}

export function yearCardDate(ts: number): string {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`
}

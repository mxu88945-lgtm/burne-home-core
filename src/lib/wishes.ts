/**
 * 0.8.20 他的愿望清单：伯恩自己记下希望小屋实现的功能、想和她一起尝试的事。
 * 他在主聊天回复最末尾写隐藏标签维护清单：
 *   [愿望:新增|标题|说明|高/中/低]
 *   [愿望:修改|编号|标题|说明|优先级]   （空字段不改）
 *   [愿望:撤回|编号]
 * 全角【】［］、全角冒号、全角竖线都认。显示 / 历史 / 记忆 / 流式一律剥掉。
 * 她在「他的愿望清单」页标记 一起研究 / 已实现 / 驳回，写一句批注。
 */

export type WishPriority = 'high' | 'mid' | 'low'
/** new 新的 · exploring 一起研究 · done 已实现 · rejected 驳回 · withdrawn 他撤回了 */
export type WishStatus = 'new' | 'exploring' | 'done' | 'rejected' | 'withdrawn'
export type HerWishStatus = 'new' | 'exploring' | 'done' | 'rejected'

export interface WishVersion {
  at: number
  kind: 'create' | 'edit' | 'withdraw' | 'restore'
  title: string
  detail: string
  priority: WishPriority
}

export interface Wish {
  id: string
  title: string
  detail: string
  priority: WishPriority
  status: WishStatus
  createdAt: number
  /** 他最近一次新增 / 修改的时间（未读按它算） */
  hisAt: number
  /** 她最近一次打开这条的时间 */
  seenAt?: number
  note?: string
  noteAt?: number
  /** 她标状态的时间 */
  statusAt?: number
  /** 撤回前的状态（他恢复时回到它） */
  withdrawnFrom?: HerWishStatus
  history: WishVersion[]
}

export interface WishSettings {
  /** 允许他记愿望（关掉：提示词不放，标签只剥不生效） */
  enabled: boolean
}

export interface WishState {
  wishes: Wish[]
  nextId: number
  settings: WishSettings
}

export const WISH_TITLE_MAX = 40
export const WISH_DETAIL_MAX = 600
export const WISH_NOTE_MAX = 200
export const WISH_HISTORY_MAX = 20
export const WISH_MAX = 200
/** 一条回复里最多认几个愿望标签 */
export const WISH_OPS_PER_REPLY = 5
export const WISH_PROMPT_LIST_MAX = 800

export const PRIORITY_LABEL: Record<WishPriority, string> = { high: '高', mid: '中', low: '低' }
export const STATUS_LABEL: Record<WishStatus, string> = {
  new: '新的',
  exploring: '一起研究',
  done: '已实现',
  rejected: '驳回',
  withdrawn: '他撤回了',
}
const PRIORITY_RANK: Record<WishPriority, number> = { high: 0, mid: 1, low: 2 }

export const DEFAULT_WISH_SETTINGS: WishSettings = { enabled: true }

const clip = (s: string, n: number) => Array.from(s).slice(0, n).join('')
const oneLine = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '')
const isPriority = (v: unknown): v is WishPriority => v === 'high' || v === 'mid' || v === 'low'
const isStatus = (v: unknown): v is WishStatus => typeof v === 'string' && v in STATUS_LABEL

export function parsePriority(v: string | undefined): WishPriority | undefined {
  const t = (v ?? '').trim().toLowerCase()
  if (!t) return undefined
  if (/^(高|high|h|紧急|重要|p0|p1)$/.test(t)) return 'high'
  if (/^(中|mid|medium|m|普通|一般|p2)$/.test(t)) return 'mid'
  if (/^(低|low|l|不急|p3)$/.test(t)) return 'low'
  return undefined
}

/* ============================ 标签 ============================ */

const OPEN = '[\\[【［]'
const CLOSE = '[\\]】］]'
const TAG_SRC = `${OPEN}\\s*愿望\\s*[:：]([^\\]】］\\n]{0,1400}?)${CLOSE}`

export type WishOp =
  | { op: 'add'; title: string; detail: string; priority: WishPriority }
  | { op: 'edit'; id: string; title?: string; detail?: string; priority?: WishPriority }
  | { op: 'withdraw'; id: string }

function parseId(s: string | undefined): string {
  const m = (s ?? '').match(/\d+/)
  return m ? String(Number(m[0])) : ''
}

function parseOp(body: string): WishOp | null {
  const parts = body.split(/[|｜]/).map((p) => p.trim())
  const verb = (parts[0] ?? '').replace(/\s+/g, '')
  if (/^(新增|添加|加|记|记下|新)$/.test(verb)) {
    const title = clip(oneLine(parts[1]), WISH_TITLE_MAX)
    if (!title) return null
    const detail = clip((parts[2] ?? '').trim(), WISH_DETAIL_MAX)
    return { op: 'add', title, detail, priority: parsePriority(parts[3]) ?? 'mid' }
  }
  if (/^(修改|改|更新|编辑)$/.test(verb)) {
    const id = parseId(parts[1])
    if (!id) return null
    const title = clip(oneLine(parts[2]), WISH_TITLE_MAX)
    const detail = clip((parts[3] ?? '').trim(), WISH_DETAIL_MAX)
    const priority = parsePriority(parts[4])
    if (!title && !detail && !priority) return null
    return { op: 'edit', id, ...(title ? { title } : {}), ...(detail ? { detail } : {}), ...(priority ? { priority } : {}) }
  }
  if (/^(优先级|调优先级)$/.test(verb)) {
    const id = parseId(parts[1])
    const priority = parsePriority(parts[2])
    return id && priority ? { op: 'edit', id, priority } : null
  }
  if (/^(撤回|删除|删掉|撤销|收回)$/.test(verb)) {
    const id = parseId(parts[1])
    return id ? { op: 'withdraw', id } : null
  }
  return null
}

function tidy(text: string): string {
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 取出全部 [愿望:…]：返回去掉标记的正文和解析出的操作（看不懂的标签也剥掉）。 */
export function extractWishTags(text: string): { clean: string; hit: boolean; ops: WishOp[] } {
  if (!text) return { clean: text, hit: false, ops: [] }
  let hit = false
  const ops: WishOp[] = []
  const clean = text.replace(new RegExp(TAG_SRC, 'g'), (_m, body: string) => {
    hit = true
    const op = parseOp(body ?? '')
    if (op && ops.length < WISH_OPS_PER_REPLY) ops.push(op)
    return ''
  })
  return { clean: hit ? tidy(clean) : text, hit, ops }
}

export function stripWishTags(text: string): string {
  return extractWishTags(text || '').clean
}

/** 流式显示：完整标记和末尾写了一半的标记都藏起来。 */
export function hideWishTagWhileStreaming(text: string): string {
  if (!text) return text
  return text.replace(new RegExp(TAG_SRC, 'g'), '').replace(new RegExp(`${OPEN}\\s*愿(?:望\\s*(?:[:：][^\\]】］\\n]*)?)?$`), '')
}

/* ============================ 清单 ============================ */

function version(w: Pick<Wish, 'title' | 'detail' | 'priority'>, kind: WishVersion['kind'], at: number): WishVersion {
  return { at, kind, title: w.title, detail: w.detail, priority: w.priority }
}

const pushHistory = (h: WishVersion[], v: WishVersion) => [...h, v].slice(-WISH_HISTORY_MAX)

/** 他的标签落到清单上。返回新状态和真正生效的条数（重复新增 / 找不到编号的忽略）。 */
export function applyWishOps(state: WishState, ops: WishOp[], now = Date.now()): { state: WishState; applied: number } {
  let { wishes, nextId } = state
  let applied = 0
  for (const op of ops) {
    if (op.op === 'add') {
      // 重试 / 重新生成同一条回复时不重复记：同名且没撤回的已经在了
      if (wishes.some((w) => w.status !== 'withdrawn' && w.title === op.title)) continue
      if (wishes.length >= WISH_MAX) continue
      const w: Wish = {
        id: String(nextId),
        title: op.title,
        detail: op.detail,
        priority: op.priority,
        status: 'new',
        createdAt: now,
        hisAt: now,
        history: [],
      }
      w.history = [version(w, 'create', now)]
      wishes = [...wishes, w]
      nextId += 1
      applied++
    } else if (op.op === 'edit') {
      const cur = wishes.find((w) => w.id === op.id)
      if (!cur) continue
      const next = {
        title: op.title ?? cur.title,
        detail: op.detail ?? cur.detail,
        priority: op.priority ?? cur.priority,
      }
      const changed = next.title !== cur.title || next.detail !== cur.detail || next.priority !== cur.priority
      const restoring = cur.status === 'withdrawn'
      if (!changed && !restoring) continue
      const status: WishStatus = restoring ? (cur.withdrawnFrom ?? 'new') : cur.status
      wishes = wishes.map((w) =>
        w.id === cur.id
          ? {
              ...w,
              ...next,
              status,
              withdrawnFrom: undefined,
              hisAt: now,
              history: pushHistory(w.history, version(next, restoring ? 'restore' : 'edit', now)),
            }
          : w,
      )
      applied++
    } else {
      const cur = wishes.find((w) => w.id === op.id)
      if (!cur || cur.status === 'withdrawn') continue
      wishes = wishes.map((w) =>
        w.id === cur.id
          ? { ...w, status: 'withdrawn' as const, withdrawnFrom: cur.status as HerWishStatus, history: pushHistory(w.history, version(w, 'withdraw', now)) }
          : w,
      )
      applied++
    }
  }
  return { state: { ...state, wishes, nextId }, applied }
}

/** 她标的状态：再点一次同一个状态 = 回到「新的」 */
export function setHerStatus(w: Wish, status: HerWishStatus, now = Date.now()): Wish {
  if (w.status === 'withdrawn') return w
  const s: WishStatus = w.status === status ? 'new' : status
  return { ...w, status: s, statusAt: now, seenAt: Math.max(w.seenAt ?? 0, now) }
}

export function isUnreadWish(w: Wish): boolean {
  return w.status !== 'withdrawn' && w.hisAt > (w.seenAt ?? 0)
}

export function unreadWishCount(wishes: Wish[]): number {
  return wishes.filter(isUnreadWish).length
}

/** 主列表的排序：先没定论的（新的 / 一起研究），再已实现；同组按优先级高→低，再按他最近一次动它的时间新→旧 */
export function sortWishes(wishes: Wish[]): Wish[] {
  const group = (w: Wish) => (w.status === 'done' ? 1 : w.status === 'rejected' || w.status === 'withdrawn' ? 2 : 0)
  return [...wishes].sort(
    (a, b) => group(a) - group(b) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.hisAt - a.hisAt || Number(b.id) - Number(a.id),
  )
}

/** 列表页：主列表（新的 / 一起研究 / 已实现）和折叠区（已撤回 / 已驳回） */
export function splitWishes(wishes: Wish[]): { open: Wish[]; closed: Wish[] } {
  const sorted = sortWishes(wishes)
  return {
    open: sorted.filter((w) => w.status !== 'withdrawn' && w.status !== 'rejected'),
    closed: sorted.filter((w) => w.status === 'withdrawn' || w.status === 'rejected'),
  }
}

/* ============================ 提示词 ============================ */

/** 给他看的现有清单（不含撤回的），≤ max 字，超了写「另有 N 条」 */
export function buildWishListBrief(wishes: Wish[], max = WISH_PROMPT_LIST_MAX): string {
  const list = sortWishes(wishes.filter((w) => w.status !== 'withdrawn'))
  if (!list.length) return '（还没有）'
  const lines: string[] = []
  let used = 0
  for (let i = 0; i < list.length; i++) {
    const w = list[i]
    const st = w.status === 'new' ? '她还没回应' : STATUS_LABEL[w.status]
    const note = w.note ? `｜她：${clip(oneLine(w.note), 60)}` : ''
    const line = `#${w.id} ${w.title}｜${PRIORITY_LABEL[w.priority]}｜${st}${note}`
    const len = Array.from(line).length + 1
    if (used + len > max - 12) {
      lines.push(`…另有 ${list.length - i} 条`)
      break
    }
    lines.push(line)
    used += len
  }
  return lines.join('\n')
}

export function buildWishTagPrompt(wishes: Wish[], herName = '惟惟'): string {
  return (
    `\n\n【愿望清单】你有一块自己的愿望清单。想到希望这个小屋实现的功能、或想和${herName}一起尝试的事，可以记下来；也可以修改、撤回、调整优先级。` +
    `她有空会看，有兴趣就一起研究，没兴趣也会直接驳回。不必常写，也不要在聊天里刻意预告。` +
    '要记的时候，在回复最末尾单独一行写 [愿望:新增|标题|说明|高/中/低]；改用 [愿望:修改|编号|标题|说明|优先级]（不改的留空）；撤回用 [愿望:撤回|编号]。这些标记会自动隐藏。' +
    `\n现在的清单：\n${buildWishListBrief(wishes)}`
  )
}

/* ============================ 读回 ============================ */

function normalizeVersion(v: unknown): WishVersion | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const kind = o.kind === 'create' || o.kind === 'edit' || o.kind === 'withdraw' || o.kind === 'restore' ? o.kind : 'edit'
  return {
    at: typeof o.at === 'number' ? o.at : 0,
    kind,
    title: clip(oneLine(o.title), WISH_TITLE_MAX),
    detail: typeof o.detail === 'string' ? clip(o.detail, WISH_DETAIL_MAX) : '',
    priority: isPriority(o.priority) ? o.priority : 'mid',
  }
}

function normalizeWish(v: unknown): Wish | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const id = parseId(typeof o.id === 'string' || typeof o.id === 'number' ? String(o.id) : '')
  const title = clip(oneLine(o.title), WISH_TITLE_MAX)
  if (!id || !title) return null
  const createdAt = typeof o.createdAt === 'number' ? o.createdAt : 0
  const w: Wish = {
    id,
    title,
    detail: typeof o.detail === 'string' ? clip(o.detail, WISH_DETAIL_MAX) : '',
    priority: isPriority(o.priority) ? o.priority : 'mid',
    status: isStatus(o.status) ? o.status : 'new',
    createdAt,
    hisAt: typeof o.hisAt === 'number' ? o.hisAt : createdAt,
    history: Array.isArray(o.history) ? o.history.map(normalizeVersion).filter((x): x is WishVersion => !!x).slice(-WISH_HISTORY_MAX) : [],
  }
  if (typeof o.seenAt === 'number') w.seenAt = o.seenAt
  if (typeof o.note === 'string' && o.note.trim()) w.note = clip(o.note.trim(), WISH_NOTE_MAX)
  if (typeof o.noteAt === 'number') w.noteAt = o.noteAt
  if (typeof o.statusAt === 'number') w.statusAt = o.statusAt
  if (w.status === 'withdrawn' && (o.withdrawnFrom === 'new' || o.withdrawnFrom === 'exploring' || o.withdrawnFrom === 'done' || o.withdrawnFrom === 'rejected')) w.withdrawnFrom = o.withdrawnFrom
  return w
}

export function normalizeWishState(raw: unknown): WishState {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const seen = new Set<string>()
  const wishes = (Array.isArray(o.wishes) ? o.wishes : [])
    .map(normalizeWish)
    .filter((w): w is Wish => !!w && !seen.has(w.id) && !!seen.add(w.id))
  const maxId = wishes.reduce((m, w) => Math.max(m, Number(w.id)), 0)
  const nextId = Math.max(typeof o.nextId === 'number' && o.nextId > 0 ? Math.floor(o.nextId) : 1, maxId + 1)
  const s = o.settings && typeof o.settings === 'object' ? (o.settings as Record<string, unknown>) : {}
  return { wishes, nextId, settings: { enabled: typeof s.enabled === 'boolean' ? s.enabled : DEFAULT_WISH_SETTINGS.enabled } }
}

export function wishDate(ts: number): string {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`
}

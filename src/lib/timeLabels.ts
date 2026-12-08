/**
 * 0.8.6 记忆时间标记（移植顾祁砚 1.0.72 / 惟境 v370）：记忆、召回、历史都带绝对日期（本机时区，她在上海，和【此刻时间】同一套），
 * 「今天/昨天/N天前」这种相对说法只放进每轮会变的本轮背景，稳定前缀只用绝对日期，不破坏提示词缓存。
 */
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
// 2000 年以前的时间戳当成没有（旧数据/测试里的占位 createdAt: 1、2…），不给它标日期。
const MIN_TS = 946684800000
const valid = (ts: unknown) => { const n = Number(ts); return Number.isFinite(n) && n >= MIN_TS ? n : 0 }

export function tlDayKey(ts: number | undefined) {
  const n = valid(ts)
  if (!n) return ''
  const d = new Date(n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function tlAbsDate(ts: number | undefined, opts: { time?: boolean; weekday?: boolean; now?: number } = {}) {
  const n = valid(ts)
  if (!n) return ''
  const d = new Date(n)
  const nowYear = new Date(valid(opts.now) || Date.now()).getFullYear()
  let out = `${d.getFullYear() !== nowYear ? `${d.getFullYear()}年` : ''}${d.getMonth() + 1}月${d.getDate()}日`
  if (opts.weekday !== false) out += ` ${WEEK[d.getDay()]}`
  if (opts.time) out += ` ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return out
}

export function tlDayDiff(ts: number | undefined, now = Date.now()) {
  const n = valid(ts)
  if (!n) return NaN
  const a = new Date(n), b = new Date(valid(now) || Date.now())
  return Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 86400000)
}

export function tlRelativeDay(ts: number | undefined, now = Date.now()) {
  const diff = tlDayDiff(ts, now)
  if (!Number.isFinite(diff)) return ''
  if (diff === 0) return '今天'
  if (diff === 1) return '昨天'
  if (diff === 2) return '前天'
  if (diff === -1) return '明天'
  if (diff === -2) return '后天'
  return diff > 0 ? `${diff}天前` : `${-diff}天后`
}

/** 召回原文头、近况行：「12月6日 周日 08:05（昨天）」（只用在每轮会变的部分）。 */
export function tlRecallTime(ts: number | undefined, now = Date.now()) {
  const abs = tlAbsDate(ts, { time: true, now })
  if (!abs) return '未标时间'
  const rel = tlRelativeDay(ts, now)
  return rel ? `${abs}（${rel}）` : abs
}

/** 历史/档案原文里的日期标记，只用绝对时间：同一条消息每轮一样。 */
export function tlDayMarker(ts: number | undefined, now?: number) {
  const abs = tlAbsDate(ts, { time: true, now })
  return abs ? `〔${abs}〕` : ''
}

const DAY_MARKER = /^\s*〔(?:\d{4}年)?\d{1,2}月\d{1,2}日(?: 周[日一二三四五六])?(?: \d{1,2}:\d{2})?(?:·你主动发的)?〕[ \t]*\n?/
/** 0.8.7：他主动发的消息（定时唤醒/推送）开头的〔12月8日 周二 09:30·你主动发的〕（绝对时间，每轮一样不破坏缓存）。 */
export function tlProactiveMarker(ts: number | undefined, now?: number) {
  const abs = tlAbsDate(ts, { time: true, now })
  return abs ? `〔${abs}·你主动发的〕` : ''
}
/** 模型照抄了开头的日期标记时剥掉。 */
export function tlStripDayMarker(value: string) {
  return value && value.includes('〔') ? value.replace(DAY_MARKER, '') : value
}

/** 每一天她的第一条消息 → 日期标记（只看 role === 'user'，ts 取 createdAt）。 */
export function tlHistoryDayMarkers<T extends { role: string; createdAt?: number }>(list: readonly T[], now?: number) {
  const out = new Map<T, string>()
  let last = ''
  for (const item of list) {
    if (item.role !== 'user') continue
    const day = tlDayKey(item.createdAt)
    if (!day || day === last) continue
    out.set(item, tlDayMarker(item.createdAt, now))
    last = day
  }
  return out
}

/** 一串原文行：每换一天，那一天第一行前面加〔日期〕（第一行总带）。 */
export function tlDayStampRows<T extends { createdAt?: number }>(items: readonly T[], render: (item: T) => string) {
  let last = ''
  return items.map((item) => {
    const day = tlDayKey(item.createdAt)
    const stamp = day && day !== last ? tlDayMarker(item.createdAt) : ''
    if (day) last = day
    return stamp + render(item)
  })
}

const RELATIVE_WORDS: [string, number, string][] = [
  ['今天早上', 0, '早上'], ['今天上午', 0, '上午'], ['今天中午', 0, '中午'], ['今天下午', 0, '下午'], ['今天傍晚', 0, '傍晚'], ['今天晚上', 0, '晚上'],
  ['今早', 0, '早上'], ['今晨', 0, '早上'], ['今晚', 0, '晚上'], ['今夜', 0, '夜里'], ['今天', 0, ''], ['今日', 0, ''],
  ['昨天早上', -1, '早上'], ['昨天上午', -1, '上午'], ['昨天中午', -1, '中午'], ['昨天下午', -1, '下午'], ['昨天傍晚', -1, '傍晚'], ['昨天晚上', -1, '晚上'],
  ['昨早', -1, '早上'], ['昨晚', -1, '晚上'], ['昨夜', -1, '夜里'], ['昨天', -1, ''], ['昨日', -1, ''],
  ['前天晚上', -2, '晚上'], ['前晚', -2, '晚上'], ['前天', -2, ''],
  ['明天早上', 1, '早上'], ['明天晚上', 1, '晚上'], ['明早', 1, '早上'], ['明晚', 1, '晚上'], ['明天', 1, ''], ['后天', 2, ''],
]
const RELATIVE_RE = new RegExp(RELATIVE_WORDS.map((row) => row[0]).sort((a, b) => b.length - a.length).join('|'), 'g')
const RELATIVE_TABLE = new Map(RELATIVE_WORDS.map((row) => [row[0], row]))

/** 「今天早上/昨晚/前天」→ 以 anchor（说这句话的时间）换算的绝对日期；别的字不动。 */
export function tlAbsolutizeRelative(text: string, anchor: number) {
  const n = valid(anchor)
  if (!n || !text) return text
  const base = new Date(n)
  return text.replace(RELATIVE_RE, (word) => {
    const row = RELATIVE_TABLE.get(word)
    if (!row) return word
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + row[1], 12)
    return tlAbsDate(d.getTime(), { weekday: false, now: n }) + row[2]
  })
}

export type TlMemoryDate = { start: number; end?: number; source: 'given' | 'message' | 'messages' | 'recorded' | 'unknown' }

/** 记忆界面小字：「12月6日」「12月5日–12月7日间」「日期未知」。 */
export function tlMemoryDateText(date: TlMemoryDate, now?: number) {
  if (!valid(date.start)) return '日期未知'
  const start = tlAbsDate(date.start, { weekday: false, now })
  return date.end && tlDayKey(date.end) !== tlDayKey(date.start) ? `${start}–${tlAbsDate(date.end, { weekday: false, now })}间` : start
}

/** 注入给模型的日期标签。withRelative 只在本轮背景里用；稳定前缀只用绝对日期。 */
export function tlMemoryPromptTag(date: TlMemoryDate, now = Date.now(), withRelative = true) {
  if (!valid(date.start)) return '[日期未知]'
  if (date.end && tlDayKey(date.end) !== tlDayKey(date.start))
    return `[${tlMemoryDateText(date, now)}${withRelative ? `·最晚${tlRelativeDay(date.end, now)}` : ''}]`
  return `[${tlAbsDate(date.start, { time: date.source === 'message', now })}${withRelative ? `·${tlRelativeDay(date.start, now)}` : ''}]`
}

/** 提炼器给的 date（YYYY-MM-DD）→ 当天中午；不在这批对话范围（±1 天）里就不收。 */
export function tlParseExtractedDate(value: unknown, minTs?: number, maxTs?: number) {
  const match = String(value ?? '').match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/)
  if (!match) return 0
  const ts = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12).getTime()
  if (!Number.isFinite(ts)) return 0
  if (valid(minTs) && tlDayDiff(ts, minTs) > 1) return 0
  if (valid(maxTs) && tlDayDiff(maxTs, ts) > 1) return 0
  return ts
}

/** ts 是否在这批对话的日期范围内（±1 天）。 */
export function tlDateWithin(ts: number, minTs?: number, maxTs?: number) {
  if (!valid(ts)) return false
  if (valid(minTs) && tlDayDiff(ts, minTs) > 1) return false
  if (valid(maxTs) && tlDayDiff(maxTs, ts) > 1) return false
  return true
}

export const TIME_JUDGEMENT_RULE = '【时间判断】判断一件事发生在哪天，以记忆、旧文和聊天消息上标的日期为准，对照本轮此刻时间：不是今天的事不要说成今天，记忆或旧话里的「早上/晚上/刚才」要先看是哪一天的早上；日期不确定就说「那天」或问她，别默认是今天。历史消息开头的〔日期〕是应用加的时间标记，回复里不要写。写 [记忆:] 时用绝对日期（如「12月6日早上闪到腰」），不要写「今天/昨晚」。'

export const ABSOLUTE_DATE_INSTRUCTION = '原文里的〔日期 时间〕标记表示从那句起是哪一天：写进去的事一律用绝对日期（例：「12月6日早上闪到腰」），把原话里的「今天/昨天/今早/昨晚/刚才」按那天换算成具体日期，不要照抄相对说法；分不清是哪天就不写日期，别猜。'

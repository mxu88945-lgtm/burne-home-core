import { tlAbsDate } from '@/lib/timeLabels'
import { stripTurnContext } from '@/lib/promptTail'

/**
 * 0.8.7 定时唤醒像真的醒来（移植顾祁砚 1.0.75）。
 * 以前 role-wake 只收到「人设+长期记忆前 6000 字」和最近 8 句无时间的摘要，worker 用一条 user 指令问另一个模型 → 客服腔。
 * 现在每次聊完多同步一个 wake 包：主聊天这一轮逐字同一份的稳定 system、带时间戳的近期原文（标出他主动发的）、
 * 这一轮召回的记忆；醒来时 worker 在最后一条用户位接「此刻几点 / 她上一条多久前说了什么 / 上次主动找她回没回」，可 [不发]。
 */
export const WAKE_HISTORY_LIMIT = 40
export const WAKE_HISTORY_CHARS = 24000
export const WAKE_TEXT_CHARS = 1200
export const WAKE_SYSTEM_CHARS = 80000
export const WAKE_MEMORY_CHARS = 8000

export type WakeRow = { role: 'user' | 'assistant'; text: string; ts: number; proactive?: true }
export type WakePackage = { v: 2; system: string; history: WakeRow[]; memory: string; facts: { userName: string }; syncedAt: number }
export type WakeSourceMsg = { role: string; text?: string; ts?: number; image?: string; failed?: boolean; sensorEvent?: boolean; task?: unknown; proactiveSource?: string }

let snapshot: { system: string; memory: string; at: number } | null = null
/** Chat.tsx 每轮主聊天组好 system 后记一份（稳定 system 原样 + 本轮召回的记忆）。 */
export function setWakeSnapshot(system: string, memory: string, at = Date.now()) {
  if (!system.trim()) return
  snapshot = { system: system.slice(0, WAKE_SYSTEM_CHARS), memory: memory.trim().slice(0, WAKE_MEMORY_CHARS), at }
}
export function getWakeSnapshot() { return snapshot }
export function clearWakeSnapshot() { snapshot = null }

export function wakeHistoryRows(messages: readonly WakeSourceMsg[], isError: (m: WakeSourceMsg) => boolean = (m) => !!m.failed): WakeRow[] {
  const list = messages.filter((m) => (m.role === 'me' || m.role === 'companion') && !m.sensorEvent && !m.task && !isError(m))
  const rows: WakeRow[] = []
  let used = 0
  for (let i = list.length - 1; i >= 0 && rows.length < WAKE_HISTORY_LIMIT; i--) {
    const m = list[i]
    let text = stripTurnContext(String(m.text || '')).trim()
    if (!text && m.image) text = '（发了一张图片）'
    if (!text) continue
    text = text.slice(0, WAKE_TEXT_CHARS)
    if (used + text.length > WAKE_HISTORY_CHARS && rows.length) break
    used += text.length
    const role = m.role === 'me' ? 'user' : 'assistant'
    rows.unshift({ role, text, ts: Number(m.ts) || 0, ...(role === 'assistant' && m.proactiveSource ? { proactive: true as const } : {}) })
  }
  return rows
}

export function buildWakePackage(opts: { messages: readonly WakeSourceMsg[]; fallbackSystem: string; userName?: string; isError?: (m: WakeSourceMsg) => boolean; now?: number }): { pkg: WakePackage; lastUserAt: number } {
  const snap = snapshot
  const history = wakeHistoryRows(opts.messages, opts.isError)
  const lastUser = [...history].reverse().find((r) => r.role === 'user')
  return {
    pkg: {
      v: 2,
      system: snap ? snap.system : opts.fallbackSystem.slice(0, WAKE_SYSTEM_CHARS),
      history,
      memory: snap ? snap.memory : '',
      facts: { userName: opts.userName && opts.userName !== '我' ? opts.userName : '' },
      syncedAt: opts.now ?? Date.now(),
    },
    lastUserAt: lastUser?.ts || 0,
  }
}

export function isWakeSkipText(text: string | undefined) {
  const s = String(text || '').trim()
  return !s || /^[[【〔(（]?\s*(?:不发|NO_SEND|SKIP)\s*[\]】〕)）]?\s*[。.!！]?$/i.test(s)
}

/** 推送服务（push.zhouweiweihome.top，代码不在仓库、提示词改不到）：system 末尾加这条；不给 [不发]，那边可能原样推出去。 */
export const WAKE_PUSH_RULE =
  '【你自己想找她的时候】有时是你自己空下来想起她、主动给她发消息，不是在回复她。先看最近聊天每句前的时间和现在的时间：她上一条是多久前、说要去做什么（睡觉、上班、吃饭、洗澡），这时候她大概在干嘛。像平时随手发消息一样说：一句碎碎念、你自己在干嘛、接着之前没聊完的、饭点或深夜提一句都行，多数时候一两句。绝对不要客服腔：不说「有什么可以帮你」「需要我做什么」「有需要随时找我」「我一直都在」；不复述、不总结之前聊过的；她没回你上一条主动消息就别连着追问。'

export function wakeTimedRecent(messages: readonly WakeSourceMsg[], names: { me: string; ai: string }, isError?: (m: WakeSourceMsg) => boolean) {
  const rows = wakeHistoryRows(messages, isError).slice(-16)
  return rows
    .map((r) => {
      const when = r.ts ? `〔${tlAbsDate(r.ts, { time: true })}${r.proactive ? '·你主动发的' : ''}〕` : ''
      return `${when}${r.role === 'user' ? names.me : names.ai}：${r.text.replace(/\s+/g, ' ').slice(0, 500)}`
    })
    .join('\n')
    .slice(-6000)
}

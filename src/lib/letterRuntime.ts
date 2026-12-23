/**
 * 0.8.18 信箱 · 送信员：打开 App 时、回到前台时、App 开着每分钟看一次，到期的信才真正写出来。
 * 用主聊天同一套：最近那个会话选的渠道/模型（没选跟随全局激活渠道，没渠道走 Worker）、同一份人设、自我卡、记忆。
 * 只读：不写记忆、不改自我卡、不往主聊天里塞任何东西。
 * 0.8.19：主动来信不再定时，由他在主聊天回复末尾写 [写信:大意] 决定（requestProactiveLetter）。
 */
import { chatComplete } from '@/api/llm'
import { sendChat } from '@/api/chat'
import { useApiStore, type ApiChannel } from '@/store/apiStore'
import { useSyncStore } from '@/store/syncStore'
import { useUsageStore } from '@/store/usageStore'
import { usePersonaStore, buildPersonaExtras } from '@/store/personaStore'
import { useProfileStore } from '@/store/profileStore'
import { useMemoryStore } from '@/store/memoryStore'
import { useSelfCardStore } from '@/store/selfCardStore'
import { useChatStore, latestSessionId } from '@/store/chatStore'
import { useLetterStore, useUnreadLetterCount } from '@/store/letterStore'
import { resolveSessionChannel, resolveSessionModel } from '@/lib/sessionChannel'
import { buildSelfCardPrompt } from '@/lib/selfCard'
import { recallMemories } from '@/lib/memoryRecall'
import { isErrorPlaceholder } from '@/lib/chatTransportError'
import {
  buildLetterMessages,
  buildLetterSystem,
  dueLetters,
  parseLetterReply,
  type Letter,
  type LetterDue,
} from '@/lib/letters'

export function letterNames(): { herName: string; hisName: string } {
  const profile = useProfileStore.getState().profile
  const persona = usePersonaStore.getState().persona
  const herName = profile.nameA && profile.nameA !== '我' ? profile.nameA : '惟惟'
  const hisName = persona.name?.trim() || (profile.nameB && profile.nameB !== '你' ? profile.nameB : '') || '伯恩'
  return { herName, hisName }
}

/** 主聊天同一套渠道：最近那个会话的渠道 + 模型 */
export function letterChannel(): ApiChannel | undefined {
  const { sessions } = useChatStore.getState()
  const session = sessions.find((s) => s.id === latestSessionId(sessions))
  const api = useApiStore.getState()
  const ch = resolveSessionChannel(session, api.channels, api.getActive())
  return ch ? { ...ch, model: resolveSessionModel(session, ch) } : undefined
}

function recentChat() {
  const { sessions } = useChatStore.getState()
  const session = sessions.find((s) => s.id === latestSessionId(sessions))
  return (session?.messages ?? [])
    .filter((m) => !m.sensorEvent && !isErrorPlaceholder(m) && m.text?.trim())
    .slice(-14)
    .map((m) => ({ role: m.role, text: m.text, ts: m.ts }))
}

async function writeLetter(replyTo: Letter | undefined, now: number, hint?: string): Promise<{ title?: string; body: string }> {
  const { herName, hisName } = letterNames()
  const persona = usePersonaStore.getState().persona
  const mem = useMemoryStore.getState()
  const letters = useLetterStore.getState().letters
  const memory = recallMemories({
    query: replyTo ? `${replyTo.title ?? ''} ${replyTo.body}` : `${hint ?? ''} ${recentChat().map((m) => m.text).join(' ')}`.slice(-600),
    scope: 'chat',
    memories: mem.memories,
    overview: mem.overview,
    rollingSummary: mem.rollingSummary?.text,
    maxChars: 2400,
    maxItems: 14,
  }).text
  const input = {
    herName,
    hisName,
    persona: persona.systemPrompt || '',
    personaExtras: buildPersonaExtras(persona),
    selfCard: buildSelfCardPrompt(useSelfCardStore.getState().card, false, herName),
    memory,
    recentChat: recentChat(),
    replyTo,
    hint,
    history: letters.filter((l) => l.createdAt < (replyTo?.createdAt ?? now) || l.id === replyTo?.id),
    now,
  }
  const system = buildLetterSystem(input)
  const messages = buildLetterMessages(input)
  const channel = letterChannel()
  const { config } = useSyncStore.getState()
  const workerUrl = config.workerUrl?.trim()
  const maxTokens = persona.maxTokens > 0 ? Math.max(persona.maxTokens, 3000) : 0
  let text = ''
  if (channel) {
    const r = await chatComplete(channel, messages, system, {
      workerUrl,
      syncKey: config.syncKey,
      temperature: persona.temperature,
      maxTokens,
    })
    text = r.text
    if (r.usage) {
      useUsageStore.getState().add({
        at: new Date().toISOString(),
        provider: channel.provider,
        model: r.usage.model,
        promptTokens: r.usage.promptTokens,
        completionTokens: r.usage.completionTokens,
        totalTokens: r.usage.totalTokens,
        cost: r.usage.cost,
      })
    }
  } else if (workerUrl) {
    text = await sendChat({ workerUrl, syncKey: config.syncKey, messages, system, temperature: persona.temperature, maxTokens: maxTokens || 8192 })
  } else {
    throw new Error('还没接聊天渠道（设置 → API · 模型）')
  }
  const parsed = parseLetterReply(text, hisName)
  if (Array.from(parsed.body).length < 20) throw new Error('回信太短或是空的')
  return parsed
}

let running: Promise<number> | null = null
/** 失败后的冷却：同一封信 10 分钟内不在后台反复重试（打开 App / 点「再试一次」照样会试） */
const RETRY_COOLDOWN = 10 * 60_000
const lastFail = new Map<string, number>()
const dueKey = (due: LetterDue) => (due.kind === 'reply' ? due.letterId : due.kind)

async function deliver(due: LetterDue, now: number): Promise<boolean> {
  const store = useLetterStore.getState()
  if (due.kind === 'reply') {
    const original = store.letters.find((l) => l.id === due.letterId)
    if (!original || original.replyId) return false
    try {
      const out = await writeLetter(original, now)
      // 生成期间她可能删了这封信
      const still = useLetterStore.getState().letters.find((l) => l.id === due.letterId)
      if (!still || still.replyId) return false
      useLetterStore.getState().deliverLetter({ ...out, replyTo: original.id, createdAt: Math.min(due.dueAt, Date.now()) })
      return true
    } catch (err) {
      useLetterStore.getState().setReplyError(original.id, (err as Error).message || '回信没寄到')
      return false
    }
  }
  const pending = store.proactivePending
  if (!pending || !store.settings.proactive) return false
  if (due.kind === 'proactive') {
    if (!pending.body) return false
    useLetterStore.getState().deliverLetter({
      ...(pending.title ? { title: pending.title } : {}),
      body: pending.body,
      proactive: true,
      createdAt: Math.min(due.dueAt, Date.now()),
    })
    return true
  }
  // proactive-write：先在后台写好，存着，隔 5–60 分钟才送达
  try {
    const out = await writeLetter(undefined, now, pending.hint)
    const still = useLetterStore.getState().proactivePending
    if (!still || still.requestedAt !== pending.requestedAt || still.body) return false
    useLetterStore.getState().stageProactive(out)
    return true
  } catch (err) {
    useLetterStore.getState().setProactiveError((err as Error).message || '来信没寄到')
    return false
  }
}

/** 检查一次：到期的信依次写出来（同一时刻只跑一轮）。返回送达几封。 */
export function checkLetters(now = Date.now(), opts: { force?: boolean } = {}): Promise<number> {
  if (running) return running
  running = (async () => {
    const store = useLetterStore.getState()
    if (!store.hydrated) return 0
    let n = 0
    for (const due of dueLetters(store, now)) {
      const key = dueKey(due)
      const failedAt = lastFail.get(key)
      if (!opts.force && failedAt && Date.now() - failedAt < RETRY_COOLDOWN) continue
      if (await deliver(due, Date.now())) {
        n += 1
        lastFail.delete(key)
      } else lastFail.set(key, Date.now())
    }
    return n
  })().finally(() => {
    running = null
  })
  return running
}

/**
 * 主聊天回复里有 [写信] 标签时调用：关了 / 已有一封在路上 / 12 小时内来过 → 忽略。
 * 接下来稍等一下（让这条回复先进聊天记录）再去写。
 */
export function requestProactiveLetter(hint?: string): boolean {
  const ok = useLetterStore.getState().requestProactive(hint)
  if (ok && typeof window !== 'undefined') window.setTimeout(() => void checkLetters(Date.now(), { force: true }).catch(() => {}), 1500)
  return ok
}

/** 「允许他主动写信」开着吗（主聊天决定要不要放那段说明） */
export function letterTagEnabled(): boolean {
  const s = useLetterStore.getState()
  return s.hydrated && s.settings.proactive
}

/** 主聊天里用的未读数（Chat.tsx 不直接碰信箱的存储） */
export const useUnreadLetters = useUnreadLetterCount

export function isCheckingLetters(): boolean {
  return running != null
}

let started = false

/** main.tsx 启动时调用一次 */
export function startLetterRuntime(): void {
  if (started || typeof window === 'undefined') return
  started = true
  const run = (force = false) => {
    void checkLetters(Date.now(), { force }).catch(() => {})
  }
  // 打开 App、回到前台都算「打开」：不受失败冷却限制
  window.setTimeout(() => run(true), 2500)
  window.setInterval(() => run(false), 60_000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') run(true)
  })
}

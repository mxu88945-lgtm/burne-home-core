import type { ChatApiMessage } from '@/api/chat'
import { tlStripDayMarker } from '@/lib/timeLabels'

/**
 * 0.8.0：提示词缓存友好。
 * 每轮会变的内容（本地时间、身体/暂停/隐私状态、他管着你、各路记忆召回、日记、天气、正在听的歌、
 * 距上次说话多久、最近状态、[搜索:]/[相册:] 工具结果……）不再拼进 system，
 * 而是只在「发出去的请求副本」里接在最新一条她的消息后面，用固定标记包起来。
 * system 因此每轮字节不变，Gemini 隐式缓存 / OpenAI / DeepSeek 前缀缓存 / Claude cache_control 都能命中。
 * 存储的聊天记录、显示、记忆提取一律看不到它（只改请求副本，从不改原数组）。
 */
export const TURN_CONTEXT_OPEN = '【本轮背景，不是她说的话】'
export const TURN_CONTEXT_CLOSE = '【/本轮背景】'
export const TURN_CONTEXT_NOTE =
  '（以下是系统为这一轮整理的时间、状态和记忆资料，请当作背景参考自然使用；这不是她刚说的话，回复里不要复述或提到这段标记。）'
/** 最后一条不是她的消息时（比如重新生成），补一条只存在于请求里的桥接消息来承载背景。 */
export const TURN_BRIDGE_TEXT = '（请根据以上对话继续回应。）'

const TURN_CONTEXT_PATTERN = /\n*【本轮背景，不是她说的话】[\s\S]*?(?:【\/本轮背景】|$)/g
// 流式输出可能停在开头标记的一半
const PARTIAL_OPEN = /\n*【本?轮?背?景?，?不?是?她?说?的?话?$/

/** 模型偶尔照抄背景块：显示/存储前兜底剥掉（含写一半的开头标记）。 */
export function stripTurnContext(value: string): string {
  // 0.8.6：历史消息开头的〔日期〕标记只在请求里；模型照抄到回复开头时一起剥掉。
  if (value && value.includes('〔')) value = tlStripDayMarker(value)
  if (!value || !value.includes('【本轮背')) return value
  return value.replace(TURN_CONTEXT_PATTERN, '').replace(PARTIAL_OPEN, '').trimEnd()
}

export function wrapTurnContext(tail: string): string {
  return `${TURN_CONTEXT_OPEN}\n${TURN_CONTEXT_NOTE}\n${tail.trim()}\n${TURN_CONTEXT_CLOSE}`
}

/** 把背景接在她的话后面（纯文字或图文混排）。不修改入参。 */
export function withTurnContext(content: ChatApiMessage['content'], tail: string): ChatApiMessage['content'] {
  const block = wrapTurnContext(tail)
  if (typeof content === 'string') return content.trim() ? `${content}\n\n${block}` : block
  // 图文消息：她的文字和图片原样不动，背景作为最后一个独立 text 段
  return [...content, { type: 'text', text: block }]
}

/**
 * 返回一份新的消息数组：背景并进最新一条 user 消息；最后一条不是 user 时追加一条桥接 user 消息。
 * 原数组和其中的消息对象都不会被修改。
 */
export function appendTurnTail(messages: ChatApiMessage[], tail: string): ChatApiMessage[] {
  if (!tail.trim()) return messages.slice()
  const result = messages.slice()
  const last = result[result.length - 1]
  if (last?.role === 'user') {
    result[result.length - 1] = { ...last, content: withTurnContext(last.content, tail) }
    return result
  }
  result.push({ role: 'user', content: withTurnContext(TURN_BRIDGE_TEXT, tail) })
  return result
}

/** 拼一组提示片段：去掉空片段、各自 trim、用空行隔开。 */
export function joinPromptParts(parts: Array<string | false | null | undefined>): string {
  return parts
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join('\n\n')
}

/** 主聊天提示词的两半：稳定的 system（轮与轮之间字节不变）与每轮会变的背景尾巴。 */
export interface ChatPromptParts {
  /** 原卡（人设 systemPrompt） */
  base: string
  /** 他自己写的卡（只在改卡时变） */
  selfCard?: string
  /** 人设附加（预设/系统指令等） */
  extras?: string
  /** 较早对话·连续性档案（只在压缩时变） */
  rollingSummary?: string
  /** 能力说明、各种固定的标记规则（记忆/人物/搜索/日记/相册/点歌/文件/任务……） */
  staticPrompts?: Array<string | false | null | undefined>
  /** —— 以下每轮会变，只进尾巴 —— */
  localTime?: string
  body?: string
  pause?: string
  privacy?: string
  guard?: string
  period?: string
  archive?: string
  memory?: string
  crossRecall?: string
  people?: string
  diary?: string
  weather?: string
  music?: string
  gap?: string
  recentState?: string
}

export function splitChatPrompt(p: ChatPromptParts): { system: string; tail: string } {
  const system = joinPromptParts([
    p.base,
    p.selfCard,
    p.extras,
    p.rollingSummary,
    ...(p.staticPrompts ?? []),
  ])
  const tail = joinPromptParts([
    p.localTime ? `（当前用户本地时间：${p.localTime}，回应时可自然参考，不必刻意复述。）` : '',
    p.body,
    p.pause,
    p.privacy,
    p.guard,
    p.period,
    p.archive,
    p.memory,
    p.crossRecall,
    p.people,
    p.diary,
    p.weather,
    p.music,
    p.gap,
    p.recentState,
  ])
  return { system, tail }
}

import type { ChatApiMessage, ChatContent } from '@/api/chat'

/**
 * 0.8.0：Claude 提示词缓存（cache_control）。
 * - 原生 Anthropic（/v1/messages）：system 写成带 cache_control 的 block 数组，
 *   再在「最新一条用户消息的前一条」打第二个断点（背景尾巴在最新一条用户消息里）。
 * - OpenAI 兼容渠道且模型名含 claude（OpenRouter 等认的写法）：消息内容改成数组并打同样两个断点。
 * - 某个渠道/中转不认（400 等）：去掉标记重试一次，并在本次会话里记住这个渠道，之后不再打。
 * - 经 Worker 中转：不打标记。
 */
const unsupported = new Set<string>()

type ChannelLike = { baseUrl: string; model: string }
const channelKey = (ch: ChannelLike) => `${ch.baseUrl.trim().replace(/\/+$/, '')}|${ch.model.trim()}`

export const isClaudeModel = (model: string | undefined) => /claude/i.test(model || '')

export function promptCacheUnsupported(ch: ChannelLike) {
  return unsupported.has(channelKey(ch))
}

export function markPromptCacheUnsupported(ch: ChannelLike) {
  unsupported.add(channelKey(ch))
}

/** 测试用 */
export function resetPromptCacheMemory() {
  unsupported.clear()
}

export const EPHEMERAL = { type: 'ephemeral' as const }

type OpenAiPart = Exclude<ChatContent, string>[number]

function markLastText(content: ChatContent): ChatContent | null {
  if (typeof content === 'string') return content ? [{ type: 'text', text: content, cache_control: EPHEMERAL }] : null
  let index = -1
  content.forEach((part, at) => {
    if (part.type === 'text' && part.text) index = at
  })
  if (index < 0) return null
  return content.map((part, at): OpenAiPart => (at === index && part.type === 'text' ? { ...part, cache_control: EPHEMERAL } : part))
}

/** 最新一条 user 消息的前一条的下标；没有就 -1 */
export function breakpointIndex(messages: Array<{ role: string }>): number {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') return i - 1
  }
  return -1
}

export type OpenAiWireMessage = { role: 'system' | 'user' | 'assistant'; content: ChatContent }

/**
 * OpenAI 兼容格式（Claude 模型）：system 打一个断点，最新一条 user 之前那条再打一个。不修改入参。
 */
export function withOpenAiPromptCache(system: string, messages: ChatApiMessage[]): OpenAiWireMessage[] {
  const out: OpenAiWireMessage[] = messages.slice()
  const at = breakpointIndex(out)
  if (at >= 0) {
    const marked = markLastText(out[at].content)
    if (marked) out[at] = { ...out[at], content: marked }
  }
  if (!system) return out
  return [{ role: 'system', content: [{ type: 'text', text: system, cache_control: EPHEMERAL }] }, ...out]
}

type AnthropicBlock = { type: string; text?: string; cache_control?: { type: 'ephemeral' }; [k: string]: unknown }
type AnthropicMessage = { role: string; content: string | AnthropicBlock[] }

/** 原生 Anthropic：给最新一条 user 之前那条的最后一个文字块打断点。不修改入参。 */
export function withAnthropicMessageCache(messages: AnthropicMessage[]): AnthropicMessage[] {
  const out = messages.slice()
  const at = breakpointIndex(out)
  if (at < 0) return out
  const m = out[at]
  if (typeof m.content === 'string') {
    if (m.content) out[at] = { ...m, content: [{ type: 'text', text: m.content, cache_control: EPHEMERAL }] }
    return out
  }
  let idx = -1
  m.content.forEach((b, i) => {
    if (b.type === 'text' && b.text) idx = i
  })
  if (idx >= 0) out[at] = { ...m, content: m.content.map((b, i) => (i === idx ? { ...b, cache_control: EPHEMERAL } : b)) }
  return out
}

export function anthropicSystemBlocks(system: string) {
  return system ? [{ type: 'text', text: system, cache_control: EPHEMERAL }] : undefined
}

/** 这次失败像不像「不认 cache_control / 数组内容」：鉴权、余额、限流不算 */
export function shouldRetryWithoutCache(status: number | undefined, message: string): boolean {
  if (/cache_control|cache control/i.test(message)) return true
  // 中转站不认数组内容时多半回 400/422，少数回 415/500；鉴权、余额、限流、超时不算
  return status != null && [400, 415, 422, 500].includes(status)
}

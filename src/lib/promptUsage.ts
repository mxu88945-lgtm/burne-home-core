/**
 * 0.8.0：缓存命中读数。从接口返回的 usage 里读输入 token 和缓存命中 token，
 * 只记主聊天最近一次，存在一个很小的本机键（burne-local.*，不进备份/同步）。
 */
export type PromptUsage = { promptTokens: number; cachedTokens: number; cacheWriteTokens?: number; cacheReported: boolean }
export type PromptUsageRecord =
  | { promptTokens: number; cached: number; cacheReported: boolean; at: number }
  | { none: true; at: number }

export const PROMPT_USAGE_KEY = 'burne-local.promptUsage'

const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined)

/** 统一 OpenAI 兼容 / Anthropic / Gemini / DeepSeek 等返回的 usage 形状 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readUsage(data: unknown): PromptUsage | null {
  if (!data || typeof data !== 'object') return null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const source = data as Record<string, any>
  const candidates = [source.usage, source.message?.usage, source.response?.usage, source.usageMetadata, source.usage_metadata, source.response?.usageMetadata]
    .filter((item) => item && typeof item === 'object')
  let best: PromptUsage | null = null
  let anyReported = false
  for (const usage of candidates) {
    const openAiPrompt = num(usage.prompt_tokens) ?? num(usage.promptTokenCount) ?? num(usage.prompt_token_count)
    const input = num(usage.input_tokens)
    const cacheRead =
      num(usage.prompt_tokens_details?.cached_tokens) ??
      num(usage.cache_read_input_tokens) ??
      num(usage.cached_content_token_count) ??
      num(usage.cachedContentTokenCount) ??
      num(usage.input_tokens_details?.cached_tokens) ??
      num(usage.prompt_cache_hit_tokens) ??
      0
    const cacheWrite = num(usage.cache_creation_input_tokens) ?? 0
    const cacheReported = [
      usage.prompt_tokens_details?.cached_tokens,
      usage.cache_read_input_tokens,
      usage.cached_content_token_count,
      usage.cachedContentTokenCount,
      usage.input_tokens_details?.cached_tokens,
      usage.prompt_cache_hit_tokens,
      usage.cache_creation_input_tokens,
      usage.prompt_cache_miss_tokens,
    ].some((value) => num(value) !== undefined)
    let promptTokens: number | undefined
    if (openAiPrompt !== undefined) promptTokens = openAiPrompt < cacheRead ? openAiPrompt + cacheRead + cacheWrite : openAiPrompt
    // Anthropic：input_tokens 不含缓存读/写
    else if (input !== undefined) promptTokens = input + cacheRead + cacheWrite
    if (!promptTokens) continue
    const next: PromptUsage = {
      promptTokens,
      cachedTokens: Math.min(cacheRead, promptTokens),
      ...(cacheWrite ? { cacheWriteTokens: cacheWrite } : {}),
      cacheReported,
    }
    if (cacheReported) anyReported = true
    if (!best || next.promptTokens >= best.promptTokens) best = next
  }
  return best ? { ...best, cacheReported: anyReported } : null
}

/** 流式里 usage 可能重复/逐步补全：保留最完整的一份 */
export function mergeUsage(current: PromptUsage | null, next: PromptUsage | null): PromptUsage | null {
  if (!next) return current
  if (!current) return next
  const write = Math.max(current.cacheWriteTokens || 0, next.cacheWriteTokens || 0)
  return {
    promptTokens: Math.max(current.promptTokens, next.promptTokens),
    cachedTokens: Math.max(current.cachedTokens, next.cachedTokens),
    ...(write ? { cacheWriteTokens: write } : {}),
    cacheReported: current.cacheReported || next.cacheReported,
  }
}

const listeners = new Set<() => void>()

export function readPromptUsage(): PromptUsageRecord | undefined {
  try {
    const raw = localStorage.getItem(PROMPT_USAGE_KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as PromptUsageRecord) : undefined
  } catch {
    return undefined
  }
}

export function recordPromptUsage(usage: PromptUsage | null, at = Date.now()) {
  const record: PromptUsageRecord = usage
    ? { promptTokens: usage.promptTokens, cached: usage.cachedTokens, cacheReported: usage.cacheReported, at }
    : { none: true, at }
  try {
    localStorage.setItem(PROMPT_USAGE_KEY, JSON.stringify(record))
  } catch {
    /* 很小的键，写不进也不影响回复 */
  }
  listeners.forEach((listener) => listener())
}

export const subscribePromptUsage = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function formatPromptUsage(record: PromptUsageRecord | undefined): string {
  if (!record) return '还没有记录（主聊天发一条消息后显示）'
  if ('none' in record) return '渠道没返回缓存数据'
  if (!record.cacheReported) return `最近一次：输入 ${record.promptTokens.toLocaleString('en-US')} tokens · 渠道没返回缓存数据`
  const percent = record.promptTokens ? Math.round((record.cached / record.promptTokens) * 100) : 0
  return `最近一次：输入 ${record.promptTokens.toLocaleString('en-US')} tokens · 缓存命中 ${record.cached.toLocaleString('en-US')}（${percent}%）`
}

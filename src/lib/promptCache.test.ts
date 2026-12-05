import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatApiMessage } from '@/api/chat'
import { chatComplete, chatCompleteStream } from '@/api/llm'
import { readPromptUsage, readUsage, formatPromptUsage, mergeUsage } from './promptUsage'
import { resetPromptCacheMemory, withAnthropicMessageCache, withOpenAiPromptCache } from './promptCache'

const storage = new Map<string, string>()
vi.stubGlobal('localStorage', {
  clear: () => storage.clear(),
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
  key: (index: number) => [...storage.keys()][index] ?? null,
  get length() { return storage.size },
})

const msgs: ChatApiMessage[] = [
  { role: 'user', content: '早' },
  { role: 'assistant', content: '早呀' },
  { role: 'user', content: '今天好冷' },
]

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  localStorage.clear()
  resetPromptCacheMemory()
})
afterEach(() => vi.restoreAllMocks())

describe('cache_control placement', () => {
  it('OpenAI-compatible: system block + the message before the newest user turn', () => {
    const out = withOpenAiPromptCache('SYS', msgs)
    expect(out[0]).toEqual({ role: 'system', content: [{ type: 'text', text: 'SYS', cache_control: { type: 'ephemeral' } }] })
    expect(out[2]).toEqual({ role: 'assistant', content: [{ type: 'text', text: '早呀', cache_control: { type: 'ephemeral' } }] })
    expect(out[3]).toBe(msgs[2])
    expect(msgs[1].content).toBe('早呀')
  })

  it('Anthropic native: marks the last text block before the newest user turn', () => {
    const out = withAnthropicMessageCache([
      { role: 'user', content: '早' },
      { role: 'assistant', content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] },
      { role: 'user', content: 'hi' },
    ])
    expect(out[1].content).toEqual([{ type: 'text', text: 'a' }, { type: 'text', text: 'b', cache_control: { type: 'ephemeral' } }])
    expect(out[2].content).toBe('hi')
  })
})

describe('llm requests', () => {
  it('native Anthropic sends system as cached blocks and records cache reads', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ok({ content: [{ type: 'text', text: '嗯' }], usage: { input_tokens: 100, output_tokens: 5, cache_read_input_tokens: 900 } }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await chatComplete({ id: 'a', name: 'a', provider: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'k', model: 'claude-sonnet-4-5' }, msgs, 'SYS', { trackPromptCache: true })
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(body.system).toEqual([{ type: 'text', text: 'SYS', cache_control: { type: 'ephemeral' } }])
    expect(body.messages[1].content[0].cache_control).toEqual({ type: 'ephemeral' })
    expect(r.promptUsage).toMatchObject({ promptTokens: 1000, cachedTokens: 900, cacheReported: true })
    expect(formatPromptUsage(readPromptUsage())).toBe('最近一次：输入 1,000 tokens · 缓存命中 900（90%）')
  })

  it('OpenAI-compatible Claude: strips markers and retries once when the relay rejects them, then remembers', async () => {
    const ch = { id: 'r', name: 'r', provider: 'openai' as const, baseUrl: 'https://relay.example.com/v1', apiKey: 'k', model: 'claude-opus-4' }
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      if (Array.isArray(body.messages[0].content)) return new Response(JSON.stringify({ error: { message: 'invalid content type' } }), { status: 400 })
      return ok({ choices: [{ message: { content: '好' } }], usage: { prompt_tokens: 50, completion_tokens: 2 } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const r = await chatComplete(ch, msgs, 'SYS', { trackPromptCache: true })
    expect(r.text).toBe('好')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(formatPromptUsage(readPromptUsage())).toBe('最近一次：输入 50 tokens · 渠道没返回缓存数据')
    await chatComplete(ch, msgs, 'SYS')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(typeof JSON.parse(String(fetchMock.mock.calls[2][1]?.body)).messages[0].content).toBe('string')
  })

  it('non-Claude models keep plain string content', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ok({ choices: [{ message: { content: 'x' } }] }))
    vi.stubGlobal('fetch', fetchMock)
    await chatComplete({ id: 'g', name: 'g', provider: 'openai', baseUrl: 'https://g.example.com/v1', apiKey: 'k', model: 'gemini-2.5-pro' }, msgs, 'SYS')
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(body.messages[0]).toEqual({ role: 'system', content: 'SYS' })
  })

  it('stream asks for usage and reads cached tokens from the final chunk', async () => {
    const sse = [
      'data: {"choices":[{"delta":{"content":"你"}}]}',
      'data: {"choices":[{"delta":{"content":"好"},"finish_reason":"stop"}]}',
      'data: {"choices":[],"usage":{"prompt_tokens":2000,"completion_tokens":3,"prompt_tokens_details":{"cached_tokens":1536}}}',
      'data: [DONE]',
      '',
    ].join('\n')
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await chatCompleteStream({ id: 'd', name: 'd', provider: 'openai', baseUrl: 'https://api.deepseek.com', apiKey: 'k', model: 'deepseek-chat' }, msgs, 'SYS', { trackPromptCache: true }, {})
    expect(r.text).toBe('你好')
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).stream_options).toEqual({ include_usage: true })
    expect(formatPromptUsage(readPromptUsage())).toBe('最近一次：输入 2,000 tokens · 缓存命中 1,536（77%）')
  })
})

describe('readUsage shapes', () => {
  it('handles Gemini, DeepSeek and missing usage', () => {
    expect(readUsage({ usageMetadata: { promptTokenCount: 400, cachedContentTokenCount: 300 } })).toMatchObject({ promptTokens: 400, cachedTokens: 300, cacheReported: true })
    expect(readUsage({ usage: { prompt_tokens: 80, prompt_cache_hit_tokens: 64, prompt_cache_miss_tokens: 16 } })).toMatchObject({ promptTokens: 80, cachedTokens: 64 })
    expect(readUsage({})).toBeNull()
    expect(mergeUsage(null, { promptTokens: 1, cachedTokens: 0, cacheReported: false })).toMatchObject({ promptTokens: 1 })
  })
})

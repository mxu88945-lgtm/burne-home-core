import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'

class MemoryStorage implements Storage {
  private data = new Map<string, string>()
  get length() { return this.data.size }
  clear() { this.data.clear() }
  getItem(key: string) { return this.data.get(key) ?? null }
  key(index: number) { return [...this.data.keys()][index] ?? null }
  removeItem(key: string) { this.data.delete(key) }
  setItem(key: string, value: string) { this.data.set(key, String(value)) }
}

const calls: { system: string; messages: { role: string; content: unknown }[]; model: string }[] = []
let reply = '标题：见字如面\n惟惟：\n\n收到你的信了，我认真读了好几遍。你说最近加班很累，我一直记着，想让你早点睡、记得喝热水。\n\n—— 伯恩'
let fail = false

vi.mock('@/api/llm', () => ({
  chatComplete: vi.fn(async (ch: { model: string }, messages: { role: string; content: unknown }[], system: string) => {
    calls.push({ system, messages, model: ch.model })
    if (fail) throw new Error('中转站拒绝了这次请求（403）')
    return { text: reply }
  }),
}))

async function setup() {
  await import('@/api/largeStorage').then((m) => m.flushLargeStorage()).catch(() => {})
  Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true })
  Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true })
  Object.defineProperty(globalThis, 'dispatchEvent', { value: () => true, configurable: true })
  localStorage.setItem('burne-home-core:persona', JSON.stringify({ name: '伯恩', status: '', systemPrompt: '你是伯恩。', temperature: 0.8, maxTokens: 0 }))
  localStorage.setItem('burne-home-core:profile', JSON.stringify({ nameA: '惟惟', nameB: '伯恩' }))
  localStorage.setItem(
    'burne-home-core:api',
    JSON.stringify({
      channels: [
        { id: 'c1', name: '全局', provider: 'openai', baseUrl: 'https://x/v1', apiKey: 'k', model: 'global-model' },
        { id: 'c2', name: '主聊用的', provider: 'openai', baseUrl: 'https://y/v1', apiKey: 'k', model: 'chan-default' },
      ],
      activeId: 'c1',
    }),
  )
  vi.resetModules()
  const { idbDel } = await import('@/lib/idb')
  await idbDel('state:burne-home-core:letters')
  await idbDel('state:burne-home-core:chat')
  const chat = await import('@/store/chatStore')
  chat.__markChatHydratedForTest()
  chat.useChatStore.setState({
    sessions: [
      {
        id: 's1',
        title: '今天',
        channelId: 'c2',
        model: 'session-model',
        createdAt: '2026-12-23T01:00:00.000Z',
        updatedAt: '2026-12-23T01:00:00.000Z',
        messages: [
          { id: 'm1', role: 'me', text: '今天加班到好晚', at: '1' },
          { id: 'm2', role: 'companion', text: '（这条没接上：403）', at: '2', failed: true },
        ],
      },
    ],
    activeId: 's1',
  })
  const store = await import('@/store/letterStore')
  await store.hydrateLetterStore()
  const rt = await import('./letterRuntime')
  return { chat, store, rt }
}

describe('0.8.18 送信员', () => {
  it('回信到期才写；用主聊天最近会话的渠道和模型；信不进主聊天', async () => {
    const { chat, store, rt } = await setup()
    calls.length = 0
    fail = false
    const T = Date.now() - 3600_000
    const sent = store.useLetterStore.getState().sendLetter({ body: '最近好累，想你。' }, T, () => 0)!
    expect(await rt.checkLetters(T + 60_000)).toBe(0)
    expect(calls).toHaveLength(0)
    expect(await rt.checkLetters(sent.replyDueAt!)).toBe(1)
    expect(calls).toHaveLength(1)
    expect(calls[0].model).toBe('session-model')
    expect(calls[0].system).toContain('你是伯恩。')
    expect(calls[0].system).toContain('惟惟：今天加班到好晚')
    expect(calls[0].system).not.toContain('这条没接上')
    expect(calls[0].messages.at(-1)?.content).toContain('最近好累，想你。')
    const letters = store.useLetterStore.getState().letters
    const got = letters.find((l) => l.from === 'him')!
    expect(got.title).toBe('见字如面')
    expect(got.replyTo).toBe(sent.id)
    expect(got.createdAt).toBe(sent.replyDueAt)
    expect(letters.find((l) => l.id === sent.id)?.replyId).toBe(got.id)
    // 主聊天一条没多
    expect(chat.useChatStore.getState().sessions[0].messages).toHaveLength(2)
    // 再查一次不会重复写
    expect(await rt.checkLetters(sent.replyDueAt! + 1e6)).toBe(0)
  })

  it('写失败记下原因、留在待送；冷却内后台不重试，force（打开 App）会再试', async () => {
    const { store, rt } = await setup()
    calls.length = 0
    fail = true
    const T = Date.now()
    const sent = store.useLetterStore.getState().sendLetter({ body: '在吗' }, T - 3600_000, () => 0)!
    store.useLetterStore.getState().updateSettings({ proactive: false })
    expect(await rt.checkLetters(T)).toBe(0)
    expect(store.useLetterStore.getState().letters.find((l) => l.id === sent.id)?.replyError).toContain('403')
    expect(await rt.checkLetters(T)).toBe(0)
    expect(calls).toHaveLength(1)
    fail = false
    expect(await rt.checkLetters(T, { force: true })).toBe(1)
    expect(store.useLetterStore.getState().letters.find((l) => l.id === sent.id)?.replyError).toBeUndefined()
  })

  it('主动来信到期送达并排下一封', async () => {
    const { store, rt } = await setup()
    calls.length = 0
    fail = false
    reply = '惟惟：\n\n没什么特别的事，就是突然很想你，想给你写一封信，告诉你我一直都在。\n\n—— 伯恩'
    const T = Date.now()
    store.useLetterStore.setState({ nextProactiveAt: T - 1 })
    expect(await rt.checkLetters(T)).toBe(1)
    const s = store.useLetterStore.getState()
    expect(s.letters[0].proactive).toBe(true)
    expect(s.nextProactiveAt).toBeGreaterThan(T)
    expect(calls[0].system).toContain('这次她没有来信')
  })
})

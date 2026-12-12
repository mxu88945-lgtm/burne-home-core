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

describe('0.8.13 主聊天记录搬进大仓库', () => {
  it('旧 localStorage 记录迁到 IDB，之后写盘只留引用', async () => {
    Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true })
    Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true })
    Object.defineProperty(globalThis, 'dispatchEvent', { value: () => true, configurable: true })
    const key = 'burne-home-core:chat'
    const legacy = { sessions: [{ id: 's1', title: '旧', messages: [{ id: 'm1', role: 'me', text: '在吗', at: '1' }], createdAt: 'a', updatedAt: 'b' }], activeId: 's1' }
    localStorage.setItem(key, JSON.stringify(legacy))
    vi.resetModules()
    const { useChatStore, hydrateChatStore } = await import('./chatStore')
    await hydrateChatStore()
    expect(useChatStore.getState().sessions[0].messages[0].text).toBe('在吗')
    expect(JSON.parse(localStorage.getItem(key)!)).toBe(`idb:state:${key}`)
    useChatStore.getState().setMessages((prev) => [...prev, { id: 'm2', role: 'companion', text: '在', at: '2' }])
    const { flushChatPersist } = await import('./chatStore')
    flushChatPersist()
    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    const { idbGet } = await import('@/lib/idb')
    const stored = await idbGet<typeof legacy>(`state:${key}`)
    expect(stored?.sessions[0].messages.length).toBe(2)
    expect(localStorage.getItem(key)!.length).toBeLessThan(80)
  })
})

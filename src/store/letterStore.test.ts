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

const KEY = 'burne-home-core:letters'

async function freshEnv(keepIdb = false) {
  // 上一个测试排队的写入先落完，免得清完大仓库后又被写回来
  await import('@/api/largeStorage').then((m) => m.flushLargeStorage()).catch(() => {})
  Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true })
  Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true })
  Object.defineProperty(globalThis, 'dispatchEvent', { value: () => true, configurable: true })
  vi.resetModules()
  if (!keepIdb) {
    const { idbDel } = await import('@/lib/idb')
    await idbDel(`state:${KEY}`)
  }
}

describe('0.8.18 信箱存储', () => {
  it('寄信 → 回信在路上 → 送达；存在大仓库、localStorage 只留引用', async () => {
    await freshEnv()
    const T = new Date(2026, 11, 23, 10, 0).getTime()
    const { useLetterStore, hydrateLetterStore } = await import('./letterStore')
    await hydrateLetterStore(T)
    const s = useLetterStore.getState()
    expect(s.hydrated).toBe(true)
    // 第一次打开、开着主动来信：排好第一封
    expect(s.nextProactiveAt).toBeGreaterThan(T)
    s.setDraft({ title: '草', body: '还没写完' })
    expect(useLetterStore.getState().draft?.body).toBe('还没写完')
    const sent = s.sendLetter({ title: ' 给你 ', body: '  想你了  ' }, T, () => 0)!
    expect(sent.body).toBe('想你了')
    expect(sent.title).toBe('给你')
    expect(sent.replyDueAt).toBe(T + 20 * 60_000)
    expect(useLetterStore.getState().draft).toBeUndefined()
    expect(s.sendLetter({ body: '   ' }, T)).toBeNull()

    const reply = useLetterStore.getState().deliverLetter({ body: '惟惟：见字如面。', replyTo: sent.id, createdAt: sent.replyDueAt! }, T + 1)
    const after = useLetterStore.getState().letters
    expect(after.find((l) => l.id === sent.id)?.replyId).toBe(reply.id)
    expect(reply.readAt).toBeUndefined()
    useLetterStore.getState().markRead(reply.id, T + 2)
    expect(useLetterStore.getState().letters.find((l) => l.id === reply.id)?.readAt).toBe(T + 2)

    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toBe(`idb:state:${KEY}`)
    const { idbGet } = await import('@/lib/idb')
    const stored = await idbGet<{ letters: unknown[] }>(`state:${KEY}`)
    expect(stored?.letters).toHaveLength(2)
  })

  it('主动来信送达后排下一封；关掉就不排', async () => {
    await freshEnv()
    const T = Date.now()
    const { useLetterStore, hydrateLetterStore } = await import('./letterStore')
    await hydrateLetterStore(T)
    useLetterStore.getState().deliverLetter({ body: '突然想给你写信。', proactive: true, createdAt: T }, T, () => 0)
    expect(useLetterStore.getState().nextProactiveAt).toBe(T + Math.round(3 * 0.7 * 86_400_000))
    useLetterStore.getState().updateSettings({ proactive: false }, T)
    expect(useLetterStore.getState().nextProactiveAt).toBeUndefined()
    useLetterStore.getState().updateSettings({ proactive: true, proactiveDays: 5 }, T, () => 1)
    expect(useLetterStore.getState().nextProactiveAt).toBe(T + Math.round(5 * 1.3 * 86_400_000))
  })

  it('删掉还在路上的信，回信作废；删掉回信，原信断开引用', async () => {
    await freshEnv()
    const T = Date.now()
    const { useLetterStore, hydrateLetterStore } = await import('./letterStore')
    await hydrateLetterStore(T)
    const a = useLetterStore.getState().sendLetter({ body: 'a' }, T)!
    const r = useLetterStore.getState().deliverLetter({ body: '回 a', replyTo: a.id, createdAt: T }, T)
    useLetterStore.getState().removeLetter(r.id)
    const left = useLetterStore.getState().letters
    expect(left).toHaveLength(1)
    expect(left[0].replyId).toBeUndefined()
    expect(left[0].replyDueAt).toBeUndefined()
    const { dueLetters } = await import('@/lib/letters')
    expect(dueLetters(useLetterStore.getState(), T + 1e12).filter((d) => d.kind === 'reply')).toEqual([])
  })

  it('整包备份带上信箱，恢复后读得回来', async () => {
    await freshEnv()
    const T = Date.now()
    const { useLetterStore, hydrateLetterStore } = await import('./letterStore')
    await hydrateLetterStore(T)
    useLetterStore.getState().sendLetter({ title: '备份测试', body: '这封要跟着备份走' }, T)
    const { buildFullBackup, applyFullBackup } = await import('@/api/backup')
    const backup = await buildFullBackup(false)
    expect(backup.store[KEY]).toBe(`idb:state:${KEY}`)
    expect(JSON.stringify(backup.idb)).toContain('这封要跟着备份走')

    // 换一台「新设备」恢复
    await freshEnv()
    const { applyFullBackup: apply2 } = await import('@/api/backup')
    void applyFullBackup
    await apply2(JSON.parse(JSON.stringify(backup)))
    const fresh = await import('./letterStore')
    await fresh.hydrateLetterStore(T)
    expect(fresh.useLetterStore.getState().letters[0]?.title).toBe('备份测试')
  })

  it('读回大仓库之前不写盘', async () => {
    await freshEnv()
    localStorage.setItem(KEY, JSON.stringify(`idb:state:${KEY}`))
    const { useLetterStore } = await import('./letterStore')
    useLetterStore.getState().sendLetter({ body: '还没读回来就写' })
    expect(JSON.parse(localStorage.getItem(KEY)!)).toBe(`idb:state:${KEY}`)
    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    const { idbGet } = await import('@/lib/idb')
    expect((await idbGet(`state:${KEY}`)) ?? null).toBeNull()
  })
})

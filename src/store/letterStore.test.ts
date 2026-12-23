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

describe('信箱存储', () => {
  it('寄信 → 回信在路上 → 送达；存在大仓库、localStorage 只留引用', async () => {
    await freshEnv()
    const T = new Date(2026, 11, 23, 10, 0).getTime()
    const { useLetterStore, hydrateLetterStore } = await import('./letterStore')
    await hydrateLetterStore()
    const s = useLetterStore.getState()
    expect(s.hydrated).toBe(true)
    // 0.8.19：不再定时排主动来信
    expect(s).not.toHaveProperty('nextProactiveAt')
    expect(s.proactivePending).toBeUndefined()
    s.setDraft({ title: '草', body: '还没写完' })
    expect(useLetterStore.getState().draft?.body).toBe('还没写完')
    const sent = s.sendLetter({ title: ' 给你 ', body: '  想你了  ' }, T, () => 0)!
    expect(sent.body).toBe('想你了')
    expect(sent.title).toBe('给你')
    expect(sent.replyDueAt).toBe(T + 20 * 60_000)
    expect(useLetterStore.getState().draft).toBeUndefined()
    expect(s.sendLetter({ body: '   ' }, T)).toBeNull()

    const reply = useLetterStore.getState().deliverLetter({ body: '惟惟：见字如面。', replyTo: sent.id, createdAt: sent.replyDueAt! })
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

  it('他决定写信：先接下、写好后 5–60 分钟才送达；只许一封在路上、12 小时内不再接', async () => {
    await freshEnv()
    const T = Date.now()
    const { useLetterStore, hydrateLetterStore } = await import('./letterStore')
    await hydrateLetterStore()
    const st = () => useLetterStore.getState()
    expect(st().requestProactive('  想说  谢谢你  ', T)).toBe(true)
    expect(st().proactivePending).toEqual({ requestedAt: T, hint: '想说 谢谢你' })
    expect(st().lastProactiveAt).toBe(T)
    // 在路上时新标签不接
    expect(st().requestProactive('又想写', T + 1000)).toBe(false)
    st().stageProactive({ title: '谢谢', body: '惟惟，谢谢你。' }, T + 2000, () => 0)
    expect(st().proactivePending).toMatchObject({ body: '惟惟，谢谢你。', title: '谢谢', dueAt: T + 2000 + 5 * 60_000 })
    // 写好的不会被再写一次覆盖
    st().stageProactive({ body: '第二封' }, T + 3000)
    expect(st().proactivePending?.body).toBe('惟惟，谢谢你。')
    // 未读角标：送达前 0（在路上的不算），送达后 1，读过清零
    const { unreadCount } = await import('@/lib/letters')
    expect(unreadCount(st().letters)).toBe(0)
    const l = st().deliverLetter({ body: '惟惟，谢谢你。', proactive: true, createdAt: T + 2000 + 5 * 60_000 })
    expect(st().proactivePending).toBeUndefined()
    expect(unreadCount(st().letters)).toBe(1)
    st().markRead(l.id, T + 10 * 60_000)
    expect(unreadCount(st().letters)).toBe(0)
    // 12 小时内（哪怕删了那封）不再接；过了就接
    st().removeLetter(l.id)
    expect(st().requestProactive('', T + 11 * 3600_000)).toBe(false)
    expect(st().requestProactive('', T + 12 * 3600_000)).toBe(true)
    // 关掉：在路上的作废，标签不接
    st().updateSettings({ proactive: false })
    expect(st().proactivePending).toBeUndefined()
    expect(st().requestProactive('', T + 99 * 3600_000)).toBe(false)
  })

  it('旧数据兼容：0.8.18 存的定时器字段读回时丢掉并写回，信都在', async () => {
    await freshEnv()
    const { idbSet } = await import('@/lib/idb')
    await idbSet(`state:${KEY}`, {
      letters: [{ id: 'old', from: 'him', body: '旧的主动来信', createdAt: 1, proactive: true }],
      settings: { minDelayMin: 20, maxDelayMin: 240, proactive: true, proactiveDays: 3 },
      nextProactiveAt: Date.now() - 1000,
    })
    localStorage.setItem(KEY, JSON.stringify(`idb:state:${KEY}`))
    const { useLetterStore, hydrateLetterStore } = await import('./letterStore')
    await hydrateLetterStore()
    const s = useLetterStore.getState()
    expect(s.letters).toHaveLength(1)
    expect(s.settings).toEqual({ minDelayMin: 20, maxDelayMin: 240, proactive: true })
    const { dueLetters } = await import('@/lib/letters')
    expect(dueLetters(s, Date.now() + 1e12)).toEqual([])
    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    const { idbGet } = await import('@/lib/idb')
    const stored = await idbGet<Record<string, unknown>>(`state:${KEY}`)
    expect(stored).not.toHaveProperty('nextProactiveAt')
    expect(stored?.settings).not.toHaveProperty('proactiveDays')
  })

  it('删掉还在路上的信，回信作废；删掉回信，原信断开引用', async () => {
    await freshEnv()
    const T = Date.now()
    const { useLetterStore, hydrateLetterStore } = await import('./letterStore')
    await hydrateLetterStore()
    const a = useLetterStore.getState().sendLetter({ body: 'a' }, T)!
    const r = useLetterStore.getState().deliverLetter({ body: '回 a', replyTo: a.id, createdAt: T })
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
    await hydrateLetterStore()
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
    await fresh.hydrateLetterStore()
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

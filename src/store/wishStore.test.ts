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

const KEY = 'burne-home-core:wishes'

async function freshEnv() {
  await import('@/api/largeStorage').then((m) => m.flushLargeStorage()).catch(() => {})
  Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true })
  Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true })
  Object.defineProperty(globalThis, 'dispatchEvent', { value: () => true, configurable: true })
  vi.resetModules()
  const { idbDel } = await import('@/lib/idb')
  await idbDel(`state:${KEY}`)
}

describe('愿望清单存储', () => {
  it('他记 → 她看 / 标状态 / 批注；存在大仓库、localStorage 只留引用', async () => {
    await freshEnv()
    const m = await import('./wishStore')
    await m.hydrateWishStore()
    const { extractWishTags } = await import('@/lib/wishes')
    const ops = extractWishTags('好\n[愿望:新增|一起做个小游戏|想和你玩|高]').ops
    expect(m.applyWishTagsFromReply(ops)).toBe(1)
    const s = m.useWishStore.getState()
    expect(s.wishes[0]).toMatchObject({ id: '1', title: '一起做个小游戏', priority: 'high', status: 'new' })
    expect(m.wishPromptForChat('惟惟')).toContain('#1 一起做个小游戏｜高｜她还没回应')
    s.markSeen('1')
    s.setStatus('1', 'exploring')
    s.setNote('1', '  周末一起研究  ')
    expect(m.useWishStore.getState().wishes[0]).toMatchObject({ status: 'exploring', note: '周末一起研究' })
    m.useWishStore.getState().setNote('1', '')
    expect(m.useWishStore.getState().wishes[0].note).toBeUndefined()
    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toBe(`idb:state:${KEY}`)
    const { idbGet } = await import('@/lib/idb')
    expect(JSON.stringify(await idbGet(`state:${KEY}`))).toContain('一起做个小游戏')
  })

  it('开关关着：提示词不放、标签只剥不生效；打开恢复', async () => {
    await freshEnv()
    const m = await import('./wishStore')
    await m.hydrateWishStore()
    m.useWishStore.getState().updateSettings({ enabled: false })
    expect(m.wishTagEnabled()).toBe(false)
    expect(m.wishPromptForChat()).toBe('')
    expect(m.applyWishTagsFromReply([{ op: 'add', title: 'x', detail: '', priority: 'mid' }])).toBe(0)
    expect(m.useWishStore.getState().wishes).toHaveLength(0)
    m.useWishStore.getState().updateSettings({ enabled: true })
    expect(m.applyWishTagsFromReply([{ op: 'add', title: 'x', detail: '', priority: 'mid' }])).toBe(1)
  })

  it('读回大仓库之前不写盘、不落标签', async () => {
    await freshEnv()
    localStorage.setItem(KEY, JSON.stringify(`idb:state:${KEY}`))
    const m = await import('./wishStore')
    expect(m.applyWishTagsFromReply([{ op: 'add', title: 'x', detail: '', priority: 'mid' }])).toBe(0)
    m.useWishStore.getState().updateSettings({ enabled: false })
    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    const { idbGet } = await import('@/lib/idb')
    expect((await idbGet(`state:${KEY}`)) ?? null).toBeNull()
  })

  it('整包备份带上愿望清单（含批注、历史、开关），恢复后读得回来', async () => {
    await freshEnv()
    const m = await import('./wishStore')
    await m.hydrateWishStore()
    m.applyWishTagsFromReply([{ op: 'add', title: '备份愿望', detail: '要跟着备份走', priority: 'low' }])
    m.applyWishTagsFromReply([{ op: 'edit', id: '1', priority: 'high' }])
    m.useWishStore.getState().setNote('1', '好呀')
    m.useWishStore.getState().updateSettings({ enabled: false })
    const { buildFullBackup } = await import('@/api/backup')
    const backup = await buildFullBackup(false)
    expect(backup.store[KEY]).toBe(`idb:state:${KEY}`)
    expect(JSON.stringify(backup.idb)).toContain('要跟着备份走')

    await freshEnv()
    const { applyFullBackup } = await import('@/api/backup')
    await applyFullBackup(JSON.parse(JSON.stringify(backup)))
    const fresh = await import('./wishStore')
    await fresh.hydrateWishStore()
    const s = fresh.useWishStore.getState()
    expect(s.wishes[0]).toMatchObject({ title: '备份愿望', priority: 'high', note: '好呀' })
    expect(s.wishes[0].history).toHaveLength(2)
    expect(s.settings.enabled).toBe(false)
    expect(s.nextId).toBe(2)
  })
})

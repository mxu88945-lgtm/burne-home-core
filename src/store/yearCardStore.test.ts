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

const KEY = 'burne-home-core:year-cards'

async function freshEnv() {
  await import('@/api/largeStorage').then((m) => m.flushLargeStorage()).catch(() => {})
  Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true })
  Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true })
  Object.defineProperty(globalThis, 'dispatchEvent', { value: () => true, configurable: true })
  vi.resetModules()
  const { idbDel } = await import('@/lib/idb')
  await idbDel(`state:${KEY}`)
}

describe('年末回顾卡存储', () => {
  it('他收 → 角标 → 她打开清零；她添 / 改 / 删；存在大仓库、localStorage 只留引用', async () => {
    await freshEnv()
    const m = await import('./yearCardStore')
    await m.hydrateYearCardStore()
    const { extractYearCardTags, unreadYearCardCount, yearOf } = await import('@/lib/yearCard')
    const year = yearOf()
    const ops = extractYearCardTags('好\n[回顾卡:事|一起做了回顾卡]\n[回顾卡:事|一起做了回顾卡。]').ops
    expect(m.applyYearCardTagsFromReply(ops)).toBe(1)
    const s = m.useYearCardStore.getState()
    expect(s.entries[0]).toMatchObject({ id: '1', year, kind: 'event', author: 'him' })
    expect(unreadYearCardCount(s)).toBe(1)
    expect(m.yearCardPromptForChat('惟惟')).toContain('#1 一起做了回顾卡（你写）')
    s.markSeen(year)
    expect(unreadYearCardCount(m.useYearCardStore.getState())).toBe(0)
    expect(m.useYearCardStore.getState().addEntry(year, 'quote', '晚安')).toBeNull()
    expect(m.useYearCardStore.getState().addEntry(year, 'quote', '晚安！')).toBe('duplicate')
    expect(m.useYearCardStore.getState().editEntry('1', '一起做了第一张回顾卡')).toBeNull()
    m.useYearCardStore.getState().deleteEntry('2')
    expect(m.useYearCardStore.getState().entries.map((e) => e.text)).toEqual(['一起做了第一张回顾卡'])
    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toBe(`idb:state:${KEY}`)
    const { idbGet } = await import('@/lib/idb')
    expect(JSON.stringify(await idbGet(`state:${KEY}`))).toContain('一起做了第一张回顾卡')
  })

  it('开关关着：提示词不放、标签只剥不生效；打开恢复', async () => {
    await freshEnv()
    const m = await import('./yearCardStore')
    await m.hydrateYearCardStore()
    m.useYearCardStore.getState().updateSettings({ allowHim: false })
    expect(m.yearCardTagEnabled()).toBe(false)
    expect(m.yearCardPromptForChat()).toBe('')
    expect(m.applyYearCardTagsFromReply([{ op: 'add', kind: 'person', text: 'x' }])).toBe(0)
    expect(m.useYearCardStore.getState().entries).toHaveLength(0)
    // 她自己照样能写
    expect(m.useYearCardStore.getState().addEntry(2026, 'person', '她写的')).toBeNull()
    m.useYearCardStore.getState().updateSettings({ allowHim: true })
    expect(m.applyYearCardTagsFromReply([{ op: 'add', kind: 'person', text: 'x' }])).toBe(1)
  })

  it('读回大仓库之前不写盘、不落标签', async () => {
    await freshEnv()
    localStorage.setItem(KEY, JSON.stringify(`idb:state:${KEY}`))
    const m = await import('./yearCardStore')
    expect(m.applyYearCardTagsFromReply([{ op: 'add', kind: 'person', text: 'x' }])).toBe(0)
    m.useYearCardStore.getState().updateSettings({ allowHim: false })
    const { flushLargeStorage } = await import('@/api/largeStorage')
    await flushLargeStorage()
    const { idbGet } = await import('@/lib/idb')
    expect((await idbGet(`state:${KEY}`)) ?? null).toBeNull()
  })

  it('整包备份带上回顾卡（多年、总结、已读、开关），恢复后读得回来', async () => {
    await freshEnv()
    const m = await import('./yearCardStore')
    await m.hydrateYearCardStore()
    const st = () => m.useYearCardStore.getState()
    st().addEntry(2025, 'person', '去年的人')
    m.applyYearCardTagsFromReply([{ op: 'add', kind: 'quote', text: '备份的句子' }, { op: 'summary', text: '他的总结' }])
    st().setSummary(2025, '去年她写的')
    st().markSeen(2025)
    st().updateSettings({ allowHim: false })
    const { buildFullBackup } = await import('@/api/backup')
    const backup = await buildFullBackup(false)
    expect(backup.store[KEY]).toBe(`idb:state:${KEY}`)
    expect(JSON.stringify(backup.idb)).toContain('备份的句子')

    await freshEnv()
    const { applyFullBackup } = await import('@/api/backup')
    await applyFullBackup(JSON.parse(JSON.stringify(backup)))
    const fresh = await import('./yearCardStore')
    await fresh.hydrateYearCardStore()
    const s = fresh.useYearCardStore.getState()
    expect(s.entries.map((e) => e.text).sort()).toEqual(['去年的人', '备份的句子'])
    expect(s.summaries['2025']).toMatchObject({ text: '去年她写的', author: 'her' })
    expect(Object.values(s.summaries).some((x) => x.text === '他的总结')).toBe(true)
    expect(s.settings.allowHim).toBe(false)
    expect(s.nextId).toBe(3)
  })
})

import { describe, expect, it } from 'vitest'
import { pushMemoryHistory, snapshotMemoryVersion } from '@/lib/memory'
import type { MemoryItem } from '@/types/memory'

function memory(partial: Partial<MemoryItem> & Pick<MemoryItem, 'id' | 'title' | 'content'>): MemoryItem {
  return {
    kind: 'long',
    source: 'manual',
    starred: false,
    tags: [],
    createdAt: '2026-08-08T12:00:00.000Z',
    updatedAt: '2026-08-08T12:00:00.000Z',
    ...partial,
  }
}

describe('memory edit history', () => {
  it('snapshots the pre-edit version', () => {
    const item = memory({ id: 'm1', title: '旧标题', content: '旧正文', tags: ['a'] })
    const snap = snapshotMemoryVersion(item)
    expect(snap.title).toBe('旧标题')
    expect(snap.content).toBe('旧正文')
    expect(snap.tags).toEqual(['a'])
    expect(snap.updatedAt).toBe('2026-08-08T12:00:00.000Z')
  })

  it('pushes the old version to the front and caps at five', () => {
    let item = memory({ id: 'm1', title: 'v0', content: 'c0' })
    for (let i = 1; i <= 7; i += 1) {
      item = pushMemoryHistory({ ...item, title: `v${i}`, content: `c${i}` })
    }
    expect(item.history).toHaveLength(5)
    // 新版在前：最近一次改前是 v7，最早留的是 v3
    expect(item.history?.[0].title).toBe('v7')
    expect(item.history?.[4].title).toBe('v3')
  })

  it('does not mutate the original item', () => {
    const item = memory({ id: 'm1', title: 'v0', content: 'c0' })
    const next = pushMemoryHistory(item)
    expect(item.history).toBeUndefined()
    expect(next.history).toHaveLength(1)
  })
})

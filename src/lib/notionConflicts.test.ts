import { describe, expect, it } from 'vitest'
import { detectNotionConflicts } from '@/lib/notionConflicts'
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

describe('notion conflict detection', () => {
  it('flags both-changed when the same page differs on both sides', () => {
    const found = detectNotionConflicts(
      [memory({ id: 'l1', title: '喜欢的歌', content: '本地版本', notionPageId: 'p1' })],
      [memory({ id: 'r1', title: '喜欢的歌', content: 'Notion 版本', notionPageId: 'p1' })],
    )
    expect(found).toHaveLength(1)
    expect(found[0].kind).toBe('both-changed')
    expect(found[0].local?.content).toBe('本地版本')
    expect(found[0].remote?.content).toBe('Notion 版本')
  })

  it('matches by title when there is no page id', () => {
    const found = detectNotionConflicts(
      [memory({ id: 'l1', title: '喜欢的歌', content: '本地版本' })],
      [memory({ id: 'r1', title: '喜欢的歌', content: 'Notion 版本' })],
    )
    expect(found).toHaveLength(1)
    expect(found[0].kind).toBe('both-changed')
  })

  it('reports remote-only items and locally-deleted-remotely items', () => {
    const found = detectNotionConflicts(
      [
        memory({ id: 'l1', title: '两边一样', content: '同', notionPageId: 'p1' }),
        memory({ id: 'l2', title: '那边删了', content: 'x', notionPageId: 'p2' }),
      ],
      [
        memory({ id: 'r1', title: '两边一样', content: '同', notionPageId: 'p1' }),
        memory({ id: 'r2', title: '只在那边', content: 'y' }),
      ],
    )
    expect(found.map((f) => f.kind).sort()).toEqual([
      'local-deleted-remotely',
      'remote-only',
    ])
  })

  it('reports nothing when both sides agree', () => {
    const found = detectNotionConflicts(
      [memory({ id: 'l1', title: '一致', content: '同', notionPageId: 'p1' })],
      [memory({ id: 'r1', title: '一致', content: '同', notionPageId: 'p1' })],
    )
    expect(found).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { checkMemoryHealth } from '@/lib/memoryHealth'
import type { MemoryItem } from '@/types/memory'

const now = new Date('2026-08-09T12:00:00.000Z')

function memory(partial: Partial<MemoryItem> & Pick<MemoryItem, 'id' | 'title' | 'content'>): MemoryItem {
  return {
    kind: 'long',
    source: 'manual',
    starred: false,
    tags: [],
    createdAt: '2024-08-08T12:00:00.000Z',
    updatedAt: '2024-08-08T12:00:00.000Z',
    ...partial,
  }
}

describe('memory health check', () => {
  it('flags long-term memories untouched for over two years', () => {
    const found = checkMemoryHealth(
      [
        memory({ id: 'old', title: '两年前的事', content: 'x' }),
        memory({ id: 'fresh', title: '最近的', content: 'x', updatedAt: '2026-08-01T12:00:00.000Z' }),
      ],
      now,
    )
    expect(found.map((f) => f.memory.id)).toEqual(['old'])
    expect(found[0].ageDays).toBeGreaterThanOrEqual(730)
  })

  it('uses lastUsedAt when the memory was recalled recently', () => {
    const found = checkMemoryHealth(
      [
        memory({
          id: 'used',
          title: '写下很久但最近被想起',
          content: 'x',
          lastUsedAt: '2026-08-08T12:00:00.000Z',
        }),
      ],
      now,
    )
    expect(found).toEqual([])
  })

  it('skips starred, short-term, archived, and superseded memories', () => {
    const found = checkMemoryHealth(
      [
        memory({ id: 'star', title: '标星', content: 'x', starred: true }),
        memory({ id: 'short', title: '短期', content: 'x', kind: 'short' }),
        memory({ id: 'arc', title: '归档', content: 'x', archivedAt: '2026-01-01T00:00:00.000Z' }),
        memory({ id: 'sup', title: '被取代', content: 'x', supersededById: 'new' }),
      ],
      now,
    )
    expect(found).toEqual([])
  })
})

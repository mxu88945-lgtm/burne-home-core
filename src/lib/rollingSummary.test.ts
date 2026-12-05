import { describe, expect, it } from 'vitest'
import { buildMemoryTimeline, buildRollingSummaryPrompt } from '@/lib/rollingSummary'
import type { MemoryItem } from '@/types/memory'

const now = new Date('2026-08-09T12:00:00.000Z')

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

describe('memory timeline', () => {
  it('groups memories by day, newest day first', () => {
    const days = buildMemoryTimeline(
      [
        memory({ id: 'a', title: '八月八日的事', content: 'a', createdAt: '2026-08-08T10:00:00.000Z' }),
        memory({ id: 'b', title: '八月九日的事', content: 'b', createdAt: '2026-08-09T09:00:00.000Z' }),
        memory({ id: 'c', title: '八月八日另一件', content: 'c', createdAt: '2026-08-08T18:00:00.000Z' }),
      ],
      now,
    )
    expect(days.map((d) => d.day)).toEqual(['2026-08-09', '2026-08-08'])
    expect(days[1].items.map((m) => m.id)).toEqual(['a', 'c'])
  })

  it('excludes deleted, superseded, archived, and expired memories', () => {
    const days = buildMemoryTimeline(
      [
        memory({ id: 'ok', title: '在的', content: 'ok' }),
        memory({ id: 'del', title: '删了', content: 'x', deletedAt: '2026-08-08T00:00:00.000Z' }),
        memory({ id: 'sup', title: '被取代', content: 'x', supersededById: 'new' }),
        memory({ id: 'arc', title: '归档了', content: 'x', archivedAt: '2026-08-08T00:00:00.000Z' }),
        memory({ id: 'exp', title: '过期了', content: 'x', kind: 'short', expiresAt: '2026-08-08T00:00:00.000Z' }),
      ],
      now,
    )
    expect(days.flatMap((d) => d.items.map((m) => m.id))).toEqual(['ok'])
  })

  it('builds a six-section prompt from the timeline', () => {
    const prompt = buildRollingSummaryPrompt(
      [memory({ id: 'a', title: '标题', content: '内容', createdAt: '2026-08-08T10:00:00.000Z' })],
      now,
    )
    expect(prompt).toContain('身份与关系')
    expect(prompt).toContain('情感脉络')
    expect(prompt).toContain('2026-08-08')
    expect(prompt).toContain('标题')
  })
})

import { describe, expect, it } from 'vitest'
import { buildCompactionTranscript } from '@/lib/contextCompression'
import { memoryDate } from '@/lib/memory'
import { recallMemories } from '@/lib/memoryRecall'
import { buildRecentStateNote } from '@/lib/memoryTags'
import { stripTurnContext } from '@/lib/promptTail'
import { buildMemoryTimeline } from '@/lib/rollingSummary'
import type { ChatMsg } from '@/store/chatStore'
import type { MemoryItem } from '@/types/memory'
import { tlAbsolutizeRelative, tlHistoryDayMarkers, tlMemoryDateText, tlRecallTime } from '@/lib/timeLabels'

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()
const NOW = at(7, 18, 49)
const iso = (ts: number) => new Date(ts).toISOString()
const mem = (over: Partial<MemoryItem>): MemoryItem => ({ id: 'm', title: '闪到腰', content: '12月6日早上闪到腰', kind: 'long', source: 'auto', starred: false, tags: ['闪到腰'], createdAt: iso(at(6, 9)), updatedAt: iso(at(6, 9)), ...over })
const history: ChatMsg[] = [
  { id: 'a', role: 'me', text: '早上闪到腰了，好疼', ts: at(6, 8, 5) },
  { id: 'b', role: 'companion', text: '快坐下别动。', ts: at(6, 8, 6) },
  { id: 'c', role: 'me', text: '好多了', ts: at(6, 21) },
  { id: 'd', role: 'companion', text: '早安。', ts: at(7, 9) },
  { id: 'e', role: 'me', text: '下班了', ts: at(7, 18, 49) },
] as ChatMsg[]

describe('0.8.6 记忆时间标记', () => {
  it('memory dates: happenedAt → createdAt → notion unknown', () => {
    expect(memoryDate(mem({ happenedAt: iso(at(6, 8, 5)) }))).toMatchObject({ start: at(6, 8, 5), source: 'given' })
    expect(memoryDate(mem({}))).toMatchObject({ start: at(6, 9), source: 'recorded' })
    expect(tlMemoryDateText(memoryDate(mem({ source: 'notion' })))).toBe('日期未知')
  })

  it('recalled memories carry an absolute date and a relative label', () => {
    const out = recallMemories({ query: '闪到腰的地方还疼', scope: 'chat', memories: [mem({ happenedAt: iso(at(6, 8, 5)) })], now: new Date(NOW) })
    expect(out.text).toMatch(/· \[(?:核心|长期|近期)\] \[12月6日 周[日一二三四五六]·昨天\] 闪到腰：12月6日早上闪到腰/)
  })

  it('recent state rows, compaction transcript and history markers are dated', () => {
    const note = buildRecentStateNote(history, new Set(['e']), '惟惟', NOW)
    expect(note).toContain(`[${tlRecallTime(at(6, 8, 5), NOW)}] 惟惟：早上闪到腰了`)
    const transcript = buildCompactionTranscript(history).split('\n')
    expect(transcript[1]).toMatch(/^〔12月6日 .+ 08:05〕用户：早上闪到腰了/)
    expect(transcript[2]).toMatch(/^角色：/)
    expect(transcript[4]).toMatch(/^〔12月7日 .+ 09:00〕角色：早安/)
    const markers = tlHistoryDayMarkers(history.map((m) => ({ m, role: m.role === 'me' ? 'user' : 'assistant', createdAt: m.ts })))
    expect([...markers.keys()].map((row) => row.m.id)).toEqual(['a', 'e'])
    expect(stripTurnContext('〔12月7日 周一 18:49〕\n嗯，下班了？')).toBe('嗯，下班了？')
  })

  it('timeline groups by the day it happened; relative words absolutized', () => {
    const days = buildMemoryTimeline([mem({ id: 'x', happenedAt: iso(at(6, 8)), createdAt: iso(at(7, 10)) })], new Date(NOW))
    expect(days[0].day).toBe('2026-12-06')
    expect(tlAbsolutizeRelative('她今天早上闪到腰', at(6, 9))).toBe('她12月6日早上闪到腰')
  })
})

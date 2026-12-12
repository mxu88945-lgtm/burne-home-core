import { describe, expect, it } from 'vitest'
import {
  API_HISTORY_TOKEN_BUDGET,
  AUTO_COMPACT_KEEP,
  buildApiHistoryWindow,
  estimateHistoryTokens,
  selectCompactionBatch,
  shouldAutoCompact,
} from '@/lib/contextCompression'
import type { ChatMsg } from '@/store/chatStore'

function msg(id: string, role: ChatMsg['role'], text: string): ChatMsg {
  return { id, role, text, at: '12:00' }
}

describe('context compression', () => {
  it('keeps a bounded, user-starting API window', () => {
    const history = Array.from({ length: 80 }, (_, i) =>
      msg(String(i), i % 2 === 0 ? 'me' : 'companion', '这是一段较长的历史内容。'.repeat(80)),
    )
    const result = buildApiHistoryWindow(history)
    expect(result.messages.length).toBeLessThanOrEqual(96)
    expect(result.messages[0]?.role).toBe('me')
    expect(result.estimatedTokens).toBeLessThanOrEqual(API_HISTORY_TOKEN_BUDGET)
    expect(result.omitted).toBeGreaterThan(0)
  })

  it('continues after the last covered message and preserves recent turns', () => {
    const history = Array.from({ length: 150 }, (_, i) =>
      msg(String(i), i % 2 === 0 ? 'me' : 'companion', `第 ${i} 轮`),
    )
    const batch = selectCompactionBatch(
      history,
      { text: '旧摘要', coveredThroughId: '15', updatedAt: '', version: 1 },
      AUTO_COMPACT_KEEP,
    )
    expect(batch[0]?.id).toBe('16')
    expect(batch[batch.length - 1]?.id).toBe('53')
    expect(estimateHistoryTokens(history)).toBeGreaterThan(0)
  })
  it('waits for 240 messages not yet in the archive, like 顾祁砚', () => {
    const history = Array.from({ length: 300 }, (_, i) =>
      msg(String(i), i % 2 === 0 ? 'me' : 'companion', `第 ${i} 轮`),
    )
    expect(shouldAutoCompact(history.slice(0, 239))).toBe(false)
    expect(shouldAutoCompact(history.slice(0, 240))).toBe(true)
    const summary = { text: '档案', coveredThroughId: '143', updatedAt: '', version: 1 }
    expect(shouldAutoCompact(history, summary)).toBe(false)
  })
  it('0.8.12 keeps the window start fixed for many turns so prompt caching hits', () => {
    const all = Array.from({ length: 400 }, (_, i) =>
      msg(String(i), i % 2 === 0 ? 'me' : 'companion', '今天也想和你多说几句话。'.repeat(12)),
    )
    const starts: string[] = []
    for (let n = 120; n <= 300; n += 2) starts.push(buildApiHistoryWindow(all.slice(0, n)).messages[0].id)
    const changes = starts.filter((id, i) => i > 0 && id !== starts[i - 1]).length
    // 90 轮里起点最多挪几次（老算法几乎每轮都挪）
    expect(changes).toBeLessThan(starts.length / 4)
    for (let n = 120; n <= 300; n += 7) {
      const r = buildApiHistoryWindow(all.slice(0, n))
      expect(r.estimatedTokens).toBeLessThanOrEqual(API_HISTORY_TOKEN_BUDGET)
      expect(r.messages[0].role).toBe('me')
      expect(r.messages[r.messages.length - 1].id).toBe(String(n - 1))
    }
  })
})

describe('0.8.13 big attachment stays in window', () => {
  it('keeps a 65KB file message after a few later turns', async () => {
    const { buildApiHistoryWindow } = await import('./contextCompression')
    const big = '角色卡内容'.repeat(13000)
    const msgs = [
      { id: 'a', role: 'me', text: '你好', at: 1 },
      { id: 'b', role: 'companion', text: '嗯', at: 2 },
      { id: 'f', role: 'me', text: '已经写好了', at: 3, file: { name: 'card.json', size: 65000, url: 'data:', text: big } },
      { id: 'c', role: 'companion', text: '好', at: 4 },
      { id: 'd', role: 'me', text: '你看不见文件吗', at: 5 },
    ] as never
    const w = buildApiHistoryWindow(msgs)
    expect(w.messages.some((m: { id: string }) => m.id === 'f')).toBe(true)
  })
})

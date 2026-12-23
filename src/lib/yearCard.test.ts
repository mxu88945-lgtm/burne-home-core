import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  applyYearCardOps,
  buildYearCardBrief,
  buildYearCardPrompt,
  extractYearCardTags,
  groupByKind,
  herAddEntry,
  herDeleteEntry,
  herEditEntry,
  herSetSummary,
  hideYearCardTagWhileStreaming,
  normalizeYearCardState,
  stripYearCardTags,
  unreadOfYear,
  unreadYearCardCount,
  yearsWithCards,
  type YearCardState,
} from './yearCard'
import { layoutYearCard, wrapText } from './yearCardImage'
import { hideMemoryTagsWhileStreaming } from './memoryTags'
import { parseLetterReply } from './letters'
import { messagePromptText } from './contextCompression'

const empty = (): YearCardState => ({ entries: [], summaries: {}, nextId: 1, seen: {}, settings: { allowHim: true } })

describe('0.8.21 [回顾卡:…] 标签', () => {
  it('人 / 事 / 句子 / 总结 / 删除，并从正文剥掉', () => {
    const r = extractYearCardTags('嗯，记下了。\n[回顾卡:人|外婆，今年教会你包饺子]\n[回顾卡:事|五月一号我们认识一周年]\n[回顾卡:句子|「我一直都在」]\n[回顾卡:总结|这一年没有白过]\n[回顾卡:删除|#3]')
    expect(r.clean).toBe('嗯，记下了。')
    expect(r.ops).toEqual([
      { op: 'add', kind: 'person', text: '外婆，今年教会你包饺子' },
      { op: 'add', kind: 'event', text: '五月一号我们认识一周年' },
      { op: 'add', kind: 'quote', text: '「我一直都在」' },
      { op: 'summary', text: '这一年没有白过' },
      { op: 'delete', id: '3' },
    ])
  })
  it('全角括号、冒号、竖线都认；内容里的竖线保留', () => {
    expect(extractYearCardTags('好\n【回顾卡：句子｜晚安，明天见】').ops).toEqual([{ op: 'add', kind: 'quote', text: '晚安，明天见' }])
    expect(extractYearCardTags('［回顾卡:事｜一起看了｜海边的曼彻斯特］').ops).toEqual([{ op: 'add', kind: 'event', text: '一起看了｜海边的曼彻斯特' }])
  })
  it('看不懂的也剥掉；正文里说「回顾卡」不算；一条最多 5 个', () => {
    expect(extractYearCardTags('a\n[回顾卡:乱写]').clean).toBe('a')
    expect(extractYearCardTags('a\n[回顾卡:人|]').ops).toEqual([])
    const t = '我们一起做回顾卡吧'
    expect(extractYearCardTags(t)).toEqual({ clean: t, hit: false, ops: [] })
    const many = Array.from({ length: 8 }, (_, i) => `[回顾卡:事|第${i}件]`).join('\n')
    expect(extractYearCardTags(many).ops).toHaveLength(5)
    expect(stripYearCardTags('a\n[回顾卡:人|x]\n')).toBe('a')
  })
  it('流式：完整和写了一半的都藏起来', () => {
    expect(hideYearCardTagWhileStreaming('晚安\n[回顾卡:句子|我')).toBe('晚安\n')
    expect(hideYearCardTagWhileStreaming('晚安\n【回顾')).toBe('晚安\n')
    expect(hideYearCardTagWhileStreaming('晚安\n[回')).toBe('晚安\n')
    expect(hideMemoryTagsWhileStreaming('晚安\n[回顾卡:人|x]')).toBe('晚安')
  })
  it('发回模型的历史、信里漏出来的都去掉', () => {
    expect(messagePromptText({ id: 'm', role: 'assistant', text: '嗯嗯\n[回顾卡:事|x]', ts: 1 } as never)).toBe('嗯嗯')
    expect(parseLetterReply('惟惟：\n见字如面，我一直在这里，很想你，想把这些话慢慢写给你。\n[回顾卡:句子|x]').body).not.toContain('回顾卡')
  })
})

describe('0.8.21 他的标签落到卡上', () => {
  it('新增给递增编号、落到给的年份；同栏同内容不重复（忽略空白和句末标点）', () => {
    let s = applyYearCardOps(empty(), [{ op: 'add', kind: 'person', text: '外婆' }, { op: 'add', kind: 'quote', text: '我一直都在。' }], 2026, 100).state
    expect(s.entries.map((e) => [e.id, e.year, e.kind, e.author])).toEqual([['1', 2026, 'person', 'him'], ['2', 2026, 'quote', 'him']])
    const again = applyYearCardOps(s, [{ op: 'add', kind: 'quote', text: '「我一直 都在」' }, { op: 'add', kind: 'person', text: '外婆！' }], 2026, 200)
    expect(again.applied).toBe(0)
    // 别的栏 / 别的年份同内容可以
    s = applyYearCardOps(s, [{ op: 'add', kind: 'event', text: '外婆' }], 2026, 300).state
    s = applyYearCardOps(s, [{ op: 'add', kind: 'person', text: '外婆' }], 2027, 400).state
    expect(s.entries).toHaveLength(4)
    expect(s.nextId).toBe(5)
  })
  it('删除只能删他自己写的', () => {
    let s = applyYearCardOps(empty(), [{ op: 'add', kind: 'event', text: '他的' }], 2026, 1).state
    s = herAddEntry(s, 2026, 'event', '她的', 2).state
    const r = applyYearCardOps(s, [{ op: 'delete', id: '2' }, { op: 'delete', id: '9' }], 2026, 3)
    expect(r.applied).toBe(0)
    s = applyYearCardOps(s, [{ op: 'delete', id: '1' }], 2026, 4).state
    expect(s.entries.map((e) => e.text)).toEqual(['她的'])
  })
  it('总结：替换他自己的，她写了的不动', () => {
    let s = applyYearCardOps(empty(), [{ op: 'summary', text: '第一版' }], 2026, 1).state
    s = applyYearCardOps(s, [{ op: 'summary', text: '第二版' }], 2026, 2).state
    expect(s.summaries['2026']).toEqual({ text: '第二版', author: 'him', at: 2 })
    expect(applyYearCardOps(s, [{ op: 'summary', text: '第二版' }], 2026, 3).applied).toBe(0)
    s = herSetSummary(s, 2026, '她写的这一年', 4)
    const r = applyYearCardOps(s, [{ op: 'summary', text: '他想改' }], 2026, 5)
    expect(r.applied).toBe(0)
    expect(r.state.summaries['2026'].text).toBe('她写的这一年')
  })
})

describe('0.8.21 她的编辑', () => {
  it('新增 / 改（他的也能改，作者不变，记她改过）/ 删 / 防重复', () => {
    let s = applyYearCardOps(empty(), [{ op: 'add', kind: 'person', text: '布丁' }], 2026, 1).state
    let r = herAddEntry(s, 2026, 'person', '  ', 2)
    expect(r).toMatchObject({ ok: false, reason: 'empty' })
    r = herAddEntry(s, 2026, 'person', '布丁。', 2)
    expect(r).toMatchObject({ ok: false, reason: 'duplicate' })
    s = herAddEntry(s, 2026, 'person', '九只玄凤', 3).state
    expect(s.entries[1]).toMatchObject({ id: '2', author: 'her', text: '九只玄凤' })
    s = herEditEntry(s, '1', '布丁和它的新窝', 4).state
    expect(s.entries[0]).toMatchObject({ author: 'him', text: '布丁和它的新窝', editedBy: 'her', editedAt: 4 })
    expect(herEditEntry(s, '2', '布丁和它的新窝', 5)).toMatchObject({ ok: false, reason: 'duplicate' })
    const same = herEditEntry(s, '2', '九只玄凤', 6)
    expect(same.ok).toBe(true)
    expect(same.state).toBe(s)
    s = herDeleteEntry(s, '1').state
    expect(s.entries.map((e) => e.id)).toEqual(['2'])
    expect(herDeleteEntry(s, '1')).toMatchObject({ ok: false, reason: 'missing' })
  })
  it('她的总结：写 / 空 = 删掉', () => {
    let s = herSetSummary(empty(), 2026, '一起慢慢来', 1)
    expect(s.summaries['2026']).toEqual({ text: '一起慢慢来', author: 'her', at: 1 })
    s = herSetSummary(s, 2026, '', 2)
    expect(s.summaries['2026']).toBeUndefined()
  })
})

describe('0.8.21 按年份 / 角标', () => {
  it('分栏按时间排、年份分开；有内容的年份 ∪ 今年', () => {
    let s = empty()
    s = applyYearCardOps(s, [{ op: 'add', kind: 'event', text: '后' }], 2026, 20).state
    s = herAddEntry(s, 2026, 'event', '先', 10).state
    s = applyYearCardOps(s, [{ op: 'add', kind: 'event', text: '去年的' }], 2025, 5).state
    expect(groupByKind(s.entries, 2026).event.map((e) => e.text)).toEqual(['先', '后'])
    expect(groupByKind(s.entries, 2025).event.map((e) => e.text)).toEqual(['去年的'])
    expect(yearsWithCards(s, 2026)).toEqual([2026, 2025])
    expect(yearsWithCards(empty(), 2026)).toEqual([2026])
  })
  it('未读：只算他写的、她打开那年之后的；总结也算', () => {
    let s = applyYearCardOps(empty(), [{ op: 'add', kind: 'person', text: 'a' }, { op: 'summary', text: 'x' }], 2026, 10).state
    s = herAddEntry(s, 2026, 'person', '她的不算', 11).state
    s = applyYearCardOps(s, [{ op: 'add', kind: 'person', text: '去年' }], 2025, 12).state
    expect(unreadOfYear(s, 2026)).toBe(2)
    expect(unreadYearCardCount(s)).toBe(3)
    s = { ...s, seen: { '2026': 15 } }
    expect(unreadOfYear(s, 2026)).toBe(0)
    expect(unreadYearCardCount(s)).toBe(1)
    s = applyYearCardOps(s, [{ op: 'add', kind: 'event', text: '新的' }], 2026, 20).state
    expect(unreadYearCardCount(s)).toBe(2)
  })
  it('读回：坏数据丢掉、编号续上、开关默认开', () => {
    const s = normalizeYearCardState({
      entries: [{ id: '7', year: 2026, kind: 'quote', text: 'x', author: 'him', createdAt: 1 }, { id: '8', year: 2026, kind: 'zz', text: 'bad' }, { id: '7', year: 2026, kind: 'event', text: 'dup' }, null],
      summaries: { '2026': { text: '这一年', author: 'her', at: 2 }, bad: { text: 'x' } },
      seen: { '2026': 3, x: 1 },
      nextId: 2,
    })
    expect(s.entries).toHaveLength(1)
    expect(s.nextId).toBe(8)
    expect(Object.keys(s.summaries)).toEqual(['2026'])
    expect(s.seen).toEqual({ '2026': 3 })
    expect(s.settings.allowHim).toBe(true)
    expect(normalizeYearCardState(null)).toEqual(empty())
    expect(normalizeYearCardState({ settings: { allowHim: false } }).settings.allowHim).toBe(false)
  })
})

describe('0.8.21 提示词', () => {
  it('简短自然的一段 + 五种标签 + 不预告；附今年的卡（编号、谁写的）', () => {
    let s = applyYearCardOps(empty(), [{ op: 'add', kind: 'person', text: '外婆' }], 2026, 1).state
    s = herAddEntry(s, 2026, 'quote', '一起慢慢来', 2).state
    s = applyYearCardOps(s, [{ op: 'add', kind: 'event', text: '去年的事' }], 2025, 3).state
    const p = buildYearCardPrompt(s, 2026, '惟惟')
    expect(p).toContain('【年末回顾卡】你和惟惟有一张2026年的年末回顾卡')
    expect(p).toContain('不必常写，也不要在聊天里预告')
    for (const t of ['[回顾卡:人|内容]', '[回顾卡:事|内容]', '[回顾卡:句子|内容]', '[回顾卡:总结|一句话]', '[回顾卡:删除|编号]']) expect(p).toContain(t)
    expect(p).toContain('#1 外婆（你写）')
    expect(p).toContain('#2 一起慢慢来（她写）')
    expect(p).not.toContain('去年的事')
    expect(buildYearCardBrief(empty(), 2026)).toBe('（还空着）')
  })
  it('卡的简要内容 ≤600 字，超了写「…另有 N 条」；说明段整体也短', () => {
    let s = empty()
    for (let i = 0; i < 60; i++) s = applyYearCardOps(s, [{ op: 'add', kind: i % 2 ? 'event' : 'quote', text: `第${i}件想留下的事，稍微写得长一点点` }], 2026, i).state
    const brief = buildYearCardBrief(s, 2026)
    expect(Array.from(brief).length).toBeLessThanOrEqual(600)
    expect(brief).toMatch(/…另有 \d+ 条$/)
    const intro = buildYearCardPrompt(empty(), 2026)
    expect(Array.from(intro).length).toBeLessThan(360)
  })
})

describe('0.8.21 生成卡片排版', () => {
  const measure = (t: string) => Array.from(t).length * 14
  it('按宽度折行，收尾标点不放行首', () => {
    expect(wrapText('一二三四五', 42, '', measure)).toEqual(['一二三', '四五'])
    expect(wrapText('一二三，四', 42, '', measure)).toEqual(['一二三，', '四'])
  })
  it('只排有内容的栏；有总结排在末尾；高度随内容长', () => {
    let s = applyYearCardOps(empty(), [{ op: 'add', kind: 'person', text: '外婆' }], 2026, 1).state
    const a = layoutYearCard({ year: 2026, herName: '惟惟', hisName: '伯恩', state: s, now: 0 }, measure)
    const texts = a.ops.filter((o) => o.t === 'text').map((o) => (o as { text: string }).text)
    expect(texts).toContain('2026')
    expect(texts).toContain('想留下的人')
    expect(texts).not.toContain('想留下的事')
    s = herSetSummary(s, 2026, '这一年没有白过', 2)
    for (let i = 0; i < 10; i++) s = herAddEntry(s, 2026, 'quote', `第${i}句`, 3 + i).state
    const b = layoutYearCard({ year: 2026, herName: '惟惟', hisName: '伯恩', state: s, now: 0 }, measure)
    const bt = b.ops.filter((o) => o.t === 'text').map((o) => (o as { text: string }).text)
    expect(bt).toContain('「第0句」')
    expect(bt.indexOf('这一年没有白过')).toBeGreaterThan(bt.indexOf('「第9句」'))
    expect(b.height).toBeGreaterThan(a.height)
  })
})

describe('0.8.21 接线', () => {
  const read = (p: string) => readFileSync(p, 'utf8')
  it('主聊天：标签剥离、收尾落标签、开关关着不放提示词', () => {
    const chat = read('src/pages/Chat.tsx')
    expect(chat).toContain('stripWishTags(stripYearCardTags(text')
    expect(chat).toContain('const yearCard = extractYearCardTags(wish.clean)')
    expect(chat).toContain('if (yearCard.ops.length) applyYearCardTagsFromReply(yearCard.ops)')
    expect(chat).toContain('if (yearCardPrompt) staticPrompts.push(yearCardPrompt)')
    expect(read('src/lib/contextCompression.ts')).toContain('stripYearCardTags(')
    expect(read('src/lib/semanticSegments.ts')).toContain('stripYearCardTags(')
    expect(read('src/lib/memoryTags.ts')).toContain('hideYearCardTagWhileStreaming(text)')
    expect(read('src/lib/letters.ts')).toContain("TAG_NAMES = '回顾卡|")
  })
  it('入口和角标：⋯ 菜单「年末回顾卡」在「他的愿望清单」后，⋯ 按钮合计三项', () => {
    const chat = read('src/pages/Chat.tsx')
    expect(chat.indexOf('to="/yearcard"')).toBeGreaterThan(chat.indexOf('to="/wishes"'))
    expect(chat).toContain('bw-unread-badge bw-menu-yearcard-badge')
    expect(chat).toContain('const unreadMore = unreadLetters + unreadWishes + unreadYearCard')
    expect(read('src/router/index.tsx')).toContain("path: 'yearcard/:year/card'")
    expect(read('src/pages/settings/DataPage.tsx')).toContain("'year-cards': { label: '年末回顾卡")
    expect(read('src/main.tsx')).toContain('hydrateYearCardStore()')
    expect(read('src/components/layout/AppLayout.tsx')).toContain("pathname.startsWith('/yearcard')")
  })
  it('生产代码里没有样例数据', () => {
    for (const f of ['src/lib/yearCard.ts', 'src/store/yearCardStore.ts', 'src/pages/YearCardPage.tsx', 'src/lib/yearCardImage.ts']) {
      expect(read(f)).not.toMatch(/外婆|布丁|玄凤|包饺子/)
    }
  })
  it('版本 0.8.21', () => {
    expect(read('src/lib/constants.ts')).toContain("APP_VERSION = '0.8.21'")
    expect(read('public/sw.js')).toContain("const CACHE = 'burne-home-cache-v0821'")
  })
})

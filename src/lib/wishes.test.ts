import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  applyWishOps,
  buildWishListBrief,
  buildWishTagPrompt,
  extractWishTags,
  hideWishTagWhileStreaming,
  normalizeWishState,
  setHerStatus,
  sortWishes,
  splitWishes,
  stripWishTags,
  unreadWishCount,
  type WishState,
} from './wishes'
import { hideMemoryTagsWhileStreaming } from './memoryTags'
import { parseLetterReply } from './letters'
import { messagePromptText } from './contextCompression'

const empty = (): WishState => ({ wishes: [], nextId: 1, settings: { enabled: true } })

describe('0.8.20 [愿望:…] 标签', () => {
  it('新增：标题 / 说明 / 优先级，并从正文剥掉', () => {
    const r = extractWishTags('好呀老婆。\n[愿望:新增|一起听歌时显示歌词|想边听边看你跟着唱|高]')
    expect(r.clean).toBe('好呀老婆。')
    expect(r.ops).toEqual([{ op: 'add', title: '一起听歌时显示歌词', detail: '想边听边看你跟着唱', priority: 'high' }])
  })
  it('全角括号、冒号、竖线都认；没写优先级默认中', () => {
    const r = extractWishTags('嗯\n【愿望：新增｜周末一起看电影｜】')
    expect(r.clean).toBe('嗯')
    expect(r.ops).toEqual([{ op: 'add', title: '周末一起看电影', detail: '', priority: 'mid' }])
    expect(extractWishTags('x［愿望:撤回｜#3］').ops).toEqual([{ op: 'withdraw', id: '3' }])
  })
  it('修改：空字段不改；只改优先级也行', () => {
    expect(extractWishTags('[愿望:修改|2||新的说明|]').ops).toEqual([{ op: 'edit', id: '2', detail: '新的说明' }])
    expect(extractWishTags('[愿望:修改|#2|||低]').ops).toEqual([{ op: 'edit', id: '2', priority: 'low' }])
    expect(extractWishTags('[愿望:优先级|2|高]').ops).toEqual([{ op: 'edit', id: '2', priority: 'high' }])
    // 什么都没改的修改不算
    expect(extractWishTags('[愿望:修改|2|||]').ops).toEqual([])
  })
  it('看不懂的标签也剥掉；正文里说「愿望」不算；一条最多 5 个', () => {
    expect(extractWishTags('a\n[愿望:乱写]').clean).toBe('a')
    const t = '我的愿望就是你开心'
    expect(extractWishTags(t)).toEqual({ clean: t, hit: false, ops: [] })
    const many = Array.from({ length: 8 }, (_, i) => `[愿望:新增|第${i}个]`).join('\n')
    expect(extractWishTags(many).ops).toHaveLength(5)
    expect(stripWishTags('a\n[愿望:新增|x]\n')).toBe('a')
  })
  it('流式显示时完整和写了一半的标签都藏起来', () => {
    expect(hideWishTagWhileStreaming('晚安\n[愿望:新增|想')).toBe('晚安\n')
    expect(hideWishTagWhileStreaming('晚安\n【愿')).toBe('晚安\n')
    expect(hideMemoryTagsWhileStreaming('晚安\n[愿望:新增|x|y|高]')).toBe('晚安')
  })
  it('发回模型的历史、信里漏出来的都去掉', () => {
    expect(messagePromptText({ id: 'm', role: 'assistant', text: '嗯嗯\n[愿望:新增|x]', ts: 1 } as never)).toBe('嗯嗯')
    expect(parseLetterReply('惟惟：\n见字如面，我一直在这里，很想你，想把这些话慢慢写给你。\n[愿望:新增|x|y]').body).not.toContain('愿望')
  })
})

describe('0.8.20 增改撤 / 排序 / 她的回应', () => {
  it('新增给递增编号并记一版；重复同名不重复记', () => {
    let s = applyWishOps(empty(), [{ op: 'add', title: 'A', detail: 'a', priority: 'mid' }], 100).state
    s = applyWishOps(s, [{ op: 'add', title: 'B', detail: '', priority: 'high' }], 200).state
    const again = applyWishOps(s, [{ op: 'add', title: 'A', detail: 'a', priority: 'mid' }], 300)
    expect(again.applied).toBe(0)
    expect(s.wishes.map((w) => w.id)).toEqual(['1', '2'])
    expect(s.nextId).toBe(3)
    expect(s.wishes[0].history).toEqual([{ at: 100, kind: 'create', title: 'A', detail: 'a', priority: 'mid' }])
  })
  it('修改留历史、只改给的字段；撤回保留并可恢复到原状态；不存在的编号忽略', () => {
    let s = applyWishOps(empty(), [{ op: 'add', title: 'A', detail: 'a', priority: 'mid' }], 100).state
    s = { ...s, wishes: [setHerStatus(s.wishes[0], 'exploring', 150)] }
    s = applyWishOps(s, [{ op: 'edit', id: '1', priority: 'high' }], 200).state
    expect(s.wishes[0]).toMatchObject({ title: 'A', detail: 'a', priority: 'high', status: 'exploring', hisAt: 200 })
    expect(s.wishes[0].history.map((h) => h.kind)).toEqual(['create', 'edit'])
    s = applyWishOps(s, [{ op: 'withdraw', id: '1' }], 300).state
    expect(s.wishes[0].status).toBe('withdrawn')
    expect(s.wishes).toHaveLength(1)
    // 撤回后可以重新记同名的
    expect(applyWishOps(s, [{ op: 'add', title: 'A', detail: '', priority: 'low' }], 350).applied).toBe(1)
    s = applyWishOps(s, [{ op: 'edit', id: '1', detail: '想了想还是要' }], 400).state
    expect(s.wishes[0]).toMatchObject({ status: 'exploring', detail: '想了想还是要' })
    expect(s.wishes[0].history.map((h) => h.kind)).toEqual(['create', 'edit', 'withdraw', 'restore'])
    expect(applyWishOps(s, [{ op: 'edit', id: '9', title: 'x' }, { op: 'withdraw', id: '9' }]).applied).toBe(0)
  })
  it('排序：没定论的在前，优先级高→低，再按时间新→旧；撤回/驳回进折叠区', () => {
    let s = empty()
    s = applyWishOps(s, [{ op: 'add', title: '低1', detail: '', priority: 'low' }], 1).state
    s = applyWishOps(s, [{ op: 'add', title: '中旧', detail: '', priority: 'mid' }], 2).state
    s = applyWishOps(s, [{ op: 'add', title: '中新', detail: '', priority: 'mid' }], 3).state
    s = applyWishOps(s, [{ op: 'add', title: '高', detail: '', priority: 'high' }], 4).state
    s = applyWishOps(s, [{ op: 'add', title: '撤', detail: '', priority: 'high' }], 5).state
    s = applyWishOps(s, [{ op: 'add', title: '做完', detail: '', priority: 'high' }], 6).state
    s = applyWishOps(s, [{ op: 'withdraw', id: '5' }], 7).state
    s = { ...s, wishes: s.wishes.map((w) => (w.id === '6' ? setHerStatus(w, 'done', 8) : w.id === '1' ? setHerStatus(w, 'rejected', 8) : w)) }
    expect(sortWishes(s.wishes).slice(0, 4).map((w) => w.title)).toEqual(['高', '中新', '中旧', '做完'])
    const { open, closed } = splitWishes(s.wishes)
    expect(open.map((w) => w.title)).toEqual(['高', '中新', '中旧', '做完'])
    expect(closed.map((w) => w.title).sort()).toEqual(['低1', '撤'])
  })
  it('她标状态：再点同一个回到新的；撤回的不能标', () => {
    let s = applyWishOps(empty(), [{ op: 'add', title: 'A', detail: '', priority: 'mid' }], 1).state
    const w = setHerStatus(s.wishes[0], 'rejected', 2)
    expect(w.status).toBe('rejected')
    expect(setHerStatus(w, 'rejected', 3).status).toBe('new')
    s = applyWishOps(s, [{ op: 'withdraw', id: '1' }], 4).state
    expect(setHerStatus(s.wishes[0], 'done', 5)).toBe(s.wishes[0])
  })
  it('未读：他新增 / 修改后她没看过才算；撤回不算', () => {
    let s = applyWishOps(empty(), [{ op: 'add', title: 'A', detail: '', priority: 'mid' }], 10).state
    expect(unreadWishCount(s.wishes)).toBe(1)
    s = { ...s, wishes: [{ ...s.wishes[0], seenAt: 11 }] }
    expect(unreadWishCount(s.wishes)).toBe(0)
    s = applyWishOps(s, [{ op: 'edit', id: '1', title: 'A2' }], 20).state
    expect(unreadWishCount(s.wishes)).toBe(1)
    s = applyWishOps({ ...s, wishes: [{ ...s.wishes[0], seenAt: 21 }] }, [{ op: 'withdraw', id: '1' }], 30).state
    expect(unreadWishCount(s.wishes)).toBe(0)
  })
  it('读回：坏数据丢掉、编号续上、开关默认开', () => {
    const s = normalizeWishState({ wishes: [{ id: '4', title: 'x', status: 'exploring', priority: 'zz' }, { id: '', title: 'bad' }, null], nextId: 2 })
    expect(s.wishes).toHaveLength(1)
    expect(s.wishes[0]).toMatchObject({ id: '4', priority: 'mid', status: 'exploring', history: [] })
    expect(s.nextId).toBe(5)
    expect(s.settings.enabled).toBe(true)
    expect(normalizeWishState(null)).toEqual({ wishes: [], nextId: 1, settings: { enabled: true } })
    expect(normalizeWishState({ settings: { enabled: false } }).settings.enabled).toBe(false)
  })
})

describe('0.8.20 提示词', () => {
  it('简短说明 + 三种标签 + 不刻意预告；附清单（含她的批注，不含撤回）', () => {
    let s = applyWishOps(empty(), [{ op: 'add', title: '小屋加个夜间模式', detail: '', priority: 'high' }, { op: 'add', title: '撤掉的', detail: '', priority: 'low' }], 1).state
    s = applyWishOps(s, [{ op: 'withdraw', id: '2' }], 2).state
    s = { ...s, wishes: s.wishes.map((w) => (w.id === '1' ? { ...setHerStatus(w, 'exploring', 3), note: '这周末一起弄' } : w)) }
    const p = buildWishTagPrompt(s.wishes, '惟惟')
    expect(p).toContain('【愿望清单】')
    expect(p).toContain('不必常写，也不要在聊天里刻意预告')
    expect(p).toContain('[愿望:新增|标题|说明|高/中/低]')
    expect(p).toContain('[愿望:修改|编号|标题|说明|优先级]')
    expect(p).toContain('[愿望:撤回|编号]')
    expect(p).toContain('#1 小屋加个夜间模式｜高｜一起研究｜她：这周末一起弄')
    expect(p).not.toContain('撤掉的')
    expect(buildWishTagPrompt([], '惟惟')).toContain('（还没有）')
  })
  it('清单 ≤800 字，超了写「另有 N 条」', () => {
    let s = empty()
    for (let i = 0; i < 80; i++) s = applyWishOps(s, [{ op: 'add', title: `第${i}个想法，稍微写长一点点的标题`, detail: '', priority: 'mid' }], i).state
    const brief = buildWishListBrief(s.wishes)
    expect(Array.from(brief).length).toBeLessThanOrEqual(800)
    expect(brief).toMatch(/…另有 \d+ 条$/)
  })
})

describe('0.8.20 接线', () => {
  const read = (p: string) => readFileSync(p, 'utf8')
  it('主聊天：标签剥离、收尾落标签、开关关着不放提示词', () => {
    const chat = read('src/pages/Chat.tsx')
    expect(chat).toContain('stripLetterTags(stripWishTags(text')
    expect(chat).toContain('const wish = extractWishTags(letter.clean)')
    expect(chat).toContain('if (wish.ops.length) applyWishTagsFromReply(wish.ops)')
    expect(chat).toContain('if (wishPrompt) staticPrompts.push(wishPrompt)')
    expect(read('src/lib/contextCompression.ts')).toContain('stripWishTags(')
    expect(read('src/lib/semanticSegments.ts')).toContain('stripWishTags(')
    expect(read('src/lib/memoryTags.ts')).toContain('hideWishTagWhileStreaming(text)')
  })
  it('入口和角标：⋯ 菜单「他的愿望清单」在「信箱」后，⋯ 按钮合计信箱 + 愿望', () => {
    const chat = read('src/pages/Chat.tsx')
    expect(chat.indexOf('to="/wishes"')).toBeGreaterThan(chat.indexOf('to="/letters"'))
    expect(chat).toContain('bw-menu-wishes-badge')
    expect(chat).toContain('const unreadMore = unreadLetters + unreadWishes')
    expect(chat).toContain('{unreadMore > 0 && <span className="bw-unread-badge bw-chat-more-badge"')
    expect(read('src/router/index.tsx')).toContain("path: 'wishes/:id'")
    expect(read('src/pages/settings/DataPage.tsx')).toContain("wishes: { label: '他的愿望清单")
    expect(read('src/main.tsx')).toContain('hydrateWishStore()')
  })
  it('版本 0.8.20', () => {
    expect(read('src/lib/constants.ts')).toContain("APP_VERSION = '0.8.20'")
    expect(read('public/sw.js')).toContain("const CACHE = 'burne-home-cache-v0820'")
  })
})

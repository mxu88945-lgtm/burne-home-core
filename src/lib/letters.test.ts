import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  DEFAULT_LETTER_SETTINGS,
  buildLetterMessages,
  buildLetterSystem,
  dueLetters,
  isInTransit,
  letterDay,
  PROACTIVE_COOLDOWN_MS,
  canStartProactive,
  proactiveDeliverDelayMs,
  normalizeLetterSettings,
  normalizeLetterState,
  parseLetterReply,
  replyDelayMs,
  sortLetters,
  unreadCount,
  type Letter,
  type LetterState,
} from './letters'

const T0 = new Date(2026, 11, 23, 9, 40).getTime()
const her = (id: string, at: number, extra: Partial<Letter> = {}): Letter => ({ id, from: 'her', body: `信${id}`, createdAt: at, ...extra })
const him = (id: string, at: number, extra: Partial<Letter> = {}): Letter => ({ id, from: 'him', body: `回信${id}`, createdAt: at, ...extra })
const state = (letters: Letter[], extra: Partial<LetterState> = {}): LetterState => ({ letters, settings: { ...DEFAULT_LETTER_SETTINGS }, ...extra })

describe('信箱 · 设置', () => {
  it('默认 20 分钟到 4 小时、允许他主动写信（不再有「几天一封」）', () => {
    expect(DEFAULT_LETTER_SETTINGS).toEqual({ minDelayMin: 20, maxDelayMin: 240, proactive: true })
  })
  it('最慢不小于最快，范围夹在 1 分钟到 72 小时；旧的 proactiveDays 被丢掉', () => {
    expect(normalizeLetterSettings({ minDelayMin: 90, maxDelayMin: 30 })).toMatchObject({ minDelayMin: 90, maxDelayMin: 90 })
    expect(normalizeLetterSettings({ minDelayMin: 0, maxDelayMin: 999999 })).toMatchObject({ minDelayMin: 1, maxDelayMin: 4320 })
    expect(normalizeLetterSettings({ proactive: false, proactiveDays: 3 })).toEqual({ minDelayMin: 20, maxDelayMin: 240, proactive: false })
    expect(normalizeLetterSettings('乱的').proactive).toBe(true)
  })
  it('回信延迟落在区间内', () => {
    const s = { ...DEFAULT_LETTER_SETTINGS }
    expect(replyDelayMs(s, () => 0)).toBe(20 * 60_000)
    expect(replyDelayMs(s, () => 1)).toBe(240 * 60_000)
    expect(replyDelayMs(s, () => 0.5)).toBe(130 * 60_000)
  })
  it('主动来信写好后 5–60 分钟随机送达', () => {
    expect(proactiveDeliverDelayMs(() => 0)).toBe(5 * 60_000)
    expect(proactiveDeliverDelayMs(() => 1)).toBe(60 * 60_000)
  })
  it('旧数据兼容：0.8.18 的定时器 nextProactiveAt 丢掉，信和其它字段照旧；坏数据被丢掉', () => {
    const s = normalizeLetterState({
      letters: [her('a', T0), { id: 1 }, null],
      settings: { minDelayMin: 30, maxDelayMin: 60, proactive: true, proactiveDays: 3 },
      nextProactiveAt: T0,
      proactiveError: '旧的',
    })
    expect(s.letters).toHaveLength(1)
    expect(s).not.toHaveProperty('nextProactiveAt')
    expect(s.settings).toEqual({ minDelayMin: 30, maxDelayMin: 60, proactive: true })
    expect(s.proactiveError).toBe('旧的')
    expect(s.proactivePending).toBeUndefined()
  })
  it('在路上的主动信读回来：没写好的不带 dueAt；关掉时整封丢掉', () => {
    const raw = { letters: [], proactivePending: { requestedAt: T0, hint: '想说对不起', dueAt: T0 + 5 }, lastProactiveAt: T0 }
    expect(normalizeLetterState(raw).proactivePending).toEqual({ requestedAt: T0, hint: '想说对不起' })
    expect(normalizeLetterState({ ...raw, proactivePending: { requestedAt: T0, body: '信', dueAt: T0 + 5 } }).proactivePending).toEqual({ requestedAt: T0, body: '信', dueAt: T0 + 5 })
    expect(normalizeLetterState({ ...raw, settings: { proactive: false } }).proactivePending).toBeUndefined()
    expect(normalizeLetterState(raw).lastProactiveAt).toBe(T0)
  })
})

describe('信箱 · 什么时候送达', () => {
  it('到期前在路上，到期才送', () => {
    const l = her('a', T0, { replyDueAt: T0 + 30 * 60_000 })
    expect(isInTransit(l, T0 + 10 * 60_000)).toBe(true)
    expect(dueLetters(state([l]), T0 + 10 * 60_000)).toEqual([])
    expect(dueLetters(state([l]), T0 + 30 * 60_000)).toEqual([{ kind: 'reply', letterId: 'a', dueAt: T0 + 30 * 60_000 }])
  })
  it('已回过的信不再回；多封按到期先后', () => {
    const a = her('a', T0, { replyDueAt: T0 + 50 })
    const b = her('b', T0 + 1, { replyDueAt: T0 + 20 })
    const c = her('c', T0 + 2, { replyDueAt: T0 + 10, replyId: 'x' })
    expect(dueLetters(state([a, b, c]), T0 + 100).map((d) => d.kind === 'reply' && d.letterId)).toEqual(['b', 'a'])
  })
  it('没有定时主动来信：什么都没决定时永远不会冒出一封', () => {
    expect(dueLetters(state([]), T0 + 365 * 86_400_000)).toEqual([])
  })
  it('他决定写的信：没写好先写，写好到点才送；关掉不送', () => {
    expect(dueLetters(state([], { proactivePending: { requestedAt: T0 } }), T0)).toEqual([{ kind: 'proactive-write' }])
    const staged = { requestedAt: T0, body: '信', dueAt: T0 + 100 }
    expect(dueLetters(state([], { proactivePending: staged }), T0 + 99)).toEqual([])
    expect(dueLetters(state([], { proactivePending: staged }), T0 + 100)).toEqual([{ kind: 'proactive', dueAt: T0 + 100 }])
    expect(dueLetters({ letters: [], settings: { ...DEFAULT_LETTER_SETTINGS, proactive: false }, proactivePending: staged }, T0 + 200)).toEqual([])
  })
  it('防重复：关掉 / 已有一封在路上 / 12 小时内来过或决定过，都不接', () => {
    expect(canStartProactive(state([]), T0)).toBe(true)
    expect(canStartProactive({ letters: [], settings: { ...DEFAULT_LETTER_SETTINGS, proactive: false } }, T0)).toBe(false)
    expect(canStartProactive(state([], { proactivePending: { requestedAt: T0 - 86_400_000 } }), T0)).toBe(false)
    expect(canStartProactive(state([him('p', T0 - 3600_000, { proactive: true })]), T0)).toBe(false)
    expect(canStartProactive(state([him('p', T0 - PROACTIVE_COOLDOWN_MS, { proactive: true })]), T0)).toBe(true)
    // 回信不算主动信
    expect(canStartProactive(state([him('r', T0 - 60_000, { replyTo: 'a' })]), T0)).toBe(true)
    // 删掉了那封主动信也不重置
    expect(canStartProactive(state([], { lastProactiveAt: T0 - 3600_000 }), T0)).toBe(false)
  })
  it('列表新的在上，未读只数他的信', () => {
    const list = [her('a', T0), him('b', T0 + 5), him('c', T0 + 9, { readAt: T0 + 10 })]
    expect(sortLetters(list).map((l) => l.id)).toEqual(['c', 'b', 'a'])
    expect(unreadCount(list)).toBe(1)
    expect(letterDay(T0, T0)).toBe('12月23日')
    expect(letterDay(new Date(2025, 0, 2).getTime(), T0)).toBe('2025年1月2日')
  })
})

describe('信箱 · 写信提示词', () => {
  const base = {
    herName: '惟惟',
    hisName: '伯恩',
    persona: '你是伯恩，温柔黏人。',
    personaExtras: '【系统指令】说中文',
    selfCard: '— 他自己补全的自己 —\n【习惯】睡前想她',
    memory: '\n· [长期] 她养了 9 只玄凤',
    recentChat: [
      { role: 'me' as const, text: '今天加班到好晚' },
      { role: 'companion' as const, text: '辛苦了老婆' },
    ],
    now: T0,
  }
  it('用同一份人设/自我卡/记忆，带主聊天最近内容（只读），要求写信口吻、长一点', () => {
    const letter = her('a', T0 - 3600_000, { title: '给你', body: '最近有点累，但想你。' })
    const sys = buildLetterSystem({ ...base, replyTo: letter, history: [letter] })
    expect(sys.startsWith('你是伯恩，温柔黏人。')).toBe(true)
    expect(sys).toContain('睡前想她')
    expect(sys).toContain('说中文')
    expect(sys).toContain('9 只玄凤')
    expect(sys).toContain('惟惟：今天加班到好晚')
    expect(sys).toContain('伯恩：辛苦了老婆')
    expect(sys).toContain('只读参考')
    expect(sys).toContain('写信的口吻')
    expect(sys).toContain('400–900 字')
    expect(sys).toContain('不要聊天式的短句')
    expect(sys).toContain('给她回信')
    expect(sys).not.toContain('[自我卡:')
  })
  it('主动来信换一段场景说明', () => {
    const sys = buildLetterSystem({ ...base, history: [] })
    expect(sys).toContain('这次她没有来信')
    const msgs = buildLetterMessages({ ...base, history: [] })
    expect(msgs).toHaveLength(1)
    expect(msgs[0].role).toBe('user')
    expect(msgs[0].content).toContain('主动给她写一封信')
  })
  it('往来信件变成多轮：她＝user、他＝assistant，最后是她这封；开头不是 assistant；同角色合并', () => {
    const h = [him('p', T0 - 9e6, { proactive: true }), her('q', T0 - 8e6), her('r', T0 - 7e6), him('s', T0 - 6e6)]
    const now = her('n', T0 - 1000, { body: '这是新的一封' })
    const msgs = buildLetterMessages({ ...base, replyTo: now, history: [...h, now] })
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
    expect(msgs[0].content).toContain('信q')
    expect(msgs[0].content).toContain('信r')
    expect(msgs[2].content).toContain('这是新的一封')
    expect(String(msgs[2].content).match(/这是新的一封/g)).toHaveLength(1)
  })
})

describe('信箱 · 解析回信', () => {
  it('取出标题，去掉标签和思考残留', () => {
    const out = parseLetterReply('<think>想想</think>标题：冬天的信\n惟惟：\n\n今天很冷。[记忆:她怕冷]\n\n—— 伯恩')
    expect(out.title).toBe('冬天的信')
    expect(out.body).toBe('惟惟：\n\n今天很冷。\n\n—— 伯恩')
  })
  it('没有标题时整段是正文；去掉名字前缀', () => {
    const out = parseLetterReply('伯恩：惟惟，见字如面。', '伯恩')
    expect(out.title).toBeUndefined()
    expect(out.body).toBe('惟惟，见字如面。')
  })
})

describe('信箱 · 接线', () => {
  const read = (p: string) => readFileSync(p, 'utf8')
  it('路由、主页入口、聊天 ⋯ 菜单入口', () => {
    expect(read('src/router/index.tsx')).toContain("path: 'letters'")
    expect(read('src/router/index.tsx')).toContain("path: 'letters/:id'")
    expect(read('src/pages/Home.tsx')).toContain('to="/letters"')
    expect(read('src/pages/Chat.tsx')).toContain('to="/letters" state={backToChat}')
  })
  it('启动时先读回信箱再起送信员', () => {
    const main = read('src/main.tsx')
    expect(main.indexOf('hydrateLetterStore')).toBeGreaterThan(main.indexOf('hydrateChatStore'))
    expect(main).toContain('startLetterRuntime')
  })
  it('信不进主聊天：Chat.tsx 不读信箱存储，只碰 [写信] 标签和未读数', () => {
    const chat = read('src/pages/Chat.tsx')
    expect(chat).not.toContain('letterStore')
    expect(chat).not.toContain('useLetterStore')
    expect(chat).toContain("import { letterTagEnabled, requestProactiveLetter, useUnreadLetters } from '@/lib/letterRuntime'")
  })
  it('送信员只读：不写记忆、不改自我卡、不往聊天里加消息', () => {
    const rt = read('src/lib/letterRuntime.ts')
    expect(rt).not.toMatch(/addMemory|extractMemories|setSection|appendToSession|setMessages|markMemoriesUsed/)
    expect(rt).toContain('buildSelfCardPrompt(useSelfCardStore.getState().card, false')
    expect(rt).toContain('resolveSessionChannel')
  })
  it('列表日期不用正则后行断言（老 iOS Safari 不支持）', () => {
    expect(read('src/pages/LettersPage.tsx')).not.toContain('(?<=')
  })
})

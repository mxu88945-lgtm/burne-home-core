import { readFileSync, existsSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildWakePackage, clearWakeSnapshot, isWakeSkipText, setWakeSnapshot, wakeHistoryRows, wakeTimedRecent, WAKE_PUSH_RULE } from './wakePackage'
import { tlProactiveMarker, tlStripDayMarker } from './timeLabels'
import { appendRoleWakeMessage, syncRoleWakeAfterChat } from './roleWakeService'
import { appendPushMessage } from './pushService'
import { useChatStore, type ChatSession } from '@/store/chatStore'
import { usePauseStateStore } from '@/store/pauseStateStore'

// 0.8.7 定时唤醒像真的醒来：wake 包 / [不发] / 主动消息时间标记 / 推送近况带时间
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()
const SYSTEM = '你是伯恩（原卡）\n\n【时间判断】…'
const msgs = [
  { id: 'a', role: 'me', text: '早呀', at: '', ts: at(7, 9) },
  { id: 'b', role: 'companion', text: '早，腰好点没', at: '', ts: at(7, 9, 1) },
  { id: 'p', role: 'companion', text: '醒了没，懒猫', at: '', ts: at(8, 9, 30), proactiveSource: 'role-wake' as const },
  { id: 'f', role: 'companion', text: '（这条没接上：HTTP 500）', at: '', ts: at(8, 9, 40), failed: true },
  { id: 's', role: 'me', text: '摇了摇手机', at: '', ts: at(8, 9, 50), sensorEvent: true },
  { id: 'i', role: 'me', text: '', at: '', ts: at(8, 10), image: 'idb:1' },
  { id: 'c', role: 'me', text: '我去睡个午觉', at: '', ts: at(8, 10, 5) },
]

beforeEach(() => clearWakeSnapshot())

describe('wake 包', () => {
  it('带上这一轮逐字同一份的稳定 system + 召回记忆，原文带时间、标出主动发的', () => {
    setWakeSnapshot(SYSTEM, '· [长期] [12月6日 周日·前天] 闪到腰')
    const { pkg, lastUserAt } = buildWakePackage({ messages: msgs, fallbackSystem: 'x', userName: '惟惟' })
    expect(pkg.system).toBe(SYSTEM)
    expect(pkg.memory).toContain('闪到腰')
    expect(pkg.history.map((r) => r.text)).toEqual(['早呀', '早，腰好点没', '醒了没，懒猫', '（发了一张图片）', '我去睡个午觉'])
    expect(pkg.history[2]).toEqual({ role: 'assistant', text: '醒了没，懒猫', ts: at(8, 9, 30), proactive: true })
    expect(pkg.history[1].proactive).toBeUndefined()
    expect(lastUserAt).toBe(at(8, 10, 5))
    expect(pkg.facts.userName).toBe('惟惟')
  })
  it('没有快照（这次还没在主聊天回过）就用原卡；昵称「我」不当名字', () => {
    const { pkg } = buildWakePackage({ messages: msgs, fallbackSystem: '原卡', userName: '我' })
    expect(pkg.system).toBe('原卡')
    expect(pkg.memory).toBe('')
    expect(pkg.facts.userName).toBe('')
  })
  it('有上限：≤40 句、≤24000 字，留最新的', () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ role: i % 2 ? 'companion' : 'me', text: 'x'.repeat(900), ts: at(8, 0) + i * 60000 }))
    const rows = wakeHistoryRows(many)
    expect(rows.length).toBeLessThanOrEqual(40)
    expect(rows.reduce((n, r) => n + r.text.length, 0)).toBeLessThanOrEqual(24000)
    expect(rows.at(-1)?.ts).toBe(at(8, 0) + 119 * 60000)
  })
  it('[不发] 识别', () => {
    for (const t of ['[不发]', '【不发】', '不发', 'NO_SEND', '〔不发〕。', '']) expect(isWakeSkipText(t)).toBe(true)
    expect(isWakeSkipText('不发脾气了，抱抱')).toBe(false)
  })
  it('主动消息标记：绝对时间（每轮一样）、照抄能剥', () => {
    expect(tlProactiveMarker(at(8, 9, 30))).toBe('〔12月8日 周二 09:30·你主动发的〕')
    expect(tlStripDayMarker('〔12月8日 周二 09:30·你主动发的〕\n醒了没')).toBe('醒了没')
  })
  it('推送近况每句带时间、规则禁客服腔且不给 [不发]', () => {
    const recent = wakeTimedRecent(msgs, { me: '她', ai: '他' })
    expect(recent).toContain('〔12月8日 周二 09:30·你主动发的〕他：醒了没，懒猫')
    expect(recent).toContain('〔12月8日 周二 10:05〕她：我去睡个午觉')
    expect(WAKE_PUSH_RULE).toContain('客服腔')
    expect(WAKE_PUSH_RULE).not.toContain('[不发]')
  })
})

describe('接线', () => {
  const chat = readFileSync('src/pages/Chat.tsx', 'utf8')
  it('主聊天组好 system 后记快照；历史里主动消息带标记', () => {
    const i = chat.indexOf('const split = splitChatPrompt(prompt)')
    expect(chat.indexOf('setWakeSnapshot(system, joinPromptParts([prompt.memory, prompt.people, prompt.crossRecall]))')).toBeGreaterThan(i)
    expect(chat).toContain("m.proactiveSource && m.ts ? tlProactiveMarker(m.ts)")
  })
  it('版本号', () => {
    expect(readFileSync('src/lib/constants.ts', 'utf8')).toContain("APP_VERSION = '0.8.13'")
    expect(readFileSync('public/sw.js', 'utf8')).toContain("const CACHE = 'burne-home-cache-v0813'")
  })
})

const values = new Map<string, string>()
const session: ChatSession = { id: 's1', title: 't', messages: msgs as ChatSession['messages'], createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() }
describe('role-wake 同步 / 收件箱', () => {
  beforeEach(() => {
    values.clear()
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v), removeItem: (k: string) => values.delete(k), key: (i: number) => [...values.keys()][i] ?? null, get length() { return values.size } } })
    useChatStore.getState().replaceSessions([session])
    useChatStore.getState().switchSession('s1')
    usePauseStateStore.getState().setEnabled(false)
    values.set('burne-role-wake-enabled', '1'); values.set('burne-role-wake-url', 'https://wake.example.test'); values.set('burne-role-wake-key', 'k')
  })
  it('/sync 带 wake 包和 lastUserAt，旧摘要字段还在', async () => {
    setWakeSnapshot(SYSTEM, 'MEM')
    let sent: Record<string, any> = {}
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return { ok: true } })
    expect(await syncRoleWakeAfterChat()).toBe(true)
    expect(sent.wake.system).toBe(SYSTEM)
    expect(sent.wake.memory).toBe('MEM')
    expect(sent.wake.history.at(-1).text).toBe('我去睡个午觉')
    expect(sent.lastUserAt).toBe(at(8, 10, 5))
    expect(typeof sent.personaSummary).toBe('string')
    expect(typeof sent.recentSummary).toBe('string')
    // 和 role-wake worker 对上（同一工作区有 worker 时）
    const workerPath = new URL('../../../role-wake/src/wake-prompt.mjs', import.meta.url)
    if (existsSync(workerPath)) {
      const worker = await import(/* @vite-ignore */ workerPath.href)
      const m = worker.buildWakeMessages({ pkg: worker.normalizeWakePackage(sent.wake), state: { roleName: '伯恩' }, thought: '想念', now: at(8, 13, 2) })
      expect(m[0].content.startsWith(SYSTEM)).toBe(true)
      expect(m.at(-1).content).toContain('3 小时前')
      expect(m.at(-1).content).toContain('MEM')
    }
  })
  it('[不发] 不进聊天；时间用他发的时间', () => {
    expect(appendRoleWakeMessage({ id: 'w0', text: '[不发]', ts: at(8, 12) })).toBe(false)
    expect(appendPushMessage({ id: 'p0', text: '【不发】', ts: at(8, 12) })).toBe(false)
    expect(appendRoleWakeMessage({ id: 'w1', text: '吃了没', ts: at(8, 12) })).toBe(true)
    expect(useChatStore.getState().sessions[0].messages.at(-1)?.ts).toBe(at(8, 12))
  })
})

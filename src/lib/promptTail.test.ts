import { describe, expect, it } from 'vitest'
import type { ChatApiMessage } from '@/api/chat'
import {
  appendTurnTail,
  joinPromptParts,
  splitChatPrompt,
  stripTurnContext,
  TURN_BRIDGE_TEXT,
  TURN_CONTEXT_CLOSE,
  TURN_CONTEXT_OPEN,
  type ChatPromptParts,
} from './promptTail'

const stable = {
  base: '你是伯恩，惟惟最亲密的恋人。',
  selfCard: '【他自己写的卡】喜欢：惟惟',
  extras: '【预设】温柔黏人',
  rollingSummary: '【较早对话·连续性档案】两人上周去看了海。',
  staticPrompts: ['\n\n【记忆标记】[记忆:…]', '\n\n【搜索】[搜索:关键词]', '\n\n【日记】[日记:…]'],
}

const turn1: ChatPromptParts = {
  ...stable,
  localTime: '2026年12月5日星期六 21:23',
  body: '【身体状态】有点困',
  memory: '\n\n【长期记忆】惟惟对芒果过敏',
  archive: '\n\n【旧日档案】2025-05-01 第一次见面',
  crossRecall: '\n\n【其他窗口】她说想养猫',
  people: '\n\n【人物档案】小雨：她的大学室友',
  diary: '\n\n【他的日记】今天她很开心',
  weather: '\n\n【天气】上海 晴 12°C',
  music: '\n\n【正在听】晴天',
  gap: '（距离上次说话 3 小时）',
  recentState: '\n\n【最近状态】刚下班',
}

const turn2: ChatPromptParts = {
  ...stable,
  localTime: '2026年12月5日星期六 21:58',
  pause: '【暂停】没有暂停',
  guard: '【他管着你】今天偷偷解锁 1 次',
  memory: '\n\n【长期记忆】惟惟下周三考试',
  diary: '\n\n【他的日记】她说想吃火锅',
  weather: '\n\n【天气】上海 小雨 10°C',
}

describe('splitChatPrompt', () => {
  it('keeps the system string byte-identical across turns with different time / recall / state', () => {
    const a = splitChatPrompt(turn1)
    const b = splitChatPrompt(turn2)
    expect(a.system).toBe(b.system)
    expect(a.tail).not.toBe(b.tail)
    for (const dynamic of ['21:23', '21:58', '芒果', '考试', '晴天', '天气', '旧日档案', '人物档案', '他的日记', '最近状态', '他管着你']) {
      expect(a.system).not.toContain(dynamic)
    }
    expect(a.system).toContain('你是伯恩')
    expect(a.system).toContain('他自己写的卡')
    expect(a.system).toContain('连续性档案')
    expect(a.system).toContain('[搜索:关键词]')
  })

  it('still sends every recall / memory / diary / archive block, in the tail', () => {
    const { tail } = splitChatPrompt(turn1)
    for (const text of ['当前用户本地时间：2026年12月5日星期六 21:23', '有点困', '芒果过敏', '第一次见面', '想养猫', '大学室友', '今天她很开心', '晴 12°C', '晴天', '3 小时', '刚下班']) {
      expect(tail).toContain(text)
    }
    const { tail: tail2 } = splitChatPrompt(turn2)
    expect(tail2).toContain('下周三考试')
    expect(tail2).toContain('偷偷解锁')
    expect(tail2).toContain('想吃火锅')
  })
})

describe('appendTurnTail', () => {
  const tail = splitChatPrompt(turn1).tail

  it('appends the tail to the newest user message with a context header, without mutating the transcript copy', () => {
    const msgs: ChatApiMessage[] = [
      { role: 'user', content: '早上好' },
      { role: 'assistant', content: '早呀老婆' },
      { role: 'user', content: '我今天吃什么' },
    ]
    const snapshot = JSON.parse(JSON.stringify(msgs))
    const out = appendTurnTail(msgs, tail)
    expect(msgs).toEqual(snapshot)
    expect(out).not.toBe(msgs)
    expect(out.slice(0, 2)).toEqual(snapshot.slice(0, 2))
    const last = out[2].content as string
    expect(last.startsWith('我今天吃什么\n\n')).toBe(true)
    expect(last).toContain(TURN_CONTEXT_OPEN)
    expect(last).toContain('不是她刚说的话')
    expect(last).toContain('芒果过敏')
    expect(last.endsWith(TURN_CONTEXT_CLOSE)).toBe(true)
  })

  it('adds a trailing text part to image messages and leaves her parts untouched', () => {
    const parts: Exclude<ChatApiMessage['content'], string> = [
      { type: 'text', text: '看这张' },
      { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAA' } },
    ]
    const msgs: ChatApiMessage[] = [{ role: 'user', content: parts }]
    const out = appendTurnTail(msgs, tail)
    expect(msgs[0].content).toBe(parts)
    expect(parts).toHaveLength(2)
    const outParts = out[0].content as typeof parts
    expect(outParts).toHaveLength(3)
    expect(outParts.slice(0, 2)).toEqual(parts)
    expect(outParts[2]).toMatchObject({ type: 'text' })
    expect((outParts[2] as { text: string }).text).toContain('芒果过敏')
  })

  it('falls back to a bridge user message when the last message is not hers', () => {
    const msgs: ChatApiMessage[] = [
      { role: 'user', content: '在吗' },
      { role: 'assistant', content: '在' },
    ]
    const out = appendTurnTail(msgs, tail)
    expect(msgs).toHaveLength(2)
    expect(out).toHaveLength(3)
    expect(out[2].role).toBe('user')
    expect(out[2].content as string).toContain(TURN_BRIDGE_TEXT)
    expect(out[2].content as string).toContain('芒果过敏')
    expect(appendTurnTail([], tail)).toHaveLength(1)
  })

  it('tool-loop results appended to the tail reach the model on the second round', () => {
    const msgs: ChatApiMessage[] = [{ role: 'user', content: '还记得我们第一次去哪吗' }]
    const second = joinPromptParts([tail, '\n\n【工具结果 · [搜索:第一次]】2025-05-01 一起去了外滩'])
    const out = appendTurnTail(msgs, second)
    expect(out[0].content as string).toContain('一起去了外滩')
    expect(out[0].content as string).toContain('芒果过敏')
    expect(msgs[0].content).toBe('还记得我们第一次去哪吗')
  })

  it('stripTurnContext removes an echoed block and a half-streamed header', () => {
    const echoed = appendTurnTail([{ role: 'user', content: '好呀' }], tail)[0].content as string
    expect(stripTurnContext(echoed)).toBe('好呀')
    expect(stripTurnContext('嗯嗯\n\n【本轮背景，不是')).toBe('嗯嗯')
    expect(stripTurnContext('普通回复')).toBe('普通回复')
  })
})

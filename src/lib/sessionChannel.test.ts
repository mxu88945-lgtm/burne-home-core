import { describe, expect, it } from 'vitest'
import { resolveSessionChannel, resolveSessionModel } from '@/lib/sessionChannel'
import type { ApiChannel } from '@/store/apiStore'
import type { ChatSession } from '@/store/chatStore'

const chA: ApiChannel = { id: 'a', name: '接口 A', provider: 'openai', baseUrl: 'https://a.example', apiKey: 'k', model: 'model-a' }
const chB: ApiChannel = { id: 'b', name: '接口 B', provider: 'openai', baseUrl: 'https://b.example', apiKey: 'k', model: 'model-b' }

function session(patch: Partial<ChatSession> = {}): ChatSession {
  return { id: 's1', title: '对话', messages: [], createdAt: '', updatedAt: '', ...patch }
}

describe('resolveSessionChannel', () => {
  it('没选的会话跟随全局激活渠道', () => {
    expect(resolveSessionChannel(session(), [chA, chB], chA)).toBe(chA)
  })
  it('选了渠道的会话用自己的渠道', () => {
    expect(resolveSessionChannel(session({ channelId: 'b' }), [chA, chB], chA)).toBe(chB)
  })
  it('选的渠道被删了回落到全局激活渠道', () => {
    expect(resolveSessionChannel(session({ channelId: 'gone' }), [chA, chB], chA)).toBe(chA)
  })
  it('没有渠道时返回 undefined', () => {
    expect(resolveSessionChannel(session(), [], undefined)).toBeUndefined()
  })
})

describe('resolveSessionModel', () => {
  it('没选模型的会话用渠道自己的默认模型（老对话不变）', () => {
    expect(resolveSessionModel(session(), chA)).toBe('model-a')
  })
  it('选了模型的会话用自己的模型', () => {
    expect(resolveSessionModel(session({ channelId: 'b', model: 'model-x' }), chB)).toBe('model-x')
  })
  it('会话选了模型但没指定渠道时，模型仍优先于全局渠道的默认模型', () => {
    expect(resolveSessionModel(session({ model: 'model-x' }), chA)).toBe('model-x')
  })
  it('都没有时返回空串', () => {
    expect(resolveSessionModel(session(), undefined)).toBe('')
  })
})

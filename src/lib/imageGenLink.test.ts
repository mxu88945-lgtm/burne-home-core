import { describe, expect, it } from 'vitest'
import { apiChannelLabel, imageGenBlocker, resolveImageGenConfig } from './imageGenLink'
import type { ApiChannel } from '@/store/apiStore'
import type { ImageGenConfig } from '@/store/imageGenStore'

const base: ImageGenConfig = {
  mode: 'chat',
  baseUrl: 'https://manual.example/v1',
  apiKey: 'manual-key',
  model: 'img-model',
  size: '1024x1024',
  viaWorker: false,
  workerUrl: '',
}
const chans: ApiChannel[] = [
  { id: 'a', name: 'passion GPT', provider: 'openai', baseUrl: 'https://p.example/v1', apiKey: 'k-a', model: 'gpt-x' },
  { id: 'b', name: 'relay', provider: 'openai', baseUrl: 'http://r.example/v1', apiKey: 'k-b', model: 'm', viaWorker: true },
  { id: 'c', name: 'Claude', provider: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'k-c', model: 'claude' },
]

describe('resolveImageGenConfig', () => {
  it('自定义渠道原样返回，手填字段不变', () => {
    const r = resolveImageGenConfig(base, chans)
    expect(r.config).toBe(base)
    expect(r.linked).toBeUndefined()
    expect(imageGenBlocker(r)).toBe('')
  })

  it('关联渠道用它的地址和 Key，模型/模式仍用生图自己的', () => {
    const r = resolveImageGenConfig({ ...base, linkedApiId: 'a' }, chans)
    expect(r.config.baseUrl).toBe('https://p.example/v1')
    expect(r.config.apiKey).toBe('k-a')
    expect(r.config.model).toBe('img-model')
    expect(r.config.mode).toBe('chat')
    expect(r.linked?.name).toBe('passion GPT')
  })

  it('实时引用：聊天渠道改 Key 后解析结果跟着变', () => {
    const cfg = { ...base, linkedApiId: 'a' }
    const changed = chans.map((c) => (c.id === 'a' ? { ...c, apiKey: 'k-a-new' } : c))
    expect(resolveImageGenConfig(cfg, changed).config.apiKey).toBe('k-a-new')
  })

  it('跟随聊天渠道的 Worker 中转；没开时仍可单独勾', () => {
    expect(resolveImageGenConfig({ ...base, linkedApiId: 'b' }, chans).config.viaWorker).toBe(true)
    expect(resolveImageGenConfig({ ...base, linkedApiId: 'a' }, chans).config.viaWorker).toBe(false)
    expect(resolveImageGenConfig({ ...base, linkedApiId: 'a', viaWorker: true }, chans).config.viaWorker).toBe(true)
  })

  it('关联渠道被删：不回退到旧手填 Key，并给出提示', () => {
    const r = resolveImageGenConfig({ ...base, linkedApiId: 'gone' }, chans)
    expect(r.missing).toBe(true)
    expect(r.config.apiKey).toBe('')
    expect(imageGenBlocker(r)).toMatch(/已被删除/)
  })

  it('Anthropic 渠道不能出图', () => {
    expect(imageGenBlocker(resolveImageGenConfig({ ...base, linkedApiId: 'c' }, chans))).toMatch(/Anthropic/)
  })

  it('显示名用渠道名', () => {
    expect(apiChannelLabel(chans[0])).toBe('passion GPT')
    expect(apiChannelLabel({ ...chans[0], name: '' })).toBe('gpt-x')
  })
})

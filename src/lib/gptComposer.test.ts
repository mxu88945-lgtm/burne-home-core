import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const chat = readFileSync('src/pages/Chat.tsx', 'utf8')

describe('0.8.9 GPT 同款输入框 + 右上角模型菜单', () => {
  it('composer is one row for every theme: plus, textarea, mic, round key', () => {
    expect(chat).toContain('bw-chat-composer bw-composer-gpt glass-strong flex items-end')
    expect(chat).not.toContain('bw-composer-row')
  })
  it('model pill left the composer and lives in the top-right ⋯ menu', () => {
    const composer = chat.slice(chat.indexOf('bw-composer-gpt'), chat.indexOf('实时语音通话'))
    expect(composer).not.toContain('modelLabel')
    expect(chat).toContain('aria-label="更多"')
    expect(chat).toContain('bw-chat-topmenu')
    expect(chat).toMatch(/setTopMenuOpen\(false\)\s*setModelOpen\(true\)/)
  })
})

describe('0.8.10 右上角 ⋯ 菜单补齐', () => {
  it('has 一起听歌 / 他的日记 / 他的小天地', () => {
    expect(chat).toContain('一起听歌')
    expect(chat).toContain('to="/settings/diary"')
    expect(chat).toContain('他的小天地\n')
    expect(chat).toContain('mu.requestPlay(id, \'\')')
  })
})

describe('0.8.11 右上角改成顾祁砚式单个圆形 ⋯', () => {
  it('drops the pencil capsule and lists model / rename / delete in the menu', () => {
    expect(chat).not.toContain('bw-chat-topcaps')
    expect(chat).toContain('bw-chat-more')
    expect(chat).toContain('重命名对话')
    expect(chat).toContain('删除对话')
  })
})

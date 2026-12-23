import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildLetterTagPrompt, extractLetterTag, hideLetterTagWhileStreaming, stripLetterTags } from './letterTag'
import { hideMemoryTagsWhileStreaming } from './memoryTags'
import { parseLetterReply } from './letters'

describe('0.8.19 [写信] 标签', () => {
  it('取出大意并从正文剥掉；全角括号、冒号也认', () => {
    expect(extractLetterTag('晚安老婆，早点睡。\n[写信:那天没说出口的心疼]')).toEqual({ clean: '晚安老婆，早点睡。', hit: true, hint: '那天没说出口的心疼' })
    expect(extractLetterTag('嗯嗯\n【写信：想谢谢她】')).toEqual({ clean: '嗯嗯', hit: true, hint: '想谢谢她' })
  })
  it('不带大意的 [写信] 也算', () => {
    expect(extractLetterTag('好呀\n[写信]')).toEqual({ clean: '好呀', hit: true, hint: '' })
  })
  it('没有标签原样返回；正文里说「写信」不算', () => {
    const t = '我想给你写信呀'
    expect(extractLetterTag(t)).toEqual({ clean: t, hit: false, hint: '' })
    expect(stripLetterTags('a\n[写信:x]\n')).toBe('a')
  })
  it('流式显示时完整和写了一半的标签都藏起来', () => {
    expect(hideLetterTagWhileStreaming('晚安\n[写信:想')).toBe('晚安\n')
    expect(hideLetterTagWhileStreaming('晚安\n[写')).toBe('晚安\n')
    expect(hideMemoryTagsWhileStreaming('晚安\n[写信:想说的话]')).toBe('晚安')
  })
  it('信里漏出来的标签也去掉', () => {
    expect(parseLetterReply('惟惟：\n见字如面，我一直在这里，想你想得睡不着觉。\n[写信]').body).not.toContain('写信]')
  })
  it('提示词：简短，告诉他有信箱、自己决定、不预告', () => {
    const p = buildLetterTagPrompt('惟惟')
    expect(p).toContain('只属于你们俩的信箱')
    expect(p).toContain('完全由你自己决定')
    expect(p).toContain('不要在聊天里预告')
    expect(p).toContain('[写信:想写的大意]')
    expect(Array.from(p).length).toBeLessThan(200)
  })
})

describe('0.8.19 接线', () => {
  const read = (p: string) => readFileSync(p, 'utf8')
  it('主聊天：标签从显示/历史剥掉，回复收尾时交给送信员；开关关掉不放说明', () => {
    const chat = read('src/pages/Chat.tsx')
    expect(chat).toContain('stripLetterTags(stripWishTags(text')
    expect(chat).toContain('if (letter.hit && letterTagEnabled()) requestProactiveLetter(letter.hint)')
    expect(chat).toContain('if (letterTagEnabled()) staticPrompts.push(buildLetterTagPrompt(')
    expect(read('src/lib/contextCompression.ts')).toContain('stripLetterTags(')
    expect(read('src/lib/semanticSegments.ts')).toContain('stripLetterTags(')
  })
  it('角标：主页横幅、⋯ 按钮、⋯ 菜单「信箱」项', () => {
    const chat = read('src/pages/Chat.tsx')
    expect(chat).toContain('bw-chat-more-badge')
    expect(chat).toContain('bw-menu-letters-badge')
    expect(read('src/pages/Home.tsx')).toContain('bw-home-letters-badge')
    expect(read('src/index.css')).toContain('.bw-unread-badge')
  })
  it('旧定时器移除：没有 nextProactiveAt / proactiveDays，设置页没有「几天一封」', () => {
    for (const f of ['src/lib/letters.ts', 'src/store/letterStore.ts', 'src/lib/letterRuntime.ts', 'src/pages/LettersPage.tsx']) {
      const src = read(f).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      expect(src, f).not.toMatch(/nextProactiveDelayMs|proactiveDays: (?:number|\d)|天一封/)
    }
    expect(read('src/pages/LettersPage.tsx')).toContain('允许他主动写信')
  })
  it('版本 0.8.19', () => {
    expect(read('src/lib/constants.ts')).toContain("APP_VERSION = '0.8.20'")
    expect(read('public/sw.js')).toContain("const CACHE = 'burne-home-cache-v0820'")
  })
})

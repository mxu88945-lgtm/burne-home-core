import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

describe('0.8.24 顶栏中间头像名字 + 身体状态线进小天地', () => {
  const chat = read('src/pages/Chat.tsx')
  const css = read('src/index.css')
  it('顶栏中间挂头像和名字，磨砂半透明气泡', () => {
    expect(chat).toContain('className="bw-chat-identity"')
    expect(chat).toContain('bw-chat-identity-avatar')
    expect(chat).toContain('bw-chat-identity-name">{name}')
    expect(css).toContain('.bw-chat-identity-name')
    expect(css).toMatch(/\.bw-chat-identity-name \{[^}]*backdrop-filter: blur\(14px\)/)
    expect(css).toMatch(/\.bw-chat-identity-name \{[^}]*background: rgba\(255,255,255,\.38\)/)
  })
  it('身体状态线不在聊天顶栏，点头像进小天地，状态在小天地页显示', () => {
    expect(chat).not.toContain('liveBody')
    expect(chat).not.toContain('bodyTurnLine')
    expect(chat).toContain('to="/settings/body-state" state={backToChat} className="bw-chat-identity"')
    const page = read('src/pages/settings/BodyStatePage.tsx')
    expect(page).toContain('bodyTurnLine(current)')
    expect(page).toContain('pauseLabel({ pausedUntil })')
  })
  it('所有主题消息头像去掉（气泡/平铺/档案/壳/顾祁砚平铺/输入中）', () => {
    expect(chat).not.toContain('bw-message-avatar')
    expect(chat).not.toContain('pudding-avatar')
    expect(chat).not.toContain('archive-portrait')
    expect(chat).not.toContain('bw-shell-portrait')
    expect(chat).not.toContain('className="avatar"')
  })
  it('版本 0.8.24', () => {
    expect(read('src/lib/constants.ts')).toContain("APP_VERSION = '0.8.24'")
    expect(read('public/sw.js')).toContain("const CACHE = 'burne-home-cache-v0824'")
  })
})

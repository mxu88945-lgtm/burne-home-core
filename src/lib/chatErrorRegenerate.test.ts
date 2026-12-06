import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ProviderHttpError } from '@/api/tokenBudget'
import {
  FRIENDLY_403,
  describeChatError,
  failedReplyText,
  isErrorPlaceholder,
} from './chatTransportError'
import { buildApiHistoryWindow, selectCompactionBatch } from './contextCompression'
import type { ChatMsg } from '@/store/chatStore'

const rootUrl = new URL('../../', import.meta.url)
const read = (p: string) => readFileSync(new URL(p, rootUrl), 'utf8')

describe('0.8.1 中转站报错翻译', () => {
  it('maps the screenshot error (Upstream access forbidden) to the friendly 403 text and keeps the raw text', () => {
    const raw = 'Upstream access forbidden, please contact administrator'
    const r = describeChatError(new Error(raw))
    expect(r.friendly).toBe(FRIENDLY_403)
    expect(r.raw).toBe(raw)
  })

  it('uses the HTTP status even when the message does not say forbidden', () => {
    const r = describeChatError(new ProviderHttpError('{"error":"no"}', 403))
    expect(r.friendly).toBe(FRIENDLY_403)
    expect(describeChatError(new Error('HTTP 403')).friendly).toBe(FRIENDLY_403)
  })

  it('maps other common relay errors', () => {
    expect(describeChatError(new ProviderHttpError('Invalid API key', 401)).friendly).toContain('401')
    expect(describeChatError(new ProviderHttpError('Too Many Requests', 429)).friendly).toContain('429')
    expect(describeChatError(new ProviderHttpError('Bad Gateway', 502)).friendly).toContain('502')
    expect(describeChatError(new Error('当前分组 default 下对于模型 x 无可用渠道')).friendly).toContain('模型')
    expect(describeChatError(new TypeError('Load failed')).friendly).toContain('网络')
  })

  it('passes unknown errors through without duplicating them as small print', () => {
    expect(describeChatError(new Error('奇怪的错'))).toEqual({ friendly: '奇怪的错', raw: '' })
    expect(describeChatError(new Error(''))).toEqual({ friendly: '连接中断', raw: '' })
  })

  it('failed bubble text points to 重新生成 in the ••• bar, not a ↻ icon that does not exist', () => {
    const t = failedReplyText(FRIENDLY_403)
    expect(t.startsWith('（这条没接上：')).toBe(true)
    expect(t).toContain('重新生成')
    expect(t).not.toContain('↻')
  })
})

describe('0.8.1 失败占位不进上下文', () => {
  const msg = (id: string, role: ChatMsg['role'], text: string, extra: Partial<ChatMsg> = {}): ChatMsg => ({ id, role, text, at: '', ...extra })

  it('recognizes flagged, legacy-text and old transport placeholders, never her own messages', () => {
    expect(isErrorPlaceholder(msg('a', 'companion', '半句话', { failed: true }))).toBe(true)
    expect(isErrorPlaceholder(msg('b', 'companion', '（这条没接上：Upstream access forbidden, please contact administrator。点 ↻ 重新生成）'))).toBe(true)
    expect(isErrorPlaceholder(msg('c', 'companion', '（消息没送到：HTTP 403）'))).toBe(true)
    expect(isErrorPlaceholder(msg('d', 'me', '（这条没接上：我自己打的'))).toBe(false)
    expect(isErrorPlaceholder(msg('e', 'companion', '我在呢'))).toBe(false)
  })

  it('drops placeholders from the API window and the continuity batch', () => {
    const history = [
      msg('u1', 'me', '在吗'),
      msg('x1', 'companion', '（这条没接上：Upstream access forbidden。点 ↻ 重新生成）'),
      msg('u2', 'me', '回来了'),
      msg('x2', 'companion', failedReplyText(FRIENDLY_403), { failed: true }),
    ]
    const ids = buildApiHistoryWindow(history).messages.map((m) => m.id)
    expect(ids).toEqual(['u1', 'u2'])
    const many = Array.from({ length: 30 }, (_, i) =>
      i % 3 === 2 ? msg(`f${i}`, 'companion', failedReplyText('x'), { failed: true }) : msg(`m${i}`, i % 2 ? 'companion' : 'me', `话${i}`),
    )
    expect(selectCompactionBatch(many, undefined, 2).some((m) => m.id.startsWith('f'))).toBe(false)
  })

  it('Chat.tsx filters placeholders at the top of respond() and in memory extraction', () => {
    const chat = read('src/pages/Chat.tsx')
    expect(chat).toMatch(/async function respond\(rawHistory: Msg\[\]\) \{\s*\/\/[^\n]*\n\s*const history = rawHistory\.filter\(\(m\) => !isErrorPlaceholder\(m\)\)/)
    expect(chat).toContain("history.filter((m) => !isErrorPlaceholder(m)).slice(-14)")
    expect(chat).toContain('!isErrorPlaceholder(m) && (m.text.trim()')
    expect(chat).toContain('failedReplyText(why.friendly)')
    expect(chat).toContain('原始报错：{m.errorRaw}')
    expect(chat).not.toContain('点 ↻ 重新生成')
  })
})

describe('0.8.1 重新生成在操作条里', () => {
  const chat = read('src/pages/Chat.tsx')

  it('puts 重新生成 directly in the ••• action bar for his messages, right after 编辑 and before 更多', () => {
    const edit = chat.indexOf('\n                            编辑\n')
    const regen = chat.indexOf('bw-msg-regenerate')
    const more = chat.indexOf('\n                            更多\n')
    expect(edit).toBeGreaterThan(0)
    expect(regen).toBeGreaterThan(edit)
    expect(more).toBeGreaterThan(regen)
    const block = chat.slice(edit, more)
    expect(block).toContain('{!me && (')
    expect(block).toContain('regenerate(m.id)')
    // 不在失败气泡里另放 ↻ 按钮（她要求保持简单）
    expect(chat).not.toMatch(/↻ 重新生成/)
  })

  it('regenerate refuses when not connected instead of deleting the bubble, and confirms before dropping later messages', () => {
    const fn = chat.slice(chat.indexOf('async function regenerate'), chat.indexOf('function startEdit'))
    expect(fn.indexOf('if (!connected)')).toBeLessThan(fn.indexOf('setMessages(history)'))
    expect(fn).toContain('window.confirm(')
  })
})

describe('0.8.1 Réponse 信笺字靠右', () => {
  const css = read('src/themeArchives.css')
  it('shrink-wraps the user greynote content and pushes it to the right edge', () => {
    expect(css).toContain('.bw-chat-messages .archive-row.archive-greynote.user .archive-body > .bw-message-content { width: fit-content !important; max-width: 100% !important; margin-left: auto !important;')
    expect(css).toContain('.bw-chat-messages .archive-row.archive-greynote.user .archive-body { text-align: right !important; }')
    // Réponse 分割线仍在，且居中
    expect(css).toContain(".bw-chat-messages .archive-greynote.user .archive-body::before { content: 'Réponse'; }")
    expect(css).toContain('.bw-chat-messages .archive-row.archive-greynote.user .archive-body::before { text-align: center; }')
  })
})

describe('0.8.1 版本号', () => {
  it('keeps APP_VERSION and the service worker cache name in sync', () => {
    // 0.8.2 起不再钉死版本号：只检查两边同步（具体版本由当期的回归钉住）。
    const version = read('src/lib/constants.ts').match(/APP_VERSION = '(\d+)\.(\d+)\.(\d+)'/)
    expect(version).not.toBeNull()
    expect(read('public/sw.js')).toContain(`const CACHE = 'burne-home-cache-v${version![1]}${version![2]}${version![3]}'`)
  })
})

describe('0.8.1 「更多」浮层不被输入栏盖住', async () => {
  const { placeMoreMenu } = await import('./moreMenuPlacement')
  const view = { width: 390, height: 844, floorY: 700 } // 输入栏上沿在 700
  const menu = { width: 150, height: 52 }

  it('opens below the button when there is room above the composer', () => {
    expect(placeMoreMenu({ left: 100, top: 300, bottom: 330 }, view, menu)).toEqual({ x: 100, y: 334, up: false })
  })

  it('flips upward when the space below is under the composer even though the viewport has room (her screenshot)', () => {
    // 按钮底在 660：视口底 844 放得下，但输入栏从 700 开始 → 必须翻上去
    const r = placeMoreMenu({ left: 100, top: 630, bottom: 660 }, view, menu)
    expect(r.up).toBe(true)
    expect(r.y + menu.height).toBeLessThanOrEqual(630)
  })

  it('falls back to the viewport bottom when no composer is found and clamps x inside the screen', () => {
    const r = placeMoreMenu({ left: 380, top: 800, bottom: 830 }, { width: 390, height: 844, floorY: null }, menu)
    expect(r.up).toBe(true)
    expect(r.x).toBe(390 - 150 - 8)
  })

  it('Chat.tsx measures the composer top and portals the menu out of the z-10 scroll area', () => {
    const chat = read('src/pages/Chat.tsx')
    expect(chat).toContain("document.querySelector('.bw-chat-composer')?.getBoundingClientRect().top")
    expect(chat).toContain('placeMoreMenu(')
    expect(chat).toMatch(/moreMenu && createPortal\(/)
    expect(chat).toContain("document.getElementById('bw-app-shell') || document.body,")
    const css = read('src/index.css')
    expect(css).toMatch(/\.bw-msg-more-menu \{ position: fixed; z-index: 1003;/)
  })
})

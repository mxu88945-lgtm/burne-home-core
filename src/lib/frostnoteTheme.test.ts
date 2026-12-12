import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// 0.8.2 磨砂信笺：浅灰信笺的副本 + 磨砂玻璃（移植顾祁砚 v1.0.71）。检查新主题在、浅灰信笺原样未动、blur 只在信纸和输入框上。
const rootUrl = new URL('../../', import.meta.url)
const read = (p: string) => readFileSync(new URL(p, rootUrl), 'utf8')

const store = read('src/store/themeStore.ts')
const chat = read('src/pages/Chat.tsx')
const css = read('src/index.css')
const archives = read('src/themeArchives.css')
const frost = read('src/themeFrostnote.css')
const html = read('index.html')
const themePage = read('src/pages/ThemePage.tsx')

/** 去掉注释后按 } 切规则 */
const rules = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').split('}')

describe('0.8.10 版本号', () => {
  it('bumps APP_VERSION and the service worker cache together', () => {
    expect(read('src/lib/constants.ts')).toContain("APP_VERSION = '0.8.10'")
    expect(read('public/sw.js')).toContain("const CACHE = 'burne-home-cache-v0810'")
  })
})

describe('0.8.2 浅灰信笺不变', () => {
  it('leaves src/themeArchives.css byte-identical to 0.8.1', () => {
    expect(createHash('sha256').update(archives).digest('hex')).toBe('bdaf2f63a304ec3d6ca366254822f07a68835671189fca7e25c1d1ab0467bbea')
    expect(archives).not.toContain('frostnote')
  })

  it('keeps the greynote picker entry, bar colour, variables and heading', () => {
    expect(store).toContain("{ id: 'greynote', name: '浅灰信笺', emoji: '✉︎', desc: '浅灰底 · 白信纸 · 蓝粉对白', swatches: ['#f1f1f0', '#ffffff', '#e5e4e2', '#3a6482', '#3a3836'] },")
    expect(store).toContain("greynote: '#f1f1f0',")
    expect(css).toContain("[data-theme='greynote'] {\n  --bg-to: #f1f1f0; --bg-mesh: #f1f1f0;")
    expect(chat).toContain(`if (theme === 'greynote') return (\n    <div className="archive-heading">{cover}<div className="archive-heading-copy"><strong className="archive-name">{name}</strong><small>{me ? 'à toi' : 'pour toi'}</small></div></div>\n  )`)
  })

  it('never lets frostnote styles target greynote', () => {
    expect(frost).not.toMatch(/archive-greynote|'greynote'|"greynote"/)
  })
})

describe('0.8.2 磨砂信笺可选', () => {
  it('is a selectable theme with its own bar colour and first-frame preheat', () => {
    expect(store).toContain("| 'greynote' | 'frostnote'")
    expect(store).toContain("{ id: 'frostnote', name: '磨砂信笺'")
    expect((store.match(/id: 'frostnote'/g) || []).length).toBe(1)
    expect(store).toContain("frostnote: '#f1f1f0',")
    expect(store).toContain("const DEFAULT_THEME: ThemeId = 'claude'")
    expect(html).toContain("'greynote','frostnote']")
    expect(html).toContain("frostnote:'#f1f1f0'")
    expect(css).toContain("[data-theme='frostnote'] {")
  })

  it('renders as an archive theme with the greynote heading structure', () => {
    // 0.8.5：主题分组挪到 src/lib/chatThemeSets.ts（外观页预览也要用）
    const sets = read('src/lib/chatThemeSets.ts')
    expect(chat).toContain("import { ARCHIVE_THEMES, FLAT_GQ_THEMES, SHELL_THEMES } from '@/lib/chatThemeSets'")
    expect(sets).toContain("'pudding', 'greynote', 'frostnote',\n])")
    expect(sets).toContain("'nightglow', 'pudding', 'greynote', 'frostnote'])")
    expect(chat).toContain("if (theme === 'frostnote') return (")
    expect(chat).toContain("import '@/themeFrostnote.css'")
    expect(chat.indexOf("import '@/themeArchives.css'")).toBeLessThan(chat.indexOf("import '@/themeFrostnote.css'"))
  })

  it('has a frosted swatch preview in the theme picker', () => {
    expect(themePage).toContain('data-theme-preview={t.id}')
    expect(themePage).toContain('bw-theme-preview-ball')
    expect(css).toContain(".bw-theme-preview[data-theme-preview='frostnote']::before")
    expect(css).toMatch(/\.bw-theme-preview\[data-theme-preview='frostnote'\]::before \{[^}]*backdrop-filter: blur\(6px\)/)
  })
})

describe('0.8.2 磨砂在 iOS 17 及更早也生效', () => {
  it('keeps a -webkit- @supports branch after autoprefixer (an `or` gets its -webkit- half stripped)', async () => {
    const postcss = (await import('postcss')).default
    const autoprefixer = (await import('autoprefixer')).default
    // 只看 @supports 条件留没留下；-webkit- 声明在真构建里由 Vite/esbuild 按 Safari 目标补回（已在 dist 里核对过）。
    const out = (await postcss([autoprefixer]).process(frost, { from: undefined })).css
    expect(out).toMatch(/@supports \(-webkit-backdrop-filter: blur\(1px\)\) \{\s*\/\* autoprefixer: off \*\/\s*\.bw-chat-messages \.archive-frostnote \.archive-body \{[^}]*backdrop-filter: blur\(24px\)/)
    expect(out).toMatch(/@supports \(-webkit-backdrop-filter: blur\(1px\)\) \{\s*\/\* autoprefixer: off \*\/\s*\[data-theme='frostnote'\] \.bw-chat-composer \{[^}]*backdrop-filter: blur\(24px\)/)
  })
})

describe('0.8.2 磨砂信笺样式', () => {
  it('frosts the letter card under @supports with an opaque .92 fallback', () => {
    expect(frost).toMatch(/\.bw-chat-messages \.archive-frostnote \.archive-body \{[^}]*border: 1px solid rgba\(255,255,255,\.6\)[^}]*background: rgba\(255,255,255,\.92\)[^}]*box-shadow: 0 8px 24px rgba\(40,44,52,\.10\), inset 0 1px 0 rgba\(255,255,255,\.55\)/)
    expect(frost).toMatch(/@supports \(-webkit-backdrop-filter: blur\(1px\)\) \{\s*\/\* autoprefixer: off \*\/\s*\.bw-chat-messages \.archive-frostnote \.archive-body \{ background: rgba\(255,255,255,\.7\) !important; -webkit-backdrop-filter: blur\(24px\) saturate\(1\.25\) !important; backdrop-filter: blur\(24px\) saturate\(1\.25\) !important; \}/)
    expect(frost).toMatch(/@supports \(backdrop-filter: blur\(1px\)\) \{\s*\/\* autoprefixer: off \*\/\s*\.bw-chat-messages \.archive-frostnote \.archive-body \{ background: rgba\(255,255,255,\.7\) !important; -webkit-backdrop-filter: blur\(24px\) saturate\(1\.25\) !important; backdrop-filter: blur\(24px\) saturate\(1\.25\) !important; \}/)
    expect(frost).toMatch(/\.archive-frostnote \.archive-body \{[^}]*color: #33312f/)
  })

  it('keeps the Mon Chéri / Réponse headers with thin side lines', () => {
    expect(frost).toContain("content: 'Mon Chéri'")
    expect(frost).toContain("font: italic 13px/1 Georgia,'Times New Roman',serif")
    expect(frost).toContain('left center / calc(50% - 46px) 1px no-repeat')
    expect(frost).toContain(".bw-chat-messages .archive-frostnote.user .archive-body::before { content: 'Réponse'; }")
  })

  it('draws dialogue as translucent blue-grey pills, one per line, without their own blur', () => {
    const quote = frost.match(/\.archive-frostnote \.archive-body :is\(span\.chat-quote,\.bw-chat-quote,\.message-quote\) \{([^}]*)\}/)
    expect(quote).not.toBeNull()
    const q = quote![1]
    expect(q).toContain('background: rgba(225,232,245,.45) !important')
    expect(q).toContain('border: 1px solid rgba(255,255,255,.55) !important')
    expect(q).toContain('border-radius: 10px !important')
    expect(q).toContain('box-decoration-break: clone !important; -webkit-box-decoration-break: clone !important')
    expect(q).toContain('color: #3a6482 !important')
    expect(q).toContain('display: inline !important')
    expect(q).not.toMatch(/backdrop-filter/)
  })

  it('frosts her Réponse card cooler and keeps 0.8.1 right-aligned text block', () => {
    expect(frost).toContain('.bw-chat-messages .archive-row.archive-frostnote.user .archive-body { background: rgba(244,246,250,.7) !important; }')
    expect(frost).toContain('.bw-chat-messages .archive-row.archive-frostnote.user .archive-body { width: fit-content !important; min-width: 190px !important; margin-left: auto !important; background: rgba(246,247,250,.92) !important; }')
    expect(frost).toContain('.bw-chat-messages .archive-row.archive-frostnote.user .archive-body { text-align: right !important; }')
    expect(frost).toContain('.bw-chat-messages .archive-row.archive-frostnote.user .archive-body > .bw-message-content { width: fit-content !important; max-width: 100% !important; margin-left: auto !important; margin-right: 0 !important; text-align: left !important; }')
    expect(frost).toContain('.bw-chat-messages .archive-row.archive-frostnote.user .archive-body::before { text-align: center; }')
  })

  it('frosts the composer capsule with a fallback', () => {
    expect(frost).toMatch(/\[data-theme='frostnote'\] \.bw-chat-composer \{[^}]*background: rgba\(255,255,255,\.92\)/)
    expect(frost).toMatch(/\[data-theme='frostnote'\] \.bw-chat-composer \{ background: rgba\(255,255,255,\.84\) !important; -webkit-backdrop-filter: blur\(24px\) saturate\(1\.25\) !important; backdrop-filter: blur\(24px\) saturate\(1\.25\) !important; \}/)
  })

  it('uses blur only on the cards and the composer', () => {
    const blurred = rules(frost).filter((r) => /backdrop-filter:\s*blur\((?!1px)/.test(r))
    expect(blurred.length).toBe(4) // 信纸、输入框各两段 @supports（-webkit- / 不带前缀）
    expect(blurred.every((r) => /\.archive-body \{|\.bw-chat-composer \{/.test(r))).toBe(true)
    expect(frost).not.toMatch(/url\(|animation/)
  })
})

describe('0.8.5 磨砂信笺：壁纸只跟模糊滑块走，卡片贴预糊壁纸', () => {
  it('drops the 0.8.4 forced wallpaper blur, scale and white veil', () => {
    expect(chat).not.toContain('--chat-bg-blur')
    expect(chat).not.toContain('chat-wallpaper-veil')
    expect(frost).not.toMatch(/chat-wallpaper-(photo|veil)/)
    expect(frost).not.toMatch(/scale\(1\.06\)/)
    expect(frost).not.toMatch(/blur\(max\(/)
  })

  it('renders the chat wallpaper through the shared style helper and wires the frost fallback', () => {
    expect(chat).toContain('className="chat-wallpaper-layer chat-wallpaper-photo pointer-events-none absolute -inset-3 z-0 bg-center bg-no-repeat"')
    expect(chat).toContain('style={chatWallpaperStyle(chatBg, chatBgFit, chatBgOpacity, chatBgBlur)}')
    expect(chat).toContain("enabled: theme === 'frostnote' && !!chatBg,")
    expect(chat).toContain("alwaysSelector: '.bw-chat-composer',")
    expect(chat).toContain('<div ref={shellRef} className="bw-chat-shell')
  })

  it('has a live preview in 外观 → 聊天背景 fed by the same four settings', () => {
    const am = read('src/components/settings/AppearanceManager.tsx')
    const pv = read('src/components/settings/ChatBgPreview.tsx')
    expect(am).toContain('<ChatBgPreview')
    for (const k of ['chatBgFit', 'chatBgOpacity', 'chatBgDim', 'chatBgBlur']) expect(am).toMatch(new RegExp(`=\\{[^}]*appearance\\.${k}`))
    expect(pv).toContain('当前主题 · 实时预览')
    expect(pv).toContain('chatWallpaperStyle(src, fit, opacity, blur)')
    expect(pv).toContain('useFrostFallback(')
    expect(pv).toContain("archive-row archive-${theme}")
  })

  it('puts an autoprefixer: off comment inside every @supports block', () => {
    const blocks = frost.match(/@supports [^{]*\{\n[^\n]*/g) || []
    expect(blocks.length).toBe(6)
    expect(blocks.every((b) => b.endsWith('/* autoprefixer: off */'))).toBe(true)
  })
})


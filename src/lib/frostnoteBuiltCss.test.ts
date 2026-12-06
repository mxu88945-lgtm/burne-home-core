import { fileURLToPath, URL } from 'node:url'
import { describe, expect, it } from 'vitest'

// 0.8.3 磨砂信笺回归：看「构建出来的」CSS，而不是源文件。
// 她 iPhone 上 0.8.2 的信纸几乎没磨砂、照片清清楚楚，输入框后面的字也能读：
// 这里钉住构建产物里 -webkit-backdrop-filter 真的在、@supports 两段都在、透明度在要求范围、层叠赢过消息区的 backdrop-filter:none。
// 用跟正式构建同一套流程（Vite + 项目的 postcss/tailwind/autoprefixer + 默认 Safari 14 目标的 esbuild 压缩）只构建这三张样式表。

const root = fileURLToPath(new URL('../../', import.meta.url))

async function buildCss(): Promise<string> {
  const { build } = await import('vite')
  const entryId = 'virtual:frostnote-css-entry'
  const out = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    resolve: { alias: { '@': fileURLToPath(new URL('../', import.meta.url)) } },
    plugins: [{
      name: 'frostnote-css-entry',
      resolveId: (id) => (id === entryId ? '\0' + entryId : null),
      load: (id) => (id === '\0' + entryId ? "import '@/index.css'\nimport '@/themeArchives.css'\nimport '@/themeFrostnote.css'\n" : null),
    }],
    build: { write: false, emptyOutDir: false, rollupOptions: { input: entryId } },
  })
  const outputs = (Array.isArray(out) ? out : [out]).flatMap((o) => ('output' in o ? o.output : []))
  const css = outputs.find((f) => f.type === 'asset' && f.fileName.endsWith('.css'))
  if (!css || css.type !== 'asset') throw new Error('no css asset built')
  return String(css.source)
}

/** #rrggbbaa / #rgba / rgba() → alpha */
function alphaOf(bg: string): number {
  const v = bg.trim()
  let m = v.match(/^#([0-9a-f]{8})$/i)
  if (m) return parseInt(m[1].slice(6), 16) / 255
  m = v.match(/^#([0-9a-f]{4})$/i)
  if (m) return parseInt(m[1][3] + m[1][3], 16) / 255
  if (/^#([0-9a-f]{6}|[0-9a-f]{3})$/i.test(v) || v === '#fff' || v === 'white') return 1
  m = v.match(/rgba?\([^)]*?[,/]\s*([\d.]+)\s*\)/)
  if (m) return parseFloat(m[1])
  throw new Error(`unparsed colour ${bg}`)
}

/** @supports (<cond>){ <selector>{<body>} } 里该选择器的声明 */
function supportsBody(css: string, cond: string, selector: string): string | null {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = css.match(new RegExp(`@supports ${esc(cond)}\\s*\\{${esc(selector)}\\{([^}]*)\\}`))
  return m ? m[1] : null
}

function decl(body: string, prop: string): string | null {
  const m = body.match(new RegExp(`(?:^|;)${prop.replace(/-/g, '\\-')}:([^;!]*)`))
  return m ? m[1].trim() : null
}

const CARD = '.bw-chat-messages .archive-frostnote .archive-body'
const HER_CARD = '.bw-chat-messages .archive-row.archive-frostnote.user .archive-body'
const COMPOSER = '[data-theme=frostnote] .bw-chat-composer'
const CONDS = ['(-webkit-backdrop-filter: blur(1px))', '(backdrop-filter: blur(1px))']

describe('0.8.3 磨砂信笺：构建产物', async () => {
  const css = await buildCss()

  it('keeps both @supports branches with -webkit-backdrop-filter on the letter card and the composer', () => {
    for (const cond of CONDS) {
      for (const sel of [CARD, COMPOSER]) {
        const body = supportsBody(css, cond, sel)
        expect(body, `${cond} ${sel}`).not.toBeNull()
        expect(decl(body!, '-webkit-backdrop-filter')).toBe('blur(24px) saturate(1.25)')
        expect(decl(body!, 'backdrop-filter')).toBe('blur(24px) saturate(1.25)')
        expect(body!).toContain('-webkit-backdrop-filter:blur(24px) saturate(1.25)!important')
      }
    }
  })

  it('frosted cards are .68–.72 white, her Réponse card too; the composer is at least .8 so text behind it is not legible', () => {
    for (const cond of CONDS) {
      const card = alphaOf(decl(supportsBody(css, cond, CARD)!, 'background')!)
      expect(card).toBeGreaterThanOrEqual(0.68)
      expect(card).toBeLessThanOrEqual(0.72)
      const her = alphaOf(decl(supportsBody(css, cond, HER_CARD)!, 'background')!)
      expect(her).toBeGreaterThanOrEqual(0.68)
      expect(her).toBeLessThanOrEqual(0.72)
      expect(alphaOf(decl(supportsBody(css, cond, COMPOSER)!, 'background')!)).toBeGreaterThanOrEqual(0.8)
    }
  })

  it('falls back to near-opaque (≥ .9) when backdrop-filter is unsupported', () => {
    const plain = (sel: string) => {
      // 不在 @supports 里的那条（第一次出现、且带 border 的基础规则）
      const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const m = css.match(new RegExp(`(?:^|\\})${esc}\\{([^}]*border:[^}]*)\\}`))
      return m ? m[1] : null
    }
    const card = plain(CARD)
    const composer = plain(COMPOSER)
    expect(card).not.toBeNull()
    expect(composer).not.toBeNull()
    expect(alphaOf(decl(card!, 'background')!)).toBeGreaterThanOrEqual(0.9)
    expect(alphaOf(decl(composer!, 'background')!)).toBeGreaterThanOrEqual(0.9)
    expect(decl(card!, 'backdrop-filter')).toBeNull()
  })

  it('the frosted card selector out-specifies the message-area backdrop-filter kill rule', () => {
    expect(css).toContain('.bw-chat-messages,.bw-chat-messages *{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}')
    const classes = (s: string) => (s.match(/\.[\w-]+|\[[^\]]+\]/g) || []).length
    expect(classes(CARD)).toBeGreaterThan(classes('.bw-chat-messages *'))
    expect(classes(HER_CARD)).toBeGreaterThan(classes('.bw-chat-messages *'))
  })

  it('mirrors 顾祁砚 structure under frostnote: no isolation group on the chat shell, absolute wallpaper in the PWA', () => {
    expect(css).toMatch(/\[data-theme=frostnote\] \.bw-chat-shell\{isolation:auto!important;z-index:0\}/)
    expect(css).toMatch(/html\[data-standalone=true\]\[data-theme=frostnote\] \.chat-wallpaper-layer\{position:absolute;/)
  })

  it('leaves greynote and the dialogue pills without their own blur', () => {
    const pills = css.match(/\.archive-frostnote \.archive-body :is\(span\.chat-quote,\.bw-chat-quote,\.message-quote\)\{([^}]*)\}/)
    expect(pills).not.toBeNull()
    expect(pills![1]).not.toMatch(/backdrop-filter/)
    expect(css).not.toMatch(/archive-greynote[^{]*\{[^}]*backdrop-filter:blur/)
  })
}, 120_000)

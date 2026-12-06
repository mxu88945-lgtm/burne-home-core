import { fileURLToPath, URL } from 'node:url'
import { describe, expect, it } from 'vitest'

// 0.8.3 磨砂信笺回归：看「构建出来的」CSS，而不是源文件。
// 她 iPhone 上 0.8.2 的信纸几乎没磨砂、照片清清楚楚，输入框后面的字也能读：
// 这里钉住构建产物里 -webkit-backdrop-filter 真的在、@supports 两段都在、透明度在要求范围、层叠赢过消息区的 backdrop-filter:none。
// 0.8.4：壁纸图本身 blur ≥ 6px + scale 1.06 + .3 白纱（照顾祁砚 applyChatBg）；无磨砂兜底与「降低透明度」统一 .92；PWA 壁纸回到 fixed。\n// 用跟正式构建同一套流程（Vite + 项目的 postcss/tailwind/autoprefixer + 默认 Safari 14 目标的 esbuild 压缩）只构建这三张样式表。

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

describe('0.8.3/0.8.4 磨砂信笺：构建产物', async () => {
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

  it('falls back to .92 near-opaque white on the letter card, her Réponse card and the composer when backdrop-filter is unsupported', () => {
    const plain = (sel: string, must: string) => {
      // 不在 @supports / @media 里的那条基础规则（带 must 这个声明的那条）
      const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const m = css.match(new RegExp(`(?:^|\\})${esc}\\{([^}]*${must}[^}]*)\\}`))
      return m ? m[1] : null
    }
    const card = plain(CARD, 'border:')
    const her = plain(HER_CARD, 'min-width:190px')
    const composer = plain(COMPOSER, 'border:')
    for (const [name, body] of [['card', card], ['her', her], ['composer', composer]] as const) {
      expect(body, name).not.toBeNull()
      expect(alphaOf(decl(body!, 'background')!), name).toBeCloseTo(0.92, 2)
    }
    expect(decl(card!, 'backdrop-filter')).toBeNull()
  })

  it('uses the same .92 with no backdrop blur under prefers-reduced-transparency, after the @supports branches', () => {
    const m = css.match(/@media \(prefers-reduced-transparency: ?reduce\)\s*\{((?:[^{}]*\{[^}]*\})+)\}/)
    expect(m).not.toBeNull()
    const block = m![1]
    const ruleOf = (sel: string) => {
      const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const r = block.match(new RegExp(`(?:^|\\})${esc}\\{([^}]*)\\}`))
      return r ? r[1] : null
    }
    for (const sel of [CARD, HER_CARD, COMPOSER]) {
      const body = ruleOf(sel)
      expect(body, sel).not.toBeNull()
      expect(alphaOf(decl(body!, 'background')!), sel).toBeCloseTo(0.92, 2)
      expect(body!).toContain('!important')
    }
    expect(decl(ruleOf(CARD)!, 'backdrop-filter')).toBe('none')
    expect(decl(ruleOf(CARD)!, '-webkit-backdrop-filter')).toBe('none')
    expect(decl(ruleOf(COMPOSER)!, 'backdrop-filter')).toBe('none')
    // 后出现才压得过同权重的 @supports
    expect(css.indexOf('@media (prefers-reduced-transparency')).toBeGreaterThan(css.lastIndexOf('@supports (backdrop-filter: blur(1px))'))
  })

  it('0.8.5: no forced wallpaper blur / scale / veil in any theme (the wallpaper follows only her 模糊 slider)', () => {
    expect(css).not.toMatch(/chat-wallpaper-(?:photo|veil)\{/)
    expect(css).not.toContain('--chat-bg-blur')
    expect(css).not.toContain('scale(1.06)')
  })

  it('0.8.5: the pre-blurred wallpaper fallback paints the cards and the composer, out-specifies every frosted rule and turns backdrop-filter off', () => {
    const FB = '[data-theme=frostnote] [data-frost-fallback=on] '
    const selectors = [FB + CARD, FB + HER_CARD, FB + '.bw-chat-composer']
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const m = css.match(new RegExp(`${selectors.map(esc).join(',')}\\{([^}]*)\\}`))
    expect(m, 'combined fallback rule').not.toBeNull()
    const body = m![1]
    expect(body).toContain('var(--fx-img)')
    expect(body).toMatch(/var\(--fx-x,\s?0(px)?\)\s?var\(--fx-y,\s?0(px)?\)\s?\/\s?var\(--fx-w/)
    expect(body).toMatch(/backdrop-filter:none!important/)
    expect(body).toMatch(/background:[^;]*!important/)
    const n = (s: string) => (s.match(/\.[\w-]+|\[[^\]]+\]/g) || []).length
    expect(n(FB + CARD)).toBeGreaterThan(n(CARD))
    expect(n(FB + HER_CARD)).toBeGreaterThan(n(HER_CARD))
    expect(n(FB + '.bw-chat-composer')).toBeGreaterThan(n(COMPOSER))
    // 白纱 .65–.70
    const tint = (sel: string) => {
      const r = css.match(new RegExp(`(?:^|\\})${esc(sel)}\\{--fx-tint:([^;}]*)`))
      return r ? alphaOf(r[1]) : null
    }
    for (const t of [tint(selectors.join(',')), tint(FB + HER_CARD), tint(FB + '.bw-chat-composer')]) {
      expect(t).not.toBeNull()
      expect(t!).toBeGreaterThanOrEqual(0.65)
      expect(t!).toBeLessThanOrEqual(0.7)
    }
  })

  it('the frosted card selector out-specifies the message-area backdrop-filter kill rule', () => {
    expect(css).toContain('.bw-chat-messages,.bw-chat-messages *{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}')
    const classes = (s: string) => (s.match(/\.[\w-]+|\[[^\]]+\]/g) || []).length
    expect(classes(CARD)).toBeGreaterThan(classes('.bw-chat-messages *'))
    expect(classes(HER_CARD)).toBeGreaterThan(classes('.bw-chat-messages *'))
  })

  it('keeps the chat shell without an isolation group, and the PWA wallpaper back on index.css fixed (0.8.3 absolute reverted)', () => {
    expect(css).toMatch(/\[data-theme=frostnote\] \.bw-chat-shell\{isolation:auto!important;z-index:0\}/)
    expect(css).toContain('html[data-standalone=true] .chat-wallpaper-layer{position:fixed;')
    expect(css).not.toMatch(/\[data-theme=frostnote\] \.chat-wallpaper-layer\{[^}]*position:absolute/)
  })

  it('leaves greynote and the dialogue pills without their own blur', () => {
    const pills = css.match(/\.archive-frostnote \.archive-body :is\(span\.chat-quote,\.bw-chat-quote,\.message-quote\)\{([^}]*)\}/)
    expect(pills).not.toBeNull()
    expect(pills![1]).not.toMatch(/backdrop-filter/)
    expect(css).not.toMatch(/archive-greynote[^{]*\{[^}]*backdrop-filter:blur/)
  })
}, 120_000)

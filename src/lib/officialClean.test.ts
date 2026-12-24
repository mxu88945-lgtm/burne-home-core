import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

describe('0.8.23 官端简洁版（Claude 官端 / ChatGPT 官端 / 素白）', () => {
  const css = read('src/themeGpt.css')
  const block = css.slice(css.indexOf('0.8.23 官端简洁版'))
  it('对白不再是灰胶囊，整行对白不套卡', () => {
    expect(block).toContain("html:is([data-theme='claude'],[data-theme='gpt'],[data-theme='ink']) .bw-chat-messages :is(.bw-chat-quote")
    expect(block).toMatch(/background: none !important; box-shadow: none !important/)
    expect(block).toMatch(/\.bw-rich-line\.bw-quote-line \{[^}]*background: transparent/)
  })
  it('正文行高 / 段距，字号跟正文字号', () => {
    expect(block).toMatch(/\[data-theme='claude'\] [^{]*companion \.bw-message-bubble \{ line-height: 1\.75/)
    expect(block).toMatch(/\[data-theme='ink'\]\) [^{]*companion \.bw-message-bubble \{ line-height: 1\.65/)
    expect(block).toContain('margin-bottom: 1em')
    expect(block).toContain('font-size: var(--chat-fs, 17px) !important')
  })
  it('她的气泡浅灰 22px', () => {
    expect(block).toContain('padding: 12px 17px !important; border: 0 !important; border-radius: 22px !important')
    expect(block).toContain('background: #efefed !important')
    expect(block).toContain('background: #f3f3f3 !important')
  })
  it('说明不再写灰色胶囊，版本 0.8.23', () => {
    expect(read('src/store/themeStore.ts')).toContain("desc: '纯白简约 · 平铺正文'")
    expect(read('src/store/themeStore.ts')).not.toContain('灰色胶囊')
    expect(read('src/lib/constants.ts')).toContain("APP_VERSION = '0.8.23'")
    expect(read('public/sw.js')).toContain("const CACHE = 'burne-home-cache-v0823'")
  })
})

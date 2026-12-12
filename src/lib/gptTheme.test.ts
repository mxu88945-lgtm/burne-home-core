import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const rootUrl = new URL('../../', import.meta.url)

describe('0.8.8 ChatGPT 官端主题', () => {
  it('is selectable, has a bar colour, and its css loads globally', () => {
    const store = readFileSync(new URL('src/store/themeStore.ts', rootUrl), 'utf8')
    const main = readFileSync(new URL('src/main.tsx', rootUrl), 'utf8')
    expect(store).toContain("id: 'gpt', name: 'ChatGPT 官端'")
    expect(store).toContain("gpt: '#ffffff'")
    expect(store).toContain("const DEFAULT_THEME: ThemeId = 'claude'")
    expect(main).toContain("import './themeGpt.css'")
  })
  it('lays the assistant flat with no avatar and gives her a grey pill', () => {
    const css = readFileSync(new URL('src/themeGpt.css', rootUrl), 'utf8')
    expect(css).toContain("[data-theme='gpt'] {")
    expect(css).toMatch(/\[data-theme='gpt'\] \.bw-chat-messages \.bw-message > \.bw-message-avatar[^{]*\{ display: none; \}/)
    expect(css).toMatch(/bw-message-companion \.bw-message-bubble \{[^}]*background: transparent !important/)
    expect(css).toMatch(/bw-message-me \.bw-message-bubble \{[^}]*background: #f4f4f4 !important/)
  })
})

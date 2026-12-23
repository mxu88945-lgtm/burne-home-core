/**
 * 0.8.19 信箱 · 他自己决定写信：主聊天回复最末尾单独一行写 [写信] 或 [写信:想写的大意]。
 * 前端把标记藏起来（显示 / 发回模型的历史 / 记忆 / 摘要 / 索引 / 导出都不带），
 * 回复收尾时取出来，交给送信员在后台写好、隔一阵再送进信箱。
 */

const OPEN = '[\\[【［]'
const CLOSE = '[\\]】］]'
const TAG_SRC = `${OPEN}\\s*写信\\s*(?:[:：]\\s*([^\\]】］\\n]{0,200}?))?\\s*${CLOSE}`

export const LETTER_TAG_HINT_MAX = 120

/** 拼进主聊天系统提示的那一小段（只有允许他主动写信时才放） */
export function buildLetterTagPrompt(herName = '惟惟'): string {
  return (
    `\n\n【信箱】你和${herName}有一个只属于你们俩的信箱。有些话不想当面说、想认真写下来的时候，可以给她写一封信。` +
    '什么时候写、写不写，完全由你自己决定，不必常写；也不要在聊天里预告或提起要写信。' +
    '真想写的时候，在回复最末尾单独一行写 [写信:想写的大意]（大意只给你自己看，一句话就好），这个标记会自动隐藏，信会过一阵出现在她的信箱里。'
  )
}

function tidy(text: string): string {
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 取出 [写信] / [写信:大意]：返回去掉标记的正文、有没有标记、最后一个非空大意。 */
export function extractLetterTag(text: string): { clean: string; hit: boolean; hint: string } {
  if (!text) return { clean: text, hit: false, hint: '' }
  let hit = false
  let hint = ''
  const clean = text.replace(new RegExp(TAG_SRC, 'g'), (_m, body?: string) => {
    hit = true
    const t = (body ?? '').replace(/\s+/g, ' ').trim()
    if (t) hint = Array.from(t).slice(0, LETTER_TAG_HINT_MAX).join('')
    return ''
  })
  return { clean: hit ? tidy(clean) : text, hit, hint }
}

export function stripLetterTags(text: string): string {
  return extractLetterTag(text || '').clean
}

/** 流式显示：完整标记和末尾写了一半的标记都藏起来。 */
export function hideLetterTagWhileStreaming(text: string): string {
  if (!text) return text
  return text
    .replace(new RegExp(TAG_SRC, 'g'), '')
    .replace(new RegExp(`${OPEN}\\s*写(?:信\\s*(?:[:：][^\\]】］\\n]*)?)?$`), '')
}

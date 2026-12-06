import type { ThemeId } from '@/store/themeStore'

export const SHELL_THEMES = new Set<ThemeId>([
  'paper', 'scrapbook', 'academy', 'mobile', 'letter', 'mistnote', 'nightglow', 'vinyl', 'pudding', 'greynote', 'frostnote',
])

/** 这几套主题与顾祁砚主聊天用同一套「档案」DOM 与样式（src/themeArchives.css 原样移植） */
export const ARCHIVE_THEMES = new Set<ThemeId>(['academy', 'vinyl', 'mobile', 'letter', 'mistnote', 'nightglow', 'pudding', 'greynote', 'frostnote'])

/** 雾蓝纸笺 / 莓红剪贴簿：顾祁砚 flat 版式（.msg-head 头像+名字+时间，.bubble 正文） */
export const FLAT_GQ_THEMES = new Set<ThemeId>(['paper', 'scrapbook'])

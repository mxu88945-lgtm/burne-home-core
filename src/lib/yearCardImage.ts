/**
 * 0.8.21 年末回顾卡「生成卡片」：把一年排成一张竖版小卡，直接画在 canvas 上（不靠 html→图片，iOS Safari / 主屏 PWA 都稳）。
 * 排版是纯函数（`layoutYearCard`，量字宽的函数从外面传进来，测试里用假的），`renderYearCardCanvas` 才碰 DOM。
 */
import { KIND_LABEL, KIND_ORDER, groupByKind, type YearCardAuthor, type YearCardState } from '@/lib/yearCard'

export const CARD_W = 360
const PAD_X = 34
const AUTHOR_GUTTER = 22

export const SERIF = '"Songti SC","STSong","Noto Serif SC","Source Han Serif SC","Noto Serif CJK SC",serif'
export const SANS = '-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Noto Sans SC","Microsoft YaHei",sans-serif'

export const CARD_COLORS = {
  paper: '#fbf7f1',
  frame: 'rgba(132, 104, 78, 0.22)',
  ink: '#2e2925',
  soft: '#5a514a',
  muted: '#a39687',
  accent: '#a77b58',
  rule: 'rgba(132, 104, 78, 0.28)',
}

export type DrawOp =
  | { t: 'text'; text: string; x: number; y: number; font: string; color: string; align: 'left' | 'center' | 'right'; spacing?: number }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; color: string }
  | { t: 'dot'; x: number; y: number; r: number; color: string }

export interface CardLayout {
  width: number
  height: number
  ops: DrawOp[]
}

export type Measure = (text: string, font: string) => number

const NO_LINE_START = new Set(Array.from('，。、！？；：,.!?;:」』）)》〉”’…～~'))

/** 按字宽折行（中文逐字；行首不放收尾标点，挂到上一行末尾） */
export function wrapText(text: string, maxWidth: number, font: string, measure: Measure): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const ch of Array.from(para)) {
      const next = line + ch
      if (line && measure(next, font) > maxWidth && !NO_LINE_START.has(ch)) {
        out.push(line)
        line = ch
      } else line = next
    }
    out.push(line)
  }
  return out.filter((l, _i, a) => l || a.length === 1)
}

export interface CardInput {
  year: number
  herName: string
  hisName: string
  state: Pick<YearCardState, 'entries' | 'summaries'>
  /** 卡片底部「收于」的日期 */
  now?: number
}

const font = (size: number, family: string, weight = 400) => `${weight} ${size}px ${family}`

export function layoutYearCard(input: CardInput, measure: Measure): CardLayout {
  const { year, herName, hisName, state } = input
  const W = CARD_W
  const ops: DrawOp[] = []
  const c = CARD_COLORS
  const who = (a: YearCardAuthor) => (a === 'her' ? herName.slice(0, 2) : hisName.slice(0, 2))
  let y = 54

  ops.push({ t: 'text', text: '年 末 回 顾', x: W / 2, y, font: font(11, SANS, 500), color: c.muted, align: 'center', spacing: 2 })
  y += 50
  ops.push({ t: 'text', text: String(year), x: W / 2, y, font: font(46, SERIF, 600), color: c.ink, align: 'center' })
  y += 28
  ops.push({ t: 'text', text: `${herName} & ${hisName}`, x: W / 2, y, font: font(12, SERIF), color: c.soft, align: 'center' })
  y += 22
  ops.push({ t: 'line', x1: W / 2 - 14, y1: y, x2: W / 2 + 14, y2: y, color: c.rule })
  y += 18

  const groups = groupByKind(state.entries, year)
  const textW = W - PAD_X * 2 - 14 - AUTHOR_GUTTER // 句子少缩进 8，多出来的当余量
  let any = false
  for (const k of KIND_ORDER) {
    const items = groups[k]
    if (!items.length) continue
    y += any ? 40 : 22
    any = true
    ops.push({ t: 'text', text: KIND_LABEL[k], x: PAD_X, y, font: font(13, SERIF, 600), color: c.accent, align: 'left', spacing: 1 })
    y += 10
    ops.push({ t: 'line', x1: PAD_X, y1: y, x2: W - PAD_X, y2: y, color: c.rule })
    y += 8
    const isQuote = k === 'quote'
    const f = font(isQuote ? 14.5 : 14, isQuote ? SERIF : SANS)
    for (const e of items) {
      const body = isQuote ? `「${e.text.replace(/^[「“"]+|[」”"]+$/g, '')}」` : e.text
      const lines = wrapText(body, textW, f, measure)
      y += 22
      if (!isQuote) ops.push({ t: 'dot', x: PAD_X + 3, y: y - 5, r: 1.8, color: c.accent })
      ops.push({ t: 'text', text: who(e.author), x: W - PAD_X, y, font: font(10, SANS), color: c.muted, align: 'right' })
      lines.forEach((l, i) => {
        if (i) y += 22
        ops.push({ t: 'text', text: l, x: PAD_X + (isQuote ? 6 : 14), y, font: f, color: c.ink, align: 'left' })
      })
      y += 4
    }
  }

  if (!any) {
    y += 34
    ops.push({ t: 'text', text: '这一年的卡还空着', x: W / 2, y, font: font(13, SERIF), color: c.muted, align: 'center' })
    y += 6
  }

  const summary = state.summaries[String(year)]
  if (summary) {
    y += 34
    ops.push({ t: 'line', x1: W / 2 - 14, y1: y, x2: W / 2 + 14, y2: y, color: c.rule })
    y += 26
    ops.push({ t: 'text', text: '这 一 年', x: W / 2, y, font: font(11, SANS, 500), color: c.muted, align: 'center', spacing: 2 })
    const sf = font(16, SERIF)
    for (const l of wrapText(summary.text, W - PAD_X * 2 - 10, sf, measure)) {
      y += 28
      ops.push({ t: 'text', text: l, x: W / 2, y, font: sf, color: c.ink, align: 'center' })
    }
    y += 22
    ops.push({ t: 'text', text: `—— ${who(summary.author)}`, x: W / 2, y, font: font(11, SERIF), color: c.soft, align: 'center' })
  }

  y += 44
  const d = new Date(input.now ?? Date.now())
  const stamp = `伯恩主屋 · 收于 ${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
  ops.push({ t: 'text', text: stamp, x: W / 2, y, font: font(10, SANS), color: c.muted, align: 'center', spacing: 1 })
  y += 36
  return { width: W, height: Math.ceil(Math.max(y, 520)), ops }
}

/** iOS 单张 canvas 面积上限约 16.7M 像素，留余量 */
const MAX_PIXELS = 14_000_000

export async function renderYearCardCanvas(input: CardInput, scale = 3): Promise<HTMLCanvasElement> {
  try {
    await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready
  } catch {
    /* noop */
  }
  const probe = document.createElement('canvas').getContext('2d')!
  const measure: Measure = (text, f) => {
    probe.font = f
    return probe.measureText(text).width
  }
  const layout = layoutYearCard(input, measure)
  let s = scale
  while (s > 1 && layout.width * layout.height * s * s > MAX_PIXELS) s -= 0.5
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(layout.width * s)
  canvas.height = Math.round(layout.height * s)
  const ctx = canvas.getContext('2d')!
  ctx.scale(s, s)
  const c = CARD_COLORS
  ctx.fillStyle = c.paper
  ctx.fillRect(0, 0, layout.width, layout.height)
  // 细边框
  ctx.strokeStyle = c.frame
  ctx.lineWidth = 1
  const inset = 12
  const r = 16
  const w = layout.width - inset * 2
  const h = layout.height - inset * 2
  ctx.beginPath()
  ctx.moveTo(inset + r, inset)
  ctx.arcTo(inset + w, inset, inset + w, inset + h, r)
  ctx.arcTo(inset + w, inset + h, inset, inset + h, r)
  ctx.arcTo(inset, inset + h, inset, inset, r)
  ctx.arcTo(inset, inset, inset + w, inset, r)
  ctx.closePath()
  ctx.stroke()
  ctx.textBaseline = 'alphabetic'
  for (const op of layout.ops) {
    if (op.t === 'line') {
      ctx.strokeStyle = op.color
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.moveTo(op.x1, op.y1)
      ctx.lineTo(op.x2, op.y2)
      ctx.stroke()
    } else if (op.t === 'dot') {
      ctx.fillStyle = op.color
      ctx.beginPath()
      ctx.arc(op.x, op.y, op.r, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.font = op.font
      ctx.fillStyle = op.color
      ctx.textAlign = op.align
      const sp = op.spacing ?? 0
      const cx = ctx as CanvasRenderingContext2D & { letterSpacing?: string }
      if (sp && 'letterSpacing' in cx) cx.letterSpacing = `${sp}px`
      ctx.fillText(op.text, op.x, op.y)
      if (sp && 'letterSpacing' in cx) cx.letterSpacing = '0px'
    }
  }
  return canvas
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((res) => {
    try {
      canvas.toBlob((b) => res(b), 'image/png')
    } catch {
      res(null)
    }
  })
}

/**
 * 保存图片：能分享文件就走系统分享面板（iOS 15+ Safari / 主屏 PWA 里有「存储图像」），
 * 否则用 <a download>（桌面浏览器、安卓）。都不行时页面上的图片本身可以长按保存。
 */
export async function saveCardImage(blob: Blob, filename: string): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  try {
    const file = new File([blob], filename, { type: 'image/png' })
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file] } as ShareData)
        return 'shared'
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return 'cancelled'
      }
    }
  } catch {
    /* File 构造失败就走下载 */
  }
  try {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
    return 'downloaded'
  } catch {
    return 'failed'
  }
}

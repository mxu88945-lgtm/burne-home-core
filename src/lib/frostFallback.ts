/**
 * 0.8.5 磨砂信笺「预糊壁纸」兜底：不靠 backdrop-filter 也能磨砂。
 *
 * 她 iPhone 主屏 PWA 上 backdrop-filter 不出效果（0.8.2–0.8.4 卡片后面的照片始终清清楚楚）。
 * 做法：把聊天壁纸在 canvas 上糊一次（约 24px，按图缓存成 blob URL），
 * 每张看得见的信纸 / 输入框胶囊把这张糊图当自己的背景，尺寸 = 壁纸在屏幕上的绘制尺寸，
 * 位置 = 壁纸绘制原点减去卡片自己的视口坐标（每卡一组 CSS 变量 --fx-x/--fx-y），上面再盖 ~.68 白。
 * 壁纸本身保持她「模糊」滑块的值（0 = 清晰）。
 *
 * 只追踪可见的卡（IntersectionObserver，根是聊天滚动区），滚动 / 尺寸变化用一个 rAF 合并：
 * 先统一读 rect、再统一写变量，长对话也只动屏幕上那几张。
 */
import { useEffect, useState, type RefObject } from 'react'

/** CSS blur(24px) 的目标半径（以屏幕 CSS 像素计）。 */
export const FROST_BLUR_PX = 24
/** 烘焙缩放：糊图按显示尺寸的 1/4 生成，canvas 里的模糊半径相应是 24/4。 */
export const FROST_BAKE_SCALE = 4

/** background-size: cover / contain + background-position: center 时，图在盒子里的绘制矩形（相对盒子左上角）。 */
export function fitRect(boxW: number, boxH: number, imgW: number, imgH: number, fit: 'cover' | 'contain') {
  if (!(boxW > 0 && boxH > 0 && imgW > 0 && imgH > 0)) return { x: 0, y: 0, w: Math.max(0, boxW), h: Math.max(0, boxH) }
  const s = fit === 'contain' ? Math.min(boxW / imgW, boxH / imgH) : Math.max(boxW / imgW, boxH / imgH)
  const w = imgW * s
  const h = imgH * s
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h }
}

/** 一维滑动窗口盒式模糊（边缘夹取），src→dst，stride 步长，n 个点，每点 4 通道。 */
function boxPass(src: Uint8ClampedArray, dst: Uint8ClampedArray, start: number, stride: number, n: number, r: number) {
  const div = 2 * r + 1
  for (let c = 0; c < 4; c++) {
    let sum = 0
    for (let k = -r; k <= r; k++) {
      const i = Math.min(n - 1, Math.max(0, k))
      sum += src[start + i * stride + c]
    }
    for (let i = 0; i < n; i++) {
      dst[start + i * stride + c] = Math.round(sum / div)
      const out = Math.max(0, i - r)
      const inn = Math.min(n - 1, i + r + 1)
      sum += src[start + inn * stride + c] - src[start + out * stride + c]
    }
  }
}

/** RGBA 盒式模糊，横竖各 passes 遍（3 遍 ≈ 高斯，σ ≈ r）。原地改 data。 */
export function boxBlurRGBA(data: Uint8ClampedArray, w: number, h: number, r: number, passes = 3): Uint8ClampedArray {
  const rad = Math.max(0, Math.round(r))
  if (!rad || w < 1 || h < 1) return data
  const tmp = new Uint8ClampedArray(data.length)
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) boxPass(data, tmp, y * w * 4, 4, w, rad)
    for (let x = 0; x < w; x++) boxPass(tmp, data, x * 4, w * 4, h, rad)
  }
  return data
}

export interface FrostImage {
  url: string
  /** 原图尺寸（算 cover/contain 绘制矩形用） */
  natW: number
  natH: number
}

const loads = new Map<string, Promise<HTMLImageElement>>()
const cache = new Map<string, Promise<FrostImage | null>>()
const CACHE_MAX = 4

function loadImage(src: string): Promise<HTMLImageElement> {
  const hit = loads.get(src)
  if (hit) return hit
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image()
    im.decoding = 'async'
    im.onload = () => resolve(im)
    im.onerror = () => reject(new Error('frost: image load failed'))
    im.src = src
  })
  loads.set(src, p)
  while (loads.size > CACHE_MAX) loads.delete(loads.keys().next().value as string)
  p.catch(() => loads.delete(src))
  return p
}

/** 烘焙宽度 = 图在屏幕上的绘制宽度 / 4，取 32 的整数倍（同一张图在聊天页和预览框里各烘一份）。 */
export function bakeWidthFor(displayW: number): number {
  if (!Number.isFinite(displayW) || displayW <= 0) return 128
  const w = Math.round(displayW / FROST_BAKE_SCALE / 32) * 32
  return Math.min(512, Math.max(64, w))
}

function bake(im: HTMLImageElement, bakeW: number): Promise<FrostImage | null> {
  const natW = im.naturalWidth
  const natH = im.naturalHeight
  if (!natW || !natH) return Promise.resolve(null)
  const w = bakeW
  const h = Math.max(1, Math.round((natH / natW) * bakeW))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(im, 0, 0, w, h)
  const img = ctx.getImageData(0, 0, w, h) // 跨域图会在这里抛 → 不启用兜底
  // 显示时放大 displayW/bakeW ≈ 4 倍，所以 canvas 里按 24/4 糊
  boxBlurRGBA(img.data, w, h, FROST_BLUR_PX / FROST_BAKE_SCALE)
  ctx.putImageData(img, 0, 0)
  return new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.86)).then((blob) => ({
    url: blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/jpeg', 0.86),
    natW,
    natH,
  }))
}

/** 同一张图 + 同一烘焙宽度只糊一次。boxW/boxH 是壁纸层的屏幕尺寸。 */
export async function getFrostImage(src: string, boxW: number, boxH: number, fit: 'cover' | 'contain'): Promise<FrostImage | null> {
  let im: HTMLImageElement
  try {
    im = await loadImage(src)
  } catch {
    return null
  }
  const d = fitRect(boxW || 430, boxH || 900, im.naturalWidth, im.naturalHeight, fit)
  const key = `${bakeWidthFor(d.w)}|${src}`
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    cache.set(key, hit) // LRU：挪到最新
    return hit
  }
  const p = (async () => bake(im, bakeWidthFor(d.w)))().catch(() => null)
  cache.set(key, p)
  while (cache.size > CACHE_MAX) {
    const [oldKey, old] = cache.entries().next().value as [string, Promise<FrostImage | null>]
    cache.delete(oldKey)
    // 晚一点再回收，正在用的那几帧别闪
    void old.then((f) => { if (f?.url.startsWith('blob:')) window.setTimeout(() => URL.revokeObjectURL(f.url), 5000) })
  }
  return p
}

/** 'rgb(1, 2, 3)' / 'rgba(1,2,3,.5)' → [r,g,b]；解析不了给浅灰信笺底色。 */
export function parseRgb(color: string | null | undefined): [number, number, number] {
  const m = (color || '').match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/)
  if (!m) return [238, 236, 235]
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

export function reducedTransparency(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-transparency: reduce)').matches
  } catch {
    return false
  }
}

export interface FrostFallbackOptions {
  /** 只在磨砂信笺 + 设了聊天背景图时为 true */
  enabled: boolean
  src: string | null | undefined
  fit: 'cover' | 'contain'
  /** 用户「背景显影」0.2~1 */
  opacity: number
  /** 用户「压暗」0~0.7 */
  dim: number
  /** 变量和 data-frost-fallback 挂在这上面（聊天壳 / 预览框） */
  rootRef: RefObject<HTMLElement>
  /** 壁纸图那一层（量它的屏幕矩形） */
  wallpaperRef: RefObject<HTMLElement>
  /** 滚动区（有就用 IntersectionObserver 只追可见卡 + 听它的 scroll） */
  scrollRef?: RefObject<HTMLElement>
  /** 滚动区里的卡 */
  selector: string
  /** 不在滚动区里、一直追踪的（输入框胶囊） */
  alwaysSelector?: string
  /** 底色从哪个元素读（默认 #bw-app-shell 的 background-color） */
  baseFrom?: () => Element | null
}

/**
 * 磨砂兜底：糊图就绪后在 root 上挂 data-frost-fallback="on" 与 --fx-* 变量，
 * 每张可见目标卡写 --fx-x/--fx-y。CSS 在 themeFrostnote.css。
 */
export function useFrostFallback(o: FrostFallbackOptions): boolean {
  const { enabled, src, fit, opacity, dim, rootRef, wallpaperRef, scrollRef, selector, alwaysSelector, baseFrom } = o
  const [img, setImg] = useState<FrostImage | null>(null)

  // 1) 烘焙（按图缓存）
  useEffect(() => {
    if (!enabled || !src || reducedTransparency()) {
      setImg(null)
      return
    }
    let alive = true
    const rect = wallpaperRef.current?.getBoundingClientRect()
    void getFrostImage(src, rect?.width ?? 0, rect?.height ?? 0, fit).then((f) => { if (alive) setImg(f) })
    return () => { alive = false }
  }, [enabled, src, fit, wallpaperRef])

  // 2) 用户的显影 / 压暗：一层底色（1-显影）+ 一层黑（压暗），跟真壁纸一样的观感
  useEffect(() => {
    const root = rootRef.current
    if (!root || !img) return
    const baseEl = baseFrom ? baseFrom() : document.getElementById('bw-app-shell')
    const [r, g, b] = parseRgb(baseEl ? getComputedStyle(baseEl).backgroundColor : null)
    const veil = Math.max(0, Math.min(1, 1 - (Number.isFinite(opacity) ? opacity : 1)))
    root.style.setProperty('--fx-img', `url("${img.url}")`)
    root.style.setProperty('--fx-base', `rgb(${r}, ${g}, ${b})`)
    root.style.setProperty('--fx-veil', `rgba(${r}, ${g}, ${b}, ${veil.toFixed(3)})`)
    root.style.setProperty('--fx-dim', `rgba(0, 0, 0, ${Math.max(0, Math.min(1, dim || 0)).toFixed(3)})`)
    root.setAttribute('data-frost-fallback', 'on')
  }, [img, opacity, dim, rootRef, baseFrom])

  useEffect(() => {
    const root = rootRef.current
    if (img || !root) return
    root.removeAttribute('data-frost-fallback')
    for (const k of ['--fx-img', '--fx-base', '--fx-veil', '--fx-dim', '--fx-w', '--fx-h']) root.style.removeProperty(k)
  }, [img, rootRef])

  // 3) 位置追踪
  useEffect(() => {
    const root = rootRef.current
    const wall = wallpaperRef.current
    if (!root || !wall || !img) return
    const scroller = scrollRef?.current ?? null
    const visible = new Set<HTMLElement>()
    const seen = new WeakSet<Element>()
    let raf = 0
    let scanRaf = 0
    let lastW = ''
    let lastH = ''

    const update = () => {
      raf = 0
      const wr = wall.getBoundingClientRect()
      const d = fitRect(wr.width, wr.height, img.natW, img.natH, fit)
      const ox = wr.left + d.x
      const oy = wr.top + d.y
      const targets: HTMLElement[] = []
      for (const el of visible) {
        if (!el.isConnected) visible.delete(el)
        else targets.push(el)
      }
      if (alwaysSelector) root.querySelectorAll<HTMLElement>(alwaysSelector).forEach((el) => targets.push(el))
      // 先读完，再写
      const rects = targets.map((el) => el.getBoundingClientRect())
      const w = `${d.w.toFixed(1)}px`
      const h = `${d.h.toFixed(1)}px`
      if (w !== lastW) { root.style.setProperty('--fx-w', w); lastW = w }
      if (h !== lastH) { root.style.setProperty('--fx-h', h); lastH = h }
      targets.forEach((el, i) => {
        el.style.setProperty('--fx-x', `${(ox - rects[i].left).toFixed(1)}px`)
        el.style.setProperty('--fx-y', `${(oy - rects[i].top).toFixed(1)}px`)
      })
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(update) }

    const io = scroller && typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          for (const e of entries) {
            const el = e.target as HTMLElement
            if (e.isIntersecting) visible.add(el)
            else visible.delete(el)
          }
          schedule()
        }, { root: scroller, rootMargin: '400px 0px' })
      : null

    const scan = () => {
      scanRaf = 0
      root.querySelectorAll<HTMLElement>(selector).forEach((el) => {
        if (seen.has(el)) return
        seen.add(el)
        if (io) io.observe(el)
        else visible.add(el)
      })
      schedule()
    }
    const scheduleScan = () => { if (!scanRaf) scanRaf = requestAnimationFrame(scan) }
    scan()

    const mo = new MutationObserver(scheduleScan)
    mo.observe(root, { childList: true, subtree: true })
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
    ro?.observe(root)
    if (scroller) {
      ro?.observe(scroller)
      if (scroller.firstElementChild) ro?.observe(scroller.firstElementChild)
    }
    scroller?.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('scroll', schedule, { passive: true, capture: true })
    window.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('scroll', schedule)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      if (scanRaf) cancelAnimationFrame(scanRaf)
      io?.disconnect()
      mo.disconnect()
      ro?.disconnect()
      scroller?.removeEventListener('scroll', schedule)
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('scroll', schedule)
    }
  }, [img, fit, rootRef, wallpaperRef, scrollRef, selector, alwaysSelector])

  return !!img
}

import { describe, expect, it } from 'vitest'
import { bakeWidthFor, boxBlurRGBA, fitRect, parseRgb, FROST_BLUR_PX, FROST_BAKE_SCALE } from './frostFallback'
import { chatWallpaperStyle } from './chatWallpaper'

describe('0.8.5 预糊壁纸兜底：纯函数', () => {
  it('fitRect matches background-size cover / contain centred', () => {
    // 竖屏 400x800，横图 1000x500
    expect(fitRect(400, 800, 1000, 500, 'cover')).toEqual({ x: -600, y: 0, w: 1600, h: 800 })
    expect(fitRect(400, 800, 1000, 500, 'contain')).toEqual({ x: 0, y: 300, w: 400, h: 200 })
    expect(fitRect(0, 0, 10, 10, 'cover')).toEqual({ x: 0, y: 0, w: 0, h: 0 })
  })

  it('box blur keeps flat images flat and spreads a single bright pixel', () => {
    const w = 9, h = 9
    const flat = new Uint8ClampedArray(w * h * 4).fill(120)
    boxBlurRGBA(flat, w, h, 2)
    expect(Array.from(flat).every((v) => v === 120)).toBe(true)
    const dot = new Uint8ClampedArray(w * h * 4)
    const c = (4 * w + 4) * 4
    dot[c] = 255
    boxBlurRGBA(dot, w, h, 1, 1)
    expect(dot[c]).toBeLessThan(255)
    expect(dot[c]).toBeGreaterThan(0)
    expect(dot[(4 * w + 5) * 4]).toBeGreaterThan(0) // 右邻
    expect(dot[(5 * w + 4) * 4]).toBeGreaterThan(0) // 下邻
  })

  it('bakes at a quarter of the drawn width so canvas radius 24/4 reads as ~24px on screen', () => {
    expect(FROST_BLUR_PX).toBe(24)
    expect(FROST_BAKE_SCALE).toBe(4)
    expect(bakeWidthFor(1600)).toBe(416)
    expect(bakeWidthFor(430)).toBe(96)
    expect(bakeWidthFor(10)).toBe(64)
    expect(bakeWidthFor(100000)).toBe(512)
  })

  it('parses computed background colours', () => {
    expect(parseRgb('rgb(10, 20, 30)')).toEqual([10, 20, 30])
    expect(parseRgb('rgba(1,2,3,0.5)')).toEqual([1, 2, 3])
    expect(parseRgb('')).toEqual([238, 236, 235])
  })
})

describe('0.8.5 聊天壁纸：模糊只跟滑块', () => {
  it('blur 0 is sharp; any blur is applied with -webkit-filter on its own compositing layer', () => {
    const sharp = chatWallpaperStyle('x.jpg', 'cover', 1, 0) as Record<string, unknown>
    expect(sharp.filter).toBeUndefined()
    expect(sharp.WebkitFilter).toBeUndefined()
    const soft = chatWallpaperStyle('x.jpg', 'contain', 0.6, 11) as Record<string, unknown>
    expect(soft.filter).toBe('blur(11px)')
    expect(soft.WebkitFilter).toBe('blur(11px)')
    expect(soft.transform).toBe('translateZ(0)')
    expect(soft.backgroundSize).toBe('contain')
    expect(soft.opacity).toBe(0.6)
    expect(String(soft.transform)).not.toContain('scale')
  })
})

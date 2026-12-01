import { describe, expect, it } from 'vitest'
import {
  EQ_DEFAULT,
  EQ_MODES,
  EQ_PRESETS,
  EQ_STORAGE_KEY,
  dbToGain,
  eqSafeSrc,
  isBypass,
  loadEqMode,
  saveEqMode,
} from './musicEq'

function memStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('musicEq presets', () => {
  it('defaults to 原声 bypass', () => {
    expect(EQ_DEFAULT).toBe('flat')
    expect(isBypass(EQ_DEFAULT)).toBe(true)
    expect(EQ_MODES[0]).toEqual({ id: 'flat', label: '原声' })
    expect(loadEqMode(memStorage())).toBe('flat')
  })

  it('原声 preset is flat and only 原声 bypasses', () => {
    const f = EQ_PRESETS.flat
    expect([f.low, f.mid, f.high, f.makeup]).toEqual([0, 0, 0, 0])
    for (const m of EQ_MODES) expect(isBypass(m.id)).toBe(m.id === 'flat')
  })

  it('every mode has a sane preset; boosts are compensated', () => {
    expect(EQ_MODES.map((m) => m.label)).toEqual(['原声', '重低音', '人声', '明亮', '柔和'])
    for (const { id } of EQ_MODES) {
      const p = EQ_PRESETS[id]
      expect(p.midFreq).toBeGreaterThanOrEqual(1000)
      expect(p.midFreq).toBeLessThanOrEqual(3000)
      for (const v of [p.low, p.mid, p.high]) expect(Math.abs(v)).toBeLessThanOrEqual(12)
      // 最大提升 + 补偿不超过 +3dB，防爆音
      expect(Math.max(p.low, p.mid, p.high, 0) + p.makeup).toBeLessThanOrEqual(3)
    }
    expect(EQ_PRESETS.bass.low).toBeGreaterThan(0)
    expect(EQ_PRESETS.vocal.mid).toBeGreaterThan(0)
    expect(EQ_PRESETS.bright.high).toBeGreaterThan(0)
    expect(EQ_PRESETS.soft.high).toBeLessThan(0)
  })

  it('persists and ignores junk', () => {
    const s = memStorage()
    saveEqMode('bass', s)
    expect(s.m.get(EQ_STORAGE_KEY)).toBe('bass')
    expect(loadEqMode(s)).toBe('bass')
    expect(loadEqMode(memStorage({ [EQ_STORAGE_KEY]: 'nope' }))).toBe('flat')
    expect(loadEqMode({ getItem: () => { throw new Error('x') } })).toBe('flat')
  })

  it('dbToGain', () => {
    expect(dbToGain(0)).toBe(1)
    expect(dbToGain(-6)).toBeCloseTo(0.501, 2)
  })

  it('eqSafeSrc: blob/same-origin ok, cross-origin needs crossOrigin', () => {
    const o = 'https://mxu88945-lgtm.github.io'
    expect(eqSafeSrc('blob:https://mxu88945-lgtm.github.io/abc', o, null)).toBe(true)
    expect(eqSafeSrc('data:audio/mp3;base64,AA', o, null)).toBe(true)
    expect(eqSafeSrc(`${o}/a.mp3`, o, null)).toBe(true)
    expect(eqSafeSrc('https://music.126.net/a.mp3', o, null)).toBe(false)
    expect(eqSafeSrc('https://music.126.net/a.mp3', o, 'anonymous')).toBe(true)
  })
})

/**
 * 音乐播放器的「音效」：原声 / 重低音 / 人声 / 明亮 / 柔和。
 * 原声＝完全不碰 Web Audio（audio 元素直出，锁屏后台最稳）；
 * 第一次选非原声时才懒建 AudioContext + MediaElementSource，接三段 Biquad（低架 / 中段峰值 / 高架）+ 增益补偿。
 * 注意：MediaElementSource 一旦接上，这个 audio 元素就只能从 AudioContext 出声；
 * 所以切回原声时由播放器换一个全新的 audio 元素（见 MusicPlayer），彻底回到直出。
 */

export type EqMode = 'flat' | 'bass' | 'vocal' | 'bright' | 'soft'

export interface EqPreset {
  /** 低架 ~100Hz，dB */
  low: number
  /** 中段峰值，dB */
  mid: number
  /** 中段中心频率 Hz（1–3kHz） */
  midFreq: number
  /** 高架 ~8kHz，dB */
  high: number
  /** 总增益补偿 dB（提升的模式往下压一点，防爆音） */
  makeup: number
}

export const EQ_LOW_FREQ = 100
export const EQ_HIGH_FREQ = 8000
export const EQ_MID_Q = 1

export const EQ_MODES: { id: EqMode; label: string }[] = [
  { id: 'flat', label: '原声' },
  { id: 'bass', label: '重低音' },
  { id: 'vocal', label: '人声' },
  { id: 'bright', label: '明亮' },
  { id: 'soft', label: '柔和' },
]

export const EQ_PRESETS: Record<EqMode, EqPreset> = {
  flat: { low: 0, mid: 0, midFreq: 2000, high: 0, makeup: 0 },
  bass: { low: 7, mid: -1, midFreq: 1500, high: 1, makeup: -5 },
  vocal: { low: -2, mid: 5, midFreq: 2500, high: 1, makeup: -3.5 },
  bright: { low: -1, mid: 1, midFreq: 3000, high: 6, makeup: -4 },
  soft: { low: 1.5, mid: -2, midFreq: 2500, high: -5, makeup: 0 },
}

export const EQ_STORAGE_KEY = 'bw-music-eq'
export const EQ_DEFAULT: EqMode = 'flat'

export function isEqMode(v: unknown): v is EqMode {
  return typeof v === 'string' && v in EQ_PRESETS
}

/** 原声＝不经过 Web Audio */
export function isBypass(mode: EqMode): boolean {
  return mode === 'flat'
}

export function eqLabel(mode: EqMode): string {
  return EQ_MODES.find((m) => m.id === mode)?.label ?? '原声'
}

export function loadEqMode(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): EqMode {
  try {
    const v = storage?.getItem(EQ_STORAGE_KEY)
    return isEqMode(v) ? v : EQ_DEFAULT
  } catch {
    return EQ_DEFAULT
  }
}

export function saveEqMode(mode: EqMode, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(EQ_STORAGE_KEY, mode)
  } catch {
    /* ignore */
  }
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20)
}

/**
 * 这个音源能不能安全接进 Web Audio（否则 MediaElementSource 只出静音）：
 * blob:/data:/同源 永远可以；跨域 http(s) 只有在 audio.crossOrigin 已设、且服务器给 CORS 时才行。
 */
export function eqSafeSrc(src: string, origin: string, crossOrigin: string | null): boolean {
  if (!src) return true
  if (src.startsWith('blob:') || src.startsWith('data:')) return true
  try {
    const u = new URL(src, origin)
    if (u.origin === origin) return true
  } catch {
    return false
  }
  return crossOrigin === 'anonymous' || crossOrigin === 'use-credentials'
}

type Ctx = AudioContext

/** 一个 audio 元素对应一套 EQ 图（懒建） */
export class EqEngine {
  readonly audio: HTMLAudioElement
  private ctx: Ctx | null = null
  private low: BiquadFilterNode | null = null
  private mid: BiquadFilterNode | null = null
  private high: BiquadFilterNode | null = null
  private out: GainNode | null = null

  constructor(audio: HTMLAudioElement) {
    this.audio = audio
  }

  get attached(): boolean {
    return !!this.ctx
  }

  /** 建图（只建一次）。不支持 Web Audio 时返回 false，播放器继续原声 */
  attach(): boolean {
    if (this.ctx) return true
    const AC: typeof AudioContext | undefined =
      (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
      (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return false
    try {
      // iOS 16.4+：声明成「播放」类会话，锁屏/静音键下更不容易被掐
      const nav = globalThis.navigator as unknown as { audioSession?: { type: string } }
      if (nav?.audioSession) nav.audioSession.type = 'playback'
    } catch {
      /* ignore */
    }
    try {
      const ctx = new AC()
      const src = ctx.createMediaElementSource(this.audio)
      const low = ctx.createBiquadFilter()
      low.type = 'lowshelf'
      low.frequency.value = EQ_LOW_FREQ
      const mid = ctx.createBiquadFilter()
      mid.type = 'peaking'
      mid.Q.value = EQ_MID_Q
      const high = ctx.createBiquadFilter()
      high.type = 'highshelf'
      high.frequency.value = EQ_HIGH_FREQ
      const out = ctx.createGain()
      src.connect(low).connect(mid).connect(high).connect(out).connect(ctx.destination)
      Object.assign(this, { ctx, low, mid, high, out })
      return true
    } catch {
      return false
    }
  }

  apply(mode: EqMode): void {
    if (!this.ctx || !this.low || !this.mid || !this.high || !this.out) return
    const p = EQ_PRESETS[mode]
    const t = this.ctx.currentTime
    this.low.gain.setTargetAtTime(p.low, t, 0.03)
    this.mid.frequency.setTargetAtTime(p.midFreq, t, 0.03)
    this.mid.gain.setTargetAtTime(p.mid, t, 0.03)
    this.high.gain.setTargetAtTime(p.high, t, 0.03)
    this.out.gain.setTargetAtTime(dbToGain(p.makeup), t, 0.03)
  }

  resume(): void {
    const c = this.ctx
    if (c && c.state !== 'running') void c.resume().catch(() => {})
  }

  close(): void {
    const c = this.ctx
    this.ctx = this.low = this.mid = this.high = this.out = null
    if (c) void c.close().catch(() => {})
  }
}

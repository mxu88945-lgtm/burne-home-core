/** 全局常量与 localStorage key 命名空间 */

export const APP_NAME = '伯恩主屋 · 长期记忆'
export const APP_VERSION = '0.8.23'

/** localStorage key 统一前缀，避免与其他应用冲突 */
const NS = 'burne-home-core'

export const STORAGE_KEYS = {
  memories: `${NS}:memories`,
  settings: `${NS}:settings`,
  notionConfig: `${NS}:notion-config`,
  privacy: `${NS}:privacy`,
  theme: `${NS}:theme`,
  profile: `${NS}:profile`,
  sync: `${NS}:sync`,
  api: `${NS}:api`,
  persona: `${NS}:persona`,
  supabase: `${NS}:supabase`,
  usage: `${NS}:usage`,
  tts: `${NS}:tts`,
  appearance: `${NS}:appearance`,
  chat: `${NS}:chat`,
  imagegen: `${NS}:imagegen`,
  vision: `${NS}:vision`,
  memoryModel: `${NS}:memory-model`,
  stt: `${NS}:stt`,
  drama: `${NS}:drama`,
  chatprefs: `${NS}:chatprefs`,
  memoryOverview: `${NS}:memory-overview`,
  /** 总览过期标记：记忆改过之后置 true，重新生成/保存总览后清掉 */
  memoryOverviewStale: `${NS}:memory-overview-stale`,
  /** 连续性总览（rolling summary） */
  memoryRollingSummary: `${NS}:memory-rolling-summary`,
  memoryDiagnostics: `${NS}:memory-diagnostics`,
  people: `${NS}:people`,
  peopleSeeded: `${NS}:people-seeded`,
  album: `${NS}:album`,
  diary: `${NS}:diary`,
  reading: `${NS}:reading`,
  period: `${NS}:period`,
  guard: `${NS}:guard`,
  readingApi: `${NS}:reading-api`,
  tasks: `${NS}:tasks`,
  phone: `${NS}:phone`,
  stickers: `${NS}:stickers`,
  charLib: `${NS}:char-lib`,
  pet: `${NS}:pet`,
  music: `${NS}:music`,
  selfCard: `${NS}:self-card`,
  semantic: `${NS}:semantic-recall`,
  semanticBackoff: `${NS}:semantic-backoff`,
  sense: `${NS}:sense`,
  bodyState: `${NS}:body-state`,
  pauseState: `${NS}:pause-state`,
  privacyRoom: `${NS}:privacy-room`,
  /** 0.8.18 信箱（大仓库 IndexedDB，这里只留 idb: 引用） */
  letters: `${NS}:letters`,
  /** 0.8.20 他的愿望清单（大仓库 IndexedDB，这里只留 idb: 引用） */
  wishes: `${NS}:wishes`,
  /** 0.8.21 年末回顾卡（大仓库 IndexedDB，这里只留 idb: 引用） */
  yearCards: `${NS}:year-cards`,
  /** 0.8.22 他的代码台（大仓库 IndexedDB，这里只留 idb: 引用） */
  codeDesk: `${NS}:code-desk`,
} as const

/** 本设备 ID（多端同步用）—— 生成一次后持久化在本地 */
export function getDeviceId(): string {
  try {
    const k = `${NS}:device-id`
    let id = localStorage.getItem(k)
    if (!id) {
      id = 'randomUUID' in crypto ? crypto.randomUUID() : `dev-${Date.now()}`
      localStorage.setItem(k, id)
    }
    return id
  } catch {
    return `dev-${Date.now()}`
  }
}

/** 当前窗口 ID（用于「跨窗口回忆」）—— 每个标签页一个，会话级 */
export const CURRENT_WINDOW_ID =
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `win-${Date.now()}`)

export const BACKUP_VERSION = 1

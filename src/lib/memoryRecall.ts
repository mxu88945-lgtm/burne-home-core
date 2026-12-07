import type {
  MemoryDiagnostic,
  MemoryDiagnosticItem,
  MemoryItem,
  MemoryLayer,
  MemoryScope,
} from '@/types/memory'
import { memoryDate } from '@/lib/memory'
import { tlMemoryPromptTag } from '@/lib/timeLabels'

export interface MemoryRecallOptions {
  query: string
  scope: MemoryScope
  memories: MemoryItem[]
  overview?: string
  /** 连续性总览（rolling summary 六段结构）：单独一段注入，不挤占总览预算 */
  rollingSummary?: string
  maxItems?: number
  maxChars?: number
  now?: Date
  /** 语义召回的加分（记忆 id → 分），和关键词相关度相加。 */
  semanticBoost?: Map<string, number>
}

export interface MemoryRecallResult {
  text: string
  diagnostic: MemoryDiagnostic
}

const DEFAULT_MAX_ITEMS = 18
const DEFAULT_MAX_CHARS = 3200
const OVERVIEW_CHARS = 360
const ROLLING_SUMMARY_CHARS = 600

/** 多问法召回：一条问法召回不到的，换个说法能召回来。最多 3 条问法。 */
export const RECALL_QUERY_VARIANT_LIMIT = 3

export function buildRecallQueryVariants(query: string): string[] {
  const q = query.trim()
  if (!q) return ['']
  const variants = [q]
  // 候选改写：从分词里挑最长的两个有意义词（≥2 字），各成一条问法
  const tokens = [...tokenise(q)].filter((t) => t.length >= 2 && t !== q)
  tokens.sort((a, b) => b.length - a.length || a.localeCompare(b))
  for (const t of tokens) {
    if (variants.length >= RECALL_QUERY_VARIANT_LIMIT) break
    if (!variants.includes(t)) variants.push(t)
  }
  return variants
}

function clip(value: string, max: number): string {
  const text = value.trim()
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text
}

function tokenise(value: string): Set<string> {
  const normalized = value.toLocaleLowerCase().replace(/\s+/g, ' ')
  const tokens = new Set<string>()
  for (const token of normalized.match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (token.length > 1) tokens.add(token)
  }
  const cjk = Array.from(normalized).filter((char) => /[\u3400-\u9fff]/u.test(char))
  for (const char of cjk) tokens.add(char)
  for (let i = 0; i < cjk.length - 1; i += 1) tokens.add(`${cjk[i]}${cjk[i + 1]}`)
  return tokens
}

function layerOf(memory: MemoryItem): MemoryLayer {
  if (memory.starred) return 'core'
  return memory.kind === 'short' ? 'recent' : 'long'
}

function isActive(memory: MemoryItem, now: Date): boolean {
  if (memory.deletedAt || memory.supersededById) return false
  if (memory.archivedAt) return false
  if (memory.expiresAt && new Date(memory.expiresAt).getTime() <= now.getTime()) return false
  return true
}

function recencyScore(memory: MemoryItem, now: Date): number {
  const updated = new Date(memory.updatedAt).getTime()
  if (!Number.isFinite(updated)) return 0
  const ageDays = Math.max(0, (now.getTime() - updated) / 86_400_000)
  return Math.max(0, 18 - Math.min(18, ageDays))
}

/** 越用越记得：被召回过的记忆加一点分，对数增长、上限 4，远小于关键词相关度（最多 36+45+32）。 */
export const USAGE_BOOST_CAP = 4

export function usageBoost(memory: Pick<MemoryItem, 'hitCount'>): number {
  const hits = Math.max(0, memory.hitCount ?? 0)
  return Math.min(USAGE_BOOST_CAP, Math.log2(1 + hits) * 1.5)
}

/** 记一次召回：hitCount +1、lastUsedAt；旧记忆只会因近期度降权，从不因此删除。 */
export function markMemoriesUsed(memories: MemoryItem[], ids: string[], now: Date = new Date()): MemoryItem[] {
  const set = new Set(ids)
  if (!set.size) return memories
  const iso = now.toISOString()
  let changed = false
  const next = memories.map((m) => {
    if (!set.has(m.id)) return m
    changed = true
    return { ...m, hitCount: (m.hitCount ?? 0) + 1, lastUsedAt: iso }
  })
  return changed ? next : memories
}

/**
 * 多问法打分：对每条问法各算一次分，取最高的一次。
 * 标题/标签命中只看整句包含，所以一条问法里夹带别的词时标题分拿不到，
 * 换个更短的说法（比如只剩关键词）就能拿到——这就是多问法的意义。
 */
function scoreMemory(memory: MemoryItem, variants: string[], now: Date): { score: number; reason: string } {
  const layer = layerOf(memory)
  const title = memory.title.toLocaleLowerCase()
  const tags = memory.tags.join(' ').toLocaleLowerCase()
  const content = memory.content.toLocaleLowerCase()
  const haystack = `${title} ${tags} ${content}`
  const base = layer === 'core' ? 72 : layer === 'long' ? 12 : 6
  const recency = recencyScore(memory, now)
  const boost = usageBoost(memory)

  let best: { score: number; reason: string } | null = null
  variants.forEach((variant, index) => {
    const query = variant.trim()
    const queryTokens = tokenise(query)
    let score = base
    const reasons: string[] = []
    if (query && title.includes(query.toLocaleLowerCase())) {
      score += 45
      reasons.push('标题命中')
    }
    if (query && tags.includes(query.toLocaleLowerCase())) {
      score += 32
      reasons.push('标签命中')
    }
    let overlap = 0
    for (const token of queryTokens) if (haystack.includes(token)) overlap += 1
    if (overlap) {
      score += Math.min(36, overlap * 6)
      reasons.push('当前话题相关')
    }
    score += recency
    if (boost > 0) {
      score += boost
      if (overlap) reasons.push('常被想起')
    }
    if (layer === 'recent') reasons.push('近期状态')
    if (layer === 'core') reasons.push('核心记忆')
    if (!reasons.length) reasons.push(layer === 'long' ? '长期目录' : '可用记忆')
    if (index > 0) reasons.unshift('换种说法命中')
    const reason = reasons.slice(0, 2).join(' · ')
    if (!best || score > best.score) best = { score, reason }
  })
  return best ?? { score: base + recency + boost, reason: '可用记忆' }
}

function diagItem(memory: MemoryItem, score: number, reason: string, chars: number): MemoryDiagnosticItem {
  return { id: memory.id, title: clip(memory.title || '未命名记忆', 80), layer: layerOf(memory), score: Math.round(score), reason, chars }
}

export function recallMemories(options: MemoryRecallOptions): MemoryRecallResult {
  const now = options.now ?? new Date()
  const query = options.query.trim()
  const maxItems = options.maxItems ?? DEFAULT_MAX_ITEMS
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS
  const variants = buildRecallQueryVariants(query)
  const overview = clip(options.overview ?? '', OVERVIEW_CHARS)
  const overviewText = overview ? `\n（长期记忆目录）${overview}` : ''
  const rolling = clip(options.rollingSummary ?? '', ROLLING_SUMMARY_CHARS)
  const rollingText = rolling ? `\n（记忆时间线总览）${rolling}` : ''
  const memoryHeader =
    '\n\n【相关记忆——自然运用，不要提及记忆系统；当前用户明确说法优先】\n' +
    '条目可能描述用户、当前伴侣、第三方角色、剧本或项目；必须按标题和正文里的主语严格归属。未明确属于当前角色的内容，不得当作当前角色自己的经历、台词或承诺。\n'
  const contentBudget = Math.max(0, maxChars - overviewText.length - rollingText.length - memoryHeader.length)
  const skipped: MemoryDiagnostic['skipped'] = []
  const candidates: Array<{ memory: MemoryItem; score: number; reason: string }> = []

  for (const memory of options.memories) {
    if (memory.scope && memory.scope !== 'global' && memory.scope !== options.scope) {
      skipped.push(diagItem(memory, 0, '范围不符', 0))
      continue
    }
    if (memory.deletedAt) {
      skipped.push(diagItem(memory, 0, '已删除', 0))
      continue
    }
    if (memory.archivedAt) {
      skipped.push(diagItem(memory, 0, '已归档', 0))
      continue
    }
    if (memory.supersededById) {
      skipped.push(diagItem(memory, 0, '已被新记忆取代', 0))
      continue
    }
    if (memory.expiresAt && new Date(memory.expiresAt).getTime() <= now.getTime()) {
      skipped.push(diagItem(memory, 0, '已过期', 0))
      continue
    }
    if (!isActive(memory, now)) continue
    const scored = scoreMemory(memory, variants, now)
    const sem = options.semanticBoost?.get(memory.id)
    if (sem) {
      scored.score += sem
      scored.reason = ['语义相近', ...scored.reason.split(' · ')].slice(0, 2).join(' · ')
    }
    candidates.push({ memory, ...scored })
  }

  candidates.sort((a, b) => b.score - a.score || b.memory.updatedAt.localeCompare(a.memory.updatedAt))
  const used: MemoryDiagnostic['used'] = []
  const lines: string[] = []
  let chars = 0
  let count = 0
  const layerBudget: Record<MemoryLayer, number> = { core: 1300, long: 1450, recent: 600 }
  const layerUsed: Record<MemoryLayer, number> = { core: 0, long: 0, recent: 0 }

  for (const candidate of candidates) {
    if (count >= maxItems) {
      skipped.push(diagItem(candidate.memory, candidate.score, '数量预算抑制', 0))
      continue
    }
    const layer = layerOf(candidate.memory)
    const body = clip(candidate.memory.content, Math.min(720, layerBudget[layer]))
    // 0.8.6：每条带发生日期 + 相对说法（这整块在本轮背景尾巴里，每轮本来就变）。
    const dateTag = tlMemoryPromptTag(memoryDate(candidate.memory), now.getTime())
    const line = `· [${layer === 'core' ? '核心' : layer === 'long' ? '长期' : '近期'}] ${dateTag} ${candidate.memory.title ? `${candidate.memory.title}：` : ''}${body}`
    const lineChars = line.length + 1
    if (layerUsed[layer] + lineChars > layerBudget[layer] || chars + lineChars > contentBudget) {
      skipped.push(diagItem(candidate.memory, candidate.score, '字符预算抑制', 0))
      continue
    }
    // 没有相关词时，长期/近期只作为目录候选；核心仍然保持高优先级。
    if (!query && layer !== 'core' && candidate.score - usageBoost(candidate.memory) < 18) {
      skipped.push(diagItem(candidate.memory, candidate.score, '无当前话题命中', 0))
      continue
    }
    lines.push(line)
    chars += lineChars
    layerUsed[layer] += lineChars
    count += 1
    used.push(diagItem(candidate.memory, candidate.score, candidate.reason, lineChars))
  }

  let text = ''
  if (overview) text += `\n（长期记忆目录）${overview}`
  if (rolling) text += `\n（记忆时间线总览）${rolling}`
  if (lines.length) {
    text += `${memoryHeader}${lines.join('\n')}`
  }
  const diagnostic: MemoryDiagnostic = {
    id: `memdiag-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: now.toISOString(),
    scope: options.scope,
    queryPreview: clip(query, 120),
    used,
    skipped: skipped.slice(0, 80),
    totalChars: text.length,
  }
  return { text, diagnostic }
}

export function memoryLayerLabel(layer: MemoryLayer): string {
  return layer === 'core' ? '角色核心' : layer === 'long' ? '长期记忆' : '近期状态'
}

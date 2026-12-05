/**
 * 记忆健康检查：启动空闲时提示归档长期没用过的非核心条目。
 *
 * 只提示、不自动删、不自动归档；归档后条目仍在，可恢复。
 * 短期记忆本来就有 2 天过期，不列入；标星（核心）的不列入。
 */

import type { MemoryItem } from '@/types/memory'

/** 超过这么久没被想起的长期记忆，建议归档 */
export const MEMORY_HEALTH_IDLE_DAYS = 730

export interface MemoryHealthCandidate {
  memory: MemoryItem
  /** 距上次被想起（或写下）多少天 */
  ageDays: number
  reason: string
}

export function checkMemoryHealth(
  memories: MemoryItem[],
  now: Date = new Date(),
): MemoryHealthCandidate[] {
  const out: MemoryHealthCandidate[] = []
  for (const m of memories) {
    if (m.deletedAt || m.supersededById || m.archivedAt) continue
    if (m.kind !== 'long' || m.starred) continue
    if (m.expiresAt && new Date(m.expiresAt).getTime() <= now.getTime()) continue
    const anchor = new Date(m.lastUsedAt ?? m.updatedAt).getTime()
    if (!Number.isFinite(anchor)) continue
    const ageDays = Math.floor((now.getTime() - anchor) / 86_400_000)
    if (ageDays < MEMORY_HEALTH_IDLE_DAYS) continue
    const years = Math.max(1, Math.floor(ageDays / 365))
    out.push({
      memory: m,
      ageDays,
      reason: m.lastUsedAt
        ? `超过 ${years} 年没被想起`
        : `写下后超过 ${years} 年没被想起`,
    })
  }
  return out.sort((a, b) => b.ageDays - a.ageDays)
}

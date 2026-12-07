/**
* 连续性总览（rolling summary）：按日时间线 + AI 生成的六段结构。
*
* 现状：记忆库只有一句话 overview，没有按日时间线、没有六段结构的总览。
* 这一层补上：时间线是纯函数、直接从记忆算出来；六段正文走记忆模型生成，
* 和「✨ 生成总览」共用同一个渠道选择逻辑。
*/

import type { MemoryItem} from '@/types/memory'
import { memoryDate } from '@/lib/memory'

export interface MemoryTimelineDay {
/** YYYY-MM-DD（本地日期） */
day: string
items: MemoryItem[]
}

function dayOf(iso: string): string {
const d = new Date(iso)
if (Number.isNaN(d.getTime())) return ''
const y = d.getFullYear()
const m = String(d.getMonth() + 1).padStart(2, '0')
const day = String(d.getDate()).padStart(2, '0')
return `${y}-${m}-${day}`
}

function isTimelineCandidate(m: MemoryItem, now: Date): boolean {
if (m.deletedAt || m.supersededById || m.archivedAt) return false
if (m.expiresAt && new Date(m.expiresAt).getTime() <= now.getTime()) return false
return true
}

/** 按日时间线：把记忆按创建日期分组，最新一天在前。纯函数。 */
export function buildMemoryTimeline(
memories: MemoryItem[],
now: Date = new Date(),
): MemoryTimelineDay[] {
const groups = new Map<string, MemoryItem[]>()
for (const m of memories) {
if (!isTimelineCandidate(m, now)) continue
// 0.8.6：按事情发生的日子分组（没有发生日期的按创建时间；日期未知的不进时间线）
const at = memoryDate(m).start
const day = at ? dayOf(new Date(at).toISOString()) : ''
if (!day) continue
const list = groups.get(day)?? []
list.push(m)
groups.set(day, list)
}
return [...groups.entries()]
.sort((a, b) => b[0].localeCompare(a[0]))
.map(([day, items]) => ({
day,
items: [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
}))
}

/** 六段结构（和顾祁砚的 rolling summary 同款骨架） */
export const ROLLING_SUMMARY_SECTIONS = [
'身份与关系',
'重要事实',
'时间线',
'进行中的事',
'偏好与习惯',
'情感脉络',
] as const

/** 生成连续性总览的提示词：把记忆按日排好交给模型，输出六段结构。 */
export function buildRollingSummaryPrompt(
memories: MemoryItem[],
now: Date = new Date(),
): string {
const days = buildMemoryTimeline(memories, now)
const transcript = days
.map(
(d) =>
`【${d.day}】\n${d.items
.map((m) => `- ${m.title? `${m.title}：`: ''}${m.content}`)
.join('\n')}`,
)
.join('\n\n')
return (
'请把下面按日期排列的记忆，整理成一段「连续性总览」，按下面六段写，每段一两句，不要寒暄：\n' +
'身份与关系 / 重要事实 / 时间线 / 进行中的事 / 偏好与习惯 / 情感脉络。\n\n' +
transcript
)
}

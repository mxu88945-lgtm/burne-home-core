/**
 * 旧日档案包导出（第 1 条：档案库进备份流程）。
 *
 * 整包备份不含独立旧日档案库（DataPage 已有这句提醒），这里补上另一半：
 * 把已导入的档案来源原样导回 .burne-archive.ndjson，和
 * scripts/build-memory-archive.mjs 产出的格式一致，换设备后直接在记忆库
 * 「旧日原文」页重新导入即可。
 *
 * 只读档案库、只触发浏览器下载，不改档案库本身的存储和导入流程；
 * 档案原文仍只存 IndexedDB，不进 localStorage、备份文件或仓库。
 */

import {
  listArchiveChunksForConversations,
  listArchiveConversations,
  listArchiveSources,
} from '@/lib/archiveDb'
import type {
  ArchiveChunk,
  ArchiveConversation,
  ArchivePackLine,
  ArchiveSource,
} from '@/types/archive'
import { ARCHIVE_PACK_VERSION } from '@/types/archive'

export interface ArchiveExportStats {
  sources: number
  conversations: number
  chunks: number
}

/**
 * 把一座档案库序列化成 .burne-archive.ndjson 的行。
 * header 的 source.bytes 沿用原始导出大小（导入时不校验该字段）。
 */
export function buildArchivePackLines(
  source: ArchiveSource,
  conversations: ArchiveConversation[],
  chunks: ArchiveChunk[],
): string[] {
  const included = conversations.filter((c) => c.included).length
  const lines: ArchivePackLine[] = [
    {
      type: 'header',
      format: 'burne-memory-archive',
      version: ARCHIVE_PACK_VERSION,
      source: {
        id: source.id,
        name: source.name,
        createdAt: source.createdAt,
        originalFiles: source.originalFiles,
        bytes: source.bytes,
      },
    },
    ...conversations.map((conversation) => ({
      type: 'conversation' as const,
      conversation,
    })),
    ...chunks.map((chunk) => ({ type: 'chunk' as const, chunk })),
    {
      type: 'end',
      stats: {
        conversationCount: conversations.length,
        includedConversationCount: included,
        messageCount: conversations.reduce((n, c) => n + c.messageCount, 0),
        chunkCount: chunks.length,
        firstMessageAt: source.firstMessageAt,
        lastMessageAt: source.lastMessageAt,
      },
    },
  ]
  return lines.map((l) => JSON.stringify(l))
}

export async function getArchiveExportStats(): Promise<ArchiveExportStats> {
  const sources = await listArchiveSources()
  let conversations = 0
  let chunks = 0
  for (const s of sources) {
    const convs = await listArchiveConversations(s.id)
    conversations += convs.length
    chunks += convs.reduce((n, c) => n + c.chunkCount, 0)
  }
  return { sources: sources.length, conversations, chunks }
}

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/x-ndjson' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/** 导出全部已导入的旧日档案来源，各存成一个 .burne-archive.ndjson 文件。 */
export async function exportArchivePacks(): Promise<ArchiveExportStats> {
  const sources = await listArchiveSources()
  if (!sources.length) throw new Error('还没有导入过旧日档案')
  const stamp = new Date().toISOString().slice(0, 10)
  let conversations = 0
  let chunks = 0
  for (const source of sources) {
    const convs = await listArchiveConversations(source.id)
    const allChunks = await listArchiveChunksForConversations(convs.map((c) => c.id))
    conversations += convs.length
    chunks += allChunks.length
    const text = `${buildArchivePackLines(source, convs, allChunks).join('\n')}\n`
    const safeName = (source.name || 'burne-archive').replace(/[^\w.-]+/g, '_')
    downloadText(`${safeName}-${stamp}.burne-archive.ndjson`, text)
  }
  return { sources: sources.length, conversations, chunks }
}

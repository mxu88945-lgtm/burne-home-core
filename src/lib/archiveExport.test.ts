import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { buildArchivePackLines } from '@/lib/archiveExport'
import { importArchivePack } from '@/lib/archiveImport'
import { getArchiveSource, listArchiveConversations } from '@/lib/archiveDb'
import type {
  ArchiveChunk,
  ArchiveConversation,
  ArchiveSource,
} from '@/types/archive'

function source(partial?: Partial<ArchiveSource>): ArchiveSource {
  return {
    id: 'src-1',
    name: 'chatgpt-2024',
    formatVersion: 1,
    createdAt: '2024-01-01T00:00:00.000Z',
    importedAt: '2026-01-01T00:00:00.000Z',
    originalFiles: ['conversations.json'],
    bytes: 12345,
    conversationCount: 2,
    includedConversationCount: 1,
    messageCount: 10,
    chunkCount: 3,
    status: 'ready',
    ...partial,
  }
}

function conversation(partial: Partial<ArchiveConversation>): ArchiveConversation {
  return {
    id: 'conv-1',
    sourceId: 'src-1',
    title: '旧会话',
    titleNormalized: '旧会话',
    messageCount: 6,
    chunkCount: 2,
    burneScore: 10,
    matchReasons: [],
    included: true,
    ...partial,
  }
}

function chunk(partial: Partial<ArchiveChunk>): ArchiveChunk {
  return {
    id: 'chunk-1',
    sourceId: 'src-1',
    conversationId: 'conv-1',
    title: '旧会话',
    sequence: 0,
    text: '用户：你好\n助手：你好呀',
    messageIds: ['m1'],
    terms: ['你好'],
    ...partial,
  }
}

describe('archive pack export', () => {
  it('serializes a source back into the importable pack format', () => {
    const lines = buildArchivePackLines(
      source(),
      [
        conversation({}),
        conversation({
          id: 'conv-2',
          title: '另一段',
          titleNormalized: '另一段',
          messageCount: 4,
          chunkCount: 1,
          included: false,
        }),
      ],
      [
        chunk({}),
        chunk({ id: 'chunk-2', sequence: 1 }),
        chunk({ id: 'chunk-3', conversationId: 'conv-2', sequence: 0 }),
      ],
    )
    const parsed = lines.map((l) => JSON.parse(l) as { type: string })
    expect(parsed[0].type).toBe('header')
    expect((parsed[0] as unknown as { format: string }).format).toBe('burne-memory-archive')
    expect(parsed[parsed.length - 1].type).toBe('end')
    const end = parsed[parsed.length - 1] as unknown as {
      stats: { conversationCount: number; chunkCount: number; includedConversationCount: number; messageCount: number }
    }
    expect(end.stats.conversationCount).toBe(2)
    expect(end.stats.chunkCount).toBe(3)
    expect(end.stats.includedConversationCount).toBe(1)
    expect(end.stats.messageCount).toBe(10)
    // 每一行都是合法 JSON，且 conversation/chunk 行都指回同一个来源
    expect(parsed.filter((p) => p.type === 'conversation')).toHaveLength(2)
    expect(parsed.filter((p) => p.type === 'chunk')).toHaveLength(3)
  })

  it('exports an empty source as header + end only', () => {
    const lines = buildArchivePackLines(source({ conversationCount: 0, chunkCount: 0 }), [], [])
    expect(lines).toHaveLength(2)
    const end = JSON.parse(lines[1]) as unknown as { stats: { conversationCount: number; chunkCount: number } }
    expect(end.stats).toEqual(
      expect.objectContaining({ conversationCount: 0, chunkCount: 0 }),
    )
  })

  it('round-trips through the real importer', async () => {
    const lines = buildArchivePackLines(
      source(),
      [conversation({})],
      [chunk({}), chunk({ id: 'chunk-2', sequence: 1 })],
    )
    const file = new File([`${lines.join('\n')}\n`], 'test.burne-archive.ndjson', {
      type: 'application/x-ndjson',
    })
    const imported = await importArchivePack(file)
    expect(imported.status).toBe('ready')
    expect(imported.conversationCount).toBe(1)
    expect(imported.chunkCount).toBe(2)
    expect((await getArchiveSource('src-1'))?.status).toBe('ready')
    expect(await listArchiveConversations('src-1')).toHaveLength(1)
  })
})

import type { MemoryItem } from '@/types/memory'
import { formatWhen, isCore, kindLabel, memoryDate } from '@/lib/memory'
import { tlMemoryDateText } from '@/lib/timeLabels'

export default function MemoryCard({
  item,
  onEdit,
  onToggleStar,
  onRestore,
}: {
  item: MemoryItem
  onEdit: (m: MemoryItem) => void
  onToggleStar: (id: string) => void
  /** 已归档条目才传：恢复回默认列表 */
  onRestore?: (id: string) => void
}) {
  return (
    <div className="glass rounded-2xl p-4">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => onEdit(item)}
          className="flex-1 text-left"
        >
          <div className="flex items-center gap-2">
            <span
              className="rounded-full px-2 py-0.5 text-[10px]"
              style={{
                background: item.kind === 'long' ? 'var(--accent)' : 'var(--card-strong)',
                color: item.kind === 'long' ? '#fff' : 'var(--text-soft)',
              }}
            >
              {kindLabel(item.kind)}
            </span>
            <span className="text-sm font-medium text-ink">
              {item.title || '（无标题）'}
            </span>
            {item.archivedAt && (
              <span className="rounded-full bg-black/10 px-2 py-0.5 text-[10px] text-muted">
                已归档
              </span>
            )}
          </div>
          {item.content && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">
              {item.content}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {item.tags.map((t) => (
              <span
                key={t}
                className="rounded-full bg-white/30 px-2 py-0.5 text-[10px] text-muted"
              >
                #{t}
              </span>
            ))}
            <span className="ml-auto text-[10px] text-muted">
              {/* 0.8.6：事情发生的日期在前，最近修改时间在后 */}
              📅 {tlMemoryDateText(memoryDate(item))} · 改于 {formatWhen(item.updatedAt)}
            </span>
          </div>
        </button>

        {onRestore ? (
          <button
            type="button"
            onClick={() => onRestore(item.id)}
            className="shrink-0 rounded-full bg-teal-500 px-3 py-1 text-[11px] text-white"
          >
            ↩ 恢复
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onToggleStar(item.id)}
            aria-label={isCore(item) ? '取消核心' : '设为核心'}
            className="shrink-0 text-lg leading-none"
            style={{ color: isCore(item) ? 'var(--accent)' : 'var(--text-soft)' }}
          >
            {isCore(item) ? '★' : '☆'}
          </button>
        )}
      </div>
    </div>
  )
}

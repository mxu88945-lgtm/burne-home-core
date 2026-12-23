/**
 * 0.8.21 年末回顾卡（路由 #/yearcard）：一年一张。三栏「想留下的人 / 想留下的事 / 只属于我们的句子」+ 末尾一句「这一年」。
 * 她能添、改、删（删他写的先问一句）；他在聊天里用隐藏标签往今年的卡里收。「生成卡片」画成一张竖版小图，可保存。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useYearCardStore } from '@/store/yearCardStore'
import { letterNames } from '@/lib/letterRuntime'
import {
  KIND_LABEL,
  KIND_ORDER,
  YEAR_ENTRY_MAX,
  YEAR_SUMMARY_MAX,
  groupByKind,
  unreadOfYear,
  yearCardDate,
  yearOf,
  yearsWithCards,
  type YearCardEntry,
  type YearCardKind,
} from '@/lib/yearCard'
import { canvasToBlob, renderYearCardCanvas, saveCardImage } from '@/lib/yearCardImage'
import '@/yearcard.css'

type BackState = { from?: string } | null

function useBack() {
  const state = useLocation().state as BackState
  const from = state?.from && state.from.startsWith('/') && !state.from.startsWith('/yearcard') ? state.from : undefined
  return { state: from ? { from } : null, from }
}

function useYearParam(): number {
  const { year } = useParams()
  const n = Number(year)
  const cur = yearOf()
  return Number.isInteger(n) && n > 1900 && n <= cur ? n : cur
}

function Bar({ to, label, title, right }: { to: string; label: string; title: string; right?: ReactNode }) {
  const { state } = useBack()
  return (
    <div
      className="sticky top-0 z-20 -mx-5 flex items-center gap-2.5 px-5 pb-2"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        background: 'var(--card-strong, rgba(255,255,255,0.85))',
        WebkitBackdropFilter: 'blur(14px)',
        backdropFilter: 'blur(14px)',
      }}
    >
      <Link to={to} state={to.startsWith('/yearcard') ? state : null} replace className="glass inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs text-ink">
        ← {label}
      </Link>
      <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{title}</span>
      {right}
    </div>
  )
}

function GearGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" />
    </svg>
  )
}

const REASON_TEXT: Record<string, string> = { empty: '写点什么再存', duplicate: '这一栏已经有一样的了', full: '这一栏满了', missing: '这条找不到了' }

function EntryEditor({ initial, max, onSave, onCancel, onDelete, placeholder }: { initial: string; max: number; onSave: (t: string) => string | null; onCancel: () => void; onDelete?: () => void; placeholder: string }) {
  const [text, setText] = useState(initial)
  const [err, setErr] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => ref.current?.focus(), [])
  const save = () => {
    const r = onSave(text)
    if (r) setErr(REASON_TEXT[r] ?? '没存上')
  }
  return (
    <div className="bw-yc-editor">
      <textarea ref={ref} value={text} maxLength={max} rows={2} placeholder={placeholder} onChange={(e) => { setText(e.target.value); setErr('') }} className="bw-yc-input w-full resize-none rounded-xl px-3 py-2 text-ink outline-none" />
      <div className="mt-1.5 flex items-center gap-2">
        {onDelete && (
          <button type="button" onClick={onDelete} className="rounded-full px-2.5 py-1 text-[12.5px] text-[#d0453a]">
            删除
          </button>
        )}
        <span className="min-w-0 flex-1 truncate text-[11px] text-[#d0453a]">{err}</span>
        <button type="button" onClick={onCancel} className="rounded-full px-3 py-1 text-[12.5px] text-muted">
          取消
        </button>
        <button type="button" onClick={save} className="btn-primary rounded-full px-3.5 py-1 text-[12.5px]">
          保存
        </button>
      </div>
    </div>
  )
}

function authorLine(e: YearCardEntry, herName: string, hisName: string) {
  const who = e.author === 'him' ? hisName : herName
  const edited = e.editedAt && e.editedBy === 'her' && e.author === 'him' ? ' · 你改过' : e.editedAt ? ' · 改过' : ''
  return `${who} · ${yearCardDate(e.createdAt)}${edited}`
}

function Section({ year, kind, items, newSince, editing, setEditing }: { year: number; kind: YearCardKind; items: YearCardEntry[]; newSince: number; editing: string | null; setEditing: (v: string | null) => void }) {
  const addEntry = useYearCardStore((s) => s.addEntry)
  const editEntry = useYearCardStore((s) => s.editEntry)
  const deleteEntry = useYearCardStore((s) => s.deleteEntry)
  const { hisName } = letterNames()
  const addKey = `add:${kind}`
  const del = (e: YearCardEntry) => {
    if (e.author === 'him' && !window.confirm(`这条是${hisName}写的，确定删掉吗？`)) return
    deleteEntry(e.id)
    setEditing(null)
  }
  return (
    <section className={`glass rounded-2xl px-4 py-3 bw-yc-section is-${kind}`}>
      <div className="flex items-baseline gap-2">
        <h3 className="bw-yc-title text-[14px] font-semibold">{KIND_LABEL[kind]}</h3>
        <span className="text-[11px] text-muted">{items.length ? items.length : ''}</span>
      </div>
      {items.length > 0 && (
        <ul className="mt-1.5">
          {items.map((e) =>
            editing === e.id ? (
              <li key={e.id} className="py-2">
                <EntryEditor
                  initial={e.text}
                  max={YEAR_ENTRY_MAX}
                  placeholder="写点什么…"
                  onSave={(t) => {
                    const r = editEntry(e.id, t)
                    if (!r) setEditing(null)
                    return r
                  }}
                  onCancel={() => setEditing(null)}
                  onDelete={() => del(e)}
                />
              </li>
            ) : (
              <li key={e.id} className="bw-yc-item">
                <button type="button" onClick={() => setEditing(e.id)} className="block w-full py-2 text-left">
                  <span className={`block text-[14px] leading-relaxed text-ink ${kind === 'quote' ? 'bw-yc-quote' : ''}`}>
                    {kind === 'quote' ? `「${e.text.replace(/^[「“"]+|[」”"]+$/g, '')}」` : e.text}
                    {e.author === 'him' && e.createdAt > newSince && <span className="bw-yc-new" aria-label="新" />}
                  </span>
                  <span className={`mt-0.5 block text-[10.5px] ${e.author === 'him' ? 'bw-yc-his' : 'text-muted'}`}>{authorLine(e, '你', hisName)}</span>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {editing === addKey ? (
        <div className="pt-2">
          <EntryEditor
            initial=""
            max={YEAR_ENTRY_MAX}
            placeholder={kind === 'person' ? '这一年想留下的人…' : kind === 'event' ? '这一年想留下的事…' : '一句只属于你们的话…'}
            onSave={(t) => {
              const r = addEntry(year, kind, t)
              if (!r) setEditing(null)
              return r
            }}
            onCancel={() => setEditing(null)}
          />
        </div>
      ) : (
        <button type="button" onClick={() => setEditing(addKey)} className="bw-yc-add mt-1 w-full rounded-xl py-1.5 text-[12.5px] text-muted" aria-label={`添一条${KIND_LABEL[kind]}`}>
          ＋ 添一条
        </button>
      )}
    </section>
  )
}

export function YearCardPage() {
  const year = useYearParam()
  const cur = yearOf()
  const navigate = useNavigate()
  const entries = useYearCardStore((s) => s.entries)
  const summaries = useYearCardStore((s) => s.summaries)
  const seen = useYearCardStore((s) => s.seen)
  const allowHim = useYearCardStore((s) => s.settings.allowHim)
  const markSeen = useYearCardStore((s) => s.markSeen)
  const setSummary = useYearCardStore((s) => s.setSummary)
  const { hisName } = letterNames()
  const { state, from } = useBack()
  const groups = useMemo(() => groupByKind(entries, year), [entries, year])
  const years = useMemo(() => yearsWithCards({ entries, summaries }, cur), [entries, summaries, cur])
  const minYear = Math.min(cur - 1, ...years)
  const [editing, setEditing] = useState<string | null>(null)
  // 进来那一刻之前没看过的，留着小红点，这次看完也不立刻消失
  const [newSince, setNewSince] = useState(() => seen[String(year)] ?? 0)
  useEffect(() => {
    setNewSince(useYearCardStore.getState().seen[String(year)] ?? 0)
    setEditing(null)
  }, [year])
  const unread = unreadOfYear({ entries, summaries, seen }, year)
  useEffect(() => {
    if (unread > 0) markSeen(year)
  }, [unread, year, markSeen])

  const summary = summaries[String(year)]
  const go = (y: number) => navigate(y === cur ? '/yearcard' : `/yearcard/${y}`, { replace: true, state })
  const delSummary = () => {
    if (summary?.author === 'him' && !window.confirm(`这句是${hisName}写的，确定删掉吗？`)) return
    setSummary(year, '')
    setEditing(null)
  }

  return (
    <div className="bw-yearcard space-y-3 pb-8">
      <Bar
        to={from ?? '/'}
        label={from ? '聊天' : '主页'}
        title="年末回顾卡"
        right={
          <Link to="/yearcard/settings" state={state} aria-label="年末回顾卡设置" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink/70">
            <GearGlyph />
          </Link>
        }
      />

      <div className="px-1 pt-1 text-center">
        <div className="flex items-center justify-center gap-3">
          <button type="button" aria-label="上一年" disabled={year <= minYear} onClick={() => go(year - 1)} className="bw-yc-arrow grid h-8 w-8 place-items-center rounded-full text-ink/70 disabled:opacity-25">
            ‹
          </button>
          <h2 className="bw-yc-year headline text-[34px] leading-none text-ink">{year}</h2>
          <button type="button" aria-label="下一年" disabled={year >= cur} onClick={() => go(year + 1)} className="bw-yc-arrow grid h-8 w-8 place-items-center rounded-full text-ink/70 disabled:opacity-25">
            ›
          </button>
        </div>
        <p className="mx-auto mt-2 max-w-[19rem] text-[11.5px] leading-relaxed text-muted">
          把这一年想留下的人、事，和几句只属于你们的句子收进来。不是流水账，是以后回头看会觉得「嗯，这一年没有白过」的小卡片。
          {!allowHim && ` · 现在关着，${hisName}不会往里写。`}
        </p>
      </div>

      {KIND_ORDER.map((k) => (
        <Section key={k} year={year} kind={k} items={groups[k]} newSince={newSince} editing={editing} setEditing={setEditing} />
      ))}

      <section className="glass rounded-2xl px-4 py-3 bw-yc-section is-summary">
        <h3 className="bw-yc-title text-[14px] font-semibold">这一年</h3>
        {editing === 'summary' ? (
          <div className="pt-2">
            <EntryEditor
              initial={summary?.text ?? ''}
              max={YEAR_SUMMARY_MAX}
              placeholder="用一句话说说这一年…"
              onSave={(t) => {
                if (!t.trim()) return 'empty'
                setSummary(year, t)
                setEditing(null)
                return null
              }}
              onCancel={() => setEditing(null)}
              onDelete={summary ? delSummary : undefined}
            />
          </div>
        ) : summary ? (
          <button type="button" onClick={() => setEditing('summary')} className="block w-full py-2 text-left">
            <span className="bw-yc-quote block text-[15px] leading-relaxed text-ink">
              {summary.text}
              {summary.author === 'him' && summary.at > newSince && <span className="bw-yc-new" aria-label="新" />}
            </span>
            <span className={`mt-0.5 block text-[10.5px] ${summary.author === 'him' ? 'bw-yc-his' : 'text-muted'}`}>
              {summary.author === 'him' ? hisName : '你'} · {yearCardDate(summary.at)}
            </span>
          </button>
        ) : (
          <button type="button" onClick={() => setEditing('summary')} className="bw-yc-add mt-1 w-full rounded-xl py-1.5 text-[12.5px] text-muted">
            ＋ 写一句（可选，你或{hisName}都能写）
          </button>
        )}
      </section>

      <div className="pt-1">
        <Link to={`/yearcard/${year}/card`} state={state} className="btn-primary block w-full rounded-full py-2.5 text-center text-[14px]">
          生成卡片
        </Link>
      </div>
    </div>
  )
}

export function YearCardPreview() {
  const year = useYearParam()
  const entries = useYearCardStore((s) => s.entries)
  const summaries = useYearCardStore((s) => s.summaries)
  const { herName, hisName } = letterNames()
  const [img, setImg] = useState<{ url: string; blob: Blob | null } | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let alive = true
    setBusy(true)
    void (async () => {
      try {
        const canvas = await renderYearCardCanvas({ year, herName, hisName, state: { entries, summaries } })
        const url = canvas.toDataURL('image/png')
        const blob = await canvasToBlob(canvas)
        if (alive) setImg({ url, blob })
      } catch (err) {
        console.warn('[year-card] 画卡失败', err)
        if (alive) setMsg('卡片没画出来，退出再进来试试')
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [year, entries, summaries, herName, hisName])

  // 分享面板要在点按里同步打开，所以图片提前画好，点「保存」时直接用
  const save = async () => {
    if (!img?.blob) return
    const r = await saveCardImage(img.blob, `年末回顾卡-${year}.png`)
    setMsg(r === 'shared' ? '' : r === 'downloaded' ? '已开始下载；没反应的话长按上面的图片保存' : r === 'cancelled' ? '' : '没存上，长按上面的图片保存')
  }

  return (
    <div className="bw-yearcard space-y-3 pb-8">
      <Bar to={`/yearcard${year === yearOf() ? '' : `/${year}`}`} label="回顾卡" title={`${year} · 卡片预览`} />
      <div className="bw-yc-preview">
        {img ? <img src={img.url} alt={`${year} 年末回顾卡`} className="bw-yc-img" /> : <div className="bw-yc-img-placeholder grid place-items-center text-[12px] text-muted">{busy ? '正在排版…' : ''}</div>}
      </div>
      <p className="px-1 text-center text-[11px] leading-relaxed text-muted">长按图片可以直接存到相册；或者点下面保存。</p>
      <button type="button" disabled={!img?.blob} onClick={() => void save()} className="btn-primary block w-full rounded-full py-2.5 text-center text-[14px] disabled:opacity-40">
        保存为图片
      </button>
      {msg && <p className="px-1 text-center text-[11px] text-muted">{msg}</p>}
    </div>
  )
}

export function YearCardSettingsPage() {
  const allowHim = useYearCardStore((s) => s.settings.allowHim)
  const updateSettings = useYearCardStore((s) => s.updateSettings)
  const { hisName } = letterNames()
  return (
    <div className="bw-yearcard space-y-3 pb-6">
      <Bar to="/yearcard" label="回顾卡" title="年末回顾卡设置" />
      <div className="glass rounded-2xl px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium text-ink">允许他往卡里写</div>
            <div className="text-[11px] text-muted">{hisName}知道有这张卡，想起值得留下的人、事、句子会自己收进今年的卡。关掉后他看不到卡，也不会再往里写</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={allowHim}
            aria-label="允许他往卡里写"
            onClick={() => updateSettings({ allowHim: !allowHim })}
            className={`relative h-5 w-9 shrink-0 rounded-full transition ${allowHim ? 'bg-accent' : 'bg-black/15'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${allowHim ? 'translate-x-4' : ''}`} />
          </button>
        </div>
      </div>
      <div className="glass space-y-1.5 rounded-2xl px-4 py-3 text-[11px] leading-relaxed text-muted">
        <div className="text-sm font-medium text-ink">关于这里</div>
        <p>一年一张，只存在这台设备的大仓库里，跟着整包备份一起备份、恢复。</p>
        <p>{hisName}在聊天里能看到今年这张卡的简要内容；他写的标记会自动藏起来。他只能删自己写的，「这一年」你写了他就不会改。</p>
        <p>关掉开关不会删掉卡里已有的东西。</p>
      </div>
    </div>
  )
}

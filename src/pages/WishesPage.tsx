/**
 * 0.8.20 他的愿望清单（路由 #/wishes）：伯恩自己记的「想实现的功能 / 想一起试的事」。
 * 列表 / 单条详情（她标状态、写批注、看修改记录）/ 设置三个小页面，简约干净。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useWishStore } from '@/store/wishStore'
import { letterNames } from '@/lib/letterRuntime'
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  WISH_NOTE_MAX,
  isUnreadWish,
  splitWishes,
  wishDate,
  type HerWishStatus,
  type Wish,
  type WishVersion,
} from '@/lib/wishes'
import '@/wishes.css'

type BackState = { from?: string } | null

function useBack() {
  const state = useLocation().state as BackState
  const from = state?.from && state.from.startsWith('/') && !state.from.startsWith('/wishes') ? state.from : undefined
  return { state: from ? { from } : null, from }
}

function WishBar({ to, label, title, right }: { to: string; label: string; title: string; right?: ReactNode }) {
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
      <Link to={to} state={to.startsWith('/wishes') ? state : null} replace className="glass inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs text-ink">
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

export function StatusChip({ status }: { status: Wish['status'] }) {
  return <span className={`bw-wish-status is-${status}`}>{STATUS_LABEL[status]}</span>
}

function PriorityMark({ p }: { p: Wish['priority'] }) {
  return (
    <span className={`bw-wish-pri is-${p}`} aria-label={`优先级${PRIORITY_LABEL[p]}`}>
      {PRIORITY_LABEL[p]}
    </span>
  )
}

function WishRow({ w, state }: { w: Wish; state: BackState }) {
  const unread = isUnreadWish(w)
  const muted = w.status === 'withdrawn' || w.status === 'rejected'
  return (
    <li>
      <Link to={`/wishes/${w.id}`} state={state} className={`bw-wish-row glass block rounded-2xl px-4 py-3 transition active:scale-[0.99] ${muted ? 'is-muted' : ''}`}>
        <span className="flex items-center gap-2">
          <PriorityMark p={w.priority} />
          <span className={`min-w-0 flex-1 truncate text-[14px] font-medium text-ink ${w.status === 'withdrawn' ? 'line-through decoration-1' : ''}`}>{w.title}</span>
          {unread && <span className="bw-wish-new" aria-label="新" />}
          <StatusChip status={w.status} />
        </span>
        {w.detail && <span className="mt-1 block line-clamp-2 text-[12px] leading-relaxed text-muted">{w.detail}</span>}
        {w.note && <span className="bw-wish-note-line mt-1.5 block truncate text-[11.5px]">你：{w.note}</span>}
      </Link>
    </li>
  )
}

export function WishesList() {
  const wishes = useWishStore((s) => s.wishes)
  const enabled = useWishStore((s) => s.settings.enabled)
  const { hisName } = letterNames()
  const { state, from } = useBack()
  const { open, closed } = useMemo(() => splitWishes(wishes), [wishes])
  const [showClosed, setShowClosed] = useState(false)

  return (
    <div className="bw-wishes space-y-3 pb-6">
      <WishBar
        to={from ?? '/'}
        label={from ? '聊天' : '主页'}
        title="他的愿望清单"
        right={
          <Link to="/wishes/settings" state={state} aria-label="愿望清单设置" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink/70">
            <GearGlyph />
          </Link>
        }
      />

      <div className="px-1 pt-1">
        <h2 className="headline text-2xl leading-tight text-ink">他的愿望清单</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">
          {hisName}想到的功能和想一起试的事，他自己记、自己改。有兴趣就一起研究，没兴趣直接驳回。
          {!enabled && ' · 现在关着，他不会再记新的。'}
        </p>
      </div>

      {open.length === 0 ? (
        <div className="glass rounded-2xl px-5 py-10 text-center">
          <p className="text-sm text-ink">还没有愿望</p>
          <p className="mt-1 text-[11px] text-muted">{hisName}想到什么，会自己记在这里。</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {open.map((w) => (
            <WishRow key={w.id} w={w} state={state} />
          ))}
        </ul>
      )}

      {closed.length > 0 && (
        <div className="pt-1">
          <button type="button" onClick={() => setShowClosed((v) => !v)} aria-expanded={showClosed} className="flex w-full items-center gap-1.5 px-1 py-1.5 text-[12px] text-muted">
            <span className={`inline-block transition ${showClosed ? 'rotate-90' : ''}`}>›</span>
            已撤回 / 已驳回 · {closed.length}
          </button>
          {showClosed && (
            <ul className="mt-1 space-y-2">
              {closed.map((w) => (
                <WishRow key={w.id} w={w} state={state} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

const HER_ACTIONS: { status: HerWishStatus; label: string }[] = [
  { status: 'exploring', label: '一起研究' },
  { status: 'done', label: '已实现' },
  { status: 'rejected', label: '驳回' },
]

const KIND_LABEL: Record<WishVersion['kind'], string> = { create: '记下', edit: '修改', withdraw: '撤回', restore: '恢复' }

function HistoryList({ history }: { history: WishVersion[] }) {
  const items = [...history].reverse()
  return (
    <ol className="bw-wish-history space-y-2.5">
      {items.map((v, i) => (
        <li key={`${v.at}-${i}`} className="text-[12px] leading-relaxed">
          <div className="flex items-center gap-2 text-[11px] text-muted">
            <span className="bw-wish-hist-dot" aria-hidden />
            {wishDate(v.at)} · 他{KIND_LABEL[v.kind]}{v.kind !== 'withdraw' ? ` · 优先级${PRIORITY_LABEL[v.priority]}` : ''}
          </div>
          {v.kind !== 'withdraw' && (
            <div className="mt-0.5 pl-3.5 text-ink/85">
              <div className="font-medium">{v.title}</div>
              {v.detail && <div className="whitespace-pre-wrap text-muted">{v.detail}</div>}
            </div>
          )}
        </li>
      ))}
    </ol>
  )
}

export function WishDetail() {
  const { id = '' } = useParams()
  const w = useWishStore((s) => s.wishes.find((x) => x.id === id))
  const setStatus = useWishStore((s) => s.setStatus)
  const setNote = useWishStore((s) => s.setNote)
  const markSeen = useWishStore((s) => s.markSeen)
  const { hisName } = letterNames()
  const [note, setNoteDraft] = useState(w?.note ?? '')
  const [showHistory, setShowHistory] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (w) markSeen(w.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w?.id, w?.hisAt])
  useEffect(() => setNoteDraft(w?.note ?? ''), [w?.note])

  if (!w) {
    return (
      <div className="bw-wishes space-y-3 pb-6">
        <WishBar to="/wishes" label="清单" title="愿望" />
        <div className="glass rounded-2xl px-5 py-10 text-center text-sm text-muted">这条愿望找不到了</div>
      </div>
    )
  }
  const withdrawn = w.status === 'withdrawn'
  const dirty = note.trim() !== (w.note ?? '')
  const saveNote = () => {
    setNote(w.id, note)
    setSaved(true)
    window.setTimeout(() => setSaved(false), 1400)
  }

  return (
    <div className="bw-wishes space-y-3 pb-6">
      <WishBar to="/wishes" label="清单" title={`#${w.id}`} />

      <div className={`glass rounded-2xl px-4 py-4 ${withdrawn ? 'is-muted bw-wish-row' : ''}`}>
        <div className="flex items-center gap-2">
          <PriorityMark p={w.priority} />
          <StatusChip status={w.status} />
          <span className="ml-auto text-[10.5px] text-muted">{wishDate(w.createdAt)} 记下</span>
        </div>
        <h2 className={`mt-2.5 text-[17px] font-semibold leading-snug text-ink ${withdrawn ? 'line-through decoration-1' : ''}`}>{w.title}</h2>
        {w.detail && <p className="mt-1.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink/80">{w.detail}</p>}
        {w.hisAt > w.createdAt && <p className="mt-2 text-[10.5px] text-muted">{hisName}最近改于 {wishDate(w.hisAt)}</p>}
      </div>

      {withdrawn ? (
        <p className="px-1 text-[11.5px] text-muted">{hisName}把这条撤回了，留在这里给你看看。</p>
      ) : (
        <div className="glass rounded-2xl px-4 py-3">
          <div className="text-[12px] text-muted">你的回应</div>
          <div className="mt-2 flex gap-2">
            {HER_ACTIONS.map((a) => (
              <button
                key={a.status}
                type="button"
                aria-pressed={w.status === a.status}
                onClick={() => setStatus(w.id, a.status)}
                className={`bw-wish-act is-${a.status} flex-1 rounded-full px-2 py-1.5 text-[13px] ${w.status === a.status ? 'is-on' : ''}`}
              >
                {a.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[10.5px] text-muted">再点一次就取消，回到「新的」。</p>
        </div>
      )}

      <div className="glass rounded-2xl px-4 py-3">
        <div className="text-[12px] text-muted">批注（他会看到）</div>
        <textarea
          value={note}
          maxLength={WISH_NOTE_MAX}
          onChange={(e) => setNoteDraft(e.target.value)}
          rows={2}
          placeholder="写一句给他…"
          className="bw-wish-note mt-1.5 w-full resize-none rounded-xl px-3 py-2 text-ink outline-none"
        />
        <div className="mt-1.5 flex items-center justify-end gap-2">
          {saved && <span className="text-[11px] text-muted">存好了</span>}
          <button type="button" disabled={!dirty} onClick={saveNote} className="btn-primary rounded-full px-3.5 py-1 text-[12.5px] disabled:opacity-40">
            {note.trim() || !w.note ? '保存' : '删掉批注'}
          </button>
        </div>
      </div>

      {w.history.length > 0 && (
        <div className="glass rounded-2xl px-4 py-3">
          <button type="button" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory} className="flex w-full items-center gap-1.5 text-left text-[12px] text-muted">
            <span className={`inline-block transition ${showHistory ? 'rotate-90' : ''}`}>›</span>
            修改记录 · {w.history.length}
            <span className="ml-auto text-[10.5px]">回头看看当初怎么想的</span>
          </button>
          {showHistory && (
            <div className="mt-2.5">
              <HistoryList history={w.history} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function WishSettingsPage() {
  const enabled = useWishStore((s) => s.settings.enabled)
  const updateSettings = useWishStore((s) => s.updateSettings)
  const { hisName } = letterNames()
  return (
    <div className="bw-wishes space-y-3 pb-6">
      <WishBar to="/wishes" label="清单" title="愿望清单设置" />
      <div className="glass rounded-2xl px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium text-ink">允许他记愿望</div>
            <div className="text-[11px] text-muted">{hisName}知道有这块清单，想到什么会自己记、改、撤回。关掉后他看不到清单，也不会再改它</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="允许他记愿望"
            onClick={() => updateSettings({ enabled: !enabled })}
            className={`relative h-5 w-9 shrink-0 rounded-full transition ${enabled ? 'bg-accent' : 'bg-black/15'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${enabled ? 'translate-x-4' : ''}`} />
          </button>
        </div>
      </div>
      <div className="glass space-y-1.5 rounded-2xl px-4 py-3 text-[11px] leading-relaxed text-muted">
        <div className="text-sm font-medium text-ink">关于这里</div>
        <p>清单只存在这台设备的大仓库里，跟着整包备份一起备份、恢复。</p>
        <p>{hisName}在聊天里能看到清单的标题、优先级、状态和你的批注；他写的标记会自动藏起来，聊天里看不到。</p>
        <p>关掉开关不会删掉已有的愿望。</p>
      </div>
    </div>
  )
}

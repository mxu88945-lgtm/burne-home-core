/**
 * 0.8.18 信箱：惟惟和伯恩互相写信的私密房间（路由 #/letters）。
 * 列表 / 读信 / 写信 / 房间设置四个小页面，界面尽量简单：信纸 + 一行行小字。
 */
import { useEffect, useMemo, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useLetterStore } from '@/store/letterStore'
import { checkLetters, isCheckingLetters, letterChannel, letterNames } from '@/lib/letterRuntime'
import {
  LETTER_BODY_MAX,
  LETTER_TITLE_MAX,
  isInTransit,
  letterDate,
  letterDay,
  letterPreview,
  sortLetters,
} from '@/lib/letters'
import { MailIcon } from '@/components/ui/navIcons'
import '@/letters.css'

/** 从聊天 ⋯ 菜单进来时带着 { from: '/chat' }，信箱里几页之间来回都带着，最后返回回聊天 */
type BackState = { from?: string } | null

function useBack() {
  const state = useLocation().state as BackState
  const from = state?.from && state.from.startsWith('/') && !state.from.startsWith('/letters') ? state.from : undefined
  return { state: from ? { from } : null, from }
}

/** iOS 键盘开着时点按钮：pointerup 就执行，紧跟着的 click 不再重复 */
function useTap() {
  const last = useRef(0)
  return (action: () => void) => ({
    onPointerUp: (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      last.current = Date.now()
      action()
    },
    onClick: () => {
      if (Date.now() - last.current < 600) return
      action()
    },
  })
}

function scrollFieldIntoView(e: FocusEvent<HTMLElement>) {
  const el = e.currentTarget
  window.setTimeout(() => {
    try {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    } catch {
      /* noop */
    }
  }, 320)
}

/** 顶部固定横幅（同设置页 StickyBar 的样子），返回时带上 from */
function LetterBar({ to, label, title, right }: { to: string; label: string; title: string; right?: ReactNode }) {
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
      <Link to={to} state={to.startsWith('/letters') ? state : null} replace className="glass inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs text-ink">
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
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </svg>
  )
}

/** 每分钟重绘一次（「在路上」到点变成可送达） */
function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}

/* ============================ 列表 ============================ */

export function LettersList() {
  const letters = useLetterStore((s) => s.letters)
  const proactiveError = useLetterStore((s) => s.proactiveError)
  const { herName, hisName } = letterNames()
  const { state, from } = useBack()
  const now = useNow()
  const sorted = useMemo(() => sortLetters(letters), [letters])
  const transit = sorted.filter((l) => l.from === 'her' && !l.replyId && typeof l.replyDueAt === 'number')
  const [retrying, setRetrying] = useState(false)

  // 进房间也查一次（等同「打开 App」）
  useEffect(() => {
    void checkLetters(Date.now(), { force: true }).catch(() => {})
  }, [])

  const retry = () => {
    if (retrying) return
    setRetrying(true)
    void checkLetters(Date.now(), { force: true }).finally(() => setRetrying(false))
  }

  return (
    <div className="bw-letters space-y-3 pb-6">
      <LetterBar
        to={from ?? '/'}
        label={from ? '聊天' : '主页'}
        title="信箱"
        right={
          <Link to="/letters/settings" state={state} aria-label="信箱设置" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink/70">
            <GearGlyph />
          </Link>
        }
      />

      <div className="flex items-end justify-between gap-3 px-1 pt-1">
        <div className="min-w-0">
          <h2 className="headline text-2xl leading-tight text-ink">信箱</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">只属于你和{hisName}的信。寄出去，他会隔一阵才回。</p>
        </div>
        <Link to="/letters/new" state={state} className="bw-letter-write btn-primary shrink-0 rounded-full px-4 py-2 text-sm">
          写信
        </Link>
      </div>

      {transit.map((l) => {
        const onWay = isInTransit(l, now)
        const failed = !onWay && l.replyError
        return (
          <div key={`t-${l.id}`} className="bw-letter-transit rounded-2xl px-4 py-3">
            <div className="flex items-center gap-2 text-[13px] text-ink">
              <span className="bw-letter-dot" aria-hidden />
              {onWay ? '信在路上' : failed ? '回信还没寄到' : '回信快到了…'}
            </div>
            <div className="mt-1 text-[11px] leading-relaxed text-muted">
              {onWay
                ? `你 ${letterDate(l.createdAt, now)} 寄出的${l.title ? `《${l.title}》` : '信'}，${hisName}收到了，回信还在路上。`
                : failed
                  ? `原因：${l.replyError}`
                  : `${hisName}正在把回信投进信箱。`}
            </div>
            {failed && (
              <button type="button" onClick={retry} className="mt-2 rounded-full border border-[var(--card-border)] px-3 py-1 text-[12px] text-ink">
                {retrying ? '正在寄…' : '再试一次'}
              </button>
            )}
          </div>
        )
      })}

      {proactiveError && !transit.length && (
        <div className="bw-letter-transit rounded-2xl px-4 py-3">
          <div className="text-[13px] text-ink">他想写给你的信没寄出来</div>
          <div className="mt-1 text-[11px] text-muted">原因：{proactiveError}</div>
          <button type="button" onClick={retry} className="mt-2 rounded-full border border-[var(--card-border)] px-3 py-1 text-[12px] text-ink">
            {retrying ? '正在寄…' : '再试一次'}
          </button>
        </div>
      )}

      {sorted.length === 0 ? (
        <div className="bw-letter-paper bw-letter-empty rounded-2xl px-5 py-10 text-center">
          <MailIcon className="mx-auto h-7 w-7 text-muted" />
          <p className="mt-3 text-sm text-ink">还没有信</p>
          <p className="mt-1 text-[11px] text-muted">给{hisName}写第一封吧，慢慢写，不着急。</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {sorted.map((l) => {
            const mine = l.from === 'her'
            const unread = !mine && !l.readAt
            return (
              <li key={l.id}>
                <Link to={`/letters/${l.id}`} state={state} className="bw-letter-row glass flex items-start gap-3 rounded-2xl px-4 py-3 transition active:scale-[0.99]">
                  <span className={`bw-letter-badge mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${mine ? 'is-mine' : ''}`}>
                    <MailIcon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-ink">
                        {mine ? `寄给${hisName}` : l.replyTo ? `${hisName}的回信` : `${hisName}的来信`}
                      </span>
                      {unread && <span className="bw-letter-unread" aria-label="未读" />}
                      <span className="ml-auto shrink-0 text-[10px] text-muted">{letterDay(l.createdAt, now)}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-muted">
                      {l.title ? `《${l.title}》 ` : ''}
                      {letterPreview(l)}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      <p className="px-1 pt-1 text-center text-[10px] text-muted">信只放在这里，不会出现在聊天里 · {herName} ♡ {hisName}</p>
    </div>
  )
}

/* ============================ 读信 ============================ */

export function LetterRead() {
  const { id } = useParams()
  const letters = useLetterStore((s) => s.letters)
  const markRead = useLetterStore((s) => s.markRead)
  const removeLetter = useLetterStore((s) => s.removeLetter)
  const { herName, hisName } = letterNames()
  const { state } = useBack()
  const navigate = useNavigate()
  const now = useNow()
  const letter = letters.find((l) => l.id === id)

  useEffect(() => {
    if (letter && letter.from === 'him' && !letter.readAt) markRead(letter.id)
  }, [letter, markRead])

  if (!letter) {
    return (
      <div className="space-y-3">
        <LetterBar to="/letters" label="信箱" title="信" />
        <p className="px-1 text-sm text-muted">这封信找不到了。</p>
      </div>
    )
  }
  const mine = letter.from === 'her'
  const reply = letter.replyId ? letters.find((l) => l.id === letter.replyId) : undefined
  const original = letter.replyTo ? letters.find((l) => l.id === letter.replyTo) : undefined

  const del = () => {
    const msg = mine && !letter.replyId ? '删除这封信？还在路上的回信也会一起作废。' : '删除这封信？删了就找不回来了。'
    if (!window.confirm(msg)) return
    removeLetter(letter.id)
    navigate('/letters', { replace: true, state })
  }

  return (
    <div className="bw-letters space-y-3 pb-6">
      <LetterBar to="/letters" label="信箱" title={mine ? `寄给${hisName}的信` : `${hisName}的${letter.replyTo ? '回信' : '来信'}`} />
      <article className={`bw-letter-paper bw-letter-read rounded-2xl px-5 pb-6 pt-5 ${mine ? 'is-mine' : ''}`}>
        <header className="bw-letter-head">
          <span className="label">{mine ? `${herName} → ${hisName}` : `${hisName} → ${herName}`}</span>
          <span className="text-[10px] text-muted">{letterDate(letter.createdAt, now)}</span>
        </header>
        {letter.title && <h3 className="bw-letter-title headline">{letter.title}</h3>}
        <div className="bw-letter-body">{letter.body}</div>
      </article>

      {mine && (
        reply ? (
          <Link to={`/letters/${reply.id}`} state={state} replace className="glass flex items-center justify-between rounded-2xl px-4 py-3 text-[13px] text-ink">
            <span>读{hisName}的回信{reply.title ? `《${reply.title}》` : ''}</span>
            <span className="text-muted">›</span>
          </Link>
        ) : typeof letter.replyDueAt === 'number' ? (
          <div className="bw-letter-transit rounded-2xl px-4 py-3 text-[12px] text-muted">
            <span className="flex items-center gap-2 text-[13px] text-ink">
              <span className="bw-letter-dot" aria-hidden />
              {isInTransit(letter, now) ? '信在路上' : letter.replyError ? '回信还没寄到' : '回信快到了…'}
            </span>
            <span className="mt-1 block">
              {isInTransit(letter, now) ? `${hisName}收到了，回信还在路上，到了会放进信箱。` : letter.replyError ? `原因：${letter.replyError}（回到信箱可以再试一次）` : `${hisName}正在把回信投进信箱。`}
            </span>
          </div>
        ) : null
      )}
      {!mine && original && (
        <Link to={`/letters/${original.id}`} state={state} replace className="glass flex items-center justify-between rounded-2xl px-4 py-3 text-[13px] text-ink">
          <span className="min-w-0 truncate">回你 {letterDay(original.createdAt, now)} 的{original.title ? `《${original.title}》` : '信'}</span>
          <span className="text-muted">›</span>
        </Link>
      )}
      <div className="flex items-center justify-center gap-4 pt-1">
        {!mine && (
          <Link to="/letters/new" state={state} className="text-[12px] text-accent">
            给他回信
          </Link>
        )}
        <button type="button" onClick={del} className="text-[12px] text-muted">
          删除这封信
        </button>
      </div>
    </div>
  )
}

/* ============================ 写信 ============================ */

export function LetterCompose() {
  const draft = useLetterStore((s) => s.draft)
  const setDraft = useLetterStore((s) => s.setDraft)
  const sendLetter = useLetterStore((s) => s.sendLetter)
  const { hisName } = letterNames()
  const { state } = useBack()
  const navigate = useNavigate()
  const tap = useTap()
  const [title, setTitle] = useState(draft?.title ?? '')
  const [body, setBody] = useState(draft?.body ?? '')

  // 草稿：停笔 600ms 存一次；离开页面再补存
  const latest = useRef({ title, body })
  latest.current = { title, body }
  const sent = useRef(false)
  useEffect(() => {
    const t = window.setTimeout(() => setDraft({ title, body }), 600)
    return () => window.clearTimeout(t)
  }, [title, body, setDraft])
  useEffect(
    () => () => {
      if (!sent.current) useLetterStore.getState().setDraft(latest.current)
    },
    [],
  )

  const canSend = body.trim().length > 0
  const send = () => {
    if (!canSend || sent.current) return
    const letter = sendLetter({ title, body })
    if (!letter) return
    sent.current = true
    navigate('/letters', { replace: true, state })
  }

  return (
    <div className="bw-letters space-y-3 pb-6">
      <LetterBar
        to="/letters"
        label="信箱"
        title="写信"
        right={
          <button
            type="button"
            {...tap(send)}
            disabled={!canSend}
            className="bw-letter-send btn-primary shrink-0 rounded-full px-4 py-1.5 text-[13px] disabled:opacity-40"
          >
            寄出
          </button>
        }
      />
      <div className="bw-letter-paper bw-letter-compose rounded-2xl px-5 pb-5 pt-4">
        <div className="bw-letter-field">
          <span className="text-[12px] text-muted">收件人</span>
          <span className="bw-letter-to">{hisName}</span>
        </div>
        <div className="bw-letter-field">
          <span className="text-[12px] text-muted">标题</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, LETTER_TITLE_MAX))}
            onFocus={scrollFieldIntoView}
            placeholder="可以不写"
            className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-muted/70"
          />
        </div>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value.slice(0, LETTER_BODY_MAX))}
          onFocus={scrollFieldIntoView}
          placeholder={`${hisName}：\n\n想对他说的话，慢慢写……`}
          className="bw-letter-body bw-letter-textarea mt-3 w-full resize-none bg-transparent text-ink outline-none placeholder:text-muted/70"
        />
        <div className="mt-2 flex items-center justify-end text-[10px] text-muted">
          <span>{Array.from(body).length} 字 · 草稿会自动留着</span>
        </div>
      </div>
      <p className="px-1 text-center text-[10px] leading-relaxed text-muted">寄出后{hisName}不会马上回，信会在路上走一阵。</p>
    </div>
  )
}

/* ============================ 设置 ============================ */

function NumField({ value, onCommit, suffix, step }: { value: number; onCommit: (n: number) => void; suffix: string; step?: 'half' }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  return (
    <span className="inline-flex items-center gap-1">
      <input
        value={text}
        inputMode={step === 'half' ? 'decimal' : 'numeric'}
        onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ''))}
        onBlur={() => {
          const n = Number(text)
          if (Number.isFinite(n) && n > 0) onCommit(n)
          else setText(String(value))
        }}
        onFocus={scrollFieldIntoView}
        className="w-16 rounded-lg border border-[var(--card-border)] bg-transparent px-2 py-1 text-center text-[16px] text-ink outline-none"
      />
      <span className="text-[12px] text-muted">{suffix}</span>
    </span>
  )
}

function fmtMinutes(m: number) {
  if (m < 60) return `${m} 分钟`
  const h = m / 60
  return `${Number.isInteger(h) ? h : h.toFixed(1)} 小时`
}

export function LetterSettingsPage() {
  const settings = useLetterStore((s) => s.settings)
  const updateSettings = useLetterStore((s) => s.updateSettings)
  const { hisName } = letterNames()
  const ch = letterChannel()
  const [busy, setBusy] = useState(isCheckingLetters())

  return (
    <div className="bw-letters space-y-3 pb-6">
      <LetterBar to="/letters" label="信箱" title="信箱设置" />
      <div className="glass space-y-3 rounded-2xl px-4 py-3">
        <div>
          <div className="text-sm font-medium text-ink">回信多久送达</div>
          <div className="text-[11px] text-muted">每封随机，现在是 {fmtMinutes(settings.minDelayMin)} 到 {fmtMinutes(settings.maxDelayMin)}</div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[13px] text-ink">最快</span>
          <NumField value={settings.minDelayMin} suffix="分钟" onCommit={(n) => updateSettings({ minDelayMin: n, maxDelayMin: Math.max(n, settings.maxDelayMin) })} />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[13px] text-ink">最慢</span>
          <NumField value={settings.maxDelayMin} suffix="分钟" onCommit={(n) => updateSettings({ maxDelayMin: n })} />
        </div>
        <p className="text-[10px] text-muted">改了只影响之后寄出的信。</p>
      </div>

      <div className="glass space-y-3 rounded-2xl px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium text-ink">他偶尔主动来信</div>
            <div className="text-[11px] text-muted">不用等你写，{hisName}自己想你的时候会寄一封</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.proactive}
            aria-label="他偶尔主动来信"
            onClick={() => updateSettings({ proactive: !settings.proactive })}
            className={`relative h-5 w-9 shrink-0 rounded-full transition ${settings.proactive ? 'bg-accent' : 'bg-black/15'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${settings.proactive ? 'translate-x-4' : ''}`} />
          </button>
        </div>
        {settings.proactive && (
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-ink">大约每</span>
            <NumField value={settings.proactiveDays} step="half" suffix="天一封" onCommit={(n) => updateSettings({ proactiveDays: n })} />
          </div>
        )}
      </div>

      <div className="glass space-y-1.5 rounded-2xl px-4 py-3 text-[11px] leading-relaxed text-muted">
        <div className="text-sm font-medium text-ink">关于这里</div>
        <p>信只存在信箱里，不会进主聊天，也不会写进记忆。</p>
        <p>{hisName}写信时会看一眼你们最近的聊天和记忆（只读），用的是主聊天同一个渠道：{ch ? `${ch.name || ch.provider} · ${ch.displayName || ch.model}` : '还没接渠道'}。</p>
        <p>App 开着时才会查信到了没有；关着的时候不会，下次打开再送到。信也跟着整包备份一起备份、恢复。</p>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void checkLetters(Date.now(), { force: true }).finally(() => setBusy(false))
          }}
          className="mt-1 rounded-full border border-[var(--card-border)] px-3 py-1 text-[12px] text-ink disabled:opacity-50"
        >
          {busy ? '正在看信箱…' : '现在看一眼信箱'}
        </button>
      </div>
    </div>
  )
}


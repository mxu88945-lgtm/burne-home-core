/**
 * 0.8.22 他的代码台（路由 #/codedesk）：项目列表 / 编辑器（HTML·CSS·JS·预览 分段切换）/ 快照 / 设置。
 * 预览在 sandbox="allow-scripts" 的 iframe 里跑（不给 allow-same-origin），console 面板可折叠、有错误标红。
 * 他在聊天里用 [代码台运行:项目名] 写的代码也落在这里；这里永远只改副本，不碰小屋自己的代码。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useCodeDeskStore } from '@/store/codeDeskStore'
import { useChatStore } from '@/store/chatStore'
import { letterNames } from '@/lib/letterRuntime'
import { queueHerTest } from '@/lib/codeDeskRuntime'
import { runInFrame, SANDBOX_ATTR, type DeskRunHandle, type DeskRunResult } from '@/lib/codeDeskSandbox'
import { buildExportZip, projectAsText } from '@/lib/codeDeskExport'
import {
  DESK_NAME,
  FONT_MAX,
  FONT_MIN,
  NOTE_MAX,
  SNAPSHOT_MAX,
  STATUS_LABEL,
  deskTime,
  diffSummary,
  firstErrorOf,
  getFile,
  isUnseen,
  parseImport,
  runStatusLabel,
  sameFiles,
  sortedProjects,
  type DeskFile,
  type DeskLog,
  type DeskProject,
  type DeskSnapshot,
  type DeskStatus,
} from '@/lib/codeDesk'
import '@/codedesk.css'

type BackState = { from?: string } | null

function useBack() {
  const state = useLocation().state as BackState
  const from = state?.from && state.from.startsWith('/') && !state.from.startsWith('/codedesk') ? state.from : undefined
  return { state: from ? { from } : null, from }
}

function Bar({ to, label, title, right, onTitle }: { to: string; label: string; title: string; right?: ReactNode; onTitle?: () => void }) {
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
      <Link to={to} state={to.startsWith('/codedesk') ? state : null} replace className="glass inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs text-ink">
        ← {label}
      </Link>
      {onTitle ? (
        <button type="button" onClick={onTitle} className="min-w-0 flex-1 truncate text-left text-[14px] font-semibold text-ink" title="改名">
          {title}
        </button>
      ) : (
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{title}</span>
      )}
      {right}
    </div>
  )
}

function StatusPill({ status }: { status: DeskStatus }) {
  return <span className={`bw-cd-status is-st-${status}`}>{STATUS_LABEL[status]}</span>
}

const whoLabel = (p: Pick<DeskProject, 'lastEditor'>, hisName: string) => (p.lastEditor === 'him' ? `${hisName}改的` : '你改的')

function download(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

const REASON_TEXT: Record<string, string> = { empty: '起个名字吧', duplicate: '已经有同名的项目了', full: '项目太多了，先删掉几个', missing: '这个项目找不到了' }

const FILE_REASON: Record<string, string> = { empty: '文件名不对（比如 data.json）', duplicate: '已经有这个文件了', full: '一个项目最多 20 个文件', missing: '这个文件找不到了' }

/* ============================ 列表 ============================ */

export function CodeDeskList() {
  const projects = useCodeDeskStore((s) => s.projects)
  const createProject = useCodeDeskStore((s) => s.createProject)
  const { hisName } = letterNames()
  const { state, from } = useBack()
  const navigate = useNavigate()
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const list = useMemo(() => sortedProjects(projects), [projects])

  const create = () => {
    const r = createProject(name)
    if (!r.project) return setErr(REASON_TEXT[r.reason ?? ''] ?? '没建成')
    setNaming(false)
    setName('')
    navigate(`/codedesk/${r.project.id}`, { state })
  }
  const onImport = async (file: File | undefined) => {
    if (!file) return
    const parsed = parseImport(file.name, await file.text())
    let n = parsed.name
    for (let i = 2; useCodeDeskStore.getState().projects.some((p) => p.name.toLowerCase() === n.toLowerCase()); i++) n = `${parsed.name} ${i}`
    const r = createProject(n, parsed.files, Date.now(), 'import')
    if (r.project) navigate(`/codedesk/${r.project.id}`, { state })
    else setErr(REASON_TEXT[r.reason ?? ''] ?? '没导入成功')
  }

  return (
    <div className="bw-codedesk space-y-3 pb-6">
      <Bar
        to={from ?? '/'}
        label={from ? '返回' : '首页'}
        title={DESK_NAME}
        right={
          <Link to="/codedesk/settings" state={state} className="glass inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink" aria-label="代码台设置">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" /></svg>
          </Link>
        }
      />
      <div className="flex gap-2">
        <button type="button" onClick={() => { setNaming(true); setErr('') }} className="bw-cd-btn is-primary flex-1">＋ 新建</button>
        <button type="button" onClick={() => fileRef.current?.click()} className="bw-cd-btn flex-1">导入</button>
        <input ref={fileRef} type="file" accept=".html,.htm,.css,.js,.json,.md,.txt,.svg,text/html,text/css,application/javascript,application/json" className="hidden" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = '' }} />
      </div>
      {naming && (
        <div className="glass space-y-2 rounded-2xl px-4 py-3">
          <input
            autoFocus
            value={name}
            onChange={(e) => { setName(e.target.value); setErr('') }}
            onKeyDown={(e) => { if (e.key === 'Enter') create() }}
            placeholder="项目名，比如：小时钟"
            className="bw-cd-input w-full rounded-xl px-3 py-2 text-ink"
            maxLength={40}
          />
          {err && <div className="text-[11px] text-red-500">{err}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setNaming(false); setName('') }} className="bw-cd-btn">取消</button>
            <button type="button" onClick={create} className="bw-cd-btn is-primary">建好</button>
          </div>
        </div>
      )}
      {!naming && err && <div className="text-[11px] text-red-500">{err}</div>}
      {list.length === 0 ? (
        <div className="glass rounded-2xl px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
          还没有项目。<br />{hisName}想做点自己的小作品时会放进来，你也可以新建一个。
        </div>
      ) : (
        <div className="glass overflow-hidden rounded-2xl">
          {list.map((p) => (
            <Link key={p.id} to={`/codedesk/${p.id}`} state={state} className="bw-cd-row flex items-center gap-3 px-4 py-3">
              <span className="bw-cd-glyph shrink-0" aria-hidden>&lt;/&gt;</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center text-[14px] text-ink">
                  <span className="truncate">{p.name}</span>
                  {isUnseen(p) && <span className="bw-cd-new" aria-label="他改过，你还没看" />}
                </span>
                <span className="block truncate text-[11px] text-muted">
                  {whoLabel(p, hisName)} · {deskTime(p.updatedAt)} · <span className={p.lastRun?.status === 'error' ? 'text-red-500' : ''}>{runStatusLabel(p.lastRun)}</span>
                </span>
              </span>
              <StatusPill status={p.status} />
            </Link>
          ))}
        </div>
      )}
      <p className="px-1 text-[11px] leading-relaxed text-muted">代码在隔离沙盒里运行，不能联网，读不到聊天记录和密钥，也改不了这个小屋自己的代码。他交给你看的作品，可以导出给技术部审核。</p>
    </div>
  )
}

/* ============================ 编辑器 ============================ */

function useProject(): DeskProject | undefined {
  const { id } = useParams()
  return useCodeDeskStore((s) => s.projects.find((p) => p.id === id))
}

const PREVIEW = '\u0000preview'

export function CodeDeskEditor() {
  const project = useProject()
  const hydrated = useCodeDeskStore((s) => s.hydrated)
  const fontSize = useCodeDeskStore((s) => s.settings.fontSize)
  const { state, from } = useBack()
  const navigate = useNavigate()
  const { hisName } = letterNames()
  const [tab, setTab] = useState<string>(() => project?.files[0]?.path ?? PREVIEW)
  const [menu, setMenu] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [draft, setDraft] = useState<DeskFile[] | null>(project ? project.files.map((f) => ({ ...f })) : null)
  const [saved, setSaved] = useState(true)
  const [toast, setToast] = useState('')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const idRef = useRef(project?.id)
  idRef.current = project?.id

  // 打开即算看过
  useEffect(() => {
    if (project && isUnseen(project)) useCodeDeskStore.getState().markSeen(project.id)
  }, [project])

  // 他那边改了（或恢复了快照、增删文件），而她这边没有没存的改动：跟上新版本
  const projectFiles = project?.files
  useEffect(() => {
    if (!projectFiles) return
    if (saved) setDraft(projectFiles.map((f) => ({ ...f })))
  }, [projectFiles, saved])
  useEffect(() => {
    if (draft && tab !== PREVIEW && !getFile(draft, tab)) setTab(draft[0]?.path ?? PREVIEW)
  }, [draft, tab])

  const flush = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    const id = idRef.current
    const d = draftRef.current
    if (id && d) {
      const cur = useCodeDeskStore.getState().projects.find((p) => p.id === id)
      for (const f of d) {
        const old = cur && getFile(cur.files, f.path)
        if (old && old.content !== f.content) useCodeDeskStore.getState().editFile(id, f.path, f.content)
      }
    }
    setSaved(true)
  }, [])
  useEffect(() => () => flush(), [flush])

  const change = (path: string, v: string) => {
    setDraft((d) => (d ? d.map((f) => (f.path === path ? { ...f, content: v } : f)) : d))
    setSaved(false)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(flush, 600)
  }

  const flash = (t: string) => {
    setToast(t)
    setTimeout(() => setToast(''), 1800)
  }

  if (!project || !draft) {
    return (
      <div className="bw-codedesk space-y-3 pb-6">
        <Bar to="/codedesk" label="代码台" title={DESK_NAME} />
        <div className="glass rounded-2xl px-4 py-8 text-center text-[13px] text-muted">{hydrated ? '这个项目找不到了' : '正在读取…'}</div>
      </div>
    )
  }

  const st = () => useCodeDeskStore.getState()
  const rename = () => {
    const t = window.prompt('项目名', project.name)
    if (t == null) return
    const r = st().renameProject(project.id, t)
    if (r) flash(REASON_TEXT[r] ?? '没改成')
  }
  const remove = () => {
    setMenu(false)
    if (!window.confirm(`删掉「${project.name}」和它的 ${project.snapshots.length} 个快照？删了找不回来。`)) return
    st().deleteProject(project.id)
    navigate('/codedesk', { replace: true, state })
  }
  const addFile = () => {
    flush()
    const t = window.prompt('新文件名（比如 data.json、utils.js、about.html）', '')
    if (t == null) return
    const r = st().addFile(project.id, t)
    if (r.path) setTab(r.path)
    else flash(FILE_REASON[r.reason ?? ''] ?? '没加上')
  }
  const renameFile = (path: string) => {
    flush()
    const t = window.prompt('文件改名', path)
    if (t == null) return
    const r = st().renameFile(project.id, path, t)
    if (r.reason) flash(FILE_REASON[r.reason] ?? '没改成')
    else if (r.path) setTab(r.path)
  }
  const deleteFile = (path: string) => {
    flush()
    if (!window.confirm(`删掉文件 ${path}？（快照里还留着之前的版本）`)) return
    st().deleteFile(project.id, path)
  }
  const current = tab === PREVIEW ? undefined : getFile(draft, tab)
  const canExport = project.status === 'review' || project.status === 'accepted'

  return (
    <div className="bw-codedesk space-y-2.5 pb-4">
      <Bar
        to="/codedesk"
        label="代码台"
        title={project.name}
        onTitle={rename}
        right={
          <div className="relative shrink-0">
            <button type="button" onClick={() => setMenu((v) => !v)} className="glass inline-flex h-7 w-7 items-center justify-center rounded-full text-ink" aria-label="更多">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
            </button>
            {menu && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} />
                <div className="bw-cd-menu glass-strong absolute right-0 top-full z-40 mt-2 w-44 overflow-hidden rounded-2xl p-1 text-sm text-ink">
                  <button type="button" onClick={() => { setMenu(false); flush(); navigate(`/codedesk/${project.id}/snapshots`, { state }) }} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-white/40">快照 · {project.snapshots.length}</button>
                  <button type="button" onClick={() => { setMenu(false); addFile() }} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-white/40">新建文件</button>
                  <button type="button" onClick={() => { setMenu(false); rename() }} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-white/40">项目改名</button>
                  <button type="button" onClick={() => { setMenu(false); flush(); setExportOpen(true) }} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-white/40">{canExport ? '导出给技术部' : '导出'}</button>
                  <button type="button" onClick={remove} className="block w-full rounded-xl px-3 py-2 text-left text-red-500 hover:bg-white/40">删除项目</button>
                </div>
              </>
            )}
          </div>
        }
      />
      <ReviewCard project={project} hisName={hisName} onExport={() => { flush(); setExportOpen(true) }} />
      <div className="bw-cd-files" role="tablist" aria-label="文件">
        <div className="bw-cd-files-scroll">
          {draft.map((f) => (
            <button key={f.path} type="button" role="tab" aria-selected={tab === f.path} onClick={() => setTab(f.path)} className={tab === f.path ? 'is-on' : ''}>
              {f.path}
            </button>
          ))}
          <button type="button" onClick={addFile} className="bw-cd-files-add" aria-label="新建文件">＋</button>
        </div>
        <button type="button" role="tab" aria-selected={tab === PREVIEW} onClick={() => { flush(); setTab(PREVIEW) }} className={`bw-cd-files-preview${tab === PREVIEW ? ' is-on' : ''}`}>
          预览
        </button>
      </div>
      <div className="flex items-center gap-1.5 px-1 text-[11px] text-muted">
        <span className="min-w-0 flex-1 truncate">
          {whoLabel(project, hisName)} · {deskTime(project.updatedAt)} · {saved ? '已自动保存' : '保存中…'}
        </span>
        {current && (
          <>
            <button type="button" className="bw-cd-mini" onClick={() => renameFile(current.path)}>改名</button>
            <button type="button" className="bw-cd-mini" onClick={() => deleteFile(current.path)}>删除</button>
            <button type="button" className="bw-cd-mini" aria-label="字小一点" onClick={() => st().updateSettings({ fontSize: fontSize - 1 })} disabled={fontSize <= FONT_MIN}>A−</button>
            <button type="button" className="bw-cd-mini" aria-label="字大一点" onClick={() => st().updateSettings({ fontSize: fontSize + 1 })} disabled={fontSize >= FONT_MAX}>A+</button>
          </>
        )}
      </div>
      {tab === PREVIEW || !current ? (
        <Preview project={project} files={draft} onToast={flash} backFrom={from} />
      ) : (
        <textarea
          key={current.path}
          value={current.content}
          onChange={(e) => change(current.path, e.target.value)}
          onBlur={flush}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          wrap="off"
          placeholder={/\.html?$/.test(current.path) ? '<div>写点 HTML…</div>' : /\.css$/.test(current.path) ? 'body { … }' : /\.json$/.test(current.path) ? '{ }' : "console.log('你好')"}
          className="bw-cd-editor w-full rounded-2xl px-3 py-2.5"
          style={{ fontSize }}
          aria-label={`${current.path} 代码`}
        />
      )}
      {exportOpen && <ExportSheet project={project} hisName={hisName} onClose={() => setExportOpen(false)} onToast={flash} />}
      {toast && <div className="bw-cd-toast">{toast}</div>}
    </div>
  )
}

/** 他交给她看的：收下 / 退回 + 批注；收下或待看时可以导出给技术部 */
function ReviewCard({ project, hisName, onExport }: { project: DeskProject; hisName: string; onExport: () => void }) {
  const [note, setNote] = useState(project.herNote ?? '')
  const [open, setOpen] = useState(false)
  useEffect(() => setNote(project.herNote ?? ''), [project.herNote, project.status])
  if (project.status !== 'review' && project.status !== 'accepted' && project.status !== 'returned') return null
  const review = (v: 'accepted' | 'returned') => {
    if (v === 'returned' && !note.trim() && !window.confirm('不写批注就退回？他会不知道要改哪里。')) return
    useCodeDeskStore.getState().review(project.id, v, note)
    setOpen(false)
  }
  return (
    <div className={`bw-cd-review is-${project.status}`}>
      {project.status === 'review' ? (
        <>
          <div className="text-[13px] font-medium text-ink">{hisName}把它交给你看了{project.deliveredAt ? ` · ${deskTime(project.deliveredAt)}` : ''}</div>
          {project.deliveryNote && <div className="mt-0.5 text-[12px] text-ink/80">「{project.deliveryNote}」</div>}
        </>
      ) : (
        <div className="text-[13px] font-medium text-ink">
          {project.status === 'accepted' ? '你收下了' : '你退回了'}
          {project.reviewedAt ? ` · ${deskTime(project.reviewedAt)}` : ''}
          {project.herNote && <span className="font-normal text-ink/80">：{project.herNote}</span>}
        </div>
      )}
      {(project.status === 'review' || open) && (
        <div className="mt-2 space-y-2">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_MAX} rows={2} placeholder={`想对${hisName}说的（退回时写要改哪里，他看得到）`} className="bw-cd-input w-full rounded-xl px-3 py-2 text-[14px] text-ink" />
          <div className="flex gap-2">
            <button type="button" onClick={() => review('accepted')} className="bw-cd-btn is-primary flex-1">收下</button>
            <button type="button" onClick={() => review('returned')} className="bw-cd-btn flex-1">退回</button>
          </div>
        </div>
      )}
      <div className="mt-2 flex gap-2">
        {project.status !== 'review' && !open && <button type="button" onClick={() => setOpen(true)} className="bw-cd-mini">改批注</button>}
        {(project.status === 'review' || project.status === 'accepted') && (
          <button type="button" onClick={onExport} className="bw-cd-mini ml-auto">导出给技术部</button>
        )}
      </div>
    </div>
  )
}

/** 导出：打开时就把 zip 打好（点按直接调分享，免得 iOS 丢掉手势授权）；不能分享就下载；也能复制为文本 */
function ExportSheet({ project, hisName, onClose, onToast }: { project: DeskProject; hisName: string; onClose: () => void; onToast: (t: string) => void }) {
  const herName = letterNames().herName
  const pack = useMemo(() => {
    const { fileName, bytes } = buildExportZip(project, { hisName, herName })
    const blob = new Blob([bytes as BlobPart], { type: 'application/zip' })
    let file: File | null = null
    try {
      file = new File([blob], fileName, { type: 'application/zip' })
    } catch {
      file = null
    }
    return { fileName, blob, file, size: bytes.length, text: projectAsText(project, { hisName, herName }) }
  }, [project, hisName, herName])
  const nav = navigator as Omit<Navigator, 'share' | 'canShare'> & { share?: (d: ShareData) => Promise<void>; canShare?: (d: { files: File[] }) => boolean }
  const canShare = !!(pack.file && typeof nav.share === 'function' && nav.canShare?.({ files: [pack.file] }))
  const share = () => {
    if (canShare && pack.file) {
      nav.share!({ files: [pack.file], title: project.name } as ShareData).then(
        () => onToast('已经交给分享面板了'),
        (err: { name?: string }) => {
          if (err?.name === 'AbortError') return
          download(pack.fileName, pack.blob)
          onToast('分享没成功，改成下载了')
        },
      )
      return
    }
    download(pack.fileName, pack.blob)
    onToast('已下载')
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pack.text)
      onToast('已复制为文本')
    } catch {
      const ta = document.createElement('textarea')
      ta.value = pack.text
      ta.style.cssText = 'position:fixed;left:-9999px;top:0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      onToast(ok ? '已复制为文本' : '复制没成功')
    }
  }
  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/25" onClick={onClose} />
      <div className="bw-cd-sheet glass-strong" role="dialog" aria-label="导出给技术部">
        <div className="text-[14px] font-semibold text-ink">导出给技术部</div>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">
          打包成 {pack.fileName}（{project.files.length} 个文件 + README，{Math.max(1, Math.round(pack.size / 1024))} KB）。README 里有项目名、{hisName}的说明、版本时间、最近运行结果和你的批注。代码台不会自己接进小屋，接不接由技术部决定。
        </p>
        <button type="button" onClick={share} className="bw-cd-btn is-primary mt-3 w-full">{canShare ? '分享 / 存储 zip' : '下载 zip'}</button>
        <button type="button" onClick={() => void copy()} className="bw-cd-btn mt-2 w-full">复制为文本</button>
        <button type="button" onClick={onClose} className="mt-2 block w-full py-1.5 text-center text-[12px] text-muted">关闭</button>
      </div>
    </>
  )
}

function Preview({ project, files, onToast, backFrom }: { project: DeskProject; files: DeskFile[]; onToast: (t: string) => void; backFrom?: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const handleRef = useRef<DeskRunHandle | null>(null)
  const [logs, setLogs] = useState<DeskLog[]>([])
  const [status, setStatus] = useState<'idle' | 'running' | DeskRunResult['status']>('idle')
  const [stalled, setStalled] = useState(false)
  const [consoleOpen, setConsoleOpen] = useState(true)
  const [full, setFull] = useState(false)
  const [lastResult, setLastResult] = useState<{ files: DeskFile[]; result: DeskRunResult } | null>(null)
  const navigate = useNavigate()
  const errors = logs.filter((l) => l.level === 'error').length

  const run = useCallback((): Promise<DeskRunResult> | null => {
    const frame = frameRef.current
    if (!frame) return null
    handleRef.current?.dispose()
    setLogs([])
    setStalled(false)
    setStatus('running')
    const snap = files.map((f) => ({ ...f }))
    const h = runInFrame(frame, snap, {
      onLog: (l) => setLogs((prev) => (prev.length >= 300 ? [...prev.slice(-299), l] : [...prev, l])),
      onStall: () => setStalled(true),
    })
    handleRef.current = h
    return h.done.then((r) => {
      if (handleRef.current !== h) return r
      setStatus(r.status)
      setLastResult({ files: snap, result: r })
      const fe = firstErrorOf(r.logs)
      useCodeDeskStore.getState().setRunResult(project.id, { at: Date.now(), status: r.status, errors: r.errors, by: 'her', ...(fe ? { firstError: fe } : {}) })
      return r
    })
  }, [files, project.id])

  // 进预览就跑一次
  useEffect(() => {
    void run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => () => handleRef.current?.dispose(), [])

  const askHim = async () => {
    const r = lastResult && sameFiles(lastResult.files, files) && status !== 'running' ? lastResult.result : await run()
    if (!r) return
    const chat = useChatStore.getState()
    const sessionId = chat.activeId || [...chat.sessions].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0]?.id
    if (!sessionId) return onToast('先去和他聊一句，再交给他测试')
    if (chat.activeId !== sessionId) chat.switchSession(sessionId)
    queueHerTest(project.id, sessionId, { status: r.status, errors: r.errors, logs: [...r.logs] })
    navigate(backFrom && backFrom.startsWith('/chat') ? backFrom : '/chat')
  }

  const statusText = status === 'running' ? '运行中…' : status === 'idle' ? '还没运行' : stalled ? '没有响应（可能卡住了）' : runStatusLabel({ status, errors })
  const statusCls = status === 'running' || status === 'idle' ? 'is-none' : stalled || status === 'timeout' ? 'is-timeout' : status === 'error' ? 'is-error' : 'is-ok'

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => void run()} className="bw-cd-btn is-primary">▶ 运行</button>
        <button type="button" onClick={() => setFull(true)} className="bw-cd-btn" aria-label="全屏预览">⤢ 全屏</button>
        <span className={`bw-cd-status ${statusCls} ml-auto`}>{statusText}</span>
      </div>
      <div className={full ? 'bw-cd-full' : 'bw-cd-frame-wrap'}>
        {full && (
          <div className="bw-cd-full-bar">
            <span className="min-w-0 flex-1 truncate">{project.name}</span>
            <button type="button" onClick={() => void run()} className="bw-cd-mini">重跑</button>
            <button type="button" onClick={() => setFull(false)} className="bw-cd-mini" aria-label="退出全屏">✕</button>
          </div>
        )}
        <iframe ref={frameRef} sandbox="allow-scripts" title={`${project.name} 预览`} className="bw-cd-frame" data-sandbox={SANDBOX_ATTR} />
      </div>
      <div className={`bw-cd-console${errors ? ' has-error' : ''}`}>
        <button type="button" className="bw-cd-console-head" onClick={() => setConsoleOpen((v) => !v)} aria-expanded={consoleOpen}>
          <span>控制台{logs.length ? ` · ${logs.length}` : ''}</span>
          {errors > 0 && <span className="bw-cd-console-err">{errors} 个错误</span>}
          <span className="ml-auto">{consoleOpen ? '⌃' : '⌄'}</span>
        </button>
        {consoleOpen && (
          <div className="bw-cd-console-body">
            {logs.length === 0 ? <div className="text-muted">（没有输出）</div> : logs.map((l, i) => <div key={i} className={`bw-cd-log is-${l.level}`}>{l.text || ' '}</div>)}
          </div>
        )}
      </div>
      <button type="button" onClick={() => void askHim()} className="bw-cd-btn w-full">交给他测试</button>
      <p className="px-1 text-[11px] leading-relaxed text-muted">「运行」只给你看；「交给他测试」会把这次的运行结果和代码交回给他，有错他会自己接着修（最多自动 3 轮）。</p>
    </div>
  )
}

/* ============================ 快照 ============================ */

const SNAP_REASON: Record<DeskSnapshot['reason'], string> = { run: '运行', save: '保存', restore: '恢复前', import: '导入', create: '新建' }

export function CodeDeskSnapshots() {
  const project = useProject()
  const { state } = useBack()
  const { hisName } = letterNames()
  const [open, setOpen] = useState<string | null>(null)
  const [file, setFile] = useState<string>('')
  if (!project) {
    return (
      <div className="bw-codedesk space-y-3 pb-6">
        <Bar to="/codedesk" label="代码台" title="快照" />
        <div className="glass rounded-2xl px-4 py-8 text-center text-[13px] text-muted">这个项目找不到了</div>
      </div>
    )
  }
  const restore = (s: DeskSnapshot) => {
    if (!window.confirm(`恢复到 ${deskTime(s.at)} 这一版？现在这版会先留成一个「恢复前」快照。`)) return
    useCodeDeskStore.getState().restore(project.id, s.id)
    setOpen(null)
  }
  return (
    <div className="bw-codedesk space-y-3 pb-6">
      <Bar to={`/codedesk/${project.id}`} label="编辑" title={`快照 · ${project.name}`} />
      <p className="px-1 text-[11px] text-muted">{hisName}每次运行、你每次保存都会留一版（2 分钟内连续保存合成一版），最多 {SNAPSHOT_MAX} 个，旧的自动丢掉。</p>
      {project.snapshots.length === 0 ? (
        <div className="glass rounded-2xl px-4 py-8 text-center text-[13px] text-muted">还没有快照</div>
      ) : (
        <div className="glass overflow-hidden rounded-2xl">
          {project.snapshots.map((s, i) => {
            const same = sameFiles(s.files, project.files)
            const isOpen = open === s.id
            const shownFile = getFile(s.files, file) ?? s.files[0]
            return (
              <div key={s.id} className="bw-cd-row px-4 py-3">
                <button type="button" onClick={() => { setOpen(isOpen ? null : s.id); setFile(s.files[0]?.path ?? '') }} className="flex w-full items-center gap-3 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] text-ink">
                      <span className={s.author === 'him' ? 'bw-cd-his' : ''}>{s.author === 'him' ? hisName : '你'}</span>
                      {SNAP_REASON[s.reason]} · {deskTime(s.at)} · {s.files.length} 个文件
                      {i === 0 && <span className="ml-1.5 text-[10px] text-muted">最新</span>}
                    </span>
                    <span className="block truncate text-[11px] text-muted">{same ? '就是现在这一版' : `恢复后：${diffSummary(project.files, s.files)}`}</span>
                  </span>
                  <span className="shrink-0 text-muted">{isOpen ? '⌃' : '⌄'}</span>
                </button>
                {isOpen && (
                  <div className="mt-2 space-y-2">
                    <div className="bw-cd-files is-small">
                      <div className="bw-cd-files-scroll">
                        {s.files.map((f) => (
                          <button key={f.path} type="button" className={shownFile?.path === f.path ? 'is-on' : ''} onClick={() => setFile(f.path)}>{f.path}</button>
                        ))}
                      </div>
                    </div>
                    <pre className="bw-cd-code-view">{shownFile?.content || '（空）'}</pre>
                    {!same && <button type="button" onClick={() => restore(s)} className="bw-cd-btn is-primary w-full">恢复到这一版</button>}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <Link to={`/codedesk/${project.id}`} state={state} className="block px-1 text-center text-[12px] text-muted">回到编辑</Link>
    </div>
  )
}

/* ============================ 设置 ============================ */

export function CodeDeskSettingsPage() {
  const allowHim = useCodeDeskStore((s) => s.settings.allowHim)
  const updateSettings = useCodeDeskStore((s) => s.updateSettings)
  const { hisName } = letterNames()
  return (
    <div className="bw-codedesk space-y-3 pb-6">
      <Bar to="/codedesk" label="代码台" title="代码台设置" />
      <div className="glass rounded-2xl px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium text-ink">允许他自己用代码台</div>
            <div className="text-[11px] text-muted">{hisName}想做自己的小作品、试个想法时可以自己拿来用，不必等你开口。关掉后他只在你请他写代码时用；「交给他测试」照样能用</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={allowHim}
            aria-label="允许他自己用代码台"
            onClick={() => updateSettings({ allowHim: !allowHim })}
            className={`relative h-5 w-9 shrink-0 rounded-full transition ${allowHim ? 'bg-accent' : 'bg-black/15'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${allowHim ? 'translate-x-4' : ''}`} />
          </button>
        </div>
      </div>
      <div className="glass space-y-1.5 rounded-2xl px-4 py-3 text-[11px] leading-relaxed text-muted">
        <div className="text-sm font-medium text-ink">关于这里</div>
        <p>项目只存在这台设备的大仓库里，跟着整包备份一起备份、恢复。一个项目可以有好几个文件，没写完的会一直留着，{hisName}下次能调出来接着写。</p>
        <p>代码在隔离沙盒里跑：不能联网，读不到聊天记录、API Key 和这个小屋的存储；循环连续跑 2 秒会被打断，5 秒没反应标记超时。</p>
        <p>{hisName}运行后，结果会自动交回给他接着说或修；同一个项目 2 分钟内最多自动来回 3 轮，他自己用、调出源码也都有次数限制，不会刷屏。</p>
        <p>他做完会交给你看，你可以收下或退回并批注。他改的永远只是这里的副本，改不了小屋自己的代码，也不能提交或部署；要放进小屋，由你导出给技术部。</p>
      </div>
    </div>
  )
}

/**
 * 音乐播放器：首页的桌面小卡（歌名 / 当前歌词 / 进度 / 上一首·播放·下一首 / 歌单）。
 * 组件一直挂在 AppLayout 里（换页不断播），界面用 portal 画进首页的挂载点；离开首页只是看不到卡片，歌继续放。
 * 音频和歌词都是她自己上传：本体存 IndexedDB（`music:{id}` / `lyric:{id}`，只在本机），元数据在 musicStore。
 * 正在放的歌和当前歌词同步到 musicStore.now / lyrics，聊天时注入「一起听歌」。
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { parseLyrics, lyricIndexAt, isTimed, fetchLyricCandidates, shiftLyrics, type LyricLine } from '@/lib/lyrics'
import { useMusicStore, type MusicTrack, type PickState } from '@/store/musicStore'
import { importMusicFiles } from '@/lib/musicImport'
import { idbGet, idbSet, idbDel } from '@/lib/idb'
import { EQ_MODES, EqEngine, eqSafeSrc, isBypass, loadEqMode, saveEqMode, type EqMode } from '@/lib/musicEq'
import { PlayIcon, PauseIcon, SkipPrevIcon, SkipNextIcon, TrashIcon, CloseIcon } from '@/components/ui/icons'

function fmt(sec: number): string {
  if (!isFinite(sec) || sec <= 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function MusicPlayer() {
  const enabled = useMusicStore((s) => s.enabled)
  const tracks = useMusicStore((s) => s.tracks)
  const activeId = useMusicStore((s) => s.activeId)
  const removeTracks = useMusicStore((s) => s.removeTracks)
  const renameTrack = useMusicStore((s) => s.renameTrack)
  const setActive = useMusicStore((s) => s.setActive)
  const setHasLyrics = useMusicStore((s) => s.setHasLyrics)
  const slot = useMusicStore((s) => s.slot)
  const setNow = useMusicStore((s) => s.setNow)
  const setLyrics = useMusicStore((s) => s.setLyrics)
  const lyrics = useMusicStore((s) => s.lyrics)
  const playRequest = useMusicStore((s) => s.playRequest)
  const setPickState = useMusicStore((s) => s.setPickState)
  const lyricFileRef = useRef<HTMLInputElement>(null)
  const lyricForRef = useRef('')

  const [playing, setPlaying] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const [pos, setPos] = useState(0)
  const [dur, setDur] = useState(0)
  const [err, setErr] = useState('')
  // 歌单「管理」：多选删除 / 改名
  const [managing, setManaging] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(() => new Set())
  // 离开首页时的小浮窗：收起只剩唱片，记住她的选择
  const [mini, setMini] = useState(() => localStorage.getItem('bw-music-float') === 'mini')
  const toggleMini = () => {
    setMini((m) => {
      const next = !m
      try { localStorage.setItem('bw-music-float', next ? 'mini' : 'full') } catch { /* ignore */ }
      return next
    })
  }
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const urlRef = useRef('')
  const loadedIdRef = useRef('') // 当前 audio.src 对应的曲目 id
  const fileRef = useRef<HTMLInputElement>(null)
  // ended 回调里要拿最新歌单，不吃闭包旧值
  const stateRef = useRef({ tracks, activeId })
  stateRef.current = { tracks, activeId }

  const active = tracks.find((t) => t.id === activeId) ?? tracks[0]

  // 音效：原声＝不碰 Web Audio；选了别的才懒建 AudioContext（见 lib/musicEq）
  const [eqMode, setEqModeState] = useState<EqMode>(() => loadEqMode())
  const eqModeRef = useRef(eqMode)
  eqModeRef.current = eqMode
  const eqRef = useRef<EqEngine | null>(null)
  const [eqNote, setEqNote] = useState('')
  const eqNoteTimer = useRef<ReturnType<typeof setTimeout>>()
  function flashEqNote(text: string) {
    setEqNote(text)
    clearTimeout(eqNoteTimer.current)
    eqNoteTimer.current = setTimeout(() => setEqNote(''), 4000)
  }
  const EQ_UNSUPPORTED_SRC = '这首歌的音源不支持音效，已用原声播放'

  /** 给当前 audio 接上音效（失败就保持原声，绝不影响播放） */
  function enableEq(a: HTMLAudioElement, mode: EqMode): boolean {
    if (!eqSafeSrc(a.currentSrc || a.src, location.origin, a.crossOrigin)) {
      flashEqNote(EQ_UNSUPPORTED_SRC)
      return false
    }
    let e = eqRef.current
    if (!e || e.audio !== a) {
      e?.close()
      e = new EqEngine(a)
      if (!e.attach()) {
        eqRef.current = null
        flashEqNote('这台设备不支持音效，已用原声播放')
        return false
      }
      eqRef.current = e
    }
    e.apply(mode)
    e.resume()
    return true
  }

  /** 换一个全新的 audio 元素直出（MediaElementSource 接上后拆不掉）：切回原声 / 音源不支持时用 */
  function swapToPlainAudio() {
    const old = audioRef.current
    const e = eqRef.current
    eqRef.current = null
    if (!old) {
      e?.close()
      return
    }
    const src = old.getAttribute('src') || ''
    const t = old.currentTime
    const wasPlaying = !old.paused
    old.pause()
    old.removeAttribute('src')
    old.load()
    e?.close()
    audioRef.current = null
    const a = ensureAudio()
    if (!src) return
    a.src = src
    const seek = () => {
      a.removeEventListener('loadedmetadata', seek)
      try { a.currentTime = t } catch { /* ignore */ }
    }
    a.addEventListener('loadedmetadata', seek)
    if (wasPlaying) void a.play().catch((err) => setErr(`播放失败：${(err as Error).message}`))
  }

  function chooseEq(mode: EqMode) {
    setEqModeState(mode)
    eqModeRef.current = mode
    saveEqMode(mode)
    if (isBypass(mode)) {
      if (eqRef.current) swapToPlainAudio()
      return
    }
    const a = audioRef.current
    // 还没放过歌：等第一次播放时再建（AudioContext 要在手势里起）
    if (a && a.getAttribute('src')) enableEq(a, mode)
  }

  /** 播放前：非原声就确保音效接上 */
  function prepEq(a: HTMLAudioElement) {
    if (!isBypass(eqModeRef.current)) enableEq(a, eqModeRef.current)
  }

  /** 单例 audio（挂载一次，路由切换不断播） */
  function ensureAudio(): HTMLAudioElement {
    let a = audioRef.current
    if (!a) {
      a = new Audio()
      let lastPub = 0
      const publish = () => {
        // 读 store 最新值：刚删掉的歌不会再被当成「正在听」
        const t = loadedIdRef.current ? useMusicStore.getState().tracks.find((x) => x.id === loadedIdRef.current) : undefined
        setNow(t ? { name: t.name, playing: !a!.paused, pos: a!.currentTime, dur: isFinite(a!.duration) ? a!.duration : 0 } : null)
      }
      a.addEventListener('timeupdate', () => {
        setPos(a!.currentTime)
        if (isFinite(a!.duration)) setDur(a!.duration)
        const n = Date.now()
        if (n - lastPub > 1000) {
          lastPub = n
          publish()
        }
      })
      a.addEventListener('play', () => {
        eqRef.current?.resume()
        setPlaying(true)
        publish()
      })
      a.addEventListener('pause', () => {
        setPlaying(false)
        publish()
      })
      a.addEventListener('ended', () => void step(1, true))
      // 接了音效的跨域音源加载失败（多半是没 CORS）：退回原声直出
      a.addEventListener('error', () => {
        const src = a!.getAttribute('src') || ''
        if (eqRef.current?.audio === a && src && !/^(blob|data):/.test(src)) {
          flashEqNote(EQ_UNSUPPORTED_SRC)
          swapToPlainAudio()
        }
      })
      audioRef.current = a
    }
    return a
  }

  /** 把某曲目的 blob 装进 audio（已装过就跳过） */
  async function loadTrack(id: string): Promise<HTMLAudioElement | null> {
    const a = ensureAudio()
    if (loadedIdRef.current === id && a.src) return a
    const blob = await idbGet<Blob>(`music:${id}`)
    if (!blob) {
      setErr('这首歌的文件不见了（可能被清过缓存），删掉重新上传下～')
      return null
    }
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = URL.createObjectURL(blob)
    // 现在音源都是本机 blob（同源，音效安全）；以后接远程音源时，开音效要先设 crossOrigin
    if (!isBypass(eqModeRef.current) && !/^(blob|data):/.test(urlRef.current)) a.crossOrigin = 'anonymous'
    a.src = urlRef.current
    loadedIdRef.current = id
    void loadLyrics(id)
    setPos(0)
    setDur(0)
    return a
  }

  async function loadLyrics(id: string) {
    const raw = await idbGet<string>(`lyric:${id}`).catch(() => null)
    setLyrics(raw ? shiftLyrics(parseLyrics(raw), getOffset(id)) : [])
    setLyricHint('')
    setOffsetView(getOffset(id))
    if (!raw) void autoLyrics(id)
  }

  // 歌词偏移（秒，正数 = 歌词晚一点出现），每首单独记
  const getOffset = (id: string) => Number(localStorage.getItem(`bw-lyric-offset:${id}`) || 0) || 0
  const [offsetView, setOffsetView] = useState(0)
  function nudge(id: string, delta: number) {
    const next = Math.round((getOffset(id) + delta) * 10) / 10
    try { localStorage.setItem(`bw-lyric-offset:${id}`, String(next)) } catch { /* ignore */ }
    void loadLyrics(id)
  }

  /** 等音频时长出来（最多 4 秒），用来挑时长最接近的那版歌词 */
  function waitDuration(): Promise<number> {
    const a = audioRef.current
    if (!a) return Promise.resolve(0)
    if (isFinite(a.duration) && a.duration > 0) return Promise.resolve(a.duration)
    return new Promise((resolve) => {
      const done = () => { a.removeEventListener('loadedmetadata', done); resolve(isFinite(a.duration) ? a.duration : 0) }
      a.addEventListener('loadedmetadata', done)
      setTimeout(done, 4000)
    })
  }

  // 每首的网上候选歌词（本次打开缓存），「换一版」轮着用
  const candRef = useRef(new Map<string, { list: string[]; idx: number }>())
  async function nextVersion(id: string) {
    const t = stateRef.current.tracks.find((x) => x.id === id)
    if (!t) return
    let c = candRef.current.get(id)
    setLyricHint('正在找别的版本…')
    try {
      if (!c) {
        c = { list: await fetchLyricCandidates(t.name, await waitDuration()), idx: -1 }
        candRef.current.set(id, c)
      }
      if (!c.list.length) { setLyricHint('网上没找到这首的歌词'); return }
      c.idx = (c.idx + 1) % c.list.length
      await idbSet(`lyric:${id}`, c.list[c.idx])
      setHasLyrics(id, true)
      try { localStorage.removeItem(`bw-lyric-offset:${id}`) } catch { /* ignore */ }
      await loadLyrics(id)
      setLyricHint(`第 ${c.idx + 1}/${c.list.length} 版歌词`)
      setTimeout(() => setLyricHint(''), 2500)
    } catch {
      setLyricHint('网络不通，没找到')
    }
  }

  /** 没歌词文件时上网找一次（lrclib）；同一首本次打开只找一次 */
  const triedRef = useRef(new Set<string>())
  const [lyricHint, setLyricHint] = useState('')
  async function autoLyrics(id: string) {
    if (triedRef.current.has(id)) return
    triedRef.current.add(id)
    const t = stateRef.current.tracks.find((x) => x.id === id)
    if (!t) return
    setLyricHint('正在找歌词…')
    try {
      const list = await fetchLyricCandidates(t.name, await waitDuration())
      candRef.current.set(id, { list, idx: 0 })
      const text = list[0] || ''
      if (!text || !parseLyrics(text).length) {
        if (loadedIdRef.current === id) setLyricHint('没找到歌词，可以点歌单里「+歌词」自己加')
        return
      }
      await idbSet(`lyric:${id}`, text)
      setHasLyrics(id, true)
      if (loadedIdRef.current === id) {
        setLyrics(shiftLyrics(parseLyrics(text), getOffset(id)))
        setLyricHint('')
      }
    } catch {
      if (loadedIdRef.current === id) setLyricHint('歌词没找到（网络不通）')
    }
  }

  async function attachLyrics(id: string, file: File) {
    try {
      const text = await file.text()
      if (!parseLyrics(text).length) {
        setErr('这个歌词文件是空的')
        return
      }
      await idbSet(`lyric:${id}`, text)
      setHasLyrics(id, true)
      if (loadedIdRef.current === id || stateRef.current.activeId === id) await loadLyrics(id)
    } catch (e) {
      setErr(`歌词保存失败：${(e as Error).message}`)
    }
  }

  /** quiet：他点歌时自动切歌，iOS 没有手势会拦 play()，这时不报红字，返回 blocked 让小条显示「点一下播放」 */
  async function playTrack(id: string, quiet = false): Promise<PickState> {
    setErr('')
    const a = await loadTrack(id)
    if (!a) return 'error'
    if (stateRef.current.activeId !== id) setActive(id)
    prepEq(a)
    try {
      await a.play()
      return 'playing'
    } catch (e) {
      const blocked = (e as Error).name === 'NotAllowedError'
      if (!(quiet && blocked)) setErr(`播放失败：${(e as Error).message}`)
      return blocked ? 'blocked' : 'error'
    }
  }

  // 聊天里他点的歌 / 点歌小条：切到那首并播放
  const handledNonceRef = useRef(0)
  useEffect(() => {
    const req = playRequest
    if (!req || handledNonceRef.current === req.nonce) return
    handledNonceRef.current = req.nonce
    if (!stateRef.current.tracks.some((t) => t.id === req.trackId)) return
    void playTrack(req.trackId, req.auto).then((st) => {
      if (req.msgId) setPickState(req.msgId, st)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playRequest?.nonce])

  async function toggle() {
    if (!active) return
    const a = ensureAudio()
    if (loadedIdRef.current === active.id && a.src) {
      if (a.paused) {
        prepEq(a)
        void a.play().catch((e) => setErr(`播放失败：${(e as Error).message}`))
      }
      else a.pause()
      return
    }
    await playTrack(active.id)
  }

  /** 上一首/下一首（dir=±1）；fromEnded＝播完自动连播 */
  async function step(dir: 1 | -1, fromEnded = false) {
    const { tracks: ts, activeId: cur } = stateRef.current
    if (!ts.length) return
    const i = Math.max(0, ts.findIndex((t) => t.id === cur))
    const next = ts[(i + dir + ts.length) % ts.length]
    if (fromEnded && ts.length === 1) {
      // 只有一首：从头再放
      const a = ensureAudio()
      a.currentTime = 0
      void a.play().catch(() => {})
      return
    }
    await playTrack(next.id)
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return
    setErr('')
    try {
      const { tracks: metas, lyricFiles } = await importMusicFiles(files)
      if (!metas.length && lyricFiles.length && active) {
        // 只选了歌词文件：给当前这首配上
        await attachLyrics(active.id, lyricFiles[0])
        return
      }
      if (metas.length) setListOpen(true)
    } catch (e) {
      setErr(`保存失败：${(e as Error).message}`)
    }
  }

  /** 删歌（单删和批量删共用）：音频、歌词、歌词偏移一起清；正在放的被删就干净停下 */
  function dropTracks(ids: string[]) {
    if (!ids.length) return
    for (const id of ids) {
      void idbDel(`music:${id}`)
      void idbDel(`lyric:${id}`)
      try { localStorage.removeItem(`bw-lyric-offset:${id}`) } catch { /* ignore */ }
      candRef.current.delete(id)
      triedRef.current.delete(id)
    }
    if (ids.includes(loadedIdRef.current)) {
      const a = ensureAudio()
      loadedIdRef.current = ''
      a.pause()
      a.removeAttribute('src')
      a.load()
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = ''
      }
      setPlaying(false)
      setPos(0)
      setDur(0)
      setNow(null)
      setLyrics([])
      setLyricHint('')
      setErr('')
    }
    removeTracks(ids)
  }

  // 浮窗 ✕：停歌、清进度，唱片收起；下次点歌再出来。
  function closePlayer() {
    const a = ensureAudio()
    loadedIdRef.current = ''
    a.pause()
    a.removeAttribute('src')
    a.load()
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = ''
    }
    setPlaying(false)
    setPos(0)
    setDur(0)
    setNow(null)
    setErr('')
  }

  function del(t: MusicTrack) {
    if (!window.confirm(`删除「${t.name}」？`)) return
    dropTracks([t.id])
  }

  function exitManage() {
    setManaging(false)
    setPicked(new Set())
  }
  function togglePick(id: string) {
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }
  function delPicked() {
    const ids = tracks.filter((t) => picked.has(t.id)).map((t) => t.id)
    if (!ids.length) return
    if (!window.confirm(`删除选中的 ${ids.length} 首歌？歌词也会一起删掉`)) return
    dropTracks(ids)
    setPicked(new Set())
    if (ids.length >= tracks.length) setManaging(false)
  }
  function renamePicked() {
    const t = tracks.find((x) => picked.has(x.id))
    if (!t) return
    const name = window.prompt('改个名字', t.name)
    if (name == null || !name.trim() || name.trim() === t.name) return
    renameTrack(t.id, name)
    // 歌名变了，网上歌词候选按新名字重找
    candRef.current.delete(t.id)
  }

  // 切到别的歌（还没开始放）时也把歌词换上，卡片显示对得上
  useEffect(() => {
    if (active && loadedIdRef.current !== active.id) void loadLyrics(active.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id])

  // 回到前台：iOS 会把 AudioContext 挂起，叫醒它（原声不经过它，不受影响）
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') eqRef.current?.resume()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // 卸载时收拾资源
  useEffect(
    () => () => {
      audioRef.current?.pause()
      eqRef.current?.close()
      clearTimeout(eqNoteTimer.current)
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    [],
  )

  if (!enabled) return null

  const li = lyricIndexAt(lyrics, pos)
  const timed = isTimed(lyrics)
  const curLine: LyricLine | undefined = timed ? lyrics[li] : undefined
  const nextLine: LyricLine | undefined = timed ? lyrics[li + 1] : undefined

  // 不在首页：有歌在放（或放到一半暂停）就自动出一个小浮窗，能切歌不用回首页
  if (!slot) {
    if (!active || (!playing && pos <= 0)) return null
    return createPortal(
      <div className={mini ? 'music-float music-float-mini' : 'music-float'} role="group" aria-label="音乐小浮窗">
        <button onClick={toggleMini} aria-label={mini ? '展开' : '收起'} className="shrink-0">
          <span className="music-disc" style={{ animationPlayState: playing ? 'running' : 'paused' }} aria-hidden />
        </button>
        {!mini && (
          <>
            <button type="button" onClick={toggleMini} aria-label="收起成唱片" className="music-float-text text-left text-ink">{curLine?.text || active.name}</button>
            <button onClick={() => void step(-1)} aria-label="上一首" className="text-muted disabled:opacity-40" disabled={tracks.length < 2}>
              <SkipPrevIcon className="h-[15px] w-[15px]" />
            </button>
            <button onClick={() => void toggle()} aria-label={playing ? '暂停' : '播放'} className="text-ink">
              {playing ? <PauseIcon className="h-[16px] w-[16px]" /> : <PlayIcon className="h-[16px] w-[16px]" />}
            </button>
            <button onClick={() => void step(1)} aria-label="下一首" className="text-muted disabled:opacity-40" disabled={tracks.length < 2}>
              <SkipNextIcon className="h-[15px] w-[15px]" />
            </button>
            <button type="button" onClick={closePlayer} aria-label="关闭播放器" className="text-muted opacity-70">
              <CloseIcon className="h-[14px] w-[14px]" />
            </button>
          </>
        )}
      </div>,
      document.body,
    )
  }

  const disc = (
    <span
      className="music-disc shrink-0"
      style={{ animationPlayState: playing ? 'running' : 'paused' }}
      aria-hidden
    />
  )

  return createPortal(
    <section className="glass rounded-2xl px-4 py-3">
      <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { void onFiles(e.target.files); e.target.value = '' }} />
      <input
        ref={lyricFileRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f && lyricForRef.current) void attachLyrics(lyricForRef.current, f)
          e.target.value = ''
        }}
      />
      <div className="flex items-center gap-3">
        {disc}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium text-ink">{active ? active.name : '还没有音乐'}</div>
          <div className="truncate text-[11px] text-muted">
            {!active
              ? '上传喜欢的歌，TA 也能陪你一起听'
              : lyricHint && lyrics.length
                ? lyricHint
                : curLine
                ? curLine.text
                : timed
                  ? nextLine?.text ?? '♪'
                  : lyrics.length
                    ? '有歌词（纯文本）'
                    : `${fmt(pos)} / ${fmt(dur)}${lyricHint ? ' · ' + lyricHint : ''}`}
          </div>
        </div>
        <button onClick={() => void step(-1)} aria-label="上一首" className="text-muted disabled:opacity-40" disabled={tracks.length < 2}>
          <SkipPrevIcon className="h-[18px] w-[18px]" />
        </button>
        <button
          onClick={() => (active ? void toggle() : fileRef.current?.click())}
          aria-label={playing ? '暂停' : '播放'}
          className="btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        >
          {playing ? <PauseIcon className="h-[18px] w-[18px]" /> : <PlayIcon className="h-[18px] w-[18px]" />}
        </button>
        <button onClick={() => void step(1)} aria-label="下一首" className="text-muted disabled:opacity-40" disabled={tracks.length < 2}>
          <SkipNextIcon className="h-[18px] w-[18px]" />
        </button>
        <button onClick={() => { setListOpen((o) => !o); exitManage() }} aria-label="歌单" className={`px-0.5 text-[14px] ${listOpen ? 'text-accent' : 'text-muted'}`}>
          ♫
        </button>
      </div>

      {active && (
        <input
          type="range"
          min={0}
          max={Math.max(1, dur)}
          step={0.1}
          value={Math.min(pos, dur || 0)}
          onChange={(e) => {
            const a = ensureAudio()
            if (a.src) a.currentTime = Number(e.target.value)
          }}
          className="mt-2 h-1 w-full accent-accent"
          aria-label="进度"
        />
      )}

      {err && <p className="mt-1.5 text-[10px] leading-relaxed text-red-500">{err}</p>}
      {eqNote && <p className="mt-1.5 text-[10px] leading-relaxed text-muted">{eqNote}</p>}

      {listOpen && (
        <div className="mt-2 space-y-1 border-t border-line/40 pt-2">
          <div className="flex flex-wrap items-center gap-1.5 px-2 pb-1 text-[11px] text-muted" role="radiogroup" aria-label="音效">
            <span>音效</span>
            {EQ_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={eqMode === m.id}
                onClick={() => chooseEq(m.id)}
                className={`rounded-full px-2 py-0.5 ${eqMode === m.id ? 'bg-accent text-white' : 'glass text-ink'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {active && loadedIdRef.current === active.id && (
            <div className="flex flex-wrap items-center gap-1.5 px-2 pb-1 text-[11px] text-muted">
              {timed && (
                <>
                  <span>歌词</span>
                  <button onClick={() => nudge(active.id, -0.5)} className="glass rounded-full px-2 py-0.5 text-ink">提前 0.5s</button>
                  <span className="min-w-[3em] text-center tabular-nums">{offsetView > 0 ? '+' : ''}{offsetView.toFixed(1)}s</span>
                  <button onClick={() => nudge(active.id, 0.5)} className="glass rounded-full px-2 py-0.5 text-ink">延后 0.5s</button>
                </>
              )}
              <button onClick={() => void nextVersion(active.id)} className="glass ml-auto rounded-full px-2 py-0.5 text-ink">换一版歌词</button>
            </div>
          )}
          {tracks.length > 0 && (
            <div className="flex items-center gap-1.5 px-2 text-[11px] text-muted">
              {managing ? (
                <>
                  <button
                    onClick={() => setPicked(picked.size === tracks.length ? new Set() : new Set(tracks.map((t) => t.id)))}
                    className="rounded-full px-1.5 py-0.5 text-ink"
                  >
                    {picked.size === tracks.length ? '取消全选' : '全选'}
                  </button>
                  {picked.size === 1 && (
                    <button onClick={renamePicked} className="rounded-full px-1.5 py-0.5 text-ink">改名</button>
                  )}
                  <button
                    onClick={delPicked}
                    disabled={!picked.size}
                    className="ml-auto rounded-full px-1.5 py-0.5 text-red-500 disabled:text-muted disabled:opacity-50"
                  >
                    删除选中（{picked.size}）
                  </button>
                  <button onClick={exitManage} className="rounded-full px-1.5 py-0.5 font-medium text-accent">完成</button>
                </>
              ) : (
                <>
                  <span>{tracks.length} 首</span>
                  <button onClick={() => setManaging(true)} className="ml-auto rounded-full px-1.5 py-0.5 text-ink">管理</button>
                </>
              )}
            </div>
          )}
          <div className="max-h-48 space-y-0.5 overflow-y-auto">
            {tracks.map((t) =>
              managing ? (
                <button
                  key={t.id}
                  type="button"
                  role="checkbox"
                  aria-checked={picked.has(t.id)}
                  onClick={() => togglePick(t.id)}
                  className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left ${picked.has(t.id) ? 'bg-accent/10' : ''}`}
                >
                  <span
                    aria-hidden
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] leading-none ${picked.has(t.id) ? 'border-accent bg-accent text-white' : 'border-line'}`}
                  >
                    {picked.has(t.id) ? '✓' : ''}
                  </span>
                  <span className={`min-w-0 flex-1 truncate text-[12px] ${t.id === active?.id ? 'text-accent' : 'text-ink'}`}>{t.name}</span>
                </button>
              ) : (
              <div key={t.id} className={`flex items-center gap-1.5 rounded-xl px-2 py-1.5 ${t.id === active?.id ? 'bg-accent/10' : ''}`}>
                <button onClick={() => void playTrack(t.id)} className={`min-w-0 flex-1 truncate text-left text-[12px] ${t.id === active?.id ? 'text-accent' : 'text-ink'}`}>
                  {t.name}
                </button>
                <button
                  onClick={() => {
                    lyricForRef.current = t.id
                    lyricFileRef.current?.click()
                  }}
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${t.hasLyrics ? 'text-accent' : 'text-muted'}`}
                >
                  {t.hasLyrics ? '换歌词' : '+歌词'}
                </button>
                <button onClick={() => del(t)} aria-label="删除" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted hover:text-red-500">
                  <TrashIcon className="h-[13px] w-[13px]" />
                </button>
              </div>
              ),
            )}
            {tracks.length === 0 && <p className="px-2 py-1 text-[11px] text-muted">上传几首喜欢的歌吧～只存在你本机 ♡</p>}
          </div>
          {!managing && (
          <button onClick={() => fileRef.current?.click()} className="glass w-full rounded-xl py-1.5 text-[12px] text-ink">
            ＋ 添加音乐（可连同同名 .lrc 歌词一起选）
          </button>
          )}
        </div>
      )}
    </section>,
    slot,
  )
}

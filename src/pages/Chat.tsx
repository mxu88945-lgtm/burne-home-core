import { lateTaskReports, taskAssignedNote, taskResultNote } from '@/lib/taskReport'
import { ImageStack, ImageViewer } from '@/components/chat/ImageViewer'
import { buildMusicNote } from '@/lib/lyrics'
import { useMusicStore } from '@/store/musicStore'
import { buildWeatherNote, elapsedNote } from '@/lib/weather'
import { useState, useRef, useEffect } from 'react'
import { useFrostFallback } from '@/lib/frostFallback'
import { ARCHIVE_THEMES, FLAT_GQ_THEMES, SHELL_THEMES } from '@/lib/chatThemeSets'
import { chatWallpaperStyle, FROST_CARD_SELECTOR } from '@/lib/chatWallpaper'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useProfileStore } from '@/store/profileStore'
import { usePersonaStore, buildPersonaExtras } from '@/store/personaStore'
import { recallCrossSessions } from '@/lib/crossSessionRecall'
import { placeMoreMenu } from '@/lib/moreMenuPlacement'
import { describeChatError, failedReplyText, isErrorPlaceholder } from '@/lib/chatTransportError'
import { useSyncStore } from '@/store/syncStore'
import { useApiStore } from '@/store/apiStore'
import { useUsageStore } from '@/store/usageStore'
import { sendChat, type ChatApiMessage } from '@/api/chat'
import { chatComplete, chatCompleteStream, canStream } from '@/api/llm'
import { useTtsStore } from '@/store/ttsStore'
import { useTtsPlayback } from '@/lib/useTtsPlayback'
import { useAppearanceStore } from '@/store/appearanceStore'
import { useChatStore, type ChatMsg as Msg, type ChatContextSummary } from '@/store/chatStore'
import { resolveSessionChannel, resolveSessionModel } from '@/lib/sessionChannel'
import chatCat from '@/assets/themes/chat-cat.jpg'
import { fileToDataUrl } from '@/lib/image'
import { isTextFile, readAsDataUrl, readAsText, humanSize } from '@/lib/file'
import { useImageGenStore } from '@/store/imageGenStore'
import { generateImage } from '@/api/imagegen'
import { imageGenBlocker, resolveImageGenConfig } from '@/lib/imageGenLink'
import { useVisionStore } from '@/store/visionStore'
import { useChatPrefsStore } from '@/store/chatPrefsStore'
import { useMemoryStore } from '@/store/memoryStore'
import {
  REFERENCE_FILE_FIRST_BUDGET,
  REFERENCE_FILE_FOLLOWUP_BUDGET,
  REFERENCE_FILE_SYSTEM_NOTE,
  filePromptText,
  messageWithFile,
} from '@/lib/referenceFile'
import { MEMORY_TAG_PROMPT, buildRecentStateNote, extractMemoryTags, hideMemoryTagsWhileStreaming } from '@/lib/memoryTags'
import { recallMemories } from '@/lib/memoryRecall'
import { PERSON_TAG_PROMPT, extractPersonTags } from '@/lib/people'
import { recallPeople } from '@/lib/peopleRecall'
import { MAX_SEARCH_ROUNDS, SEARCH_TAG_PROMPT, extractSearchTag, runModelSearch } from '@/lib/modelSearch'
import { ALBUM_TAG_PROMPT, MAX_ALBUM_IMAGES, MAX_ALBUM_ROUNDS, buildAlbumResult, extractAlbumTag, searchAlbum } from '@/lib/album'
import { DIARY_TAG_PROMPT, buildDiaryBlock, extractDiaryTags } from '@/lib/diary'
import { buildSongPickPrompt, extractSongTag, findTrackByTitle, stripSongTags } from '@/lib/songPick'
import { buildLetterTagPrompt, extractLetterTag, stripLetterTags } from '@/lib/letterTag'
import { letterTagEnabled, requestProactiveLetter, useUnreadLetters } from '@/lib/letterRuntime'
import { extractWishTags, stripWishTags } from '@/lib/wishes'
import { applyWishTagsFromReply, useUnreadWishCount, wishPromptForChat } from '@/store/wishStore'
import { extractYearCardTags, stripYearCardTags } from '@/lib/yearCard'
import { applyYearCardTagsFromReply, useUnreadYearCardCount, yearCardPromptForChat } from '@/store/yearCardStore'
import { DESK_NAME, STATUS_LABEL, collapseDeskCode, extractCodeDeskOps, extractCodeFiles, hasRunnableCode, runStatusLabel, stripCodeDeskTags } from '@/lib/codeDesk'
import { codeDeskPromptForChat, useCodeDeskBadgeCount, useCodeDeskStore } from '@/store/codeDeskStore'
import { handleDeskOpsFromReply, setDeskHerName, takeDeskEvent, useDeskEventVersion } from '@/lib/codeDeskRuntime'
import { buildSelfCardPrompt, extractSelfCardTag, isSelfCardKey, selfCardLabel, stripSelfCardTags, type SelfCardEdit } from '@/lib/selfCard'
import { useSelfCardStore } from '@/store/selfCardStore'
import { importMusicFiles } from '@/lib/musicImport'
import { useAlbumStore } from '@/store/albumStore'
import { useDiaryStore } from '@/store/diaryStore'
import { usePeopleStore } from '@/store/peopleStore'
import { buildArchiveQuery, recallArchiveQueries } from '@/lib/archiveRecall'
import { isSemanticReady, scheduleSemanticIndex, semanticLookup } from '@/lib/semanticRuntime'
import {
  archiveHitsFromSemantic,
  chatBoostMap,
  memoryBoostMap,
  personEventBlock,
  selectTurnHits,
} from '@/lib/semanticRecall'
import {
  buildArchivePlannerPrompt,
  mergeArchiveQueries,
  parseArchivePlan,
  shouldPlanArchive,
} from '@/lib/archivePlanner'
import { isArchiveRecallEnabled } from '@/lib/archiveSettings'
import {
  buildMemoryRetrievalCapabilityNote,
  isPrivateMemoryLookup,
} from '@/lib/memoryRetrievalPolicy'
import { useMemoryModelStore } from '@/store/memoryModelStore'
import { useSttStore } from '@/store/sttStore'
import { transcribe } from '@/api/stt'
import type { ApiChannel } from '@/store/apiStore'
import Avatar from '@/components/ui/Avatar'
import '@/themeArchives.css'
import '@/themeFrostnote.css'
import ModelConfigSheet from '@/components/chat/ModelConfigSheet'
import { StopIcon, ArrowUpIcon, MicIcon, PhoneIcon } from '@/components/ui/icons'
import { renderRichText, stripLinks } from '@/lib/richText'
import { cleanReply } from '@/lib/cleanReply'
import { appendTurnTail, joinPromptParts, splitChatPrompt, stripTurnContext, type ChatPromptParts } from '@/lib/promptTail'
import IdbImg from '@/components/ui/IdbImg'
import { saveImgRef, resolveImgRef } from '@/lib/imgRef'
import { useImgSrc } from '@/lib/useImgSrc'
import { usePeriodStore } from '@/store/periodStore'
import { localBreachReport, useGuardStore } from '@/store/guardStore'
import { buildGuardPrompt, extractGuardTags, stripGuardTags } from '@/lib/guard'
import { periodChatNote } from '@/lib/period'
import { parseTasks } from '@/store/taskStore'
import { useThemeStore, type ThemeId } from '@/store/themeStore'
import { acceptSensorBundle, labelForEvent, sensorEventPrompt, type SensorEventBundle } from '@/lib/senseInteraction'
import { syncRoleWakeAfterChat } from '@/lib/roleWakeService'
import { setWakeSnapshot } from '@/lib/wakePackage'
import { canUseRelay, clearRelayPending, recoverPendingRelay, startRelay } from '@/lib/relayService'
import { buildBodyPrompt, bodyTurnLine, currentBody, parseBodyTag, stripBodyTags, type BodyTag } from '@/lib/bodyState'
import { useBodyStateStore } from '@/store/bodyStateStore'
import { buildPausePrompt, isPaused, parsePauseTag, pauseLabel, pauseRemainingMs, stripPauseTags } from '@/lib/pauseState'
import { usePauseStateStore } from '@/store/pauseStateStore'
import { buildPrivacyPrompt, parsePrivacyDecisionTag, parsePrivateEntryTag, stripPrivacyTags } from '@/lib/privacyRoom'
import { usePrivacyRoomStore } from '@/store/privacyRoomStore'
import { ABSOLUTE_DATE_INSTRUCTION, TIME_JUDGEMENT_RULE, tlAbsDate, tlAbsolutizeRelative, tlDateWithin, tlHistoryDayMarkers, tlParseExtractedDate, tlProactiveMarker } from '@/lib/timeLabels'
import {
  AUTO_COMPACT_KEEP,
  SUMMARY_VERSION,
  buildApiHistoryWindow,
  buildCompactionTranscript,
  clipSummary,
  selectCompactionBatch,
  shouldAutoCompact,
} from '@/lib/contextCompression'
import {
  ImageIcon,
  FileIcon,
  ImageSparkIcon,
} from '@/components/ui/navIcons'

type PendingFile = NonNullable<Msg['file']>
const MAX_IMAGES = 9 // 一次最多发 9 张图
const MAX_FILE = 1.5 * 1024 * 1024 // 1.5MB（dataURL 存 localStorage，避免超额）

/** 流式：多久收不到第一个字（含思考）就判卡死；之后两段之间最多等多久 */
const STREAM_FIRST_BYTE_MS = 90_000
const STREAM_IDLE_MS = 60_000

/** 布丁狗图在 public/ 下，跟随 base 路径（/burne-home-core/）以便离线与子路径部署都能取到 */
const PUDDING_DOG = `${import.meta.env.BASE_URL}pudding-dog.svg`

function ArchiveHeading({ theme, me, name, avatarImg, avatarEmoji }: {
  theme: ThemeId
  me: boolean
  name: string
  avatarImg?: string
  avatarEmoji: string
}) {
  const src = useImgSrc(avatarImg)
  const portrait = src ? <img src={src} alt="" /> : <span>{avatarEmoji || String(name || '角').slice(-1)}</span>
  const cover = <div className="archive-portrait"><div className="archive-cover">{portrait}</div></div>
  if (theme === 'pudding') return (
    <>
      <div className="pudding-capsule">
        <div className="pudding-pill">
          <div className="pudding-sign"><span>{me ? '把迟到的回信，悄悄放进你的甜里。' : '把今天的心情，烤成一块软乎乎的布丁。'}</span><i aria-hidden="true" /></div>
          <img className="pudding-dog" src={PUDDING_DOG} alt="" aria-hidden="true" />
        </div>
        <div className="pudding-avatar">{portrait}</div>
        <strong className="pudding-name">{name}</strong>
      </div>
      <div className="pudding-letter-top" aria-hidden="true">
        <span>♡ POMPOM LETTER · {me ? 'FROM ME' : 'FOR YOU'}</span>
      </div>
    </>
  )
  if (theme === 'mobile') return (
    <div className="archive-heading"><div className="mobile-status" aria-hidden="true"><span>MESSAGE</span><span>⌁ ▰</span></div>{cover}<div className="archive-heading-copy"><strong className="archive-name">{name}</strong><small>{me ? '我的消息' : '他的来信'}</small></div></div>
  )
  if (theme === 'letter') return (
    <div className="archive-heading"><div className="letter-cover" aria-hidden="true"><span>LETTERS · AFTERGLOW</span><i>✦</i></div>{cover}<div className="archive-heading-copy"><strong className="archive-name">{name}</strong><small>{me ? '@answer_before_dawn' : '@letters_at_midnight'}</small><p>{me ? '循着纸页的微光而来，把回信交给你。' : '把未寄出的黄昏折进信里，等你醒来。'}</p><div className="letter-stats" aria-hidden="true"><span><b>1314</b> Following</span><span><b>5.20k</b> Letters</span></div></div></div>
  )
  if (theme === 'greynote') return (
    <div className="archive-heading">{cover}<div className="archive-heading-copy"><strong className="archive-name">{name}</strong><small>{me ? 'à toi' : 'pour toi'}</small></div></div>
  )
  // 0.8.2 磨砂信笺：结构照抄浅灰信笺，只换样式（src/themeFrostnote.css）。
  if (theme === 'frostnote') return (
    <div className="archive-heading">{cover}<div className="archive-heading-copy"><strong className="archive-name">{name}</strong><small>{me ? 'à toi' : 'pour toi'}</small></div></div>
  )
  if (theme === 'nightglow') return (
    <div className="archive-heading">{cover}<div className="archive-heading-copy"><strong className="archive-name">{name}</strong></div></div>
  )
  if (theme === 'mistnote') return (
    <div className="archive-heading"><div className="mistnote-kicker" aria-hidden="true"><span>LETTERS · MIST</span><i>✦</i></div>{cover}<div className="archive-heading-copy"><strong className="archive-name">{name}</strong><small>{me ? '循光而来' : '雾色来信'}</small><p>{me ? '纸页翻向你，回声停在右岸。' : '长夜很轻，话落成一封未寄出的信。'}</p></div></div>
  )
  const vinyl = theme === 'vinyl'
  return (
    <div className="archive-heading">
      {vinyl && <div className="archive-kicker" aria-hidden="true"><span>REEL 24 / 33⅓ RPM</span><b>✦ SCENE ✦</b><span>CYAN &amp; AMBER ✦</span></div>}
      <div className="archive-portrait"><div className="archive-disc" aria-hidden="true" /><div className="archive-cover">{portrait}</div></div>
      <div className="archive-heading-copy">
        {vinyl && <small>SIDE A · CHARACTER ARCHIVE</small>}
        <strong className="archive-name">{name}</strong>
        {vinyl && <><em>Spinning softly, frame by frame.</em><div className="archive-track" aria-hidden="true"><i /><span>33⅓</span></div></>}
      </div>
      {vinyl ? <div className="archive-caption" aria-hidden="true">ANALOG PHONOGRAPH &amp; CINEMA ARCHIVE</div> : <span className="archive-grade" aria-hidden="true">{me ? 'A+' : 'B−'}</span>}
    </div>
  )
}


function FlatGqHead({ name, time, avatarImg, avatarEmoji }: { name: string; time: string; avatarImg?: string; avatarEmoji: string }) {
  const src = useImgSrc(avatarImg)
  return (
    <div className="msg-head">
      <div className="avatar">{src ? <img src={src} alt="" /> : <span>{avatarEmoji || String(name || '角').slice(0, 1)}</span>}</div>
      <span className="name">{name}{time ? <span className="msg-time">{time}</span> : null}</span>
    </div>
  )
}

function ThemeMessageHeading({
  theme,
  me,
  name,
  avatarImg,
  avatarEmoji,
}: {
  theme: ThemeId
  me: boolean
  name: string
  avatarImg?: string
  avatarEmoji: string
}) {
  const kicker = theme === 'vinyl'
    ? 'REEL 24 / 33⅓ RPM'
    : theme === 'letter'
      ? 'LETTERS · AFTERGLOW'
      : theme === 'mistnote'
        ? 'LETTERS · MIST'
        : theme === 'academy'
          ? 'AUTUMN ACADEMY'
          : theme === 'mobile'
            ? 'PRIVATE LINE'
            : theme === 'nightglow'
              ? 'NIGHT LETTER'
              : theme === 'scrapbook'
                ? 'OUR SCRAPBOOK'
                : 'FOG BLUE LETTER'

  return (
    <div className="bw-shell-heading">
      <div className="bw-shell-kicker">{kicker}</div>
      <div className="bw-shell-heading-row">
        <div className="bw-shell-portrait-wrap">
          <Avatar
            img={avatarImg}
            emoji={avatarEmoji}
            className="bw-shell-portrait"
            textCls="text-lg"
          />
          {theme === 'vinyl' && <span className="bw-shell-disc" aria-hidden="true" />}
        </div>
        <div className="bw-shell-copy">
          <div className="bw-shell-name">{name}</div>
          <div className="bw-shell-subtitle">
            {me ? '我的消息' : theme === 'mobile' ? '他的来信' : 'PRIVATE LETTER'}
          </div>
        </div>
        <div className="bw-shell-stamp" aria-hidden="true">
          {theme === 'academy' ? (me ? 'B−' : 'A+') : theme === 'mobile' ? '●' : '✦'}
        </div>
      </div>
    </div>
  )
}

/** 等页面回到前台再继续（已在前台立即返回）。iOS 切后台会冻结 JS、掐断网络，靠它在回前台后重试 */
function waitUntilVisible(): Promise<void> {
  if (typeof document === 'undefined' || !document.hidden) return Promise.resolve()
  return new Promise((resolve) => {
    const on = () => {
      if (!document.hidden) {
        document.removeEventListener('visibilitychange', on)
        window.removeEventListener('focus', on)
        resolve()
      }
    }
    document.addEventListener('visibilitychange', on)
    window.addEventListener('focus', on)
  })
}

/** 看起来是「切后台导致连接被系统掐断」的错误（而非真正的 API 报错），这类应该回前台后自动重试 */
function looksBackgrounded(msg: string): boolean {
  return /load failed|networkerror|network error|failed to fetch|connection|aborted|abort|timed out|timeout|cancell?ed/i.test(
    msg,
  )
}

/** 给 Promise 加超时，避免某些环境下 PDF worker 卡住拖死发送 */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('解析超时')), ms)),
  ])
}

/** 老 Safari 不支持 Promise.withResolvers（pdfjs 6 需要），加载 pdfjs 前补上 */
function ensureWithResolvers() {
  const P = Promise as unknown as { withResolvers?: unknown }
  if (typeof P.withResolvers === 'function') return
  P.withResolvers = function <T>() {
    let resolve!: (v: T) => void
    let reject!: (e?: unknown) => void
    const promise = new Promise<T>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }
}

function newId() {
  return 'randomUUID' in crypto ? crypto.randomUUID() : `msg-${Date.now()}`
}
/** 0.7.5：旧的唤醒消息存的是 ISO 时间，显示时换成本地 HH:MM。 */
function shownAt(at: string): string {
  if (!at || !/^\d{4}-\d{2}-\d{2}T/.test(at)) return at
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? at : date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}
function now() {
  return new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** 只给应用看的回复标记（[点歌:] / [自我卡:]）：显示、历史、记忆、导出一律去掉 */
const stripReplyTags = (text: string) => stripTurnContext(stripPrivacyTags(stripPauseTags(stripBodyTags(stripGuardTags(stripSelfCardTags(stripSongTags(stripLetterTags(stripWishTags(stripYearCardTags(stripCodeDeskTags(text || '')))))))))))

/** 回复收尾：先取 [自我卡:栏目|…]，再取 [点歌:]；cleanReply 清掉漏出来的机器标签 */
function takeReplyTags(raw: string): { clean: string; title: string; selfEdit: SelfCardEdit | null; body: BodyTag | null; pauseMinutes: number | null; privateEntry: string | null; privacyDecision: 'grant' | 'deny' | null; codeDesk: { projectId: string; name: string; kind: 'write' | 'deliver' | 'view' } | null } {
  // 0.8.19 [写信] / [写信:大意]：他自己决定给她写信 → 送信员在后台写、隔一阵送进信箱（关了/在路上/12 小时内来过就忽略）
  const letter = extractLetterTag(raw)
  if (letter.hit && letterTagEnabled()) requestProactiveLetter(letter.hint)
  // 0.8.20 [愿望:新增|…] / [愿望:修改|…] / [愿望:撤回|…]：他自己维护愿望清单（开关关着只剥不生效）
  const wish = extractWishTags(letter.clean)
  if (wish.ops.length) applyWishTagsFromReply(wish.ops)
  // 0.8.21 [回顾卡:人|…] / [回顾卡:事|…] / [回顾卡:句子|…] / [回顾卡:总结|…] / [回顾卡:删除|编号]：他往今年的卡里收东西（开关关着只剥不生效）
  const yearCard = extractYearCardTags(wish.clean)
  if (yearCard.ops.length) applyYearCardTagsFromReply(yearCard.ops)
  // 0.8.22 [代码台:项目名/文件] + 代码块 / [代码台运行:项目名] / [代码台:查看|…] / [代码台:交付|…] 等：落到他的代码台，
  // 写过文件的在后台沙盒运行，运行结果 / 查看的源码作为隐藏事件交回这个对话
  const desk = extractCodeDeskOps(yearCard.clean)
  const codeDesk = desk.ops.length ? handleDeskOpsFromReply(desk.ops, useChatStore.getState().activeId) : null
  const guard = extractGuardTags(cleanReply(stripTurnContext(desk.clean)))
  useGuardStore.getState().apply(guard.commands)
  const self = extractSelfCardTag(guard.clean)
  const song = extractSongTag(self.clean)
  const body = parseBodyTag(song.clean)
  const pauseMinutes = parsePauseTag(song.clean)
  const privateEntry = parsePrivateEntryTag(song.clean)
  const privacyDecision = parsePrivacyDecisionTag(song.clean)
  return { clean: stripPrivacyTags(stripPauseTags(stripBodyTags(song.clean))), title: song.title, selfEdit: self.edit, body, pauseMinutes, privateEntry, privacyDecision, codeDesk }
}

export default function Chat() {
  const { profile } = useProfileStore()
  const { persona } = usePersonaStore()
  const { config } = useSyncStore()
  const activeChannel = useApiStore((s) => s.getActive())
  const apiChannels = useApiStore((s) => s.channels)
  const addUsage = useUsageStore((s) => s.add)
  const ttsEnabled = useTtsStore((s) => s.config.enabled)
  const bodyEnabled = useBodyStateStore((s) => s.enabled)
  const body = useBodyStateStore((s) => s.body)
  const refreshBody = useBodyStateStore((s) => s.refresh)
  const applyBodyTag = useBodyStateStore((s) => s.applyTag)
  const afterBodyReply = useBodyStateStore((s) => s.afterReply)
  const pauseEnabled = usePauseStateStore((s) => s.enabled)
  const pausedUntil = usePauseStateStore((s) => s.pausedUntil)
  const pauseFor = usePauseStateStore((s) => s.pauseFor)
  const privacyRoom = usePrivacyRoomStore((s) => ({ enabled: s.enabled, entries: s.entries, requestAt: s.requestAt, deniedUntil: s.deniedUntil, unlocked: s.unlocked }))
  const addPrivateEntry = usePrivacyRoomStore((s) => s.addEntry)
  const decidePrivacy = usePrivacyRoomStore((s) => s.decide)
  const imgChannels = useImageGenStore((s) => s.channels)
  const imgActiveId = useImageGenStore((s) => s.activeId)
  const imageGenCfg = imgChannels.find((c) => c.id === imgActiveId) ?? imgChannels[0]
  useEffect(() => {
    if (!bodyEnabled) return
    refreshBody()
    const timer = window.setInterval(() => refreshBody(), 60_000)
    return () => window.clearInterval(timer)
  }, [bodyEnabled, refreshBody])
  const visionCfg = useVisionStore((s) => s.config)
  const webSearch = useChatPrefsStore((s) => s.webSearch)
  const autoMemory = useChatPrefsStore((s) => s.autoMemory)
  const flat = useChatPrefsStore((s) => s.chatStyle) === 'flat'
  const showLinks = useChatPrefsStore((s) => s.showLinks)
  const allowTasks = useChatPrefsStore((s) => s.allowTasks)
  const theme = useThemeStore((s) => s.theme)
  const [nowTs, setNowTs] = useState(Date.now())
  const addMemory = useMemoryStore((s) => s.addMemory)
  const removeMemory = useMemoryStore((s) => s.removeMemory)
  const updateMemory = useMemoryStore((s) => s.updateMemory)
  const memoriesRef = useMemoryStore((s) => s.memories)
  const recordMemoryDiagnostic = useMemoryStore((s) => s.recordDiagnostic)
  /** 伯恩在回复里写的 [记忆:…]：藏起来、存进记忆库、弹提示（对齐顾祁砚）。 */
  function saveMemoryTags(text: string, sourceId?: string): string {
    // [私记:…] → 私人日记（藏起来，只存一页）；残留的 [点歌:] 也不进记忆
    const diaryPart = extractDiaryTags(stripReplyTags(text))
    if (diaryPart.saves.length) {
      const ok = useDiaryStore.getState().addEntry(diaryPart.saves[0], sourceId)
      if (ok) showMemToast('📔 他写了一页私人日记')
    }
    // [人物:名字|内容] → 人物档案；残留的 [搜索:] / [相册:] 一并藏掉
    const personPart = extractPersonTags(extractAlbumTag(extractSearchTag(diaryPart.clean).clean).clean)
    if (personPart.tags.length) {
      const r = usePeopleStore.getState().applyTags(personPart.tags)
      if (r.created || r.events) {
        const who = personPart.tags.map((t) => t.name).filter((n, i, a) => a.indexOf(n) === i).join('、')
        showMemToast(`👤 记下了：${who}`)
      }
    }
    const { clean, saves } = extractMemoryTags(personPart.clean)
    if (!saves.length) return clean
    const existing = useMemoryStore.getState().memories
    let saved = 0
    let last = ''
    for (const said of saves) {
      // 0.8.6：「今天早上/昨晚」按现在换成绝对日期再存；发生时间 = 现在。
      const content = tlAbsolutizeRelative(said, Date.now())
      if (existing.some((m) => m.content.trim() === content || m.content.trim() === said)) continue
      addMemory({
        title: [...content].slice(0, 16).join(''),
        content,
        kind: 'long',
        source: 'auto',
        happenedAt: new Date().toISOString(),
        ...(sourceId ? { sourceMessageIds: [sourceId] } : {}),
      })
      saved += 1
      last = content
    }
    if (saved) {
      const brief = [...last].length > 18 ? `${[...last].slice(0, 18).join('')}…` : last
      showMemToast(saved > 1 ? `🧠 记住了（${saved}条）` : `🧠 记住了：${brief}`)
    }
    return clean
  }
  // ---- 他自己点歌 ----
  const songPickState = useMusicStore((s) => s.pickState)
  const musicTracks = useMusicStore((s) => s.tracks)
  const songPickedRef = useRef(new Set<string>()) // 每条消息最多自动切一次
  const songFileRef = useRef<HTMLInputElement>(null)
  const songImportForRef = useRef<{ msgId: string; title: string } | null>(null)
  /** 回复收尾时调用（只对刚生成完的这条，渲染历史不会走到这里）：对上歌单就切过去放 */
  function autoPlaySongPick(msgId: string, title: string) {
    if (!useChatPrefsStore.getState().songPick) return
    if (songPickedRef.current.has(msgId)) return
    songPickedRef.current.add(msgId)
    const mu = useMusicStore.getState()
    if (!mu.enabled) return
    const t = findTrackByTitle(mu.tracks, title)
    if (!t) return
    if (mu.activeId === t.id && mu.now?.playing) {
      mu.setPickState(msgId, 'playing') // 已经在放这首，不打断
      return
    }
    mu.requestPlay(t.id, msgId, true)
  }
  // ---- 他自己写的卡 ----
  /** 回复收尾时调用：开关开着就整栏替换（旧版进历史），消息下挂「✎ 他改了自己的「X」」，再飘个小提示 */
  function applySelfCardEdit(msgId: string, edit: SelfCardEdit | null) {
    if (!edit || !useChatPrefsStore.getState().selfCardEdit) return
    const changed = useSelfCardStore.getState().setSection(edit.key, edit.content, 'him')
    if (!changed) return
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, selfCardEdit: edit.key } : m)))
    showMemToast(`✎ 他改了自己的「${selfCardLabel(edit.key)}」`)
  }
  /** 点「🎵 他点了《X》」：歌单里有就放，没有就打开导入 */
  function tapSongPick(msgId: string, title: string) {
    const mu = useMusicStore.getState()
    const t = findTrackByTitle(mu.tracks, title)
    if (t) {
      if (mu.activeId === t.id && mu.now?.playing) return
      mu.requestPlay(t.id, msgId, false)
      return
    }
    songImportForRef.current = { msgId, title }
    songFileRef.current?.click()
  }
  async function onSongImport(files: File[]) {
    const want = songImportForRef.current
    songImportForRef.current = null
    if (!files?.length) return
    try {
      const { tracks: added } = await importMusicFiles(files)
      if (!want || !added.length) {
        if (added.length) showMemToast(`🎵 导入了 ${added.length} 首`)
        return
      }
      const t = findTrackByTitle(added, want.title) ?? findTrackByTitle(useMusicStore.getState().tracks, want.title)
      if (t) useMusicStore.getState().requestPlay(t.id, want.msgId, true)
      else showMemToast(`🎵 导入了 ${added.length} 首，但没对上《${want.title}》`)
    } catch (e) {
      showMemToast(`导入失败：${(e as Error).message}`)
    }
  }
  const memoryModelCfg = useMemoryModelStore((s) => s.config)
  const sttCfg = useSttStore((s) => s.config)
  // 自动记忆降频计数：每隔几轮才跑一次记忆维护（force 时立即跑），省 token
  const memTurnRef = useRef(0)
  const MEM_EVERY = 10
  // 语音输入（录音 → 转文字）
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const mediaRecRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  // 实时语音通话（像打电话）：录音→转文字→自动发→回复自动念
  const [callMode, setCallMode] = useState(false)
  const callModeRef = useRef(false)
  useEffect(() => {
    callModeRef.current = callMode
  }, [callMode])
  // 免手模式：念完自动接着听（VAD 自动判停），全程不用点
  const [handsFree, setHandsFree] = useState(true)
  const handsFreeRef = useRef(true)
  useEffect(() => {
    handsFreeRef.current = handsFree
  }, [handsFree])
  const startingRef = useRef(false)
  // 通话里：AI 新回复出现且生成完，就自动朗读（记下已念过的，避免重复）
  const spokenRef = useRef('')
  const { chatBg: chatBgRef, chatBgDim, chatBgOpacity, chatBgBlur, chatBgFit } = useAppearanceStore(
    (s) => s.appearance,
  )
  const chatBg = useImgSrc(chatBgRef)
  const { play, stop: stopTts, playingId, loadingId, error: ttsError } = useTtsPlayback()
  const workerUrl = config.workerUrl?.trim()

  const name = persona.name || profile.nameB || 'TA'

  const sessions = useChatStore((s) => s.sessions)
  const activeId = useChatStore((s) => s.activeId)
  const setMessages = useChatStore((s) => s.setMessages)
  const setContextSummary = useChatStore((s) => s.setContextSummary)
  const setSessionContextSummary = useChatStore((s) => s.setSessionContextSummary)
  const createSession = useChatStore((s) => s.createSession)
  const switchSession = useChatStore((s) => s.switchSession)
  const removeSession = useChatStore((s) => s.removeSession)
  const renameSession = useChatStore((s) => s.renameSession)
  const autoTitle = useChatStore((s) => s.autoTitle)
  const active = sessions.find((s) => s.id === activeId)
  const messages = active?.messages ?? []
  /** 本窗口实际用的渠道/模型：会话有选就用它的，没选（老对话）就跟随全局激活渠道 */
  const sessionChannel = resolveSessionChannel(active, apiChannels, activeChannel)
  const sessionModel = resolveSessionModel(active, sessionChannel)
  /** 发请求真正用的渠道：把窗口选的模型套在渠道上；没配渠道时是 undefined（走 Worker 中继兜底） */
  const effectiveChannel: ApiChannel | undefined = sessionChannel
    ? { ...sessionChannel, model: sessionModel }
    : undefined
  const connected = Boolean(effectiveChannel || workerUrl)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [modelOpen, setModelOpen] = useState(false)
  /** 0.8.9：右上角 ⋯ 菜单（模型从输入框挪到这里） */
  const [topMenuOpen, setTopMenuOpen] = useState(false)
  const unreadLetters = useUnreadLetters()
  const unreadWishes = useUnreadWishCount()
  const unreadYearCard = useUnreadYearCardCount()
  const unseenCodeDesk = useCodeDeskBadgeCount()
  const unreadMore = unreadLetters + unreadWishes + unreadYearCard + unseenCodeDesk
  const deskProjects = useCodeDeskStore((s) => s.projects)
  const deskEventVersion = useDeskEventVersion()
  const navigate = useNavigate()
  const chatLocation = useLocation()
  const backToChat = { from: chatLocation.pathname + chatLocation.search }
  /** ⋯ 菜单「一起听歌」：开了音乐且有歌就直接放（出小浮窗），否则去外观里打开音乐 */
  const listenTogether = () => {
    setTopMenuOpen(false)
    const mu = useMusicStore.getState()
    const id = mu.activeId || mu.tracks[0]?.id
    if (mu.enabled && id) mu.requestPlay(id, '')
    else navigate('/settings/appearance', { state: backToChat })
  }
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const senseReactionRef = useRef({ lastReactionAt: 0, replyBusy: false })
  const [plusOpen, setPlusOpen] = useState(false)
  const [pendingImages, setPendingImages] = useState<string[]>([])
  const [pendingFile, setPendingFile] = useState<PendingFile | null>(null)
  // 大图查看：一组图可左右滑动（单张时就是一张）
  const [gallery, setGallery] = useState<{ urls: string[]; index: number } | null>(null)
  const [galleryAt, setGalleryAt] = useState(0)
  const galleryRef = useRef<HTMLDivElement>(null)
  const setLightbox = (url: string) => {
    if (!url) {
      setGallery(null)
      return
    }
    setGalleryAt(0)
    setGallery({ urls: [url], index: 0 })
  }
  async function openGallery(refs: string[], index: number) {
    const urls = await Promise.all(refs.map((ref) => resolveImgRef(ref).catch(() => '')))
    const ok = urls.map((u, i) => ({ u, i })).filter((x) => !!x.u)
    if (!ok.length) return
    const at = Math.max(0, ok.findIndex((x) => x.i === index))
    setGalleryAt(at)
    setGallery({ urls: ok.map((x) => x.u), index: at })
  }
  useEffect(() => {
    if (!gallery) return
    const el = galleryRef.current
    if (el) el.scrollLeft = gallery.index * el.clientWidth
  }, [gallery])
  const [imgErr, setImgErr] = useState('')
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [exporting, setExporting] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [editDraft, setEditDraft] = useState('')
  // 消息操作：平时只露 •••，点开才出文字按钮（照顾祁砚 v385）
  const [openPillId, setOpenPillId] = useState('')
  // 「更多」浮层：{ id, x, y }，x/y 是 ••• 按钮在视口里的位置
  const [moreMenu, setMoreMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  // 点 ••• 以外的地方，收起打开的操作 pill 和「更多」浮层
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('.bw-message-actions, .bw-msg-more-menu')) return
      setOpenPillId('')
      setMoreMenu(null)
    }
    document.addEventListener('click', onDocClick)
    return () => document.removeEventListener('click', onDocClick)
  }, [])
  const [openReasoning, setOpenReasoning] = useState<Set<string>>(new Set())
  // 正在流式输出（思考/正文边收边显示）的消息 id
  const [streamingIds, setStreamingIds] = useState<Set<string>>(new Set())
  // 用户点「停止」：中断当前这次回复请求
  const abortRef = useRef<AbortController | null>(null)
  function stopReply() {
    abortRef.current?.abort()
  }
  // 各流式消息的思考起始时间戳（用于「深度思考 (x.xs)」实时计时）
  const thinkStartRef = useRef<Record<string, number>>({})
  // 记忆提示（飘一下就消失，不进对话正文）
  const [memToast, setMemToast] = useState('')
  const memToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  function showMemToast(msg: string) {
    setMemToast(msg)
    if (memToastTimer.current) clearTimeout(memToastTimer.current)
    memToastTimer.current = setTimeout(() => setMemToast(''), 2600)
  }
  // 右下角 ↑/↓ 悬浮键：平时隐藏，滚动时淡入，停 1.2s 后淡出
  const [showScrollBtns, setShowScrollBtns] = useState(false)
  // 触屏设备（手机）：回车键=换行，靠发送按钮发送；桌面：回车发送、Shift+回车换行
  const isTouch =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches

  function toggleReasoning(id: string) {
    setOpenReasoning((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const fileRef = useRef<HTMLInputElement>(null)
  const docRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const exportRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  // 输入栏悬浮在消息上面（半透明，消息从底下透出来）：量它的高度给消息列表留底，最后一条不被盖住
  const dockRef = useRef<HTMLDivElement>(null)
  const [dockH, setDockH] = useState(96)
  useEffect(() => {
    senseReactionRef.current.replyBusy = sending
  }, [sending])
  useEffect(() => {
    const onSense = (event: Event) => {
      const bundle = (event as CustomEvent<SensorEventBundle>).detail
      if (!acceptSensorBundle(bundle, senseReactionRef.current)) return
      const labels = bundle.events.map((item) => labelForEvent(item)).join('、')
      const prompt = sensorEventPrompt(bundle)
      const current = useChatStore.getState()
      const session = current.sessions.find((item) => item.id === current.activeId)
      const history = [...(session?.messages ?? []), {
        id: newId(),
        role: 'me' as const,
        text: labels,
        at: now(),
        sensorEvent: true,
        sensorPrompt: prompt,
      }]
      useChatStore.getState().setMessages(history)
      void respond(history)
    }
    window.addEventListener('bw:sense-bundle', onSense)
    return () => window.removeEventListener('bw:sense-bundle', onSense)
    // respond is a stable function declaration; this listener intentionally follows the current Chat mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // 0.8.22 代码台回传：运行结果排队等这个对话空下来，作为一行灰字 + 隐藏提示交回给他续答
  const respondRef = useRef(respond)
  respondRef.current = respond
  useEffect(() => {
    setDeskHerName(() => (profile.nameA && profile.nameA !== '我' ? profile.nameA : '惟惟'))
  }, [profile.nameA])
  useEffect(() => {
    if (sending || !activeId || !connected) return
    const ev = takeDeskEvent(activeId)
    if (!ev) return
    const current = useChatStore.getState()
    const session = current.sessions.find((item) => item.id === ev.sessionId)
    if (!session) return
    const history: Msg[] = [...session.messages, {
      id: newId(),
      role: 'me',
      text: ev.label,
      at: now(),
      ts: Date.now(),
      sensorEvent: true,
      sensorPrompt: ev.prompt,
      codeDeskEvent: true,
    }]
    useChatStore.getState().setMessages(history)
    void respondRef.current(history)
  }, [sending, activeId, connected, deskEventVersion])
  /** 消息上的 </>：把代码块送进代码台（她送的，算她新建），然后打开 */
  function sendCodeToDesk(m: Msg) {
    const files = extractCodeFiles(m.text)
    if (!files.length) return
    const st = useCodeDeskStore.getState()
    const title = (files.find((f) => /\.html?$/i.test(f.path))?.content.match(/<title[^>]*>([^<]{1,40})<\/title>/i)?.[1] || '').trim()
    let name = title || '聊天里的代码'
    for (let i = 2; st.projects.some((p) => p.name.toLowerCase() === name.toLowerCase()); i++) name = `${title || '聊天里的代码'} ${i}`
    const r = st.createProject(name, files, Date.now(), 'import')
    if (r.project) navigate(`/codedesk/${r.project.id}`, { state: backToChat })
    else showMemToast(r.reason === 'full' ? '代码台满了，先删掉几个旧项目' : '没送进去')
  }
  useEffect(() => {
    const el = dockRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      const h = Math.round(el.getBoundingClientRect().height)
      setDockH((old) => {
        if (h === old) return old
        // 原本贴底的话，输入栏变高后继续贴底
        const box = scrollRef.current
        if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 40) {
          requestAnimationFrame(() => {
            box.scrollTop = box.scrollHeight
          })
        }
        return h
      })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [selectMode])
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const scrollHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  /** 输入框随内容自动增高（1~约 4 行），发送后会回到一行 */
  function autoGrow() {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }
  useEffect(() => {
    autoGrow()
  }, [draft])

  // 滚动时显示右下角 ↑/↓ 悬浮键，停下 1.2s 后淡出
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      setShowScrollBtns(true)
      if (scrollHideTimer.current) clearTimeout(scrollHideTimer.current)
      scrollHideTimer.current = setTimeout(() => setShowScrollBtns(false), 1200)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      if (scrollHideTimer.current) clearTimeout(scrollHideTimer.current)
    }
  }, [])

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function exitSelect() {
    setSelectMode(false)
    setSelected(new Set())
  }

  /** 把选中的消息渲染成一张长图，弹出预览（iOS 长按可存相册） */
  async function exportSelected() {
    if (!selected.size || exporting) return
    setExporting(true)
    setImgErr('')
    try {
      const { default: html2canvas } = await import('html2canvas')
      const node = exportRef.current
      if (!node) throw new Error('导出容器不存在')
      const bg =
        getComputedStyle(document.documentElement).getPropertyValue('--bg-to').trim() || '#ffffff'
      const canvas = await html2canvas(node, { backgroundColor: bg, scale: 2, useCORS: true })
      setLightbox(canvas.toDataURL('image/png'))
      exitSelect()
    } catch (e) {
      setImgErr(`生成图片失败：${(e as Error).message}`)
    } finally {
      setExporting(false)
    }
  }

  // 选中的消息（保持时间顺序）
  const selectedMsgs = messages.filter((m) => selected.has(m.id))

  // 贴底跟随：她停在底部时，内容变高（流式出字、思考框展开、任务卡落下）就继续贴底，不让最后几行钻到输入栏下面
  const listRef = useRef<HTMLDivElement>(null)
  // 0.8.5 磨砂信笺：预糊壁纸兜底（iPhone 主屏 PWA 上 backdrop-filter 不出效果），见 src/lib/frostFallback.ts
  const shellRef = useRef<HTMLDivElement>(null)
  const wallRef = useRef<HTMLDivElement>(null)
  useFrostFallback({
    enabled: theme === 'frostnote' && !!chatBg,
    src: chatBg,
    fit: chatBgFit === 'contain' ? 'contain' : 'cover',
    opacity: chatBgOpacity,
    dim: chatBgDim,
    rootRef: shellRef,
    wallpaperRef: wallRef,
    scrollRef,
    selector: FROST_CARD_SELECTOR,
    alwaysSelector: '.bw-chat-composer',
  })
  const pinnedRef = useRef(true)
  useEffect(() => {
    const box = scrollRef.current
    const list = listRef.current
    if (!box || !list) return
    const onScroll = () => {
      pinnedRef.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80
    }
    box.addEventListener('scroll', onScroll, { passive: true })
    let raf = 0
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (!pinnedRef.current) return
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        box.scrollTop = box.scrollHeight
      })
    })
    ro?.observe(list)
    return () => {
      box.removeEventListener('scroll', onScroll)
      ro?.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [selectMode, activeId])

  // 进入/切换会话时直接落在最新一条（不平滑，避免先看到顶部空白再滑下去）
  const jumpedForRef = useRef('')
  useEffect(() => {
    // 只滚消息列表本身；scrollIntoView 会连 App 外壳等 overflow:hidden 容器一起滚，顶栏被推走。
    const box = scrollRef.current
    if (box && jumpedForRef.current !== activeId) {
      jumpedForRef.current = activeId
      box.scrollTop = box.scrollHeight
      requestAnimationFrame(() => {
        box.scrollTop = box.scrollHeight
      })
      setTimeout(() => {
        box.scrollTop = box.scrollHeight
      }, 300)
      return
    }
    if (box) {
      if (pinnedRef.current) box.scrollTop = box.scrollHeight
      else box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' })
    }
    else endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages, sending, activeId])

  // 有进行中的任务时每秒刷新倒计时；切回前台立刻按本地真实时间同步
  const hasActiveTask = messages.some((m) => m.task?.status === 'active')
  useEffect(() => {
    if (!hasActiveTask) return
    const sync = () => setNowTs(Date.now())
    sync()
    const id = setInterval(sync, 1000)
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('focus', sync)
    }
  }, [hasActiveTask])

  // 流式思考期间每 100ms 刷新一次，让「深度思考 (x.xs)」计时跑起来
  useEffect(() => {
    if (streamingIds.size === 0) return
    const id = setInterval(() => setNowTs(Date.now()), 100)
    return () => clearInterval(id)
  }, [streamingIds])

  // 通话模式：AI 回复生成完后自动朗读最新一条（每条只念一次）
  useEffect(() => {
    if (!callMode || !ttsEnabled) return
    if (sending || streamingIds.size > 0) return
    const last = messages[messages.length - 1]
    if (last && last.role === 'companion' && last.text.trim() && last.id !== spokenRef.current) {
      spokenRef.current = last.id
      play(last.id, last.text)
    }
  }, [callMode, ttsEnabled, sending, streamingIds, messages, play])

  // 免手通话：空闲且轮到我说时，自动开始听（进通话首轮、或 AI 念完之后）
  useEffect(() => {
    if (!callMode || !handsFree) return
    if (
      recording ||
      transcribing ||
      sending ||
      streamingIds.size > 0 ||
      playingId ||
      loadingId ||
      startingRef.current
    )
      return
    const last = messages[messages.length - 1]
    // 没消息（刚进通话）或最后一条是 AI（它说完了）→ 该听我说了
    if (messages.length === 0 || (last && last.role === 'companion')) {
      const t = setTimeout(() => startRec(), 500)
      return () => clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callMode, handsFree, recording, transcribing, sending, streamingIds, playingId, loadingId, messages])

  const mmss = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  // 他正在回话时点了完成/取消：先记下，等这条说完再把任务结果告诉他（以前直接丢掉，回报就没了）
  const taskReportPendingRef = useRef(false)
  function reportTask(updated: Msg[]) {
    if (!connected) return
    if (sending) {
      taskReportPendingRef.current = true
      showMemToast('收到，等他说完这句就告诉他')
      return
    }
    void respond(updated)
  }
  useEffect(() => {
    if (sending || !taskReportPendingRef.current) return
    taskReportPendingRef.current = false
    const st = useChatStore.getState()
    const latest = st.sessions.find((x) => x.id === st.activeId)?.messages
    if (latest?.length && connected) void respond(latest)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sending])

  // iPhone 回到前台后，把锁屏期间由中继完成的主聊天回复接回本地。
  useEffect(() => {
    let busy = false
    const recover = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const items = await recoverPendingRelay()
        for (const item of items) {
          if (item.sessionId !== activeId || item.result.status !== 'done' || !item.result.text?.trim()) continue
          const song = takeReplyTags(item.result.text)
          let reply = saveMemoryTags(song.clean)
          const taskMsgs: Msg[] = []
          if (allowTasks && reply) {
            const parsed = parseTasks(reply)
            reply = parsed.clean
            for (const t of parsed.tasks) {
              const mins = Math.max(1, Math.min(180, Math.round(t.minutes) || 5))
              const startedAt = Date.now()
              taskMsgs.push({ id: newId(), role: 'companion', text: '', at: now(), task: { text: t.text, minutes: mins, startedAt, deadline: startedAt + mins * 60000, status: 'active' } })
            }
          }
          const replyId = newId()
          setMessages((prev) => [...prev, ...(reply ? [{ id: replyId, role: 'companion' as const, text: reply, at: now(), ...(song.title ? { songPick: song.title } : {}), ...(song.codeDesk ? { codeDesk: song.codeDesk } : {}) }] : []), ...taskMsgs])
          if (reply && song.title) autoPlaySongPick(replyId, song.title)
          if (reply) applySelfCardEdit(replyId, song.selfEdit)
          if (reply && song.body) applyBodyTag(song.body)
          else if (reply) afterBodyReply()
          if (reply && song.pauseMinutes) pauseFor(song.pauseMinutes)
          if (reply && song.privateEntry) addPrivateEntry(song.privateEntry)
          if (reply && song.privacyDecision) decidePrivacy(song.privacyDecision)
          const lastUser = [...messages].reverse().find((m) => m.role === 'me')
          const force = !!lastUser && /记住|记一下|记下来|记下|记录|存一下|帮我记|记到/.test(lastUser.text)
          if (reply && (autoMemory || force)) {
            void extractMemories([...messages, { id: 'relay-recovered', role: 'companion', text: reply, at: '' }], force)
          }
          showMemToast('🌙 锁屏期间的回复已经接着写完了')
        }
      } finally { busy = false }
    }
    void recover()
    const onActive = () => { if (!document.hidden) void recover() }
    document.addEventListener('visibilitychange', onActive)
    window.addEventListener('focus', onActive)
    return () => { document.removeEventListener('visibilitychange', onActive); window.removeEventListener('focus', onActive) }
  }, [activeId, allowTasks, setMessages])
  function completeTask(id: string) {
    const updated = messages.map((m) =>
      m.id === id && m.task
        ? { ...m, task: { ...m.task, status: 'done' as const, doneAt: Date.now() } }
        : m,
    )
    setMessages(updated)
    reportTask(updated)
  }
  function cancelTask(id: string) {
    const updated = messages.map((m) =>
      m.id === id && m.task ? { ...m, task: { ...m.task, status: 'cancelled' as const, cancelledAt: Date.now() } } : m,
    )
    setMessages(updated)
    reportTask(updated)
  }

  function copyText(text: string) {
    navigator.clipboard?.writeText(text).then(
      () => {},
      () => setImgErr('复制失败')
    )
  }

  /** 点 •••：开关自己的操作 pill，同时收起别的 pill 和「更多」浮层 */
  function togglePill(id: string) {
    setMoreMenu(null)
    setOpenPillId((prev) => (prev === id ? '' : id))
  }

  /** 收起打开的操作 pill 和「更多」浮层 */
  function closePill() {
    setOpenPillId('')
    setMoreMenu(null)
  }

  /** 「更多」浮层：默认贴在按钮下方；下面放不下（以底部输入栏上沿为准，不是视口底边）就翻到上方 */
  function openMoreMenu(id: string, e: { currentTarget: HTMLButtonElement }) {
    const rect = e.currentTarget.getBoundingClientRect()
    const composerTop = document.querySelector('.bw-chat-composer')?.getBoundingClientRect().top
    const vv = window.visualViewport
    const { x, y } = placeMoreMenu(
      rect,
      { width: window.innerWidth, height: vv ? vv.offsetTop + vv.height : window.innerHeight, floorY: composerTop },
      { width: 150, height: 52 },
    )
    setMoreMenu({ id, x, y })
  }

  /** 引用：把这条消息以 > 引用行放进输入框（照顾祁砚 quoteMessage） */
  function quoteMessage(m: Msg) {
    const q = m.text.split('\n').map((l) => `> ${l}`).join('\n')
    setDraft((d) => (d ? `${q}\n\n${d}` : q))
    inputRef.current?.focus()
  }

  /** 撤回（顾祁砚式）：从这条起连同后面全部删掉并同步保存（localStorage 经 setMessages 落库） */
  function withdrawMessage(id: string) {
    if (sending || generating) { showMemToast('正在回复，等这条写完再撤回'); return }
    if (!window.confirm('撤回这条及之后的消息？')) return
    const idx = messages.findIndex((m) => m.id === id)
    if (idx < 0) return
    const st = useChatStore.getState()
    const session = st.sessions.find((s) => s.id === st.activeId)
    const removed = messages.slice(idx)
    if (session?.contextSummary && removed.some((m) => m.id === session.contextSummary!.coveredThroughId)) setContextSummary(undefined)
    setMessages(messages.slice(0, idx))
    showMemToast('已撤回')
  }

  /** 删除：只删这一条并同步保存 */
  function deleteMessage(id: string) {
    if (sending || generating) { showMemToast('正在回复，等这条写完再删'); return }
    if (!window.confirm('删除这条消息？')) return
    const st = useChatStore.getState()
    const session = st.sessions.find((s) => s.id === st.activeId)
    if (session?.contextSummary?.coveredThroughId === id) setContextSummary(undefined)
    setMessages(messages.filter((m) => m.id !== id))
    showMemToast('已删除')
  }

  /** 0.8.15：只撤回附件——文件从这条消息上拿掉，之后不再发给模型；消息只剩文件时整条删掉。 */
  function recallFile(id: string) {
    if (sending || generating) { showMemToast('正在回复，等这条写完再撤回'); return }
    const target = messages.find((m) => m.id === id)
    if (!target?.file) return
    if (!window.confirm(`撤回文件「${target.file.name}」？之后伯恩就看不到它了。`)) return
    const onlyFile = !target.text.trim() && !target.image && !(target.images?.length)
    if (onlyFile) {
      const st = useChatStore.getState()
      const session = st.sessions.find((s) => s.id === st.activeId)
      if (session?.contextSummary?.coveredThroughId === id) setContextSummary(undefined)
    }
    setMessages(onlyFile ? messages.filter((m) => m.id !== id) : messages.map((m) => (m.id === id ? { ...m, file: undefined } : m)))
    showMemToast('文件已撤回')
  }

  /** 重新生成某条 AI 回复：删掉它（及之后），用之前的历史重新请求；新回复落在原来的位置 */
  async function regenerate(id: string) {
    if (sending || generating) { showMemToast('正在回复，等这条写完再重新生成'); return }
    const idx = messages.findIndex((m) => m.id === id)
    if (idx < 0) return
    // 0.8.1：没连上就别先把这条删了（以前会删掉气泡却不发请求）
    if (!connected) { showMemToast('还没配好聊天渠道，去设置里接上再重新生成'); return }
    const after = messages.length - idx - 1
    if (after > 0 && !window.confirm(`重新生成会删掉这条之后的 ${after} 条消息，确定吗？`)) return
    // 失败占位本身被切掉；更早的失败占位由 respond 里的 isErrorPlaceholder 过滤，不会当历史发给模型
    const history = messages.slice(0, idx)
    setMessages(history)
    // The edited/regenerated branch may invalidate the covered-through marker.
    // Rebuild continuity from the surviving raw transcript when it is needed.
    setContextSummary(undefined)
    if (connected) await respond(history)
  }

  function startEdit(m: Msg) {
    setEditingId(m.id)
    setEditDraft(m.text)
  }

  /** 保存编辑后的用户消息并重发（删除其后的所有消息，重新请求）；他的话只原地改字，不重发、不动后面的 */
  async function saveEdit(id: string) {
    const text = editDraft.trim()
    setEditingId('')
    if (!text) return
    const idx = messages.findIndex((m) => m.id === id)
    if (idx < 0) return
    if (messages[idx].role === 'companion') {
      setMessages(messages.map((m) => (m.id === id ? { ...m, text, failed: undefined, errorRaw: undefined } : m)))
      return
    }
    const edited: Msg = { ...messages[idx], text }
    const history = [...messages.slice(0, idx), edited]
    setMessages(history)
    setContextSummary(undefined)
    if (connected) await respond(history)
  }

  const SUMMARY_SYSTEM =
    '你是长期对话的连续性档案助手，只输出摘要正文，不要寒暄或解释。' +
    '请按以下五节组织：人物与关系；长期重要线索；已发生的关键事件；当前情境；待解决的悬念/下一步。' +
    '只保留原文有证据的事实，不要编造；保留关系、称呼、边界、约定和未完成事项。' +
    '如果新内容修正旧内容，以新内容为准。摘要要让角色能自然接上对话，控制在 900～1600 字。' +
    ABSOLUTE_DATE_INSTRUCTION

  /**
   * Create/update a rolling summary without deleting any visible raw messages.
   * The summary is deliberately stored on the session rather than as a fake
   * chat bubble, so exports and local history remain faithful to the transcript.
   */
  async function compactContext(history: Msg[], force = false): Promise<ChatContextSummary | undefined> {
    if (!effectiveChannel && !workerUrl) return undefined
    const store = useChatStore.getState()
    const session = store.sessions.find((s) => s.id === store.activeId)
    const sessionId = session?.id
    if (!sessionId) return undefined
    const previous = session?.contextSummary
    if (!force && !shouldAutoCompact(history, previous)) return previous

    const batch = selectCompactionBatch(history, previous, AUTO_COMPACT_KEEP)
    // Automatic summaries are batched too: once the first summary exists, do
    // not spend a model call on every single new turn.
    if (batch.length < (force ? 3 : 8)) return previous
    showMemToast('🧭 已累积到 240 条，正在整理连续性档案…')
    const transcript = buildCompactionTranscript(batch, previous)
    const maxTokens = Math.min(Math.max(persona.maxTokens || 0, 1200), 1800)
    setImgErr('')
    try {
      let summary = ''
      if (effectiveChannel) {
        const result = await chatComplete(
          effectiveChannel,
          [{ role: 'user', content: transcript }],
          SUMMARY_SYSTEM,
          { workerUrl, syncKey: config.syncKey, maxTokens },
        )
        summary = result.text.trim()
      } else {
        summary = (
          await sendChat({
            workerUrl: workerUrl!,
            syncKey: config.syncKey,
            messages: [{ role: 'user', content: transcript }],
            system: SUMMARY_SYSTEM,
            maxTokens,
          })
        ).trim()
      }
      if (!summary) throw new Error('摘要为空')
      const next: ChatContextSummary = {
        text: clipSummary(summary),
        coveredThroughId: batch[batch.length - 1].id,
        updatedAt: new Date().toISOString(),
        version: SUMMARY_VERSION,
      }
      // Target the original session: the user may have switched rooms while
      // the summary request was in flight.
      setSessionContextSummary(sessionId, next)
      showMemToast(`✅ 已整理连续性档案：旧原文仍在本地，最近 ${AUTO_COMPACT_KEEP} 条保持原样`)
      return next
    } catch (e) {
      console.warn('[context] rolling summary failed', e)
      showMemToast(`连续性档案稍后重试：${(e as Error).message}`)
      return previous
    }
  }

  /** AI 生成图片：输入描述 → 调文生图渠道 → 作为一条消息插入 */
  async function genImage() {
    setPlusOpen(false)
    if (generating || sending) return
    const prompt = window.prompt('描述你想生成的图片，例如：粉色夕阳下的海边小屋')
    if (!prompt || !prompt.trim()) return
    const imgResolved = imageGenCfg
      ? resolveImageGenConfig(imageGenCfg, useApiStore.getState().channels)
      : undefined
    const imgBlocker = imgResolved ? imageGenBlocker(imgResolved) : '请先在「设置 → 生成图片」配置文生图渠道'
    if (!imgResolved || imgBlocker) {
      setImgErr(imgBlocker)
      return
    }
    const p = prompt.trim()
    setImgErr('')
    setMessages((prev) => [...prev, { id: newId(), role: 'me', text: `🎨 ${p}`, at: now() }])
    autoTitle(p)
    setGenerating(true)
    try {
      const cfg = {
        ...imgResolved.config,
        workerUrl: imgResolved.config.workerUrl.trim() || (config.workerUrl || '').trim(),
      }
      const img = await generateImage(cfg, p, { syncKey: config.syncKey })
      setMessages((prev) => [
        ...prev,
        { id: newId(), role: 'companion', text: '', at: now(), image: img },
      ])
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        { id: newId(), role: 'companion', text: `（画不出来：${(e as Error).message}）`, at: now() },
      ])
    } finally {
      setGenerating(false)
    }
  }

  /** 选图：不立即发送，挂到输入框上方作待发预览 */
  async function pickImages(files: File[]) {
    setPlusOpen(false)
    setImgErr('')
    if (!files.length) return
    setPendingFile(null)
    const room = Math.max(0, MAX_IMAGES - pendingImages.length)
    if (files.length > room) setImgErr(`一次最多 ${MAX_IMAGES} 张，多出的没加上`)
    for (const file of files.slice(0, room)) {
      try {
        const url = await fileToDataUrl(file, 1280, 0.8)
        setPendingImages((prev) => (prev.length >= MAX_IMAGES ? prev : [...prev, url]))
      } catch (e) {
        setImgErr((e as Error).message)
      }
    }
  }

  /** 选文件：文本类读出内容（一起给模型），其余只存可下载；挂作待发预览 */
  async function pickFile(file: File) {
    setPlusOpen(false)
    setImgErr('')
    if (file.size > MAX_FILE) {
      setImgErr(`文件太大（${humanSize(file.size)}），上限 1.5MB`)
      return
    }
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
    let url: string
    try {
      url = await readAsDataUrl(file)
    } catch {
      setImgErr('读不到这个文件（若来自 iCloud，请先在「文件」App 里下载到本机再选）')
      return
    }
    // 先挂上，确保随时能发送
    setPendingImages([])
    setPendingFile({ name: file.name, size: file.size, url })

    // 后台读取内容（文本/PDF），成功则补上 text；失败/超时不影响发送
    try {
      let text: string | undefined
      if (isTextFile(file)) {
        text = await readAsText(file)
      } else if (isPdf) {
        ensureWithResolvers() // 老 Safari 兼容（pdfjs 6 需要 Promise.withResolvers）
        const { extractPdfText } = await import('@/lib/pdf')
        text = (await withTimeout(extractPdfText(file), 15000)) || undefined
        if (!text) setImgErr('这个 PDF 没提取到文字（可能是扫描件/图片型），仍可作为附件发送')
      }
      if (text) {
        setPendingFile((prev) => (prev && prev.name === file.name ? { ...prev, text } : prev))
      }
    } catch (e) {
      setImgErr(
        isPdf
          ? 'PDF 已作为附件发送（这台设备无法在浏览器里解析 PDF 正文，AI 读不到内容）'
          : `文件内容解析失败：${(e as Error).message}；仍可作为附件发送`
      )
    }
  }

  async function send(textOverride?: string) {
    const text = (textOverride ?? draft).trim()
    if ((!text && !pendingImages.length && !pendingFile) || sending) return
    const mid = newId()
    const imageRefs: string[] = []
    try {
      for (let i = 0; i < pendingImages.length; i += 1) {
        imageRefs.push(await saveImgRef('cimg', i === 0 ? mid : `${mid}-${i}`, pendingImages[i]))
      }
    } catch (e) {
      setImgErr(`图片保存失败：${(e as Error).message}`)
      return
    }
    const imageRef = imageRefs[0]
    const mine: Msg = {
      id: mid,
      role: 'me',
      text,
      at: now(),
      // 图片本体进 IndexedDB，消息里只存引用（别撑爆 localStorage）
      ...(imageRef ? { image: imageRef } : {}),
      ...(imageRefs.length > 1 ? { images: imageRefs.slice(1) } : {}),
      ...(pendingFile ? { file: pendingFile } : {}),
    }
    const history = [...messages, mine]
    setMessages(history)
    if (text) autoTitle(text)
    setDraft('')
    setPendingImages([])
    setPendingFile(null)

    if (!connected) {
      setMessages((prev) => [
        ...prev,
        {
          id: newId(),
          role: 'companion',
          text: '（还没配 API 哦～去「设置 → API / 模型」加一条渠道，我就能真的回你啦 ♡）',
          at: now(),
        },
      ])
      return
    }
    await respond(history)
  }

  /** 静音检测：说话后停顿 ~1.2s 自动结束；没说话 8s/总时长 25s 兜底（通话免手用） */
  function startVad(stream: MediaStream, mr: MediaRecorder) {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ac = new AC()
      ac.resume?.()
      const src = ac.createMediaStreamSource(stream)
      const analyser = ac.createAnalyser()
      analyser.fftSize = 512
      src.connect(analyser)
      const data = new Uint8Array(analyser.fftSize)
      let spoke = false
      let silence = 0
      const t0 = Date.now()
      const tick = () => {
        if (mr.state !== 'recording') {
          ac.close()
          return
        }
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (let i = 0; i < data.length; i++) {
          const d = data[i] - 128
          sum += d * d
        }
        const rms = Math.sqrt(sum / data.length)
        const now = Date.now()
        if (rms > 7) {
          spoke = true
          silence = 0
        } else if (spoke) {
          if (!silence) silence = now
          else if (now - silence > 1200) {
            ac.close()
            mr.stop()
            return
          }
        }
        if ((!spoke && now - t0 > 8000) || now - t0 > 25000) {
          ac.close()
          mr.stop()
          return
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    } catch {
      // VAD 起不来就退回手动点停
    }
  }

  /** 语音输入：开始录音 */
  async function startRec() {
    if (recording || transcribing || startingRef.current) return
    startingRef.current = true
    setImgErr('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      chunksRef.current = []
      mr.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data)
      }
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        startingRef.current = false
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' })
        if (!blob.size) return
        setTranscribing(true)
        try {
          const cfg = {
            ...sttCfg,
            workerUrl: sttCfg.workerUrl.trim() || (config.workerUrl || '').trim(),
          }
          const text = await transcribe(cfg, blob, { syncKey: config.syncKey })
          if (!text) {
            setImgErr('没识别到内容，靠近麦克风再说一次试试')
          } else if (sttCfg.autoSend || callModeRef.current) {
            // 通话模式或开了自动发送：直接发出去
            await send(text)
          } else {
            setDraft((d) => (d ? `${d} ${text}` : text))
          }
        } catch (e) {
          setImgErr(`语音转文字失败：${(e as Error).message}`)
        } finally {
          setTranscribing(false)
        }
      }
      mediaRecRef.current = mr
      mr.start()
      setRecording(true)
      startingRef.current = false
      // 通话免手：自动判停
      if (callModeRef.current && handsFreeRef.current) startVad(stream, mr)
    } catch (e) {
      startingRef.current = false
      setImgErr(`打不开麦克风：${(e as Error).message}（需允许麦克风权限，且页面是 https）`)
    }
  }

  /** 语音输入：停止录音并转写 */
  function stopRec() {
    mediaRecRef.current?.stop()
  }

  /**
   * 自动记忆维护：让 AI 当「记忆管家」，一次返回 新增/删除/改长短期 三类操作。
   * 省 token：非 force 时每隔 MEM_EVERY 轮才真正跑一次；force（用户说「记一下」）立即跑。
   */
  async function extractMemories(history: Msg[], force: boolean) {
    // 降频：攒够 MEM_EVERY 轮才跑；force 时立即跑并清零
    if (!force) {
      memTurnRef.current += 1
      if (memTurnRef.current < MEM_EVERY) return
    }
    memTurnRef.current = 0

    // 开了「记忆模型」就用它单独提炼（不占主聊天模型）；否则回退主渠道 / Worker
    const memChannel: ApiChannel | undefined =
      memoryModelCfg.enabled && memoryModelCfg.apiKey.trim() && memoryModelCfg.model.trim()
        ? {
            id: 'memory',
            name: '记忆',
            provider: 'openai',
            baseUrl: memoryModelCfg.baseUrl,
            apiKey: memoryModelCfg.apiKey,
            model: memoryModelCfg.model,
          }
        : effectiveChannel
    if (!memChannel && !workerUrl) return
    const memName = profile.nameA || '她'
    const recent = history.filter((m) => !isErrorPlaceholder(m)).slice(-14)
    // 0.8.6：每句前标绝对日期时间，管家才能把「早上/昨晚」写成「12月6日早上」。
    const transcript = recent
      .map((m) => `${m.ts ? `[${tlAbsDate(m.ts, { time: true })}] ` : ''}${m.role === 'me' ? memName : name}：${stripReplyTags(m.text)}${m.image ? '［图片］' : ''}`)
      .join('\n')
    const recentTimes = recent.map((m) => m.ts || 0).filter((t) => t > 0)
    const firstTs = recentTimes.length ? Math.min(...recentTimes) : 0
    const lastTs = recentTimes.length ? Math.max(...recentTimes) : 0
    // 已有记忆：带一小段内容，管家才判断得出重复、过时和被纠正；仍截断省 token。
    const memList = memoriesRef.slice(0, 60)
    const memListText = memList.length
      ? memList
          .map((m) => {
            const brief = m.content.replace(/\s+/g, ' ').trim().slice(0, 120)
            return `[${m.id}]（${m.kind === 'long' ? '长' : '短'}${m.starred ? '★' : ''}）${m.title}｜${brief}`
          })
          .join('\n')
      : '（空）'

    const sys = '你是记忆管理助手，只输出 JSON，不要任何多余文字。'
    const ask =
      `你在维护${memName}的长期记忆库。看【已有记忆】和【最近对话】，判断要不要：新增、删除（重复/过时/已被取代的）、修订非标星旧记忆。\n` +
      `⚠️ 高门槛、宁缺毋滥：日常闲聊/寒暄/一时情绪/临时小事都【不要】记；带★标星的【绝不能删、不能改】。多数情况三个数组都空。\n` +
      `长期(long)=人设/重要事实/长期偏好/郑重承诺/重大事件；短期(short)=有时效的近期安排等。称呼她用「${memName}」。\n` +
      `对话每句前的 [日期 时间] 是那句话说出的时间：content 里一律写绝对日期（例：「12月6日早上闪到腰」），把「今天/昨天/今早/昨晚/刚才」按那天换算，不要照抄相对说法；add 里每条给 date（事情发生那天 YYYY-MM-DD，看不出就留空）。\n` +
      (force ? `${memName}已明确要求记住，请务必在 add 里提取其指向的内容。\n` : '') +
      `只输出 JSON：{"add":[{"title":"简短标题","content":"内容","kind":"long"|"short","date":"YYYY-MM-DD"}],"delete":["要删的记忆id"],"update":[{"id":"记忆id","title":"可选新标题","content":"可选修订内容","kind":"long"|"short"}]}\n\n` +
      `【已有记忆】\n${memListText}\n\n【最近对话】\n${transcript}`
    try {
      let text = ''
      if (memChannel) {
        text = (
          await chatComplete(memChannel, [{ role: 'user', content: ask }], sys, {
            workerUrl,
            syncKey: config.syncKey,
            maxTokens: 700,
          })
        ).text
      } else {
        text = await sendChat({
          workerUrl: workerUrl!,
          syncKey: config.syncKey,
          messages: [{ role: 'user', content: ask }],
          system: sys,
          maxTokens: 700,
        })
      }
      const match = text.match(/\{[\s\S]*\}/)
      if (!match) return
      const data = JSON.parse(match[0]) as {
        add?: { title?: string; content?: string; kind?: string; date?: string }[]
        items?: { title?: string; content?: string; kind?: string }[] // 兼容旧格式
        delete?: string[]
        update?: { id?: string; title?: string; content?: string; kind?: string }[]
      }
      const byId = new Map(memoriesRef.map((m) => [m.id, m]))
      let added = 0
      let removed = 0
      let changed = 0

      // 新增（去重）
      for (const it of (data.add || data.items || []) as { title?: string; content?: string; kind?: string; date?: string }[]) {
        const content = (it.content || '').trim()
        const title = (it.title || '').trim()
        if (!content) continue
        if (memoriesRef.some((m) => m.content.trim() === content || (title && m.title.trim() === title)))
          continue
        // 0.8.6：管家给的日期在这 14 句的日期范围内才用；没给就按创建时间（就是现在，和这几句同一时段）
        const given = tlParseExtractedDate(it.date)
        addMemory({
          title: title || content.slice(0, 16),
          content,
          kind: it.kind === 'short' ? 'short' : 'long',
          source: 'auto',
          ...(given && tlDateWithin(given, firstTs, lastTs) ? { happenedAt: new Date(given).toISOString() } : {}),
        })
        added++
      }
      // 删除（保护标星；id 必须真实存在）
      for (const id of data.delete || []) {
        const m = byId.get(id)
        if (m && !m.starred) {
          removeMemory(id)
          removed++
        }
      }
      // 修订旧记忆（标星是人工确认的核心记忆，自动管家不得改）
      for (const u of data.update || []) {
        const m = u.id ? byId.get(u.id) : undefined
        const kind = u.kind === 'long' || u.kind === 'short' ? u.kind : undefined
        if (m && !m.starred) {
          const title = (u.title || '').trim()
          const content = (u.content || '').trim()
          const patch: Partial<typeof m> = {
            ...(kind && kind !== m.kind ? { kind } : {}),
            ...(title && title !== m.title ? { title } : {}),
            ...(content && content !== m.content ? { content } : {}),
          }
          if (!Object.keys(patch).length) continue
          // 内容发生变化时保留旧条目的来源链，把新事实作为替代条目写入，
          // 召回器会自动跳过旧版本，避免两条互相冲突的记忆同时生效。
          if (content && content !== m.content) {
            const replacement = addMemory({
              title: title || m.title,
              content,
              kind: kind ?? m.kind,
              source: 'auto',
              starred: false,
              tags: m.tags,
              windowId: m.windowId,
              scope: m.scope,
              subject: m.subject,
              supersedesId: m.id,
            })
            updateMemory(m.id, { supersededById: replacement.id })
          } else {
            updateMemory(m.id, patch)
          }
          changed++
        }
      }

      const parts = []
      if (added) parts.push(`+${added}`)
      if (changed) parts.push(`改${changed}`)
      if (removed) parts.push(`删${removed}`)
      if (parts.length) showMemToast(`🧠 记忆已更新（${parts.join(' · ')}）`)
    } catch {
      // 静默失败，不打扰对话
    }
  }

  /**
   * Let the companion decide what older shared experience is worth looking up.
   * This is a small hidden planning call, preferably on the dedicated memory
   * model. It returns search phrases only—never generated "memories".
   */
  async function planArchiveQueries(
    history: Msg[],
    memoryContext: string,
    continuity = '',
  ): Promise<string[]> {
    if (!isArchiveRecallEnabled() || !shouldPlanArchive(history)) return []
    const plannerChannel: ApiChannel | undefined =
      memoryModelCfg.enabled && memoryModelCfg.apiKey.trim() && memoryModelCfg.model.trim()
        ? {
            id: 'memory-recall-planner',
            name: '记忆检索',
            provider: 'openai',
            baseUrl: memoryModelCfg.baseUrl,
            apiKey: memoryModelCfg.apiKey,
            model: memoryModelCfg.model,
          }
        : effectiveChannel
    if (!plannerChannel && !workerUrl) return []

    const ask = buildArchivePlannerPrompt({
      history,
      meName: profile.nameA || '惟惟',
      companionName: name,
      continuity,
      memoryContext,
    })
    const sys = '你是旧日原话检索规划器。只输出约定的 JSON，不回答用户，不编造回忆。'
    try {
      if (plannerChannel) {
        const result = await withTimeout(
          chatComplete(plannerChannel, [{ role: 'user', content: ask }], sys, {
            workerUrl,
            syncKey: config.syncKey,
            temperature: 0.15,
            maxTokens: 220,
          }),
          8000,
        )
        if (result.usage) {
          addUsage({
            at: new Date().toISOString(),
            provider: plannerChannel.provider,
            model: result.usage.model,
            promptTokens: result.usage.promptTokens,
            completionTokens: result.usage.completionTokens,
            totalTokens: result.usage.totalTokens,
            cost: result.usage.cost,
          })
        }
        return parseArchivePlan(result.text)
      }
      const text = await withTimeout(
        sendChat({
          workerUrl: workerUrl!,
          syncKey: config.syncKey,
          messages: [{ role: 'user', content: ask }],
          system: sys,
          maxTokens: 220,
        }),
        8000,
      )
      return parseArchivePlan(text)
    } catch {
      return []
    }
  }

  /** 用当前历史调用模型并把回复加入对话（图片按 vision 格式发送） */
  async function respond(rawHistory: Msg[]) {
    // 0.8.1：失败占位气泡（「这条没接上：…」）只给她看——请求、连续性档案、召回、记忆提取都看不到它
    const history = rawHistory.filter((m) => !isErrorPlaceholder(m))
    setSending(true)
    const abortCtl = new AbortController()
    abortRef.current = abortCtl
    const stopped = () => abortCtl.signal.aborted
    // 语义召回（开关关着时立刻得到 []、不发请求）：和下面的上下文压缩并行，最多等 4 秒
    const semanticPromise = semanticLookup(
      history.filter((m) => m.role === 'me').slice(-2).map((m) => m.text || ''),
    ).catch(() => [])
    // Before every request, try to roll older turns into a continuity file
    // once the local transcript becomes large. Even if this model call cannot
    // produce a summary, the bounded window below still protects the request.
    const rollingSummary = await compactContext(history)
    const historyWindow = buildApiHistoryWindow(history)
    const apiHistory = historyWindow.messages

    // idb: 图片引用先解析回 dataURL（喂 vision 用）
    const resolvedImgs = new Map<string, string>()
    await Promise.all(
      apiHistory
        .flatMap((m) => [m.image, ...(m.images ?? [])])
        .filter((ref): ref is string => !!ref && ref.startsWith('idb:'))
        .map(async (ref) => {
          try {
            resolvedImgs.set(ref, await resolveImgRef(ref))
          } catch {
            // A missing local image should degrade to the text/placeholder,
            // not strand the whole request before its error handler starts.
          }
        }),
    )
    // 最新一份文件第一次读给足篇幅，之后的轮次只带缩略，别把剧情上下文挤掉
    const latestFileMsgId = [...apiHistory].reverse().find((m) => m.file?.text)?.id
    const lateReportIds = lateTaskReports(apiHistory)
    const wireHistory = apiHistory.filter((m) => !isErrorPlaceholder(m) && (m.text.trim() || m.sensorPrompt || m.image || m.file || m.task))
    // 0.8.6：她每天的第一条消息开头加〔12月6日 周日 08:05〕（绝对时间，同一条每轮一样，不破坏缓存；只在请求里）
    const dayMarkers = tlHistoryDayMarkers(wireHistory.filter((m) => !m.task).map((m) => ({ m, role: m.role === 'me' ? 'user' : 'assistant', createdAt: m.ts })))
    const markerOf = new Map([...dayMarkers.entries()].map(([row, marker]) => [row.m.id, marker]))
    const apiMsgs: ChatApiMessage[] = wireHistory
      .map((m) => {
        const role = m.role === 'me' ? ('user' as const) : ('assistant' as const)
        // 任务消息 → 以「我向 TA 汇报」的用户口吻表达，让模型自然接话
        if (m.task) {
          // 中途聊过几句才点完成/取消的：原位只写「下了任务」，结果挪到末尾单独汇报
          const note = lateReportIds.includes(m.id) ? taskAssignedNote(m.task) : taskResultNote(m.task)
          return { role: 'user' as const, content: note }
        }
        // 文本（含文件信息：文本文件带内容，二进制只附说明）
        // 0.8.22 代码台回传只在它是最新一条时整段给他（源码最多 1 万字），之后的轮次换成一行概要，别每轮重复烧 token
        let textPart = (m.codeDeskEvent && m.id !== wireHistory[wireHistory.length - 1]?.id
          ? `〔代码台回传（之前的，详情已省略）〕${m.text}`
          : m.sensorPrompt || stripReplyTags(m.text)).trim()
        // 0.8.7：他主动发的（定时唤醒/推送）带〔日期·你主动发的〕，她回的时候他知道那句是几点自己发的
        const dayMarker = m.role === 'me' ? markerOf.get(m.id) : m.proactiveSource && m.ts ? tlProactiveMarker(m.ts) : undefined
        if (dayMarker) textPart = textPart ? `${dayMarker}\n${textPart}` : dayMarker
        if (m.file) {
          // 对齐顾祁砚：文件是只读参考资料，包起来放在前面，她的话放后面，防止伯恩把剧本/角色卡当成新人设
          textPart = m.file.text
            ? messageWithFile(
                textPart,
                filePromptText(
                  m.file.name,
                  humanSize(m.file.size),
                  m.file.text,
                  m.id === latestFileMsgId ? REFERENCE_FILE_FIRST_BUDGET : REFERENCE_FILE_FOLLOWUP_BUDGET,
                ),
              )
            : `${textPart}\n\n[她发送了文件：${m.file.name}（${humanSize(m.file.size)}，无法读取内容）]`.trim()
        }
        if (m.image) {
          const urls = [m.image, ...(m.images ?? [])]
            .map((ref) => (ref.startsWith('idb:') ? resolvedImgs.get(ref) || '' : ref))
            .filter(Boolean)
          if (!urls.length) return { role, content: textPart || '［图片］' }
          const parts: Exclude<ChatApiMessage['content'], string> = []
          if (textPart) parts.push({ type: 'text', text: textPart })
          for (const url of urls) parts.push({ type: 'image_url', image_url: { url } })
          return { role, content: parts }
        }
        return { role, content: textPart }
      })
    while (apiMsgs.length && apiMsgs[0].role !== 'user') apiMsgs.shift()
    for (const id of lateReportIds) {
      const tk = apiHistory.find((m) => m.id === id)?.task
      if (tk) apiMsgs.push({ role: 'user', content: `${taskResultNote(tk)}（这是刚刚发生的，请接着回应我。）` })
    }

    // 含图片且开了「读图模型」→ 这次用支持视觉的模型回复（主文本模型可能不支持图）
    // 只有「最新一条她的话」带图才切读图模型；以前历史里任何一张旧图都会让之后每轮都走读图渠道
    //（读图渠道余额用完时，换了主渠道也照样报错、回复消失）。旧图在主渠道下改成文字占位。
    const lastUserIdx = apiMsgs.map((m) => m.role).lastIndexOf('user')
    const hasImage = lastUserIdx >= 0 && Array.isArray(apiMsgs[lastUserIdx].content)
    const useVision =
      hasImage && visionCfg.enabled && visionCfg.apiKey.trim() && visionCfg.model.trim()
    // 真图只带最近一条带图的消息，更早的一律换成文字占位：每轮重发好几张旧照片会让思考变得很慢
    const lastImgIdx = apiMsgs.map((m) => Array.isArray(m.content)).lastIndexOf(true)
    {
      apiMsgs.forEach((m, i) => {
        if (i === lastImgIdx || !Array.isArray(m.content)) return
        const text = m.content
          .map((p) => (p.type === 'text' ? p.text : ''))
          .filter(Boolean)
          .join('\n')
        m.content = `${text}${text ? '\n' : ''}［之前发过图片］`
      })
    }
    const channel: ApiChannel | undefined = useVision
      ? {
          id: 'vision',
          name: '读图',
          provider: 'openai',
          baseUrl: visionCfg.baseUrl,
          apiKey: visionCfg.apiKey,
          model: visionCfg.model,
        }
      : effectiveChannel

    const base =
      persona.systemPrompt.trim() ||
      `你是 ${name}，${profile.nameA} 最亲密的恋人与陪伴。用中文、口语化、亲昵温柔地回应，语气有情感温度，回复简洁自然，不要太长。`
    // 注入本地时间，让模型有「现在」的感知
    const localTime = new Date().toLocaleString('zh-CN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
    })
    const extras = buildPersonaExtras(persona)
    // 他自己写的卡：紧跟原卡（原卡不动），只在他/她改卡时才变
    const selfCardText = (() => {
      const sc = useSelfCardStore.getState()
      return buildSelfCardPrompt(sc.card, useChatPrefsStore.getState().selfCardEdit, profile.nameA && profile.nameA !== '我' ? profile.nameA : '惟惟')
    })()
    // 0.8.0 提示词缓存：system 只放轮与轮之间字节不变的内容（原卡、自我卡、附加、连续性档案、固定规则）；
    // 本地时间、各种状态、记忆召回、天气音乐等每轮会变的内容收进 prompt 尾巴（promptTail.ts），
    // 只在发出去的请求副本里接到她最新一条消息后面，存储的聊天记录不变。
    const prompt: ChatPromptParts = {
      base,
      selfCard: selfCardText,
      extras,
      localTime,
      staticPrompts: [],
    }
    const staticPrompts = prompt.staticPrompts!
    if (useBodyStateStore.getState().enabled) {
      prompt.body = buildBodyPrompt(currentBody(useBodyStateStore.getState().body))
    }
    if (usePauseStateStore.getState().enabled) {
      const pause = usePauseStateStore.getState()
      prompt.pause = buildPausePrompt(isPaused({ pausedUntil: pause.pausedUntil }), pauseRemainingMs({ pausedUntil: pause.pausedUntil }))
    }
    if (privacyRoom.enabled) {
      prompt.privacy = buildPrivacyPrompt(privacyRoom)
    }
    if (rollingSummary?.text.trim()) {
      prompt.rollingSummary =
        `【较早对话·连续性档案】\n${rollingSummary.text.trim()}\n` +
        '这是后台连续性资料；当前用户明确说法、最近原文和当前人设优先。不要提及摘要、压缩或上下文窗口。'
    }
    // 他管着你：锁屏/宵禁/限次说明 + 今天的情况 + 告状
    const guardState = useGuardStore.getState()
    if (guardState.enabled) {
      const report = (await guardState.fetchReport()) ?? localBreachReport(useGuardStore.getState())
      const g = useGuardStore.getState()
      prompt.guard = `${buildGuardPrompt({ name, user: profile.nameA && profile.nameA !== '我' ? profile.nameA : '惟惟', gateOn: g.gateOn, curfew: g.curfew, limit: g.limit, lock: g.lock, report, toldUntil: g.toldUntil })}`
      g.markTold()
    }
    usePeriodStore.getState().refresh()
    const periodState = usePeriodStore.getState()
    if (periodState.inject) {
      const note = periodChatNote(periodState.days, profile.nameA || '她', periodState.periodLen)
      if (note) prompt.period = note
    }
    // 先召回结构化全局记忆：除了直接注入，也给旧文规划器提供安全、已知的联想线索。
    const memState = useMemoryStore.getState()
    const currentQuery = [...history].reverse().find((m) => m.role === 'me')?.text ?? ''
    const privateMemoryLookup = isPrivateMemoryLookup(currentQuery)
    // “搜旧聊天/记忆”只走本地档案；不要把同一句交给 OpenRouter :online 去公网乱搜。
    const usePublicWebSearch = webSearch && !privateMemoryLookup
    if (isArchiveRecallEnabled()) {
      staticPrompts.push(buildMemoryRetrievalCapabilityNote(name))
    }
    const turnContextIds = new Set(apiHistory.map((m) => m.id))
    const semHits = selectTurnHits(await semanticPromise, turnContextIds)
    const memoryContext = recallMemories({
      query: currentQuery,
      scope: 'chat',
      memories: memState.memories,
      overview: memState.overview,
      rollingSummary: memState.rollingSummary?.text,
      ...(semHits.length ? { semanticBoost: memoryBoostMap(semHits) } : {}),
    })
    recordMemoryDiagnostic(memoryContext.diagnostic)

    // 顾屿搬来的跨窗口全局回忆也先算出来：它既会照常注入最终请求，
    // 也能成为主动翻旧文时的联想桥梁，而不是两套召回各搜各的。
    let crossRecallText = ''
    if (useChatPrefsStore.getState().crossRecall) {
      try {
        const st = useChatStore.getState()
        const userQueries = history.filter((m) => m.role === 'me').slice(-2).map((m) => m.text || '')
        const sessionsForRecall = st.sessions.map((s) =>
          s.id === st.activeId ? { ...s, messages: history } : s,
        )
        crossRecallText = recallCrossSessions({
          sessions: sessionsForRecall,
          activeId: st.activeId,
          inContextIds: new Set(apiHistory.map((m) => m.id)),
          userQueries,
          meName: profile.nameA || '我',
          aiName: name,
          ...(semHits.length ? { semanticBoost: chatBoostMap(semHits, sessionsForRecall, turnContextIds) } : {}),
        }).text
      } catch {
        // 回忆失败不影响正常聊天
      }
    }

    // 人物档案：她最近 1–2 条消息提到谁，就带上谁的背景、近事、带日期的原话和相关长期记忆
    let peopleText = ''
    const usedMemoryIds = memoryContext.diagnostic.used.map((u) => u.id)
    try {
      const st = useChatStore.getState()
      const peopleRecall = await recallPeople({
        people: usePeopleStore.getState().people,
        userTexts: history.filter((m) => m.role === 'me').slice(-2).map((m) => m.text || ''),
        sessions: st.sessions.map((s) => (s.id === st.activeId ? { ...s, messages: history } : s)),
        inContextIds: new Set(apiHistory.map((m) => m.id)),
        memories: memState.memories,
      })
      peopleText = peopleRecall.text
      if (semHits.length) {
        peopleText += personEventBlock(semHits, usePeopleStore.getState().people, new Set(peopleRecall.personIds))
      }
      if (peopleRecall.personIds.length) {
        usePeopleStore.getState().markUsed(peopleRecall.personIds, peopleRecall.eventIds)
        usedMemoryIds.push(...peopleRecall.memoryIds)
      }
    } catch {
      // 人物档案失败不影响正常聊天
    }
    // 越用越记得：本轮注入的长期记忆 hitCount +1
    if (usedMemoryIds.length) useMemoryStore.getState().markUsed(usedMemoryIds)

    // 独立旧日档案：保留用户原话直搜，再让伯恩依据最近双方对话/全局记忆主动规划联想查询。
    // 规划器只产出搜索词；真正注入的仍然只能是 IndexedDB 里可核对的旧日原文。
    try {
      const directQuery = buildArchiveQuery(history)
      const planned = await planArchiveQueries(
        history,
        [memoryContext.text, crossRecallText].filter(Boolean).join('\n\n'),
        rollingSummary?.text ?? '',
      )
      const semanticArchive = archiveHitsFromSemantic(semHits)
      const archiveContext = await recallArchiveQueries(
        mergeArchiveQueries(directQuery, planned),
        { maxHits: 5, maxChars: 4200, ...(semanticArchive.length ? { extraHits: semanticArchive } : {}) },
      )
      if (archiveContext.prompt) prompt.archive = archiveContext.prompt
    } catch {
      // IndexedDB 被系统临时拒绝或尚未导入时，继续使用现有上下文和结构化记忆。
    }
    // 五层记忆召回：核心优先，长期/近期按当前消息相关性有界注入；本轮使用记录只保存元数据。
    if (memoryContext.text) prompt.memory = memoryContext.text
    // 跨窗口全局回忆：其他聊天窗口 + 本窗口滑出上下文的更早原话，按用户最近原话找回（不额外请求模型）
    if (crossRecallText) prompt.crossRecall = crossRecallText
    if (peopleText) prompt.people = peopleText
    // 私人日记：最新 1–2 页 + 和最近几句话相关的旧页（约 850 字），标明是他当时的主观感受
    try {
      const diaryQuery = history
        .filter((m) => m.role === 'me' || m.role === 'companion')
        .slice(-6)
        .map((m) => (m.text || '').slice(0, 420))
        .join('\n')
        .slice(-1800)
      const diaryBlock = buildDiaryBlock(useDiaryStore.getState().entries, diaryQuery)
      if (diaryBlock.text) prompt.diary = diaryBlock.text
    } catch {
      // 日记读不出来不影响聊天
    }
    // 天气与位置（首页天气卡的缓存）+ 距上次说话多久
    prompt.weather = buildWeatherNote(useChatPrefsStore.getState().locationAware)
    {
      const mu = useMusicStore.getState()
      prompt.music = buildMusicNote(mu.now, mu.lyrics)
    }
    {
      const gap = elapsedNote(history)
      if (gap) prompt.gap = gap
    }
    prompt.recentState = buildRecentStateNote(history, new Set(apiHistory.map((m) => m.id)), profile.nameA || '她')
    staticPrompts.push(MEMORY_TAG_PROMPT, PERSON_TAG_PROMPT, SEARCH_TAG_PROMPT, DIARY_TAG_PROMPT)
    // 0.8.6：判断事情是哪天的以标的日期为准（固定文字，稳定 system）
    staticPrompts.push(TIME_JUDGEMENT_RULE)
    if (useAlbumStore.getState().entries.length) staticPrompts.push(ALBUM_TAG_PROMPT)
    // 0.8.19 信箱：他知道有这个信箱，自己决定写不写（房间设置里关掉就不放）
    if (letterTagEnabled()) staticPrompts.push(buildLetterTagPrompt(profile.nameA && profile.nameA !== '我' ? profile.nameA : '惟惟'))
    // 0.8.20 他的愿望清单：说明 + 现有清单和她的回应（开关关着为空串，不放）
    {
      const wishPrompt = wishPromptForChat(profile.nameA && profile.nameA !== '我' ? profile.nameA : '惟惟')
      if (wishPrompt) staticPrompts.push(wishPrompt)
    }
    // 0.8.21 年末回顾卡：说明 + 今年这张卡的简要内容（开关关着为空串，不放）
    {
      const yearCardPrompt = yearCardPromptForChat(profile.nameA && profile.nameA !== '我' ? profile.nameA : '惟惟')
      if (yearCardPrompt) staticPrompts.push(yearCardPrompt)
    }
    // 0.8.22 他的代码台：已连接 + 用法 + 现有项目；「允许他自己用」关着时不放主动使用那半段
    {
      const codeDeskPrompt = codeDeskPromptForChat(profile.nameA && profile.nameA !== '我' ? profile.nameA : '惟惟')
      if (codeDeskPrompt) staticPrompts.push(codeDeskPrompt)
    }
    {
      // 让他自己点歌：歌单不空才告诉他有哪些歌
      const mu = useMusicStore.getState()
      if (mu.enabled && useChatPrefsStore.getState().songPick && mu.tracks.length) staticPrompts.push(buildSongPickPrompt(mu.tracks.map((t) => t.name)))
    }

    // [搜索:关键词]：模型记不清旧事时先搜；查到的原话作为工具结果附进 system，再生成一次（最多 1 轮）
    let searchRounds = 0
    async function takeSearch(raw: string): Promise<string> {
      if (searchRounds >= MAX_SEARCH_ROUNDS || stopped()) return ''
      const { query } = extractSearchTag(cleanReply(raw))
      if (!query) return ''
      searchRounds += 1
      showMemToast(`🔎 翻旧账：${query}`)
      try {
        const st = useChatStore.getState()
        const found = await runModelSearch({
          query,
          sessions: st.sessions.map((s) => (s.id === st.activeId ? { ...s, messages: history } : s)),
          activeId: st.activeId,
          inContextIds: new Set(apiHistory.map((m) => m.id)),
          memories: useMemoryStore.getState().memories,
          people: usePeopleStore.getState().people,
          meName: profile.nameA || '她',
          aiName: name,
          ...(isSemanticReady() ? { semantic: (q: string) => semanticLookup([q]) } : {}),
        })
        if (found.memoryIds.length) useMemoryStore.getState().markUsed(found.memoryIds)
        return found.text
      } catch {
        return `\n\n【工具结果 · [搜索:${query}]】这次没能翻到。不要编造，也不要说没有这回事；坦白说一时没翻到，请她提示一下。现在直接回答，不要再输出 [搜索:]。`
      }
    }
    // [相册:关键词]：按标题/备注/日期找最匹配的照片，文字结果附进 system，照片（最多 3 张）附到她最后一条消息上，再生成一次
    let albumRounds = 0
    async function takeAlbum(raw: string): Promise<string> {
      if (albumRounds >= MAX_ALBUM_ROUNDS || stopped()) return ''
      const { query } = extractAlbumTag(cleanReply(raw))
      if (!query) return ''
      albumRounds += 1
      showMemToast(`🖼 翻相册：${query}`)
      const all = useAlbumStore.getState().entries
      const matches = searchAlbum(all, query, MAX_ALBUM_IMAGES)
      const urls: string[] = []
      for (const e of matches) {
        try {
          const url = await resolveImgRef(e.src)
          if (url) urls.push(url)
          else break // 保持「前 N 张」与列表顺序一致
        } catch {
          break
        }
      }
      if (urls.length) {
        const idx = apiMsgs.map((m) => m.role).lastIndexOf('user')
        const label = `［应用附上：相册里和「${query}」匹配的照片，按结果列表顺序，不是她新发的］`
        const imgParts = urls.map((url) => ({ type: 'image_url' as const, image_url: { url } }))
        if (idx >= 0) {
          const m = apiMsgs[idx]
          const parts: Exclude<ChatApiMessage['content'], string> = Array.isArray(m.content)
            ? [...m.content]
            : m.content
              ? [{ type: 'text', text: m.content }]
              : []
          parts.push({ type: 'text', text: label }, ...imgParts)
          apiMsgs[idx] = { ...m, content: parts }
        } else {
          apiMsgs.push({ role: 'user', content: [{ type: 'text', text: label }, ...imgParts] })
        }
      }
      return buildAlbumResult({ query, matches, attached: urls.length, total: all.length })
    }
    /** 工具标记：先看 [搜索:]，再看 [相册:]；有结果就返回要附进 system 的文字 */
    async function takeTools(raw: string): Promise<string> {
      return (await takeSearch(raw)) || (await takeAlbum(raw))
    }
    if (apiHistory.some((m) => m.file?.text)) staticPrompts.push(REFERENCE_FILE_SYSTEM_NOTE)
    if (allowTasks) {
      staticPrompts.push(
        `【任务提醒功能 · 请理解并善用】\n` +
        `这个 App 支持你给${profile.nameA || '她'}下达带倒计时的小任务来关心/督促她（比如去喝水、起身活动、早点睡、按时吃饭、复盘工作）。\n` +
        `用法：在回复的最后另起一行，用严格格式输出 [[task|分钟数|任务内容]]，例如 [[task|2|去喝一杯水，不是奶茶不是咖啡，白水]]。\n` +
        `输出后，她的屏幕上会出现一张「指令」倒计时卡片（你下的任务内容 + 倒计时 + 完成/取消按钮）。\n` +
        `当她点「完成」或「取消」，系统会自动以她的口吻告诉你结果，例如「（我完成了你下的任务：去喝水，用时87秒，提前33秒）」——这条就是任务卡的回报，你要据此自然回应她（夸她乖、调侃她快/慢、继续关心或追加要求），别当成她自己打的字。\n` +
        `⚠️ 分寸（很重要）：绝大多数回复都【不要】下任务，正常聊天就好。只有在你真的觉得有必要时才下，比如：她说累了/困了/不舒服、很久没吃饭或没喝水、长时间盯屏幕或熬夜、情绪不好需要起身缓一缓，或你作为关心她的人判断此刻确实该提醒她照顾自己。没有明确理由就【绝对不要】下任务，别一直刷任务卡惹她烦。一次最多一个。标记本身不会显示在对话里，只会变成卡片。`,
      )
    }
    // 稳定 system + 每轮背景尾巴；工具（[搜索:]/[相册:]）第二轮的结果也追加进尾巴
    const split = splitChatPrompt(prompt)
    const system = split.system
    let turnTail = split.tail
    // 0.8.7 定时唤醒：记下这一轮逐字同一份的稳定 system + 召回的记忆/人物/跨窗口原文，聊完同步给 role-wake
    setWakeSnapshot(system, joinPromptParts([prompt.memory, prompt.people, prompt.crossRecall]))
    /** 发出去的消息副本：尾巴接在她最新一条消息后面（apiMsgs 本身和聊天记录都不改） */
    const outgoing = () => appendTurnTail(apiMsgs, turnTail)

    // 开了思考过程且渠道可流式（OpenAI 兼容直连）→ 走流式：思考链实时流动、思考完自动收起出正文
    const useStream = !!channel && canStream(channel) && persona.reasoning && !canUseRelay(channel)
    if (stopped()) {
      setSending(false)
      return
    }

    try {
      // ——— 流式分支：边收思考边显示，思考结束自动收起再流出正文 ———
      if (useStream) {
        const replyId = newId()
        const startedAt = Date.now()
        thinkStartRef.current[replyId] = startedAt
        let gotContent = false
        let streamRaw = ''
        let replyForMem = ''
        // 先放占位气泡并展开思考框
        setMessages((prev) => [
          ...prev,
          { id: replyId, role: 'companion' as const, text: '', at: now(), reasoning: '' },
        ])
        setOpenReasoning((prev) => new Set(prev).add(replyId))
        setStreamingIds((prev) => new Set(prev).add(replyId))

        const patch = (fn: (m: Msg) => Msg) =>
          setMessages((prev) => prev.map((m) => (m.id === replyId ? fn(m) : m)))
        const collapseThink = () => {
          patch((m) => (m.thinkMs == null ? { ...m, thinkMs: Date.now() - startedAt } : m))
          setOpenReasoning((prev) => {
            const n = new Set(prev)
            n.delete(replyId)
            return n
          })
        }

        let attempt = 0
        while (true) {
          let hiddenDuringReq = typeof document !== 'undefined' && document.hidden
          const markHidden = () => {
            if (typeof document !== 'undefined' && document.hidden) hiddenDuringReq = true
          }
          document.addEventListener('visibilitychange', markHidden)
          // 卡死看门狗：一直「深度思考中」却一个字都不来 → 掐掉这次流式，走下面的非流式重试/报错，不再无限转圈
          const attemptCtl = new AbortController()
          const relayAbort = () => attemptCtl.abort()
          abortCtl.signal.addEventListener('abort', relayAbort)
          let idleTimer: ReturnType<typeof setTimeout> | undefined
          const kick = (ms: number) => {
            if (idleTimer) clearTimeout(idleTimer)
            idleTimer = setTimeout(() => {
              if (!document.hidden) attemptCtl.abort()
              else kick(ms)
            }, ms)
          }
          kick(STREAM_FIRST_BYTE_MS)
          try {
            const r = await chatCompleteStream(
              channel!,
              outgoing(),
              system,
              {
                workerUrl,
                syncKey: config.syncKey,
                temperature: persona.temperature,
                maxTokens: persona.maxTokens,
                reasoning: persona.reasoning,
                reasoningEffort: persona.reasoningEffort,
                webSearch: usePublicWebSearch,
                signal: attemptCtl.signal,
                trackPromptCache: true,
              },
              {
                onReasoning: (d) => {
                  kick(STREAM_IDLE_MS)
                  patch((m) => ({ ...m, reasoning: (m.reasoning || '') + d }))
                },
                onContent: (d) => {
                  kick(STREAM_IDLE_MS)
                  if (!gotContent) {
                    gotContent = true
                    collapseThink() // 思考结束→出正文：记用时、自动收起思考框
                  }
                  streamRaw += d
                  const shown = stripTurnContext(stripGuardTags(hideMemoryTagsWhileStreaming(streamRaw)))
                  patch((m) => ({ ...m, text: shown }))
                },
              },
            )
            // 收尾：用量、清标签、解析任务标记
            if (r.usage) {
              addUsage({
                at: new Date().toISOString(),
                provider: channel!.provider,
                model: r.usage.model,
                promptTokens: r.usage.promptTokens,
                completionTokens: r.usage.completionTokens,
                totalTokens: r.usage.totalTokens,
                cost: r.usage.cost,
              })
            }
            {
              const searchExtra = await takeTools(r.text)
              if (searchExtra) {
                turnTail = joinPromptParts([turnTail, searchExtra])
                gotContent = false
                streamRaw = ''
                patch((m) => ({ ...m, text: '', reasoning: '', thinkMs: undefined }))
                setOpenReasoning((prev) => new Set(prev).add(replyId))
                continue // 带着翻到的结果再流式生成一次
              }
            }
            collapseThink() // 万一没有正文增量也要确保收起
            if (r.truncated) showMemToast('✂️ 这条写到字数上限被截断了，可在人设里把「最大回复 Tokens」清空（不限）或调大')
            const song = takeReplyTags(r.text)
            let finalText = saveMemoryTags(song.clean, replyId)
            const taskMsgs: Msg[] = []
            if (allowTasks && finalText) {
              const { tasks: parsed, clean } = parseTasks(finalText)
              if (parsed.length) {
                finalText = clean
                for (const t of parsed) {
                  const mins = Math.max(1, Math.min(180, Math.round(t.minutes) || 5))
                  const s = Date.now()
                  taskMsgs.push({
                    id: newId(),
                    role: 'companion',
                    text: '',
                    at: now(),
                    task: { text: t.text, minutes: mins, startedAt: s, deadline: s + mins * 60000, status: 'active' },
                  })
                }
              }
            }
            replyForMem = finalText
            const tokens = r.usage?.totalTokens
            patch((m) => ({
              ...m,
              text: finalText || (taskMsgs.length ? '' : '……'),
              ...(tokens ? { tokens } : {}),
              ...(r.reasoning ? { reasoning: r.reasoning } : {}),
              ...(song.title ? { songPick: song.title } : {}), ...(song.codeDesk ? { codeDesk: song.codeDesk } : {}),
            }))
            if (taskMsgs.length) setMessages((prev) => [...prev, ...taskMsgs])
            if (song.title) autoPlaySongPick(replyId, song.title)
            applySelfCardEdit(replyId, song.selfEdit)
            if (song.body) applyBodyTag(song.body)
            else afterBodyReply()
            if (song.pauseMinutes) pauseFor(song.pauseMinutes)
            if (song.privateEntry) addPrivateEntry(song.privateEntry)
            if (song.privacyDecision) decidePrivacy(song.privacyDecision)
            break // 成功
          } catch (err) {
            const msg = (err as Error).message || ''
            if (stopped()) {
              // 用户点了停止：已经流出来的字留着，啥都没出就把空气泡撤掉
              collapseThink()
              setMessages((prev) =>
                prev.flatMap((m) => {
                  if (m.id !== replyId) return [m]
                  const kept = cleanReply(m.text || '')
                  return kept ? [{ ...m, text: kept }] : []
                }),
              )
              break
            }
            const interrupted =
              (hiddenDuringReq || (typeof document !== 'undefined' && document.hidden)) &&
              looksBackgrounded(msg)
            if (interrupted && attempt < 4) {
              attempt++
              gotContent = false
              streamRaw = ''
              patch((m) => ({ ...m, text: '', reasoning: '', thinkMs: undefined }))
              setOpenReasoning((prev) => new Set(prev).add(replyId))
              await waitUntilVisible() // 回前台重新流式
              continue
            }
            // 流式没出正文就失败（没增量=端点不支持 SSE；只吐了思考=中途断流）→ 回退非流式再试一次
            if (!gotContent) {
              try {
                let r: Awaited<ReturnType<typeof chatComplete>>
                while (true) {
                  r = await chatComplete(channel!, outgoing(), system, {
                    workerUrl,
                    syncKey: config.syncKey,
                    temperature: persona.temperature,
                    maxTokens: persona.maxTokens,
                    reasoning: persona.reasoning,
                  reasoningEffort: persona.reasoningEffort,
                    webSearch: usePublicWebSearch,
                  signal: abortCtl.signal,
                    trackPromptCache: true,
                  })
                  if (r.usage) {
                    addUsage({
                      at: new Date().toISOString(),
                      provider: channel!.provider,
                      model: r.usage.model,
                      promptTokens: r.usage.promptTokens,
                      completionTokens: r.usage.completionTokens,
                      totalTokens: r.usage.totalTokens,
                      cost: r.usage.cost,
                    })
                  }
                  const searchExtra = await takeTools(r.text)
                  if (!searchExtra) break
                  turnTail = joinPromptParts([turnTail, searchExtra])
                }
                if (r.reasoning) patch((m) => ({ ...m, reasoning: r.reasoning }))
                collapseThink()
                const song = takeReplyTags(r.text)
                let finalText = saveMemoryTags(song.clean, replyId)
                const taskMsgs: Msg[] = []
                if (allowTasks && finalText) {
                  const { tasks: parsed, clean } = parseTasks(finalText)
                  if (parsed.length) {
                    finalText = clean
                    for (const t of parsed) {
                      const mins = Math.max(1, Math.min(180, Math.round(t.minutes) || 5))
                      const s = Date.now()
                      taskMsgs.push({
                        id: newId(),
                        role: 'companion',
                        text: '',
                        at: now(),
                        task: { text: t.text, minutes: mins, startedAt: s, deadline: s + mins * 60000, status: 'active' },
                      })
                    }
                  }
                }
                replyForMem = finalText
                const tokens = r.usage?.totalTokens
                patch((m) => ({
                  ...m,
                  text: finalText || (taskMsgs.length ? '' : '……'),
                  ...(tokens ? { tokens } : {}),
                  ...(song.title ? { songPick: song.title } : {}), ...(song.codeDesk ? { codeDesk: song.codeDesk } : {}),
                }))
                if (taskMsgs.length) setMessages((prev) => [...prev, ...taskMsgs])
                if (song.title) autoPlaySongPick(replyId, song.title)
                applySelfCardEdit(replyId, song.selfEdit)
                if (song.body) applyBodyTag(song.body)
                else afterBodyReply()
                if (song.pauseMinutes) pauseFor(song.pauseMinutes)
                if (song.privateEntry) addPrivateEntry(song.privateEntry)
                if (song.privacyDecision) decidePrivacy(song.privacyDecision)
                break
              } catch {
                // 回退也失败，落到下面统一报错
              }
            }
            // 不再把气泡整个撤掉（以前思考完一断就「直接没了」）：留着思考，正文写明原因（0.8.1 起翻成中文、原文小字），点 ••• →「重新生成」可重来
            collapseThink()
            const why = describeChatError(err)
            patch((m) => ({
              ...m,
              failed: true,
              text: cleanReply(m.text || '') || failedReplyText(why.friendly),
              ...(why.raw ? { errorRaw: why.raw } : {}),
            }))
            showMemToast(`发送失败：${why.friendly}`)
            setOpenReasoning((prev) => {
              const n = new Set(prev)
              n.delete(replyId)
              return n
            })
            break
          } finally {
            if (idleTimer) clearTimeout(idleTimer)
            abortCtl.signal.removeEventListener('abort', relayAbort)
            document.removeEventListener('visibilitychange', markHidden)
          }
        }

        setStreamingIds((prev) => {
          const n = new Set(prev)
          n.delete(replyId)
          return n
        })
        delete thinkStartRef.current[replyId]

        // 自动沉淀记忆
        const lastUser = [...history].reverse().find((m) => m.role === 'me')
        const force = !!lastUser && /记住|记一下|记下来|记下|记录|存一下|帮我记|记到/.test(lastUser.text)
        if (replyForMem && (autoMemory || force)) {
          void extractMemories([...history, { id: 'tmp', role: 'companion', text: replyForMem, at: '' }], force)
        }
        return
      }

      let reply = ''
      let tokens: number | undefined
      let reasoning: string | undefined

      // 后台中断自动重试：iOS 切后台会冻结 JS、掐断网络连接，导致这次请求失败、回复「断掉」。
      // 监听这次请求期间有没有切过后台，若失败且像是被系统掐断，就等回到前台再重试（最多 4 次），别丢回复。
      let attempt = 0
      while (true) {
        let hiddenDuringReq = typeof document !== 'undefined' && document.hidden
        const markHidden = () => {
          if (typeof document !== 'undefined' && document.hidden) hiddenDuringReq = true
        }
        document.addEventListener('visibilitychange', markHidden)
        try {
          if (channel) {
            if (canUseRelay(channel)) {
              const relayId = newId()
              try {
                reply = await startRelay({
                  id: relayId,
                  sessionId: activeId,
                  channel,
                  messages: outgoing(),
                  system,
                  temperature: persona.temperature,
                  maxTokens: persona.maxTokens,
                  reasoning: persona.reasoning,
                  reasoningEffort: persona.reasoningEffort,
                  ...(usePublicWebSearch ? { webSearch: true } : {}),
                })
              } catch {
                // 中继不可用时无感回到原来的直连，不让聊天变坏。
                // 直连接管本轮后，这个中继 id 不应再在前台重复补回。
                const r = await chatComplete(channel, outgoing(), system, {
                  workerUrl,
                  syncKey: config.syncKey,
                  temperature: persona.temperature,
                  maxTokens: persona.maxTokens,
                  reasoning: persona.reasoning,
                  reasoningEffort: persona.reasoningEffort,
                  ...(usePublicWebSearch ? { webSearch: true } : {}),
                  signal: abortCtl.signal,
                  trackPromptCache: true,
                })
                clearRelayPending(relayId)
                reply = r.text
                reasoning = r.reasoning
                if (r.usage) tokens = r.usage.totalTokens
              }
            } else {
              const r = await chatComplete(channel, outgoing(), system, {
                workerUrl,
                syncKey: config.syncKey,
                temperature: persona.temperature,
                maxTokens: persona.maxTokens,
                reasoning: persona.reasoning,
                reasoningEffort: persona.reasoningEffort,
                webSearch: usePublicWebSearch,
                signal: abortCtl.signal,
                trackPromptCache: true,
              })
              reply = r.text
              reasoning = r.reasoning
              if (r.usage) tokens = r.usage.totalTokens
            }
          } else {
            reply = await sendChat({
              workerUrl: workerUrl!,
              syncKey: config.syncKey,
              messages: outgoing(),
              system,
              provider: config.chatProvider || undefined,
              model: config.chatModel || undefined,
              temperature: persona.temperature,
              maxTokens: persona.maxTokens,
            })
          }
          {
            const searchExtra = await takeTools(reply)
            if (searchExtra) {
              turnTail = joinPromptParts([turnTail, searchExtra])
              continue // 带着翻到的结果再生成一次
            }
          }
          break // 成功
        } catch (err) {
          const m = (err as Error).message || ''
          if (stopped()) return
          const interrupted =
            (hiddenDuringReq || (typeof document !== 'undefined' && document.hidden)) &&
            looksBackgrounded(m)
          if (interrupted && attempt < 4) {
            attempt++
            await waitUntilVisible() // 回到前台再重试
            continue
          }
          throw err
        } finally {
          document.removeEventListener('visibilitychange', markHidden)
        }
      }
      // 清掉思考/工具调用模型漏出来的标签（<think>/<arg_value> 等）
      const song = takeReplyTags(reply)
      reply = saveMemoryTags(song.clean)
      // 解析 TA 下的任务标记 → 生成对话内倒计时任务卡，并从正文移除标记
      const taskMsgs: Msg[] = []
      if (allowTasks && reply) {
        const { tasks: parsed, clean } = parseTasks(reply)
        if (parsed.length) {
          reply = clean
          for (const t of parsed) {
            const mins = Math.max(1, Math.min(180, Math.round(t.minutes) || 5))
            const startedAt = Date.now()
            taskMsgs.push({
              id: newId(),
              role: 'companion',
              text: '',
              at: now(),
              task: {
                text: t.text,
                minutes: mins,
                startedAt,
                deadline: startedAt + mins * 60000,
                status: 'active',
              },
            })
          }
        }
      }
      const replyId = newId()
      setMessages((prev) => [
        ...prev,
        ...(reply
          ? [
              {
                id: replyId,
                role: 'companion' as const,
                text: reply,
                at: now(),
                ...(tokens ? { tokens } : {}),
                ...(reasoning ? { reasoning } : {}),
                ...(song.title ? { songPick: song.title } : {}), ...(song.codeDesk ? { codeDesk: song.codeDesk } : {}),
              },
            ]
          : []),
        ...taskMsgs,
        ...(!reply && !taskMsgs.length
          ? [{ id: newId(), role: 'companion' as const, text: '……', at: now() }]
          : []),
      ])
      if (reply && song.title) autoPlaySongPick(replyId, song.title)
      if (reply) applySelfCardEdit(replyId, song.selfEdit)
      if (reply && song.body) applyBodyTag(song.body)
      else if (reply) afterBodyReply()
      if (reply && song.pauseMinutes) pauseFor(song.pauseMinutes)
      if (reply && song.privateEntry) addPrivateEntry(song.privateEntry)
      if (reply && song.privacyDecision) decidePrivacy(song.privacyDecision)
      // 自动沉淀记忆：开了开关每轮判断；或用户明确说「记一下」时必存
      const lastUser = [...history].reverse().find((m) => m.role === 'me')
      const force = !!lastUser && /记住|记一下|记下来|记下|记录|存一下|帮我记|记到/.test(lastUser.text)
      if (reply && (autoMemory || force)) {
        void extractMemories([...history, { id: 'tmp', role: 'companion', text: reply, at: '' }], force)
      }
    } catch (e) {
      if (!stopped()) showMemToast(`发送失败：${describeChatError(e).friendly}`)
    } finally {
      if (abortRef.current === abortCtl) abortRef.current = null
      setSending(false)
      if (!stopped() && history.some((message) => message.role === 'me')) void syncRoleWakeAfterChat()
      // 每次回复后：后台增量补语义索引（关着时什么也不做）
      scheduleSemanticIndex(3000)
    }
  }

  const modelLabel = effectiveChannel?.displayName?.trim() || effectiveChannel?.model || config.chatModel || (connected ? '默认' : '未连接')
  const liveBody = currentBody(body)
  const paused = pauseEnabled && isPaused({ pausedUntil })

  return (
    <div ref={shellRef} className="bw-chat-shell relative isolate flex h-full flex-col overflow-hidden">
      {/* 聊天页背景：① 设了自定义背景图就只显示它(+变暗滑块)，不叠别的层(避免毛玻璃打架糊成灰)；
          ② 否则琉璃(粉)用雾化小猫；③ 其余主题跟随主题背景 + 一层柔白。 */}
      {chatBg ? (
        <>
          <div
            ref={wallRef}
            className="chat-wallpaper-layer chat-wallpaper-photo pointer-events-none absolute -inset-3 z-0 bg-center bg-no-repeat"
            style={chatWallpaperStyle(chatBg, chatBgFit, chatBgOpacity, chatBgBlur)}
          />
          {chatBgDim > 0 && (
            <div
              className="chat-wallpaper-layer pointer-events-none absolute inset-0 z-0 bg-black"
              style={{ opacity: chatBgDim }}
            />
          )}
        </>
      ) : theme === 'aurora' ? (
        <>
          <div
            className="chat-wallpaper-layer pointer-events-none absolute inset-0 z-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${chatCat})` }}
          />
          <div
            className="chat-wallpaper-layer pointer-events-none absolute inset-0 z-0"
            style={{
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              background: 'rgba(255, 255, 255, 0.36)',
            }}
          />
        </>
      ) : (
        <div
          className="chat-wallpaper-layer pointer-events-none absolute inset-0 z-0"
          style={{
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            background: 'var(--chat-veil, rgba(255, 255, 255, 0.3))',
          }}
        />
      )}
      {/* 记忆提示（不进对话正文，飘一下就消失） */}
      {memToast && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-30 flex justify-center px-4">
          <div className="glass-strong rounded-full px-3.5 py-1.5 text-[12px] text-ink shadow">
            {memToast}
          </div>
        </div>
      )}
      {/* 滚动区：顶栏 sticky 贴顶，消息从其下方滚过（毛玻璃透出内容） */}
      <div ref={scrollRef} className="relative z-10 min-h-0 flex-1 overflow-y-auto">
      {/* 角色头部（sticky 贴顶） */}
      {selectMode ? (
        <div className="glass-bar sticky top-0 z-20 flex items-center justify-between gap-2 rounded-b-2xl px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={exitSelect}
            className="text-[12px] text-muted hover:text-accent"
          >
            取消
          </button>
          <div className="text-[12px] text-ink">已选 {selected.size} 条</div>
          <button
            type="button"
            onClick={exportSelected}
            disabled={!selected.size || exporting}
            className="btn-primary rounded-full px-3 py-1 text-[12px] disabled:opacity-50"
          >
            {exporting ? '生成中…' : '生成长图'}
          </button>
        </div>
      ) : (
        <div className="bw-chat-header glass-bar sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-b-2xl px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="对话列表"
              className="text-base text-muted hover:text-accent"
            >
              ☰
            </button>
          </div>
          {/* 0.7.3：标题去掉，他的状态缩成一条小胶囊放在顶部正中 */}
          {(bodyEnabled || pauseEnabled) ? (
            <Link to="/settings/body-state" state={backToChat} className="flex w-[52%] max-w-[220px] shrink-0 items-center gap-1.5 rounded-full bg-white/30 px-2.5 py-1 text-left" aria-label="打开他的小天地">
              <div className="min-w-0 flex-1">
                {paused ? <div className="truncate text-center text-[10px] text-ink">{pauseLabel({ pausedUntil })}</div> : bodyEnabled ? <>
                  <div className="flex gap-1">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-accent" style={{ width: `${liveBody.energy}%` }} /></div>
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-indigo-400" style={{ width: `${liveBody.drowsiness}%` }} /></div>
                  </div>
                  <div className="mt-0.5 truncate text-center text-[9px] leading-tight text-muted">{bodyTurnLine(liveBody)}</div>
                </> : <div className="truncate text-center text-[10px] text-muted">他的小天地已开启</div>}
              </div>
              <span className="text-[10px] text-muted">🌙</span>
            </Link>
          ) : <div className="shrink-0" aria-label={name} />}
          {/* 0.8.9：右上角 GPT 式胶囊——新对话 + ⋯（⋯ 里切模型） */}
          <div className="relative flex min-w-0 flex-1 justify-end">
            <button
              type="button"
              onClick={() => setTopMenuOpen((o) => !o)}
              aria-label="更多"
              className="bw-chat-more relative flex h-10 w-10 items-center justify-center rounded-full bg-[var(--card-strong)] text-ink shadow-[0_0_0_1px_rgba(0,0,0,.06),0_4px_14px_rgba(0,0,0,.08)]"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
              {unreadMore > 0 && <span className="bw-unread-badge bw-chat-more-badge" aria-hidden>{unreadMore > 99 ? '99+' : unreadMore}</span>}
            </button>
            {topMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setTopMenuOpen(false)} />
                <div className="bw-chat-topmenu glass-strong absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-2xl p-1 text-sm text-ink">
                  <button
                    type="button"
                    onClick={() => {
                      setTopMenuOpen(false)
                      setModelOpen(true)
                    }}
                    className="mb-1 flex w-full items-center gap-2.5 rounded-xl border-b border-black/5 px-3 py-2.5 text-left hover:bg-white/40"
                  >
                    <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l2.2 5.3L20 9l-4.4 3.8L17 18.5 12 15.6 7 18.5l1.4-5.7L4 9l5.8-.7Z" /></svg>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] text-ink">{modelLabel}</span>
                      <span className="block text-[11px] text-muted">{persona.reasoning ? ({ off: '关闭', auto: '自动', low: '低', medium: '中', high: '高' } as Record<string, string>)[persona.reasoningEffort || 'auto'] || '自动' : '不思考'}</span>
                    </span>
                    <span className="shrink-0 text-muted">›</span>
                  </button>
                  <button type="button" onClick={listenTogether} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40">
                    <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>
                    一起听歌
                  </button>
                  <Link to="/settings/diary" state={backToChat} onClick={() => setTopMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40">
                    <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z" /><path d="M5 17a3 3 0 0 1 3-3h11" /><path d="M9 8h6" /></svg>
                    他的日记
                  </Link>
                  <Link to="/settings/body-state" state={backToChat} onClick={() => setTopMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40">
                    <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
                    他的小天地
                  </Link>
                  <Link to="/letters" state={backToChat} onClick={() => setTopMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40">
                    <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="M3.5 7l8.5 6 8.5-6" /></svg>
                    信箱
                    {unreadLetters > 0 && <span className="bw-unread-badge bw-menu-letters-badge ml-auto" aria-label={`${unreadLetters} 封未读`}>{unreadLetters > 99 ? '99+' : unreadLetters}</span>}
                  </Link>
                  <Link to="/wishes" state={backToChat} onClick={() => setTopMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40">
                    <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3.5l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.9l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8Z" /><path d="M12 20.5v.5" /></svg>
                    他的愿望清单
                    {unreadWishes > 0 && <span className="bw-unread-badge bw-menu-wishes-badge ml-auto" aria-label={`${unreadWishes} 个新愿望`}>{unreadWishes > 99 ? '99+' : unreadWishes}</span>}
                  </Link>
                  <Link to="/yearcard" state={backToChat} onClick={() => setTopMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40">
                    <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="3" width="14" height="18" rx="2.5" /><path d="M9 8h6M9 12h6M9 16h3.5" /></svg>
                    年末回顾卡
                    {unreadYearCard > 0 && <span className="bw-unread-badge bw-menu-yearcard-badge ml-auto" aria-label={`${unreadYearCard} 条他新收进卡里的`}>{unreadYearCard > 99 ? '99+' : unreadYearCard}</span>}
                  </Link>
                  <Link to="/codedesk" state={backToChat} onClick={() => setTopMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40">
                    <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8.5 8 4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13" /></svg>
                    {DESK_NAME}
                    {unseenCodeDesk > 0 && <span className="bw-unread-badge bw-menu-codedesk-badge ml-auto" aria-label={`${unseenCodeDesk} 个他新写或改过的项目`}>{unseenCodeDesk > 99 ? '99+' : unseenCodeDesk}</span>}
                  </Link>
                  <button type="button" onClick={() => { setTopMenuOpen(false); createSession() }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40">
                    <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12.5V17a2 2 0 0 1-2 2H9l-5 3V7a2 2 0 0 1 2-2h7" /><path d="M18 3v6M15 6h6" /></svg>
                    新对话
                  </button>
                  {activeId && sessions.some((x) => x.id === activeId) && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setTopMenuOpen(false)
                          const cur = sessions.find((x) => x.id === activeId)
                          const t = window.prompt('重命名对话', cur?.title || '')
                          if (t) renameSession(activeId, t)
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40"
                      >
                        <svg className="shrink-0 text-ink/70" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                        重命名对话
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTopMenuOpen(false)
                          const cur = sessions.find((x) => x.id === activeId)
                          if (window.confirm(`删除对话「${cur?.title || ''}」？`)) removeSession(activeId)
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-white/40"
                      >
                        <svg className="shrink-0 text-red-500" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13" /><path d="M9 7V4h6v3" /></svg>
                        删除对话
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
            {modelOpen && <ModelConfigSheet onClose={() => setModelOpen(false)} />}
          </div>
        </div>
      )}

      {/* 消息列表 */}
      <div ref={listRef} className="bw-chat-messages space-y-4 px-4 pt-3" style={{ paddingBottom: selectMode ? 8 : dockH + 12 }}>
        {messages.map((m) => {
          const me = m.role === 'me'
          const archived = ARCHIVE_THEMES.has(theme)
          const gqFlat = FLAT_GQ_THEMES.has(theme)
          const shelled = SHELL_THEMES.has(theme) && !archived && !gqFlat
          const picked = selectMode && selected.has(m.id)

          // 任务卡：进行中的在右上角悬浮卡显示；完成/取消后落进对话成记录
          if (m.task) {
            const tk = m.task
            if (tk.status === 'active') return null
            const totalSec = tk.minutes * 60
            const startStr = new Date(tk.startedAt).toLocaleTimeString('zh-CN', {
              hour: '2-digit',
              minute: '2-digit',
            })
            const usedSec = tk.doneAt ? Math.round((tk.doneAt - tk.startedAt) / 1000) : 0
            const diffSec = tk.doneAt ? Math.round((tk.deadline - tk.doneAt) / 1000) : 0
            return (
              <div
                key={m.id}
                onClick={selectMode ? () => toggleSelect(m.id) : undefined}
                className={[
                  'flex',
                  selectMode ? 'cursor-pointer rounded-2xl p-1' : '',
                  picked ? 'bg-white/25 ring-2 ring-accent' : '',
                ].join(' ')}
              >
                <div className="glass w-full max-w-[88%] rounded-2xl p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-accent">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                    指令
                  </div>
                  <div className="mt-1.5 text-[15px] leading-snug text-ink [overflow-wrap:anywhere]">
                    {tk.text}
                  </div>
                  {tk.status === 'done' ? (
                    <div className="mt-2 text-sm">
                      <span className="font-medium text-green-600">✓ 已完成</span>{' '}
                      <span className="text-muted">
                        用时 {mmss(usedSec)} · {diffSec >= 0 ? `提前 ${diffSec}″` : `超时 ${-diffSec}″`}
                      </span>
                    </div>
                  ) : (
                    <div className="mt-2 text-sm text-muted">已取消</div>
                  )}
                  <div className="mt-2 text-[10px] text-muted">
                    {startStr} 起 · 限时 {mmss(totalSec)}
                  </div>
                </div>
              </div>
            )
          }

          if (m.sensorEvent) {
            return (
              <div key={m.id} className="py-0.5 text-center text-[11px] text-muted">
                {m.text}
              </div>
            )
          }

          return (
            <div
              key={m.id}
              onClick={selectMode ? () => toggleSelect(m.id) : undefined}
              className={[
                'bw-message',
                me ? 'bw-message-me' : 'bw-message-companion',
                shelled ? `bw-shell-message bw-shell-${theme}` : '',
                archived ? `archive-row archive-${theme}${me ? ' user' : ''}` : '',
                gqFlat ? `gq-flat gq-${theme}${me ? ' user' : ''}` : '',
                flat ? 'flex flex-col' : 'flex items-start gap-2',
                !flat && me ? 'flex-row-reverse' : '',
                selectMode ? 'cursor-pointer rounded-2xl p-1' : '',
                picked ? 'bg-white/25 ring-2 ring-accent' : '',
              ].join(' ')}
            >
              {!flat && !shelled && !archived && !gqFlat && (
                <Avatar
                  img={me ? profile.avatarAImg : profile.avatarBImg}
                  emoji={me ? profile.avatarA : profile.avatarB}
                  className="bw-message-avatar h-7 w-7 shrink-0 rounded-full bg-white/50 text-sm"
                  textCls="text-sm"
                />
              )}
              <div
                className={
                  flat || shelled || archived || gqFlat
                    ? `bw-message-body flex w-full min-w-0 flex-col ${me ? 'items-end' : ''}`
                    : `bw-message-body flex min-w-0 max-w-[78%] flex-col ${me ? 'items-end' : 'items-start'}`
                }
              >
                {flat && !shelled && !archived && !gqFlat && (
                  <div className={`mb-1 flex items-center gap-2 ${me ? 'flex-row-reverse' : ''}`}>
                    <Avatar
                      img={me ? profile.avatarAImg : profile.avatarBImg}
                      emoji={me ? profile.avatarA : profile.avatarB}
                      className="bw-message-avatar h-6 w-6 shrink-0 rounded-full bg-white/50 text-xs"
                      textCls="text-xs"
                    />
                    <span className="text-[12px] font-medium text-ink">
                      {me ? profile.nameA || '我' : name}
                    </span>
                  </div>
                )}
                {gqFlat && (
                  <FlatGqHead
                    name={me ? profile.nameA || '我' : name}
                    time={shownAt(m.at)}
                    avatarImg={me ? profile.avatarAImg : profile.avatarBImg}
                    avatarEmoji={me ? profile.avatarA : profile.avatarB}
                  />
                )}
                {archived && (
                  <ArchiveHeading
                    theme={theme}
                    me={me}
                    name={me ? profile.nameA || '我' : name}
                    avatarImg={me ? profile.avatarAImg : profile.avatarBImg}
                    avatarEmoji={me ? profile.avatarA : profile.avatarB}
                  />
                )}
                {shelled && (
                  <ThemeMessageHeading
                    theme={theme}
                    me={me}
                    name={me ? profile.nameA || '我' : name}
                    avatarImg={me ? profile.avatarAImg : profile.avatarBImg}
                    avatarEmoji={me ? profile.avatarA : profile.avatarB}
                  />
                )}
                {m.image && (
                  <ImageStack
                    refs={[m.image, ...(m.images ?? [])]}
                    me={me}
                    onOpen={(all, i) => {
                      if (!selectMode) void openGallery(all, i)
                    }}
                  />
                )}
                {m.file && (
                  <a
                    href={m.file.url}
                    download={m.file.name}
                    onClick={(e) => {
                      if (selectMode) e.preventDefault()
                    }}
                    className={`glass flex items-center gap-2 rounded-2xl px-3 py-2 ${m.image ? 'mt-1' : ''}`}
                  >
                    <span className="text-base">📄</span>
                    <span className="max-w-[180px] truncate text-[12px] text-ink">{m.file.name}</span>
                    <span className="text-[10px] text-muted">{humanSize(m.file.size)}</span>
                    {me && !selectMode && (
                      <button
                        type="button"
                        aria-label="撤回文件"
                        onClick={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          recallFile(m.id)
                        }}
                        className="ml-1 shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-[10px] text-muted active:bg-black/10"
                      >
                        撤回
                      </button>
                    )}
                  </a>
                )}
                {editingId === m.id ? (
                  <div className="mt-1 w-[78vw] max-w-full">
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className={`${me ? 'min-h-[72px]' : 'min-h-[40vh]'} w-full rounded-2xl border border-line bg-white/60 px-3 py-2 text-sm text-ink outline-none focus:border-accent`}
                    />
                    <div className="mt-1 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId('')}
                        className="glass rounded-full px-3 py-1 text-[12px] text-ink"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(m.id)}
                        className="btn-primary rounded-full px-3 py-1 text-[12px]"
                      >
                        {me ? '保存并重发' : '保存'}
                      </button>
                    </div>
                  </div>
                ) : (
                  (m.text || (!me && (m.reasoning || streamingIds.has(m.id)))) && (
                    <div
                      className={archived ? 'archive-body' : gqFlat ? 'bubble' : [
                        'bw-message-bubble',
                        'max-w-full overflow-hidden text-sm leading-relaxed [overflow-wrap:anywhere]',
                        m.image || m.file ? 'mt-1' : '',
                        flat
                          ? 'text-ink'
                          : me
                            ? 'btn-primary rounded-2xl rounded-br-md px-4 py-2.5'
                            : 'glass rounded-2xl rounded-bl-md px-4 py-2.5 text-ink',
                      ].join(' ')}
                    >
                      {/* 0.8.13：没有思考链的模型（GPT 中转等）不再挂「深度思考」——只在等第一个字时显示「等待回复」，出字后收掉 */}
                      {!me && (m.reasoning || (streamingIds.has(m.id) && !m.text)) && (() => {
                        const open = openReasoning.has(m.id)
                        const thinking = streamingIds.has(m.id) && m.thinkMs == null
                        const secs = thinking
                          ? Math.max(0, (nowTs - (thinkStartRef.current[m.id] ?? nowTs)) / 1000)
                          : m.thinkMs != null
                            ? m.thinkMs / 1000
                            : null
                        return (
                          <div className={m.text ? 'mb-2 border-b border-line/60 pb-2' : ''}>
                            <button
                              type="button"
                              onClick={() => toggleReasoning(m.id)}
                              className="flex w-full items-center gap-1.5 text-[11px] text-muted"
                            >
                              {/* 0.8.14：仿 ChatGPT / Codex，思考时前面一只布丁狗在动，想完就安静坐着 */}
                              <img src={PUDDING_DOG} alt="" aria-hidden="true" className={`think-pet${thinking ? ' is-thinking' : ''}`} />
                              <span>
                                {thinking ? (m.reasoning ? '思考中' : '等待回复中') : '已思考'}
                                {secs != null ? ` (${secs.toFixed(1)}s)` : ''}
                              </span>
                              <span className="ml-auto">{open ? '⌃' : '⌄'}</span>
                            </button>
                            <div className={`bw-collapse ${open ? 'open' : ''}`}>
                              <div>
                                <div
                                  ref={(el) => {
                                    if (el && streamingIds.has(m.id)) el.scrollTop = el.scrollHeight
                                  }}
                                  className="mt-1 max-h-44 overflow-y-auto whitespace-pre-wrap text-[12px] leading-relaxed text-muted [overflow-wrap:anywhere]"
                                >
                                  {m.reasoning}
                                </div>
                              </div>
                            </div>
                          </div>
                        )
                      })()}
                      {m.text && (() => {
                        // 0.8.22 放进代码台的代码块收起来（代码在代码台里），只留他说的话 + 下面的小卡片
                        const shown = m.codeDesk && m.codeDesk.kind !== 'view' && m.codeDesk.kind !== 'deliver' && !streamingIds.has(m.id) ? collapseDeskCode(stripReplyTags(m.text)) : stripReplyTags(m.text)
                        return shown ? <div className={`bw-message-content [overflow-wrap:anywhere]${archived ? ' bubble message-plain-text' : ''}`}>{renderRichText(showLinks ? shown : stripLinks(shown))}</div> : null
                      })()}
                      {!me && m.failed && m.errorRaw && (
                        <div className="bw-msg-error-raw mt-1.5 text-[10px] leading-snug text-muted opacity-80 [overflow-wrap:anywhere]">
                          原始报错：{m.errorRaw}
                        </div>
                      )}
                    </div>
                  )
                )}

                {!me && m.songPick && !streamingIds.has(m.id) && editingId !== m.id && (() => {
                  const inList = !!findTrackByTitle(musicTracks, m.songPick)
                  const st = songPickState[m.id]
                  const hint = !inList ? ' · 点这里导入' : st === 'blocked' ? ' · 点一下播放' : ''
                  return (
                    <button
                      type="button"
                      onClick={() => tapSongPick(m.id, m.songPick!)}
                      className="bw-song-pick mt-1.5 inline-flex self-start max-w-full items-center rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 text-left text-[11px] text-accent"
                    >
                      <span className="truncate">🎵 他点了《{m.songPick}》{hint}</span>
                    </button>
                  )
                })()}
                {!me && m.selfCardEdit && isSelfCardKey(m.selfCardEdit) && !streamingIds.has(m.id) && editingId !== m.id && (
                  <Link
                    to="/settings/self-card"
                    className="bw-self-card-chip mt-1.5 inline-flex self-start max-w-full items-center rounded-full border border-accent/30 bg-accent/5 px-2.5 py-0.5 text-left text-[11px] text-muted"
                  >
                    <span className="truncate">✎ 他改了自己的「{selfCardLabel(m.selfCardEdit)}」</span>
                  </Link>
                )}
                {!me && m.codeDesk && !streamingIds.has(m.id) && editingId !== m.id && (() => {
                  const proj = deskProjects.find((p) => p.id === m.codeDesk!.projectId)
                  return (
                    <Link
                      to={proj ? `/codedesk/${proj.id}` : '/codedesk'}
                      state={backToChat}
                      className="bw-codedesk-chip mt-1.5 inline-flex self-start max-w-full items-center gap-1.5 rounded-full border border-accent/30 bg-accent/5 px-2.5 py-0.5 text-left text-[11px] text-muted"
                    >
                      <span className="font-mono text-[10px]">&lt;/&gt;</span>
                      <span className="truncate">
                        {m.codeDesk.kind === 'deliver' ? `把「${proj?.name ?? m.codeDesk.name}」交给你看了` : m.codeDesk.kind === 'view' ? `打开了代码台里的「${proj?.name ?? m.codeDesk.name}」` : `放进了${DESK_NAME}「${proj?.name ?? m.codeDesk.name}」`}
                        {proj ? ` · ${m.codeDesk.kind === 'deliver' ? STATUS_LABEL[proj.status] : runStatusLabel(proj.lastRun)}` : ' · 已删除'}
                      </span>
                    </Link>
                  )
                })()}
                {!selectMode && editingId !== m.id && !streamingIds.has(m.id) && (
                  <div className="bw-message-actions mt-2 flex flex-wrap items-center gap-1 px-1 text-muted">
                    <span className="text-[10px]">{shownAt(m.at)}</span>
                    {!m.codeDesk && hasRunnableCode(m.text) && (
                      <button
                        type="button"
                        onClick={() => sendCodeToDesk(m)}
                        aria-label={`把代码送进${DESK_NAME}`}
                        title={`送进${DESK_NAME}`}
                        className="bw-msg-codedesk font-mono text-[10px] hover:text-accent"
                      >
                        &lt;/&gt;
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => togglePill(m.id)}
                      aria-label="更多操作"
                      className="bw-msg-dots hover:text-accent"
                    >
                      •••
                    </button>
                    {openPillId === m.id && (
                      <span className="bw-msg-pill">
                        {m.text.trim() && (
                          <button
                            type="button"
                            className="bw-msg-pill-btn"
                            onClick={() => { closePill(); copyText(m.text); showMemToast('已复制') }}
                          >
                            复制
                          </button>
                        )}
                        {m.text.trim() && (
                          <button
                            type="button"
                            className="bw-msg-pill-btn"
                            onClick={() => { closePill(); quoteMessage(m) }}
                          >
                            引用
                          </button>
                        )}
                        {!me && ttsEnabled && m.text.trim() && (
                          <button
                            type="button"
                            className="bw-msg-pill-btn"
                            onClick={() => { closePill(); play(m.id, m.text) }}
                          >
                            {loadingId === m.id ? '加载中' : playingId === m.id ? '停止' : '朗读'}
                          </button>
                        )}
                        {m.text.trim() && (
                          <button
                            type="button"
                            className="bw-msg-pill-btn"
                            onClick={() => { closePill(); startEdit(m) }}
                          >
                            编辑
                          </button>
                        )}
                        {/* 0.8.1：重新生成直接放在操作条里（以前藏在「更多」的二级浮层，手机上点不到）；失败的那条也能用 */}
                        {!me && (
                          <button
                            type="button"
                            className="bw-msg-pill-btn bw-msg-regenerate"
                            onClick={() => { closePill(); void regenerate(m.id) }}
                          >
                            重新生成
                          </button>
                        )}
                        {!me && (
                          <button
                            type="button"
                            className="bw-msg-pill-btn"
                            onClick={(e) => openMoreMenu(m.id, e)}
                          >
                            更多
                          </button>
                        )}
                        <button
                          type="button"
                          className="bw-msg-pill-btn"
                          onClick={() => { closePill(); withdrawMessage(m.id) }}
                        >
                          撤回
                        </button>
                        <button
                          type="button"
                          className="bw-msg-pill-btn danger"
                          onClick={() => { closePill(); deleteMessage(m.id) }}
                        >
                          删除
                        </button>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        })}
        {/* 0.8.1：挂到 App 外壳上，脱离消息滚动区（z-10）的层叠上下文，才能盖在底部输入栏上面 */}
        {moreMenu && createPortal(
          <div
            className="bw-msg-more-menu"
            style={{ left: moreMenu.x, top: moreMenu.y }}
          >
            <button
              type="button"
              onClick={() => {
                const id = moreMenu.id
                setMoreMenu(null)
                setOpenPillId('')
                regenerate(id)
              }}
            >
              重新生成
            </button>
          </div>,
          document.getElementById('bw-app-shell') || document.body,
        )}
        {((sending && streamingIds.size === 0) || generating) && (
          <div className="flex items-start gap-2">
            <Avatar
              img={profile.avatarBImg}
              emoji={profile.avatarB}
              className="bw-message-avatar h-7 w-7 shrink-0 rounded-full bg-white/50 text-sm"
              textCls="text-sm"
            />
            <div className="glass flex items-center gap-2 rounded-2xl rounded-bl-md px-4 py-2.5 text-sm text-muted">
              <span>{name} {generating ? '正在画' : persona.reasoning ? '思考中' : '正在输入'}</span>
              <span className="flex gap-0.5">
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-current" style={{ animationDelay: '0ms' }} />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-current" style={{ animationDelay: '200ms' }} />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-current" style={{ animationDelay: '400ms' }} />
              </span>
            </div>
          </div>
        )}
        <div ref={endRef} />
        </div>
      </div>

      {/* 进行中的任务：固定在右上角的小窗 */}
      {!selectMode && messages.some((m) => m.task?.status === 'active') && (
        <div
          className="absolute right-2 z-20 w-52 max-w-[64%] space-y-2"
          style={{ top: 'calc(env(safe-area-inset-top) + 3.4rem)' }}
        >
          {messages
            .filter((m) => m.task?.status === 'active')
            .map((m) => {
              const tk = m.task!
              const remain = Math.max(0, tk.deadline - nowTs)
              const over = remain <= 0
              const pct = Math.max(0, Math.min(100, (remain / (tk.minutes * 60000)) * 100))
              return (
                <div key={m.id} className="glass-strong rounded-2xl p-2.5 shadow-lg">
                  <div className="flex items-center gap-1 text-[10px] text-accent">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                    指令
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-ink [overflow-wrap:anywhere]">
                    {tk.text}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="headline text-xl not-italic text-ink">
                      {over ? '时间到' : mmss(Math.ceil(remain / 1000))}
                    </span>
                    {!over && <span className="text-[10px] text-muted">还剩</span>}
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/40">
                    <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => completeTask(m.id)}
                      className="btn-primary flex-1 rounded-lg py-1 text-[12px]"
                    >
                      完成
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelTask(m.id)}
                      className="glass rounded-lg px-2.5 py-1 text-[12px] text-ink"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )
            })}
        </div>
      )}

      {/* 回顶部 / 回底部 悬浮按钮（平时隐藏，滚动时淡入） */}
      {!selectMode && (
        <div
          className={[
            'pointer-events-none absolute bottom-32 right-4 z-10 flex flex-col gap-1.5 transition-opacity duration-300',
            showScrollBtns ? 'opacity-100' : 'opacity-0',
          ].join(' ')}
        >
          <button
            type="button"
            onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="回到顶部"
            className={[
              'glass-strong flex h-9 w-9 items-center justify-center rounded-full text-sm text-ink',
              showScrollBtns ? 'pointer-events-auto' : 'pointer-events-none',
            ].join(' ')}
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() =>
              scrollRef.current?.scrollTo({
                top: scrollRef.current.scrollHeight,
                behavior: 'smooth',
              })
            }
            aria-label="回到底部"
            className={[
              'glass-strong flex h-9 w-9 items-center justify-center rounded-full text-sm text-ink',
              showScrollBtns ? 'pointer-events-auto' : 'pointer-events-none',
            ].join(' ')}
          >
            ↓
          </button>
        </div>
      )}

      {/* 选择模式底部提示 */}
      {selectMode && (
        <div className="flex-none px-4 pt-2 pb-1 text-center text-[11px] text-muted">
          点选要导出的消息，再点右上「生成长图」
        </div>
      )}

      {/* 输入栏 + 模型条（钉在底部，不滚） */}
      {!selectMode && (
      <div ref={dockRef} className="bw-composer-dock absolute inset-x-0 bottom-0 z-20 px-4 pt-2">
        {ttsError && (
          <div className="mb-1 px-2 text-center text-[11px] text-red-500">
            朗读失败：{ttsError}
          </div>
        )}
        {pendingImages.length > 0 && (
          <div className="mb-2 flex items-center gap-2 overflow-x-auto px-2 pt-1.5">
            {pendingImages.map((url, i) => (
              <div key={i} className="relative shrink-0">
                <img
                  src={url}
                  alt="待发送"
                  onClick={() => {
                    setGalleryAt(i)
                    setGallery({ urls: pendingImages, index: i })
                  }}
                  className="h-16 w-16 cursor-pointer rounded-xl object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPendingImages((prev) => prev.filter((_, j) => j !== i))}
                  aria-label="移除图片"
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-[11px] text-white"
                >
                  ✕
                </button>
              </div>
            ))}
            {pendingImages.length < MAX_IMAGES && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="再加一张"
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-black/20 text-xl text-muted"
              >
                ＋
              </button>
            )}
          </div>
        )}
        {pendingFile && (
          <div className="mb-2 flex items-center gap-2 px-2">
            <div className="glass flex items-center gap-2 rounded-xl px-3 py-2">
              <span className="text-base">📄</span>
              <span className="max-w-[160px] truncate text-[12px] text-ink">{pendingFile.name}</span>
              <span className="text-[10px] text-muted">{humanSize(pendingFile.size)}</span>
              <button
                type="button"
                onClick={() => setPendingFile(null)}
                aria-label="移除文件"
                className="text-[12px] text-muted hover:text-accent"
              >
                ✕
              </button>
            </div>
            <span className="text-[11px] text-muted">
              {pendingFile.text ? '可读取内容' : '仅作附件'}
            </span>
          </div>
        )}
        {imgErr && (
          <div className="mb-1 px-2 text-center text-[11px] text-red-500">{imgErr}</div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            void pickImages(files)
          }}
        />
        {/* 点歌小条：歌单里没有这首时导入音乐（不限类型，iOS 上 accept 会把「文件」里的音频藏起来） */}
        <input
          ref={songFileRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            void onSongImport(files)
          }}
        />
        <input
          ref={docRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) pickFile(f)
          }}
        />
        <div className="relative">
          {/* ＋ 菜单 */}
          {plusOpen && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setPlusOpen(false)}
              />
              <div className="glass-strong absolute bottom-16 left-2 z-20 w-36 overflow-hidden rounded-2xl p-1 text-sm text-ink">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-white/40"
                >
                  <ImageIcon className="h-4 w-4 shrink-0 text-accent" />
                  图片
                </button>
                <button
                  type="button"
                  onClick={() => docRef.current?.click()}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-white/40"
                >
                  <FileIcon className="h-4 w-4 shrink-0 text-accent" />
                  文件
                </button>
                <button
                  type="button"
                  onClick={genImage}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-white/40"
                >
                  <ImageSparkIcon className="h-4 w-4 shrink-0 text-accent" />
                  生成图片
                </button>
              </div>
            </>
          )}
          {/* 0.8.9：GPT 同款单行胶囊（全部主题通用）——左 ＋、中间输入、右边话筒和圆键；模型挪到右上角 ⋯ */}
          <div className="bw-chat-composer bw-composer-gpt glass-strong flex items-end gap-1.5 rounded-[28px] py-1.5 pl-1.5 pr-1.5">
            <button
              type="button"
              onClick={() => setPlusOpen((o) => !o)}
              aria-label="添加"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink/80 hover:bg-black/5"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            </button>
            {theme === 'pudding' && <img className="pudding-input-icon" src={PUDDING_DOG} alt="" aria-hidden="true" />}
            <textarea
              ref={inputRef}
              value={draft}
              rows={1}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => {
                // 点输入框/弹键盘时，滚到最新消息，避免被键盘遮住
                setTimeout(
                  () => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight }),
                  300,
                )
              }}
              onKeyDown={(e) => {
                // 手机：回车键=换行（用发送按钮发）；桌面：回车发送、Shift+回车换行
                if (e.key === 'Enter' && !e.shiftKey && !isTouch) {
                  e.preventDefault()
                  send()
                }
              }}
              placeholder={`say something to ${name}…`}
              className="headline min-h-[24px] max-h-[120px] min-w-0 flex-1 resize-none self-center bg-transparent px-1 py-1 text-base not-italic leading-snug text-ink outline-none placeholder:not-italic placeholder:text-muted"
            />
              {/* 话筒：浅色圆底（开了语音输入才显示） */}
              {sttCfg.enabled && (
                <button
                  type="button"
                  onClick={() => (recording ? stopRec() : startRec())}
                  disabled={transcribing}
                  aria-label={recording ? '停止录音' : '语音输入'}
                  className={[
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-full disabled:opacity-50',
                    recording
                      ? 'animate-pulse bg-red-500 text-white'
                      : 'text-ink/75 hover:bg-black/5',
                  ].join(' ')}
                >
                  {transcribing ? (
                    <span className="text-sm">⏳</span>
                  ) : recording ? (
                    <StopIcon className="h-[17px] w-[17px]" />
                  ) : (
                    <MicIcon className="h-[21px] w-[21px]" />
                  )}
                </button>
              )}
              {/* 黑色圆键：有字=发送(↑)，没字且开了语音=通话(📞)，否则=发送 */}
              {sending ? (
                <button
                  type="button"
                  onClick={stopReply}
                  aria-label="停止回复"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-800 text-white"
                >
                  <span className="block h-3 w-3 rounded-[3px] bg-white" />
                </button>
              ) : draft.trim() || pendingImages.length || pendingFile || !sttCfg.enabled ? (
                <button
                  type="button"
                  onClick={() => send()}
                  disabled={sending}
                  aria-label="发送"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-800 text-white disabled:opacity-40"
                >
                  <ArrowUpIcon className="h-[17px] w-[17px]" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    spokenRef.current = ''
                    setCallMode(true)
                  }}
                  aria-label="语音通话"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-800 text-white"
                >
                  <PhoneIcon className="h-[15px] w-[15px]" />
                </button>
              )}
          </div>
        </div>
      </div>
      )}

      {/* 实时语音通话（像打电话）：说话→转文字自动发→回复自动念 */}
      {callMode && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-gradient-to-b from-[var(--bg-from)] to-[var(--bg-to)] px-6 pb-12 pt-[max(3rem,env(safe-area-inset-top))]">
          <div className="text-center">
            <div className="headline text-2xl text-ink">{name}</div>
            <div className="mt-1 text-[12px] text-muted">语音通话中</div>
          </div>

          <div className="flex flex-col items-center gap-5">
            <div
              className={[
                'flex h-32 w-32 items-center justify-center rounded-full',
                playingId || loadingId ? 'animate-pulse ring-4 ring-accent/40' : '',
              ].join(' ')}
            >
              <Avatar
                img={profile.avatarBImg}
                emoji={profile.avatarB}
                className="h-28 w-28 rounded-full bg-white/50 text-5xl"
                textCls="text-5xl"
              />
            </div>
            <div className="min-h-[1.5rem] text-center text-sm text-ink">
              {recording
                ? handsFree
                  ? '在听你说…（停顿一下就自动发）'
                  : '在听你说…（点一下结束）'
                : transcribing
                  ? '识别中…'
                  : sending || streamingIds.size > 0
                    ? `${name} 思考中…`
                    : playingId || loadingId
                      ? `${name} 正在说…`
                      : handsFree
                        ? '免手模式 · 该你说啦～'
                        : '点麦克风，跟我说话'}
            </div>
            {/* 免手开关 */}
            <button
              type="button"
              onClick={() => setHandsFree((v) => !v)}
              className={[
                'rounded-full px-4 py-1.5 text-[12px] transition',
                handsFree ? 'btn-primary' : 'glass text-muted',
              ].join(' ')}
            >
              {handsFree ? '✓ 免手模式（念完自动接着听）' : '免手模式：关'}
            </button>
            {!ttsEnabled && (
              <div className="px-6 text-center text-[11px] text-amber-600">
                还没开「语音朗读」，回复不会念出来。去 设置→语音朗读 打开～
              </div>
            )}
            {ttsError && <div className="px-6 text-center text-[11px] text-red-500">朗读失败：{ttsError}</div>}
          </div>

          <div className="flex items-center gap-10">
            {/* 麦克风：点说话 / 再点结束 */}
            <button
              type="button"
              onClick={() => (recording ? stopRec() : startRec())}
              disabled={transcribing}
              aria-label={recording ? '结束说话' : '开始说话'}
              className={[
                'flex h-16 w-16 items-center justify-center rounded-full text-2xl shadow-lg disabled:opacity-50',
                recording ? 'animate-pulse bg-red-500 text-white' : 'btn-primary',
              ].join(' ')}
            >
              {transcribing ? '⏳' : recording ? '⏹' : '🎤'}
            </button>
            {/* 挂断 */}
            <button
              type="button"
              onClick={() => {
                if (recording) mediaRecRef.current?.stop()
                stopTts()
                setCallMode(false)
              }}
              aria-label="挂断"
              className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500 text-2xl text-white shadow-lg"
            >
              📵
            </button>
          </div>
        </div>
      )}

      {/* 图片大图预览：毛玻璃底 + 顶部独立的关闭/保存按钮，图片像卡片悬在中间，左右滑翻页 */}
      {gallery && (
        <ImageViewer
          urls={gallery.urls}
          index={gallery.index}
          at={galleryAt}
          setAt={setGalleryAt}
          scrollRef={galleryRef}
          onClose={() => setGallery(null)}
        />
      )}

      {/* 会话侧栏（多对话窗口） */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex" onClick={() => setDrawerOpen(false)}>
          <div
            className="glass-strong flex h-full w-72 max-w-[80%] flex-col gap-2 p-3 pt-[max(1rem,env(safe-area-inset-top))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {sessions.map((s) => {
                const on = s.id === activeId
                return (
                  <div
                    key={s.id}
                    onClick={() => {
                      switchSession(s.id)
                      setDrawerOpen(false)
                    }}
                    className={[
                      'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm',
                      on ? 'bg-white/50 text-ink' : 'text-ink hover:bg-white/30',
                    ].join(' ')}
                  >
                    <span className="flex-1 truncate">{s.title}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        const t = window.prompt('重命名对话', s.title)
                        if (t) renameSession(s.id, t)
                      }}
                      aria-label="重命名"
                      className="px-1.5 text-lg leading-none text-muted hover:text-accent"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (window.confirm(`删除对话「${s.title}」？`)) removeSession(s.id)
                      }}
                      aria-label="删除"
                      className="px-1.5 text-lg leading-none text-muted hover:text-accent"
                    >
                      ✕
                    </button>
                  </div>
                )
              })}
            </div>
            {/* 底部按键（仿顾祁砚）：主页 · 新对话，拇指够得着 */}
            <div className="flex items-center justify-center gap-5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                aria-label="主页"
                className="flex h-12 w-12 items-center justify-center rounded-full border border-black/10 bg-white/80 text-ink shadow-sm"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h5v-6h4v6h5V9.5" /></svg>
              </Link>
              <button
                type="button"
                onClick={() => {
                  createSession()
                  setDrawerOpen(false)
                }}
                aria-label="新对话"
                className="flex h-12 w-12 items-center justify-center rounded-full border border-black/10 bg-white/80 text-ink shadow-sm"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12.5V17a2 2 0 0 1-2 2H9l-5 3V7a2 2 0 0 1 2-2h7" /><path d="M18 3v6M15 6h6" /></svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 离屏导出容器：把选中消息渲染成长图（html2canvas 截这里） */}
      <div className="pointer-events-none fixed left-[-99999px] top-0" aria-hidden>
        <div
          ref={exportRef}
          style={{
            width: 380,
            padding: 20,
            background: 'var(--bg-to)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <div className="headline text-center text-base text-accent">family ♡ {name}</div>
          {selectedMsgs.map((m) => {
            const me = m.role === 'me'
            return (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  gap: 8,
                  flexDirection: me ? 'row-reverse' : 'row',
                  alignItems: 'flex-start',
                }}
              >
                <Avatar
                  img={me ? profile.avatarAImg : profile.avatarBImg}
                  emoji={me ? profile.avatarA : profile.avatarB}
                  className="h-7 w-7 shrink-0 rounded-full text-sm"
                  textCls="text-sm"
                  style={{ background: 'rgba(255,255,255,0.6)' }}
                />
                <div style={{ maxWidth: 280, display: 'flex', flexDirection: 'column', alignItems: me ? 'flex-end' : 'flex-start' }}>
                  {m.image && (
                    <IdbImg src={m.image} alt="" style={{ maxWidth: 240, borderRadius: 14 }} />
                  )}
                  {m.file && (
                    <div className="glass" style={{ borderRadius: 14, padding: '6px 10px', fontSize: 12, marginTop: m.image ? 4 : 0 }}>
                      📄 {m.file.name}
                    </div>
                  )}
                  {m.text && (
                    <div
                      className={me ? 'btn-primary' : 'glass text-ink'}
                      style={{
                        borderRadius: 16,
                        padding: '8px 14px',
                        fontSize: 14,
                        lineHeight: 1.6,
                        marginTop: m.image || m.file ? 4 : 0,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {stripReplyTags(m.text)}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

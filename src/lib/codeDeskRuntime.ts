/**
 * 0.8.22 他的代码台 · 运行员。
 * 主聊天收尾取到代码台标记 → 落到项目（写文件 / 查看 / 交付 / 状态 / 删改文件）→ 写过文件的项目在后台隐藏沙盒运行 →
 * 1.5 秒后把结果做成隐藏事件排队；「查看」直接把源码做成隐藏事件排队。主聊天（停在那个对话、没在回复时）取走事件，
 * 作为一行灰色小字 + 隐藏提示交回给他续答。
 * 限频：他写文件自动运行，每个对话 30 分钟最多 6 次；自动回传同项目同对话 2 分钟内最多 3 轮；查看每个对话 30 分钟最多 4 次。
 * 她点「交给他测试」走同一条事件通道（不计自动轮数，并把这个项目的自动轮数清零）。
 */
import { useSyncExternalStore } from 'react'
import {
  AUTO_ROUND_MAX,
  AUTO_ROUND_WINDOW_MS,
  RUN_PER_SESSION_MAX,
  RUN_PER_SESSION_WINDOW_MS,
  VIEW_PER_SESSION_MAX,
  VIEW_PER_SESSION_WINDOW_MS,
  buildDeskEventPrompt,
  buildDeskViewPrompt,
  deskEventLabel,
  deskViewLabel,
  firstErrorOf,
  pruneLog,
  withinLimit,
  type DeskFile,
  type DeskOp,
} from '@/lib/codeDesk'
import { runHidden, type DeskRunResult } from '@/lib/codeDeskSandbox'
import { useCodeDeskStore } from '@/store/codeDeskStore'

export interface DeskEvent {
  id: string
  sessionId: string
  /** 同一个 key 只留最新一条（项目 + 种类） */
  key: string
  label: string
  prompt: string
  at: number
}

/** 排队的事件 10 分钟没被取走就作废 */
export const EVENT_TTL_MS = 10 * 60_000

type Runner = (files: DeskFile[]) => Promise<DeskRunResult>
let runner: Runner = (files) => runHidden(files)
const runLog = new Map<string, number[]>()
const viewLog = new Map<string, number[]>()
const autoLog = new Map<string, number[]>()
let queue: DeskEvent[] = []
let version = 0
const listeners = new Set<() => void>()
let herNameOf: () => string = () => '惟惟'

function bump() {
  version += 1
  listeners.forEach((l) => l())
}

export function setDeskHerName(fn: () => string) {
  herNameOf = fn
}

const autoKey = (sessionId: string, projectId: string) => `${sessionId}::${projectId}`
const eid = (now: number) => `e${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`

function take(log: Map<string, number[]>, key: string, now: number, max: number, windowMs: number): boolean {
  const l = pruneLog(log.get(key) ?? [], now, windowMs)
  if (!withinLimit(l, now, max, windowMs)) {
    log.set(key, l)
    return false
  }
  log.set(key, [...l, now])
  return true
}

/** 主聊天收尾：他写了代码台标记。同步落到项目，返回给消息挂的小卡片；运行、回传在后台。还没读回返回 null。 */
export function handleDeskOpsFromReply(ops: DeskOp[], sessionId: string, now = Date.now()): { projectId: string; name: string; kind: 'write' | 'deliver' | 'view' } | null {
  if (!ops.length) return null
  const r = useCodeDeskStore.getState().applyHisOps(ops, sessionId || undefined, now)
  if (!r) return null
  const key = sessionId || '-'
  for (const id of r.runIds) {
    // 频率保护：超了代码照样存进代码台，只是这次不自动运行、不回传
    if (take(runLog, key, now, RUN_PER_SESSION_MAX, RUN_PER_SESSION_WINDOW_MS)) void runAndReport(id, sessionId)
  }
  if (sessionId) {
    for (const v of r.views) {
      // 写了同一个项目就不用再查看了：运行回传里本来就带着源码
      if (v.projectId && r.runIds.includes(v.projectId)) continue
      if (!take(viewLog, key, now, VIEW_PER_SESSION_MAX, VIEW_PER_SESSION_WINDOW_MS)) continue
      const st = useCodeDeskStore.getState()
      const p = v.projectId ? st.projects.find((x) => x.id === v.projectId) ?? null : null
      pushEvent({
        id: eid(now),
        sessionId,
        key: `view:${v.projectId ?? v.name}`,
        label: deskViewLabel(p?.name ?? v.name, v.path, !!p),
        prompt: buildDeskViewPrompt(p, v.name, v.path, herNameOf(), st.projects.map((x) => x.name).slice(0, 10)),
        at: now,
      })
    }
  }
  return r.chip
}

/** 她点「交给他测试」：已经跑出来的结果（预览页那一轮）直接排队交给他 */
export function queueHerTest(projectId: string, sessionId: string, result: Pick<DeskRunResult, 'status' | 'errors' | 'logs'>, now = Date.now()): boolean {
  const p = useCodeDeskStore.getState().projects.find((x) => x.id === projectId)
  if (!p || !sessionId) return false
  autoLog.delete(autoKey(sessionId, projectId))
  useCodeDeskStore.getState().setRunResult(projectId, { at: now, status: result.status, errors: result.errors, by: 'her', ...(firstErrorOf(result.logs) ? { firstError: firstErrorOf(result.logs) } : {}) })
  pushEvent({
    id: eid(now),
    sessionId,
    key: `run:${projectId}`,
    label: deskEventLabel(p.name, result.status, result.errors, 'her'),
    prompt: buildDeskEventPrompt({ project: p, status: result.status, errors: result.errors, logs: result.logs, trigger: 'her', round: 0, herName: herNameOf() }),
    at: now,
  })
  return true
}

async function runAndReport(projectId: string, sessionId: string) {
  const p = useCodeDeskStore.getState().projects.find((x) => x.id === projectId)
  if (!p) return
  let result: DeskRunResult
  try {
    result = await runner(p.files)
  } catch (err) {
    result = { runId: '', status: 'error', errors: 1, logs: [{ level: 'error', text: `代码台没跑起来：${(err as Error)?.message || err}` }] }
  }
  const now = Date.now()
  const fe = firstErrorOf(result.logs)
  useCodeDeskStore.getState().setRunResult(projectId, { at: now, status: result.status, errors: result.errors, by: 'him', ...(fe ? { firstError: fe } : {}) })
  if (!sessionId) return
  const key = autoKey(sessionId, projectId)
  const log = pruneLog(autoLog.get(key) ?? [], now, AUTO_ROUND_WINDOW_MS)
  if (!withinLimit(log, now, AUTO_ROUND_MAX, AUTO_ROUND_WINDOW_MS)) {
    autoLog.set(key, log)
    return
  }
  const round = log.length + 1
  autoLog.set(key, [...log, now])
  const cur = useCodeDeskStore.getState().projects.find((x) => x.id === projectId) ?? p
  pushEvent({
    id: eid(now),
    sessionId,
    key: `run:${projectId}`,
    label: deskEventLabel(cur.name, result.status, result.errors, 'auto'),
    prompt: buildDeskEventPrompt({ project: cur, status: result.status, errors: result.errors, logs: result.logs, trigger: 'auto', round, herName: herNameOf() }),
    at: now,
  })
}

function pushEvent(e: DeskEvent) {
  // 同对话同 key 只留最新的一条
  queue = [...queue.filter((x) => !(x.sessionId === e.sessionId && x.key === e.key)), e]
  bump()
}

/** 主聊天取走这个对话的事件（过期的顺手丢掉）；同时到了好几条就合成一条交给他 */
export function takeDeskEvent(sessionId: string, now = Date.now()): DeskEvent | null {
  const before = queue.length
  queue = queue.filter((e) => now - e.at < EVENT_TTL_MS)
  const mine = queue.filter((e) => e.sessionId === sessionId)
  if (!mine.length) {
    if (queue.length !== before) bump()
    return null
  }
  queue = queue.filter((e) => e.sessionId !== sessionId)
  bump()
  if (mine.length === 1) return mine[0]
  return { ...mine[mine.length - 1], label: mine.map((e) => e.label).join('；'), prompt: mine.map((e) => e.prompt).join('\n\n') }
}

export function pendingDeskEvents(): readonly DeskEvent[] {
  return queue
}

/** 主聊天订阅：有新事件时重新检查 */
export function useDeskEventVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version,
    () => version,
  )
}

/** 测试用 */
export function __setDeskRunnerForTest(fn: Runner | null) {
  runner = fn ?? ((files) => runHidden(files))
  runLog.clear()
  viewLog.clear()
  autoLog.clear()
  queue = []
}

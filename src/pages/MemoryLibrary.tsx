import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { MemoryItem } from '@/types/memory'
import { useMemoryStore } from '@/store/memoryStore'
import { useApiStore, type ApiChannel } from '@/store/apiStore'
import { useMemoryModelStore } from '@/store/memoryModelStore'
import { useSyncStore } from '@/store/syncStore'
import { useSettingsStore } from '@/store/settingsStore'
import { chatComplete } from '@/api/llm'
import { sendChat } from '@/api/chat'
import { pullFromNotion, pushToNotion } from '@/api/notion'
import MemoryCard from '@/components/memory/MemoryCard'
import MemoryEditor from '@/components/memory/MemoryEditor'
import BackBar from '@/components/layout/BackBar'
import {
  KIND_FILTERS,
  type KindFilter,
  formatWhen,
  kindLabel,
  matchKind,
  matchKeyword,
  sortForDisplay,
} from '@/lib/memory'
import {
  buildMemoryTimeline,
  buildRollingSummaryPrompt,
} from '@/lib/rollingSummary'
import { checkMemoryHealth, type MemoryHealthCandidate } from '@/lib/memoryHealth'
import {
  detectNotionConflicts,
  type NotionConflict,
} from '@/lib/notionConflicts'

export default function MemoryLibrary() {
  const memories = useMemoryStore((s) => s.memories)
  const toggleStar = useMemoryStore((s) => s.toggleStar)
  const replaceAll = useMemoryStore((s) => s.replaceAll)
  const overview = useMemoryStore((s) => s.overview)
  const setOverview = useMemoryStore((s) => s.setOverview)
  const overviewStale = useMemoryStore((s) => s.overviewStale)
  const rollingSummary = useMemoryStore((s) => s.rollingSummary)
  const setRollingSummary = useMemoryStore((s) => s.setRollingSummary)
  const archiveMemory = useMemoryStore((s) => s.archiveMemory)
  const restoreMemory = useMemoryStore((s) => s.restoreMemory)
  const updateMemory = useMemoryStore((s) => s.updateMemory)
  const addMemory = useMemoryStore((s) => s.addMemory)
  const removeMemory = useMemoryStore((s) => s.removeMemory)
  const summary = useMemoryStore((s) => s.getSummary())
  const activeChannel = useApiStore((s) => s.getActive())
  const memModelCfg = useMemoryModelStore((s) => s.config)
  // 开了「记忆模型」就用它独立渠道生成概述，否则用主聊天渠道
  const memChannel: ApiChannel | undefined =
    memModelCfg.enabled && memModelCfg.apiKey.trim() && memModelCfg.model.trim()
      ? {
          id: 'memory',
          name: '记忆',
          provider: 'openai',
          baseUrl: memModelCfg.baseUrl,
          apiKey: memModelCfg.apiKey,
          model: memModelCfg.model,
        }
      : activeChannel
  const sync = useSyncStore((s) => s.config)
  const notionCfg = useSettingsStore((s) => s.notion)

  const [kind, setKind] = useState<KindFilter>('all')
  const [kw, setKw] = useState('')
  const [editing, setEditing] = useState<MemoryItem | 'new' | null>(null)
  const [genBusy, setGenBusy] = useState(false)
  const [editOverview, setEditOverview] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [delMenu, setDelMenu] = useState(false)
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState('')
  const [rollingOpen, setRollingOpen] = useState(false)
  const [timelineOpen, setTimelineOpen] = useState(false)
  const [rollingBusy, setRollingBusy] = useState(false)
  const [health, setHealth] = useState<MemoryHealthCandidate[] | null>(null)
  const [healthDismissed, setHealthDismissed] = useState(false)
  const [notionBusy, setNotionBusy] = useState(false)
  const [notionMsg, setNotionMsg] = useState('')
  const [notionConflicts, setNotionConflicts] = useState<NotionConflict[] | null>(null)

  // 记忆健康检查：打开记忆库、空闲 1.5 秒后跑一次，只提示、不自动归档
  useEffect(() => {
    const t = setTimeout(() => {
      const found = checkMemoryHealth(useMemoryStore.getState().memories)
      if (found.length) setHealth(found)
    }, 1500)
    return () => clearTimeout(t)
  }, [])

  const timeline = useMemo(() => buildMemoryTimeline(memories), [memories])

  const list = useMemo(
    () =>
      sortForDisplay(
        memories.filter((m) => matchKind(m, kind) && matchKeyword(m, kw))
      ),
    [memories, kind, kw]
  )

  /** 生成类任务共用的模型调用：记忆模型渠道优先，否则主聊天渠道，否则云端 Worker */
  async function runMemoryModel(sys: string, ask: string): Promise<string> {
    const workerUrl = sync.workerUrl?.trim()
    if (!memChannel && !workerUrl) {
      throw new Error('请先在「设置 → API / 模型」或「记忆模型」配置渠道')
    }
    let text = ''
    if (memChannel) {
      text = (
        await chatComplete(memChannel, [{ role: 'user', content: ask }], sys, {
          workerUrl,
          syncKey: sync.syncKey,
          maxTokens: 800,
        })
      ).text.trim()
    } else {
      text = (
        await sendChat({
          workerUrl: workerUrl!,
          syncKey: sync.syncKey,
          messages: [{ role: 'user', content: ask }],
          system: sys,
          maxTokens: 800,
        })
      ).trim()
    }
    if (!text) throw new Error('摘要为空')
    return text
  }

  async function generateOverview() {
    if (genBusy) return
    if (memories.length === 0) {
      setErr('还没有记忆可以概述')
      return
    }
    setErr('')
    setGenBusy(true)
    try {
      const transcript = memories
        .map((m) => `- [${kindLabel(m.kind)}]${m.title ? ` ${m.title}：` : ''}${m.content}`)
        .join('\n')
      const sys = '你是记忆摘要助手，只输出摘要正文，不要寒暄。'
      const ask = `请把下面这些记忆概括成一段简洁、温柔的「记忆总览」（200字以内），点出主要主题、重要的人和事、以及情感脉络：\n\n${transcript}`
      const text = await runMemoryModel(sys, ask)
      setOverview(text)
      setSummaryOpen(true)
    } catch (e) {
      setErr(`生成失败：${(e as Error).message}`)
    } finally {
      setGenBusy(false)
    }
  }

  /** 生成连续性总览：六段结构 + 覆盖的日期锚点，生成后喂给主聊天召回 */
  async function generateRollingSummary() {
    if (rollingBusy) return
    if (memories.length === 0) {
      setErr('还没有记忆可以概述')
      return
    }
    setErr('')
    setRollingBusy(true)
    try {
      const sys = '你是记忆摘要助手，只输出总览正文，不要寒暄。'
      const ask = buildRollingSummaryPrompt(memories)
      const text = await runMemoryModel(sys, ask)
      setRollingSummary(
        text,
        timeline.map((d) => d.day),
      )
      setRollingOpen(true)
    } catch (e) {
      setErr(`生成失败：${(e as Error).message}`)
    } finally {
      setRollingBusy(false)
    }
  }

  /** Notion 冲突检查：拉取后和本地对一遍，列出冲突，采纳/忽略由她定 */
  async function checkNotionConflicts() {
    if (!notionCfg.enabled || !notionCfg.proxyUrl?.trim()) {
      setNotionMsg('未配置 Notion 同步：先在设置里启用并填好 Worker 代理地址。')
      return
    }
    setNotionBusy(true)
    setNotionMsg('')
    try {
      const remote = await pullFromNotion(notionCfg)
      const found = detectNotionConflicts(memories, remote)
      setNotionConflicts(found)
      setNotionMsg(found.length ? '' : '没有冲突，两边一致。')
    } catch (e) {
      setNotionMsg(`检查失败：${(e as Error).message}`)
    } finally {
      setNotionBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <BackBar />
      <div className="flex items-end justify-between px-1">
        <div>
          <h2 className="headline text-2xl text-ink">记忆库</h2>
          <p className="mt-1 text-xs text-muted">
            共 {summary.total} 条 · 长期 {summary.longCount} · 短期 {summary.shortCount}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/settings/people" className="text-[12px] text-accent hover:underline">
            人物
          </Link>
          <Link to="/memory-archive" className="text-[12px] text-accent hover:underline">
            旧日原文
          </Link>
          <Link to="/memory-diagnostics" className="text-[12px] text-accent hover:underline">
            本轮诊断
          </Link>
          {summary.total > 0 && (
            <div className="relative">
              <button
                onClick={() => setDelMenu((o) => !o)}
                className="text-[12px] text-muted hover:text-red-500"
              >
                🗑 删除
              </button>
              {delMenu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setDelMenu(false)} />
                  <div className="glass-strong absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-2xl p-1 text-left text-[13px] text-ink shadow-lg">
                    {(() => {
                      const starred = memories.filter((m) => m.starred).length
                      const unstarred = summary.total - starred
                      const run = (tip: string, keep: (m: MemoryItem) => boolean) => {
                        setDelMenu(false)
                        if (window.confirm(`${tip}\n不可恢复，建议先去「设置 → 数据·备份」导出。`))
                          replaceAll(memories.filter(keep))
                      }
                      const Row = ({ label, onClick }: { label: string; onClick: () => void }) => (
                        <button
                          onClick={onClick}
                          className="block w-full rounded-xl px-3 py-2 text-left hover:bg-white/40"
                        >
                          {label}
                        </button>
                      )
                      return (
                        <>
                          {unstarred > 0 && (
                            <Row
                              label={`删未标星（留 ${starred} 条★）`}
                              onClick={() => run(`删除 ${unstarred} 条未标星记忆？保留 ${starred} 条标星★。`, (m) => m.starred)}
                            />
                          )}
                          {summary.shortCount > 0 && (
                            <Row
                              label={`删短期（${summary.shortCount} 条）`}
                              onClick={() => run(`删除 ${summary.shortCount} 条短期记忆？`, (m) => m.kind !== 'short')}
                            />
                          )}
                          {summary.longCount > 0 && (
                            <Row
                              label={`删长期（${summary.longCount} 条）`}
                              onClick={() => run(`删除 ${summary.longCount} 条长期记忆？`, (m) => m.kind !== 'long')}
                            />
                          )}
                          <Row
                            label={`🗑 清空全部（${summary.total} 条）`}
                            onClick={() => run(`确定清空全部 ${summary.total} 条记忆吗？${starred ? `含 ${starred} 条标星★。` : ''}`, () => false)}
                          />
                        </>
                      )
                    })()}
                  </div>
                </>
              )}
            </div>
          )}
          <button
            onClick={() => setEditing('new')}
            className="btn-primary rounded-full px-4 py-2 text-sm"
          >
            ＋ 新增
          </button>
        </div>
      </div>

      {/* 总览过期：记忆改过之后总览还没同步，点一下重新生成 */}
      {overviewStale && overview && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-400/50 bg-amber-400/10 px-4 py-2.5">
          <p className="text-[12px] leading-relaxed text-amber-600">
            ⚠️ 记忆改过，总览还没同步
          </p>
          <button
            onClick={generateOverview}
            disabled={genBusy}
            className="shrink-0 rounded-full bg-amber-500 px-3 py-1 text-[12px] text-white disabled:opacity-50"
          >
            {genBusy ? '生成中…' : '同步总览'}
          </button>
        </div>
      )}

      {/* 记忆摘要概述 */}
      <div className="glass rounded-2xl p-4">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setSummaryOpen((o) => !o)}
            className="flex items-center gap-1"
          >
            <span className="label">记忆摘要概述</span>
            <span className="text-[11px] text-accent">{summaryOpen ? '▲' : '▼'}</span>
          </button>
          <div className="flex items-center gap-3 text-[12px]">
            <button
              onClick={generateOverview}
              disabled={genBusy}
              className="text-accent disabled:opacity-50"
            >
              {genBusy ? '生成中…' : '✨ 生成'}
            </button>
            <button
              onClick={() => {
                setDraft(overview)
                setEditOverview(true)
                setSummaryOpen(true)
              }}
              className="text-muted hover:text-accent"
            >
              编辑
            </button>
          </div>
        </div>
        {editOverview ? (
          <div className="mt-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={4}
              placeholder="写一段记忆总览，或点上面「✨ 生成」让 AI 概括…"
              className="w-full resize-none rounded-xl border border-line bg-white/40 px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
            <div className="mt-2 flex justify-end gap-2">
              <button
                onClick={() => setEditOverview(false)}
                className="glass rounded-full px-3 py-1 text-[12px] text-ink"
              >
                取消
              </button>
              <button
                onClick={() => {
                  setOverview(draft.trim())
                  setEditOverview(false)
                }}
                className="btn-primary rounded-full px-3 py-1 text-[12px]"
              >
                保存
              </button>
            </div>
          </div>
        ) : summaryOpen ? (
          <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-muted">
            {overview || '还没有概述～点「✨ 生成」让 AI 概括你的记忆，或「编辑」手写一段。'}
          </p>
        ) : (
          <button
            onClick={() => setSummaryOpen(true)}
            className="mt-2 block w-full text-left"
          >
            <p className="max-h-10 overflow-hidden text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">
              {overview || '还没有概述～点「✨ 生成」或「编辑」。点这里展开。'}
            </p>
          </button>
        )}
      </div>

      {/* 连续性总览（rolling summary）：六段结构 + 按日时间线，生成后喂给主聊天召回 */}
      <div className="glass rounded-2xl p-4">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setRollingOpen((o) => !o)}
            className="flex items-center gap-1"
          >
            <span className="label">连续性总览</span>
            <span className="text-[11px] text-accent">{rollingOpen ? '▲' : '▼'}</span>
          </button>
          <button
            onClick={generateRollingSummary}
            disabled={rollingBusy}
            className="text-[12px] text-accent disabled:opacity-50"
          >
            {rollingBusy ? '生成中…' : '✨ 生成'}
          </button>
        </div>
        {rollingSummary && (
          <p className="mt-1 text-[11px] text-muted">
            上次生成：{formatWhen(rollingSummary.generatedAt)}
            {rollingSummary.days.length > 0 &&
              ` · 覆盖 ${rollingSummary.days[rollingSummary.days.length - 1]} ~ ${rollingSummary.days[0]}`}
          </p>
        )}
        {rollingOpen ? (
          <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-muted">
            {rollingSummary?.text || '还没有连续性总览～点「✨ 生成」让 AI 按六段结构整理：身份与关系 / 重要事实 / 时间线 / 进行中的事 / 偏好与习惯 / 情感脉络。'}
          </p>
        ) : (
          <button
            onClick={() => setRollingOpen(true)}
            className="mt-2 block w-full text-left"
          >
            <p className="max-h-10 overflow-hidden text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">
              {rollingSummary?.text || '还没有连续性总览～点「✨ 生成」。点这里展开。'}
            </p>
          </button>
        )}
        {/* 按日时间线：不用生成，直接从记忆算出来 */}
        <div className="mt-3 border-t border-line pt-2">
          <button
            onClick={() => setTimelineOpen((o) => !o)}
            className="flex items-center gap-1 text-[12px] text-ink"
          >
            📅 按日时间线（{timeline.length} 天）
            <span className="text-[11px] text-accent">{timelineOpen ? '▲' : '▼'}</span>
          </button>
          {timelineOpen && (
            <div className="mt-2 space-y-2">
              {timeline.length === 0 ? (
                <p className="text-[11px] text-muted">还没有记忆。</p>
              ) : (
                timeline.map((d) => (
                  <div key={d.day}>
                    <p className="text-[11px] font-medium text-ink">{d.day}</p>
                    <ul className="ml-2 mt-0.5 space-y-0.5">
                      {d.items.map((m) => (
                        <li key={m.id} className="text-[11px] leading-relaxed text-muted">
                          · {m.title || '（无标题）'}
                          {m.starred ? ' ★' : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* 记忆健康检查：超过 2 年没被想起的长期记忆，只提示、不自动归档 */}
      {health && health.length > 0 && !healthDismissed && (
        <div className="rounded-2xl border border-teal-400/50 bg-teal-400/10 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-medium text-ink">
              🧹 记忆健康检查：{health.length} 条记忆超过 2 年没被想起
            </p>
            <button
              onClick={() => setHealthDismissed(true)}
              className="text-[11px] text-muted hover:text-ink"
            >
              全部忽略
            </button>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            归档后不再参与召回和默认列表，随时可以在「已归档」里恢复，不会删掉。
          </p>
          <div className="mt-2 space-y-1.5">
            {health.map(({ memory, reason }) => (
              <div key={memory.id} className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-ink">
                  {memory.title || '（无标题）'}
                  <span className="ml-1 text-[11px] text-muted">（{reason}）</span>
                </span>
                <button
                  onClick={() => {
                    archiveMemory(memory.id)
                    setHealth((h) => (h ?? []).filter((c) => c.memory.id !== memory.id))
                  }}
                  className="shrink-0 rounded-full bg-teal-500 px-3 py-1 text-[11px] text-white"
                >
                  归档
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Notion 冲突检查：同步本身一直没接通，这里先把冲突对出来、采纳/忽略由她定 */}
      <div className="glass rounded-2xl p-4">
        <div className="flex items-center justify-between">
          <span className="label">Notion 同步</span>
          <button
            onClick={checkNotionConflicts}
            disabled={notionBusy}
            className="text-[12px] text-accent disabled:opacity-50"
          >
            {notionBusy ? '检查中…' : '🔍 检查冲突'}
          </button>
        </div>
        {notionMsg && (
          <p className="mt-2 text-[11px] leading-relaxed text-muted">{notionMsg}</p>
        )}
        {notionConflicts && notionConflicts.length > 0 && (
          <div className="mt-2 space-y-2">
            <p className="text-[11px] leading-relaxed text-muted">
              对出 {notionConflicts.length} 处不一致，采纳哪边由你定，忽略就留着不管。
            </p>
            {notionConflicts.map((c, i) => (
              <div
                key={`${c.kind}-${c.local?.id ?? c.remote?.id ?? i}`}
                className="rounded-xl bg-white/30 p-3"
              >
                <p className="text-[12px] font-medium text-ink">
                  {c.title}
                  <span className="ml-1 text-[11px] font-normal text-muted">
                    {c.kind === 'both-changed'
                      ? '（两边都改过）'
                      : c.kind === 'remote-only'
                        ? '（只在 Notion 有）'
                        : '（Notion 里没有了）'}
                  </span>
                </p>
                {c.kind === 'both-changed' && c.local && c.remote && (
                  <>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted">
                      本地：{c.local.content}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted">
                      Notion：{c.remote.content}
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={() => {
                          updateMemory(c.local!.id, {
                            title: c.remote!.title,
                            content: c.remote!.content,
                            tags: c.remote!.tags,
                          })
                          setNotionConflicts((list) =>
                            (list ?? []).filter((x) => x !== c),
                          )
                        }}
                        className="rounded-full bg-accent px-3 py-1 text-[11px] text-white"
                      >
                        用 Notion 的
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            await pushToNotion(notionCfg, [c.local!])
                            setNotionConflicts((list) =>
                              (list ?? []).filter((x) => x !== c),
                            )
                          } catch (e) {
                            setNotionMsg(`推送失败：${(e as Error).message}`)
                          }
                        }}
                        className="glass rounded-full px-3 py-1 text-[11px] text-ink"
                      >
                        用本地的
                      </button>
                      <button
                        onClick={() =>
                          setNotionConflicts((list) =>
                            (list ?? []).filter((x) => x !== c),
                          )
                        }
                        className="text-[11px] text-muted"
                      >
                        忽略
                      </button>
                    </div>
                  </>
                )}
                {c.kind === 'remote-only' && c.remote && (
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={() => {
                        addMemory({
                          title: c.remote!.title,
                          content: c.remote!.content,
                          tags: c.remote!.tags,
                          kind: 'long',
                          source: 'notion',
                          notionPageId: c.remote!.notionPageId,
                        })
                        setNotionConflicts((list) =>
                          (list ?? []).filter((x) => x !== c),
                        )
                      }}
                      className="rounded-full bg-accent px-3 py-1 text-[11px] text-white"
                    >
                      收进本地
                    </button>
                    <button
                      onClick={() =>
                        setNotionConflicts((list) =>
                          (list ?? []).filter((x) => x !== c),
                        )
                      }
                      className="text-[11px] text-muted"
                    >
                      忽略
                    </button>
                  </div>
                )}
                {c.kind === 'local-deleted-remotely' && c.local && (
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={() =>
                        setNotionConflicts((list) =>
                          (list ?? []).filter((x) => x !== c),
                        )
                      }
                      className="rounded-full bg-accent px-3 py-1 text-[11px] text-white"
                    >
                      保留本地
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(`删除本地这条记忆「${c.local!.title || '未命名记忆'}」？`)) {
                          removeMemory(c.local!.id)
                          setNotionConflicts((list) =>
                            (list ?? []).filter((x) => x !== c),
                          )
                        }
                      }}
                      className="text-[11px] text-red-500"
                    >
                      删除本地
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {err && <div className="px-1 text-[11px] text-red-500">{err}</div>}

      {/* 搜索 + 分类筛选 */}
      <input
        value={kw}
        onChange={(e) => setKw(e.target.value)}
        placeholder="搜索标题 / 正文 / 标签…"
        className="w-full rounded-2xl border border-line bg-white/40 px-4 py-2.5 text-sm text-ink outline-none placeholder:text-muted focus:border-accent"
      />
      <div className="flex gap-2">
        {KIND_FILTERS.map((f) => {
          const active = f.id === kind
          return (
            <button
              key={f.id}
              onClick={() => setKind(f.id)}
              className={[
                'flex-1 rounded-full py-1.5 text-xs transition',
                active ? 'btn-primary' : 'glass text-muted',
              ].join(' ')}
            >
              {f.label}
            </button>
          )
        })}
      </div>

      {/* 列表 / 空状态 */}
      {list.length === 0 ? (
        <div className="glass rounded-3xl px-6 py-12 text-center">
          <div className="text-3xl">🌸</div>
          <p className="mt-3 text-sm text-muted">
            {memories.length === 0
              ? '还没有记忆，写下第一条吧～'
              : '没有匹配的记忆'}
          </p>
          {memories.length === 0 && (
            <button
              onClick={() => setEditing('new')}
              className="btn-primary mt-4 rounded-full px-5 py-2 text-sm"
            >
              写下第一条记忆
            </button>
          )}
        </div>
      ) : (
        <div className="max-h-[55vh] space-y-3 overflow-y-auto rounded-2xl px-0.5 py-1">
          {list.map((m) => (
            <MemoryCard
              key={m.id}
              item={m}
              onEdit={setEditing}
              onToggleStar={toggleStar}
              {...(kind === 'archived' ? { onRestore: restoreMemory } : {})}
            />
          ))}
        </div>
      )}

      {editing && (
        <MemoryEditor target={editing} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

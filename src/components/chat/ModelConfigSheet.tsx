import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApiStore } from '@/store/apiStore'
import { useChatStore } from '@/store/chatStore'
import { resolveSessionChannel, resolveSessionModel } from '@/lib/sessionChannel'
import { usePersonaStore } from '@/store/personaStore'
import { useSyncStore } from '@/store/syncStore'
import { listModels } from '@/api/llm'
import { useKeyboardAwareSheet } from '@/lib/keyboardSheet'
import { groupChannelsByHost } from '@/lib/channelGroups'

/** 每条渠道拉过的模型列表缓存在内存里，反复打开面板不重复请求。 */
const modelCache: Record<string, string[]> = {}

type Effort = 'off' | 'auto' | 'low' | 'medium' | 'high'
const EFFORT_LABEL: Record<Effort, string> = { off: '关闭', auto: '自动', low: '低', medium: '中', high: '高' }

/**
 * 聊天输入框模型胶囊点开的「配置」底部面板（仿顾祁砚）：
 * 渠道 / 模型 / 思考强度 / 显示名称 / 重置 / 完成。
 * 渠道和模型按窗口存：进了会话就只改当前窗口；空白新对话里改的是默认设置。
 * 不用 backdrop-filter：iOS 上整屏模糊层会拖慢合成（见 .drawer-panel 注释）。
 */
export default function ModelConfigSheet({ onClose }: { onClose: () => void }) {
  const { channels, activeId, setActive, updateChannel } = useApiStore()
  const globalChannel = channels.find((c) => c.id === activeId) ?? channels[0]
  // 当前窗口：有会话就是按窗口改；空白新对话（还没落库）改的是默认设置
  const sessions = useChatStore((s) => s.sessions)
  const sessionId = useChatStore((s) => s.activeId)
  const setSessionChannel = useChatStore((s) => s.setSessionChannel)
  const session = sessions.find((s) => s.id === sessionId)
  const perSession = !!session
  const channel = perSession ? resolveSessionChannel(session, channels, globalChannel) : globalChannel
  /** 本窗口实际用的模型；空白新对话里就是渠道自己的默认模型 */
  const currentModel = perSession ? resolveSessionModel(session, channel) : (channel?.model || '')
  const { persona, setPersona } = usePersonaStore()
  const workerUrl = useSyncStore((s) => s.config.workerUrl)
  const syncKey = useSyncStore((s) => s.config.syncKey)

  const [models, setModels] = useState<string[]>(channel ? modelCache[channel.id] || [] : [])
  const [loading, setLoading] = useState(false)
  const [loadErr, setLoadErr] = useState('')
  const [manual, setManual] = useState(false)

  // reloadTick 变了就跳过缓存重新拉（「刷新」按钮）
  const [reloadTick, setReloadTick] = useState(0)
  // 聚焦「显示名称」等输入框时把它滚到面板可视区中间（键盘适配）
  const sheetRef = useKeyboardAwareSheet<HTMLDivElement>()

  useEffect(() => {
    if (!channel) return
    setManual(false)
    setLoadErr('')
    const cached = modelCache[channel.id]
    if (cached && reloadTick === 0) {
      setModels(cached)
      return
    }
    let alive = true
    setLoading(true)
    listModels(channel, { workerUrl, syncKey })
      .then((list) => {
        const sorted = [...new Set(list)].sort((a, b) => a.localeCompare(b))
        modelCache[channel.id] = sorted
        if (alive) setModels(sorted)
      })
      .catch((e) => alive && setLoadErr((e as Error).message || '获取失败'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
    // 只在换渠道或点刷新时重新拉
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel?.id, reloadTick])

  function refreshModels() {
    if (!channel || loading) return
    delete modelCache[channel.id]
    setReloadTick((n) => n + 1)
  }

  const effort: Effort = persona.reasoning ? persona.reasoningEffort || 'auto' : 'off'
  function setEffort(v: Effort) {
    if (v === 'off') setPersona({ reasoning: false })
    else setPersona({ reasoning: true, reasoningEffort: v })
  }

  // 拉到了列表但当前模型不在里面 → 多半是渠道下架了
  const currentMissing = !!currentModel && models.length > 0 && !models.includes(currentModel)
  const options = currentModel && !models.includes(currentModel) ? [currentModel, ...models] : models
  const showInput = manual || (!loading && options.length === 0)

  /** 换渠道：按窗口改时只改当前窗口，模型回到新渠道的默认模型（照顾祁砚 switchProvider） */
  function pickChannel(id: string) {
    const next = channels.find((c) => c.id === id)
    if (!next) return
    if (perSession && session) setSessionChannel(session.id, next.id, next.model)
    else setActive(id)
  }

  /** 换模型：按窗口改时只改当前窗口存的模型，不动渠道记录（别的窗口不受影响） */
  function pickModel(value: string) {
    if (!channel) return
    if (perSession && session) setSessionChannel(session.id, channel.id, value.trim())
    else updateChannel(channel.id, { model: value.trim() })
  }

  const rowCls = 'flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5'
  const selectCls =
    'max-w-[60vw] appearance-none truncate bg-transparent pr-5 text-right text-[15px] text-ink outline-none'

  // 挂到 App 外壳上（留在输入框里会被它的层叠/模糊上下文困住）。外壳没有 transform，
  // fixed inset-0 会按整块布局视口铺、键盘弹出也不动 → 面板被键盘盖住。所以外层自己
  // 跟 App 外壳用同一套 --app-offset/--app-height（main.tsx 按 visualViewport 算的可见区），
  // 键盘弹出时整块收到键盘上沿；面板本身限高、内部可滚。
  const host = document.getElementById('bw-app-shell') || document.body
  return createPortal(
    <div
      className="bw-kb-sheet fixed inset-x-0 z-50 flex flex-col justify-end"
      style={{ top: 'var(--app-offset, 0px)', height: 'var(--app-height, 100dvh)' }}
      role="dialog"
      aria-label="配置"
    >
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div
        ref={sheetRef}
        className="bw-kb-sheet-panel relative mx-2 mb-[max(0.5rem,env(safe-area-inset-bottom))] max-h-[calc(100%-max(0.75rem,env(safe-area-inset-top))-0.5rem)] overflow-y-auto overscroll-contain rounded-[28px] px-4 pb-4 pt-2 shadow-2xl"
        style={{
          background: 'linear-gradient(var(--card-strong), var(--card-strong)), var(--bg-to)',
          border: '1px solid var(--card-border)',
        }}
      >
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-black/15" />
        <div className="mb-1 text-center text-[17px] font-semibold text-ink">配置</div>
        <div className="mb-3 text-center text-[12px] text-muted">
          {perSession ? '只对当前窗口生效' : '空白新对话：改的是默认设置'}
        </div>

        {!channel ? (
          <div className="rounded-2xl px-4 py-6 text-center text-sm text-muted" style={{ background: 'var(--card)' }}>
            还没有 API 渠道，先去 设置 → API 添加一条。
          </div>
        ) : (
          <div
            className="divide-y overflow-hidden rounded-2xl"
            style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderColor: 'var(--card-border)' }}
          >
            {channels.length > 1 && (
              <label className={rowCls}>
                <span className="shrink-0 text-[15px] text-ink">渠道</span>
                <span className="relative flex min-w-0 items-center">
                  <select className={selectCls} value={channel.id} onChange={(e) => pickChannel(e.target.value)}>
                    {groupChannelsByHost(channels).map((g) => {
                      const opts = g.items.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name || c.provider}
                        </option>
                      ))
                      return g.items.length > 1 ? (
                        <optgroup key={`g:${g.key}`} label={g.key}>
                          {opts}
                        </optgroup>
                      ) : (
                        opts
                      )
                    })}
                  </select>
                  <Chevron />
                </span>
              </label>
            )}

            <div className={rowCls}>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className="text-[15px] text-ink">模型</span>
                <button
                  type="button"
                  onClick={refreshModels}
                  disabled={loading}
                  aria-label="刷新模型列表"
                  className="rounded-full px-1.5 py-0.5 text-[15px] leading-none text-accent disabled:opacity-40"
                >
                  {loading ? '…' : '↻'}
                </button>
              </span>
              {showInput ? (
                <input
                  className="min-w-0 flex-1 bg-transparent text-right text-[16px] text-ink outline-none placeholder:text-muted"
                  value={currentModel}
                  placeholder={loadErr ? '列表获取失败，手动填写' : '填写模型名'}
                  onChange={(e) => pickModel(e.target.value)}
                />
              ) : loading ? (
                <span className="text-[13px] text-muted">获取模型中…</span>
              ) : (
                <span className="relative flex min-w-0 items-center">
                  <select
                    className={selectCls}
                    value={currentModel}
                    onChange={(e) => {
                      if (e.target.value === '__manual') setManual(true)
                      else pickModel(e.target.value)
                    }}
                  >
                    {options.map((m) => (
                      <option key={m} value={m}>
                        {m === currentModel && currentMissing ? `${m}（列表里没有了）` : m}
                      </option>
                    ))}
                    <option value="__manual">手动填写…</option>
                  </select>
                  <Chevron />
                </span>
              )}
            </div>

            {(currentMissing || (loadErr && !loading)) && (
              <div className="px-4 py-2 text-[12px] leading-snug text-muted">
                {currentMissing
                  ? `当前模型「${currentModel}」已不在渠道列表里，可能下架了，换一个吧。`
                  : `列表获取失败：${loadErr}`}
              </div>
            )}

            <label className={rowCls}>
              <span className="shrink-0 text-[15px] text-ink">思考强度</span>
              <span className="relative flex items-center">
                <select className={selectCls} value={effort} onChange={(e) => setEffort(e.target.value as Effort)}>
                  {(Object.keys(EFFORT_LABEL) as Effort[]).map((k) => (
                    <option key={k} value={k}>
                      {EFFORT_LABEL[k]}
                    </option>
                  ))}
                </select>
                <Chevron />
              </span>
            </label>

            <label className={rowCls}>
              <span className="shrink-0 text-[15px] text-ink">显示名称</span>
              <input
                className="min-w-0 flex-1 bg-transparent text-right text-[16px] text-ink outline-none placeholder:text-muted"
                value={channel.displayName || ''}
                placeholder={currentModel || '模型名'}
                onChange={(e) => updateChannel(channel.id, { displayName: e.target.value })}
              />
            </label>
          </div>
        )}

        {channel && (
          <button
            type="button"
            className="mt-3 w-full rounded-2xl py-3.5 text-[15px] font-medium text-accent"
            style={{ background: 'var(--card)', border: '1px solid var(--card-border)' }}
            onClick={() => {
              updateChannel(channel.id, { displayName: '' })
              setPersona({ reasoning: false, reasoningEffort: 'auto' })
              // 按窗口改时，重置也把本窗口的渠道/模型覆盖清掉，回到全局默认
              if (perSession && session) setSessionChannel(session.id, undefined, undefined)
              setManual(false)
            }}
          >
            重置为默认设置
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full rounded-2xl py-3.5 text-[15px] font-medium text-white shadow"
          style={{ background: '#2a2a2a' }}
        >
          完成
        </button>
      </div>
    </div>,
    host,
  )
}

function Chevron() {
  return (
    <svg
      className="pointer-events-none absolute right-0 h-3.5 w-3.5 text-ink"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M5 6l3-3 3 3M5 10l3 3 3-3" />
    </svg>
  )
}

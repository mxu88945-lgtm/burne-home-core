import { errorStatus } from '@/api/tokenBudget'

type ChatLikeMessage = { role: 'me' | 'companion'; text: string; failed?: boolean }

export function isFailedTransportMessage(message: ChatLikeMessage): boolean {
  if (message.role !== 'companion') return false
  return /^\s*[（(]?\s*消息没送到\s*[：:]?[\s\S]*(?:requires\s+more\s+credits|fewer\s+max_tokens|HTTP\s+4\d\d|HTTP\s+5\d\d)/i.test(
    message.text,
  )
}

/** 主聊天失败气泡的固定开头（新旧两种文案都以它开头） */
export const FAILED_REPLY_PREFIX = '（这条没接上：'

/**
 * 0.8.1：是不是「失败占位」气泡——不管是带 failed 标记的，还是更早版本只留下文案、标记丢了的。
 * 这类气泡只给她看，绝不能当成他说过的话发回模型、写进连续性档案或记忆提取。
 */
export function isErrorPlaceholder(message: ChatLikeMessage): boolean {
  if (message.role !== 'companion') return false
  if (message.failed) return true
  const text = message.text.trimStart()
  return text.startsWith(FAILED_REPLY_PREFIX) || isFailedTransportMessage(message)
}

/** 从报错里认出 HTTP 状态码：优先 ProviderHttpError.status，其次文案里的 HTTP 4xx/5xx */
function statusOf(err: unknown, raw: string): number | undefined {
  const s = errorStatus(err) ?? (err as { status?: unknown } | null)?.status
  if (typeof s === 'number' && s >= 100 && s < 600) return s
  const m = raw.match(/\b(?:HTTP|status|code)\s*[:：]?\s*([45]\d\d)\b/i) || raw.match(/^\s*([45]\d\d)\b/)
  return m ? Number(m[1]) : undefined
}

export const FRIENDLY_403 = '中转站拒绝了这次请求（403），多半是这个模型/分组暂时不可用或 key 权限不够，可换个模型或稍后重试'

/**
 * 0.8.1：把中转站/渠道的常见报错翻成她看得懂的中文；raw 保留原文（气泡下方小字显示）。
 * 认不出的原样返回（friendly = 原文，raw 为空，避免同一句显示两遍）。
 */
export function describeChatError(err: unknown): { friendly: string; raw: string } {
  const raw = String((err as Error | null)?.message ?? (typeof err === 'string' ? err : '') ?? '').trim()
  const status = statusOf(err, raw)
  const t = raw.toLowerCase()
  let friendly = ''
  if (status === 403 || /upstream access forbidden|forbidden|access denied|permission denied|无权|拒绝访问/.test(t)) {
    friendly = FRIENDLY_403
  } else if (status === 401 || /unauthori[sz]ed|invalid[_ ]api[_ ]key|incorrect api key|无效的令牌|令牌.*(无效|过期)/.test(t)) {
    friendly = 'key 无效或已过期（401），去设置里检查一下这个渠道的 key'
  } else if (/insufficient[_ ]quota|requires more credits|quota exceeded|余额不足|额度不足|credit/.test(t) || status === 402) {
    friendly = '账户额度/余额不够了，充值或换个渠道再试'
  } else if (status === 429 || /rate limit|too many requests|请求过于频繁/.test(t)) {
    friendly = '请求太频繁或被限流了（429），稍等一会儿再重试'
  } else if (/no available channel|无可用渠道|model.*(not found|does not exist|not exist)|模型不存在/.test(t) || status === 404) {
    friendly = '中转站找不到这个模型或没有可用渠道，换个模型试试'
  } else if ((status && status >= 500) || /bad gateway|service unavailable|gateway timeout|overloaded|internal server error/.test(t)) {
    friendly = `中转站或上游暂时出问题了${status ? `（${status}）` : ''}，稍后重试或换个模型`
  } else if (/failed to fetch|load failed|networkerror|network error|timed? ?out|超时|网络/.test(t)) {
    friendly = '网络没连上（可能信号不好或切到了后台），稍后重试'
  }
  if (!friendly) return { friendly: raw || '连接中断', raw: '' }
  return { friendly, raw: raw === friendly ? '' : raw }
}

/** 失败气泡正文：友好说明 + 去哪里重新生成（••• 打开的操作条里） */
export function failedReplyText(friendly: string): string {
  return `${FAILED_REPLY_PREFIX}${friendly || '连接中断'}。点 ••• 里的「重新生成」再试一次）`
}

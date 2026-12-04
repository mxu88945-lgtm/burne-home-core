/**
 * 按窗口（会话）解析实际用的渠道 / 模型（照顾祁砚 v162 的做法）：
 * 会话自己选了就用它的；没选（老对话）就跟随全局激活渠道；
 * 选的渠道被删了也回落到全局激活渠道，不报错、不丢对话。
 */

import type { ApiChannel } from '@/store/apiStore'
import type { ChatSession } from '@/store/chatStore'

/** 本窗口实际用的渠道：会话有选就用它的，没选或渠道已删就跟随全局激活渠道 */
export function resolveSessionChannel(
  session: ChatSession | undefined,
  channels: ApiChannel[],
  active: ApiChannel | undefined,
): ApiChannel | undefined {
  const picked = session?.channelId ? channels.find((c) => c.id === session.channelId) : undefined
  return picked ?? active ?? channels[0]
}

/** 本窗口实际用的模型：会话有选就用它的，否则用渠道自己的默认模型 */
export function resolveSessionModel(
  session: ChatSession | undefined,
  channel: ApiChannel | undefined,
): string {
  return session?.model?.trim() || channel?.model || ''
}

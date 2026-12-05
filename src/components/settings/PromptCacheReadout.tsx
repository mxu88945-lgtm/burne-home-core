import { useEffect, useState } from 'react'
import { formatPromptUsage, readPromptUsage, subscribePromptUsage } from '@/lib/promptUsage'

/** 0.8.0：主聊天最近一次请求的输入 token 与缓存命中（从接口返回的 usage 读） */
export default function PromptCacheReadout() {
  const [record, setRecord] = useState(readPromptUsage)
  useEffect(() => subscribePromptUsage(() => setRecord(readPromptUsage())), [])
  return (
    <div className="glass rounded-2xl p-4 mt-3">
      <div className="text-sm font-medium">提示词缓存</div>
      <div className="mt-1 text-sm">{formatPromptUsage(record)}</div>
      <div className="mt-1 text-xs opacity-60">
        主聊天的人设和固定规则每轮不变，时间、状态、记忆召回接在你最新一条消息后面发出，方便渠道命中缓存、省钱提速。Claude 模型会自动打缓存标记；渠道不认会自动去掉。
      </div>
    </div>
  )
}

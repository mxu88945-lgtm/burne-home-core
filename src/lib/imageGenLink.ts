/**
 * 生图渠道「关联聊天渠道」解析。
 *
 * 画图渠道可以不手填地址/Key，而是选一条「设置 → API · 模型」里已有的聊天渠道：
 * 只存那条渠道的 id（linkedApiId），用的时候现取它的 baseUrl / apiKey / 接口类型 / Worker 中转——
 * 实时引用、不复制，聊天渠道改了 Key 这里自动跟着变；Key 不会被抄进生图配置。
 * linkedApiId 为空 = 「自定义」，完全照旧用画图渠道自己手填的字段。
 */

import type { ApiChannel } from '@/store/apiStore'
import type { ImageGenConfig } from '@/store/imageGenStore'

export interface ResolvedImageGen {
  /** 实际拿去请求的配置（关联时 baseUrl/apiKey/viaWorker 来自聊天渠道） */
  config: ImageGenConfig
  /** 关联到的聊天渠道（自定义时为空） */
  linked?: ApiChannel
  /** 选了关联但那条聊天渠道已被删除 */
  missing: boolean
}

export function resolveImageGenConfig(
  cfg: ImageGenConfig,
  apiChannels: ApiChannel[],
): ResolvedImageGen {
  const linkId = cfg.linkedApiId?.trim()
  if (!linkId) return { config: cfg, missing: false }
  const linked = apiChannels.find((c) => c.id === linkId)
  if (!linked) {
    // 关联的渠道没了：不偷偷回退到旧手填 Key，给空 Key 让调用方提示
    return { config: { ...cfg, baseUrl: '', apiKey: '', viaWorker: false }, missing: true }
  }
  return {
    config: {
      ...cfg,
      baseUrl: linked.baseUrl,
      apiKey: linked.apiKey,
      // 聊天渠道本身走 Worker 就跟着走；没走的也允许这里单独勾
      viaWorker: !!linked.viaWorker || cfg.viaWorker,
    },
    linked,
    missing: false,
  }
}

/** 解析后能不能发起生成；不能时返回给她看的原因 */
export function imageGenBlocker(r: ResolvedImageGen): string {
  if (r.missing) return '关联的聊天渠道已被删除，请在「设置 → 生成图片」重新选一个'
  if (r.linked?.provider === 'anthropic') return `「${r.linked.name}」是 Anthropic 接口，不能出图，换一条 OpenAI 兼容渠道`
  if (!r.config.apiKey.trim() && !r.config.viaWorker) return '请先在「设置 → 生成图片」配置文生图渠道'
  return ''
}

/** 选择器里显示的名字 */
export function apiChannelLabel(c: ApiChannel): string {
  return c.name?.trim() || c.displayName?.trim() || c.model?.trim() || '未命名渠道'
}

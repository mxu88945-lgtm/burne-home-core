import type { CSSProperties } from 'react'

/**
 * 聊天背景图那一层的样式（聊天页和外观页的实时预览共用，保证两边一模一样）。
 *
 * 0.8.5：「模糊」滑块（0~20px）就是壁纸唯一的模糊来源，0 = 清晰。
 * 0.8.4 之前她滑块是 11px、照片却是清楚的：iOS WebKit 对没合成层的 position:fixed 元素会把 CSS filter 直接丢掉
 * （0.8.4 加了 transform: scale 之后模糊才出来，正好对上）。所以这里固定给它 translateZ(0) 让它自成合成层，
 * 并写上 -webkit-filter。不再放大、不再有磨砂信笺专用的强制模糊和白纱。
 */
export function chatWallpaperStyle(
  src: string,
  fit: 'cover' | 'contain' | string,
  opacity: number,
  blur: number,
): CSSProperties {
  const b = Math.max(0, Number(blur) || 0)
  const filter = b ? `blur(${b}px)` : undefined
  return {
    backgroundImage: `url(${src})`,
    backgroundSize: fit === 'contain' ? 'contain' : 'cover',
    opacity,
    filter,
    WebkitFilter: filter,
    transform: 'translateZ(0)',
    WebkitTransform: 'translateZ(0)',
  } as CSSProperties
}

/** 磨砂信笺里要贴预糊壁纸的信纸（他的 + 她的 Réponse） */
export const FROST_CARD_SELECTOR = '.bw-chat-messages .archive-frostnote .archive-body'

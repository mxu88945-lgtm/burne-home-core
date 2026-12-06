import { useRef } from 'react'
import { useThemeStore } from '@/store/themeStore'
import { useChatPrefsStore } from '@/store/chatPrefsStore'
import { ARCHIVE_THEMES, FLAT_GQ_THEMES } from '@/lib/chatThemeSets'
import { chatWallpaperStyle, FROST_CARD_SELECTOR } from '@/lib/chatWallpaper'
import { useFrostFallback } from '@/lib/frostFallback'
import { renderRichText } from '@/lib/richText'

/**
 * 0.8.5 外观 → 聊天背景的实时预览（照惟境那种）：圆角小窗里铺当前壁纸，
 * 显影 / 压暗 / 模糊 / 铺法直接套用（和聊天页同一个 chatWallpaperStyle），
 * 再放一张「他」的信 + 一条「你」的回复，用当前主题的真实样式（同一套 class），滑块一动就变。
 * 磨砂信笺下也走同一个预糊壁纸兜底，所以手机上看到的磨砂和聊天页一致。
 */
export default function ChatBgPreview({
  src,
  fit,
  opacity,
  dim,
  blur,
}: {
  src: string | null | undefined
  fit: 'cover' | 'contain'
  opacity: number
  dim: number
  blur: number
}) {
  const theme = useThemeStore((s) => s.theme)
  const flat = useChatPrefsStore((s) => s.chatStyle) === 'flat'
  const rootRef = useRef<HTMLDivElement>(null)
  const wallRef = useRef<HTMLDivElement>(null)
  useFrostFallback({
    enabled: theme === 'frostnote' && !!src,
    src,
    fit,
    opacity,
    dim,
    rootRef,
    wallpaperRef: wallRef,
    selector: FROST_CARD_SELECTOR,
  })

  const archived = ARCHIVE_THEMES.has(theme)
  const gqFlat = FLAT_GQ_THEMES.has(theme)
  const row = (me: boolean, text: string) => (
    <div
      className={[
        'bw-message',
        me ? 'bw-message-me' : 'bw-message-companion',
        archived ? `archive-row archive-${theme}${me ? ' user' : ''}` : '',
        gqFlat ? `gq-flat gq-${theme}${me ? ' user' : ''}` : '',
        flat ? 'flex flex-col' : 'flex items-start gap-2',
        !flat && me ? 'flex-row-reverse' : '',
      ].join(' ')}
    >
      <div
        className={
          flat || archived || gqFlat
            ? `bw-message-body flex w-full min-w-0 flex-col ${me ? 'items-end' : ''}`
            : `bw-message-body flex min-w-0 max-w-[78%] flex-col ${me ? 'items-end' : 'items-start'}`
        }
      >
        <div
          className={archived ? 'archive-body' : gqFlat ? 'bubble' : [
            'bw-message-bubble max-w-full overflow-hidden text-sm leading-relaxed [overflow-wrap:anywhere]',
            flat ? 'text-ink' : me ? 'btn-primary rounded-2xl rounded-br-md px-4 py-2.5' : 'glass rounded-2xl rounded-bl-md px-4 py-2.5 text-ink',
          ].join(' ')}
        >
          <div className={`bw-message-content [overflow-wrap:anywhere]${archived ? ' bubble message-plain-text' : ''}`}>
            {renderRichText(text)}
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div
      ref={rootRef}
      className="bw-chatbg-preview app-bg relative isolate overflow-hidden rounded-2xl"
      style={{ border: '1px solid var(--card-border)' }}
      data-testid="chat-bg-preview"
    >
      {src ? (
        <>
          <div
            ref={wallRef}
            className="chat-wallpaper-photo pointer-events-none absolute -inset-3 z-0 bg-center bg-no-repeat"
            style={chatWallpaperStyle(src, fit, opacity, blur)}
          />
          {dim > 0 && <div className="pointer-events-none absolute inset-0 z-0 bg-black" style={{ opacity: dim }} />}
        </>
      ) : (
        <div ref={wallRef} className="pointer-events-none absolute inset-0 z-0" />
      )}
      <div className="bw-chat-messages pointer-events-none relative z-10 max-h-[340px] space-y-3 overflow-hidden px-3 pb-4 pt-9">
        {row(false, '他把伞往你那边偏了偏。「冷不冷？」')}
        {row(true, '「还好，你肩膀都湿了。」')}
      </div>
      <div className="pointer-events-none absolute left-3 top-2.5 z-20 rounded-full bg-black/35 px-2 py-0.5 text-[10px] tracking-wide text-white">
        当前主题 · 实时预览
      </div>
    </div>
  )
}

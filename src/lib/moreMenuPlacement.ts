/**
 * 0.8.1：「更多」浮层的位置。以前只拿视口底边判断，最后几条消息的浮层落在底部输入栏后面
 * （她只看到「重新生成」露出一点头）。现在以输入栏的上沿当「地板」：下面放不下就翻到按钮上方。
 */
export function placeMoreMenu(
  anchor: { left: number; top: number; bottom: number },
  view: { width: number; height: number; floorY?: number | null },
  menu: { width: number; height: number },
  gap = 4,
  margin = 8,
): { x: number; y: number; up: boolean } {
  const x = Math.min(Math.max(anchor.left, margin), Math.max(margin, view.width - menu.width - margin))
  const floor = Math.min(view.height, view.floorY && view.floorY > 0 ? view.floorY : view.height) - margin
  const below = anchor.bottom + gap
  if (below + menu.height <= floor) return { x, y: below, up: false }
  return { x, y: Math.max(margin, anchor.top - menu.height - gap), up: true }
}

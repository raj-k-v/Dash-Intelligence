export function getRecentMenuPosition(anchor, menu, viewport, gap = 8, padding = 8) {
  const width = Math.min(menu.width, Math.max(0, viewport.width - padding * 2));
  const height = Math.min(menu.height, Math.max(0, viewport.height - padding * 2));
  const opensRight = anchor.right + gap + width <= viewport.width - padding;
  const requestedLeft = opensRight ? anchor.right + gap : anchor.left - width - gap;
  const left = Math.min(viewport.width - width - padding, Math.max(padding, requestedLeft));
  const fitsBelow = anchor.top + height <= viewport.height - padding;
  const requestedTop = fitsBelow ? anchor.top : anchor.bottom - height;
  const top = Math.min(viewport.height - height - padding, Math.max(padding, requestedTop));
  return {left, top};
}

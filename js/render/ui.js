// Small canvas drawing helpers shared by the screens (all in logical units).

const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function drawText(
  ctx,
  text,
  x,
  y,
  { size = 24, color = '#e8ecf4', align = 'center', weight = 700, baseline = 'middle', shadow = true } = {}
) {
  ctx.font = `${weight} ${size}px ${FONT_STACK}`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (shadow) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillText(text, x + size * 0.04, y + size * 0.06);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export function fillVerticalGradient(ctx, x, y, width, height, top, bottom) {
  const gradient = ctx.createLinearGradient(0, y, 0, y + height);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);
}

export function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

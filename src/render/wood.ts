import type { Dir } from '../core/types.js';

/** 生成圆角矩形的路径 */
export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * 绘制一根木条。(x, y) 是木条左上角的位置，w、h 是宽和高。
 * 用线性渐变和几条木纹模拟木色，避免离屏画布和纹理图案在部分真机上不兼容。
 */
export function drawPiece(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pull: Dir,
): void {
  const horizontal = pull === 'left' || pull === 'right';
  const long = horizontal ? w : h;
  const short = horizontal ? h : w;
  const radius = Math.min(8, short / 2);
  const sign = pull === 'right' || pull === 'down' ? 1 : -1;

  ctx.save();
  // 投影
  ctx.fillStyle = 'rgba(40, 24, 10, 0.35)';
  roundRectPath(ctx, x + 2, y + 4, w, h, radius);
  ctx.fill();

  ctx.translate(x, y);
  if (!horizontal) {
    // 纵向木条：旋转画布，让渐变和木纹沿木条的长轴方向
    ctx.rotate(Math.PI / 2);
    ctx.translate(0, -w);
  }

  // 木条本体
  const wood = ctx.createLinearGradient(0, 0, 0, short);
  wood.addColorStop(0, '#e8c28d');
  wood.addColorStop(0.5, '#dcae73');
  wood.addColorStop(1, '#c68f50');
  ctx.fillStyle = wood;
  roundRectPath(ctx, 0, 0, long, short, radius);
  ctx.fill();
  ctx.strokeStyle = 'rgba(92, 56, 24, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 木纹和两端的截面
  ctx.save();
  roundRectPath(ctx, 0, 0, long, short, radius);
  ctx.clip();
  ctx.strokeStyle = 'rgba(120, 74, 34, 0.25)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const gy = short * (0.26 + i * 0.22);
    ctx.beginPath();
    ctx.moveTo(6, gy);
    ctx.bezierCurveTo(long * 0.35, gy - 2, long * 0.65, gy + 2, long - 6, gy);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(120, 74, 34, 0.35)';
  ctx.fillRect(0, 0, 4, short);
  ctx.fillRect(long - 4, 0, 4, short);
  ctx.restore();

  // 一侧的高光
  ctx.fillStyle = 'rgba(255, 245, 220, 0.22)';
  roundRectPath(ctx, 4, 3, long - 8, short * 0.3, radius);
  ctx.fill();

  // 指向抽出方向的箭头（随木条尺寸缩放，避免大网格小格子里溢出木条）
  const cx = long / 2;
  const cy = short / 2;
  const arrow = 'rgba(78, 46, 16, 0.7)';
  const k = Math.min(1, long / 26);
  ctx.strokeStyle = arrow;
  ctx.fillStyle = arrow;
  ctx.lineWidth = Math.max(1, 2 * k);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - sign * 10 * k, cy);
  ctx.lineTo(cx + sign * 3 * k, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + sign * 12 * k, cy);
  ctx.lineTo(cx + sign * 3 * k, cy - 5 * k);
  ctx.lineTo(cx + sign * 3 * k, cy + 5 * k);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

import type { Rect } from '../core/types.js';
import { roundRectPath } from './wood.js';

/** 圆角矩形路径统一从这里引用，其他绘制基元也依赖它 */
export { roundRectPath };

/** 全局配色 */
export const COLOR = {
  paper: '#f3e7d3',
  ink: '#4a3728',
  inkSoft: '#8a7663',
  boardLine: 'rgba(255, 235, 205, 0.2)',
  btnFill: '#fffaf0',
  btnFillDisabled: '#e6d9c6',
  btnBorder: '#c9b29c',
  btnTextDisabled: '#b3a290',
  panel: 'rgba(43, 33, 24, 0.55)',
  card: '#fffaf0',
  star: '#e5a33b',
  starEmpty: '#d8c9b4',
  primary: '#b5802f',
  primaryText: '#fffaf0',
  cell: '#fdf5e6',
  cellLocked: '#e6d9c6',
  homeCard: '#f8ecd6',
  homeCardBorder: '#c9a87a',
  homeCardLine: 'rgba(122, 90, 55, 0.18)',
  seal: '#b23a2e',
  sealText: '#fff6ea',
  futureFill: '#eadcc6',
  futureBorder: '#bfae95',
};

/** 全局字体 */
export const FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

/** 绘制一行文字，(x, y) 是文字的基线中点所在位置 */
export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = 'center',
  weight: 'normal' | 'bold' = 'normal',
): void {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

/** 绘制一个次要按钮；不可用时整体变灰 */
export function drawButton(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  text: string,
  enabled: boolean,
  size = 15,
): void {
  roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
  ctx.fillStyle = enabled ? COLOR.btnFill : COLOR.btnFillDisabled;
  ctx.fill();
  ctx.strokeStyle = enabled ? COLOR.btnBorder : COLOR.btnFillDisabled;
  ctx.lineWidth = 1;
  ctx.stroke();
  drawText(ctx, text, r.x + r.w / 2, r.y + r.h / 2, size, enabled ? COLOR.ink : COLOR.btnTextDisabled);
}

/** 绘制一个主按钮 */
export function drawPrimaryButton(ctx: CanvasRenderingContext2D, r: Rect, text: string): void {
  roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
  ctx.fillStyle = COLOR.primary;
  ctx.fill();
  drawText(ctx, text, r.x + r.w / 2, r.y + r.h / 2, 16, COLOR.primaryText);
}

/** 绘制一行三颗星，filled 是点亮的数量，spacing 是相邻两颗星的间距 */
export function drawStars(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  filled: number,
  spacing: number,
  align: 'center' | 'right',
  radius = 10,
): void {
  for (let i = 0; i < 3; i++) {
    const offset = (i - 1) * spacing;
    const x = align === 'center' ? cx + offset : cx - (2 - i) * spacing;
    drawStar(ctx, x, cy, radius, i < filled);
  }
}

/** 绘制一颗五角星，r 是外接圆半径 */
export function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  filled: boolean,
): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? r : r * 0.45;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = filled ? COLOR.star : COLOR.starEmpty;
  ctx.fill();
}

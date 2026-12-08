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

/** 可以重复生成同一串随机数的生成器，保证每次生成的木纹相同 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 生成横向纹理的木纹图案，不需要图片素材。
 * base 是底色，grain 是纹理的颜色，seed 决定纹理的样子。
 */
export function createWoodPattern(
  ctx: CanvasRenderingContext2D,
  base: string,
  grain: string,
  seed: number,
): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const t = tile.getContext('2d');
  if (t === null) return null;

  const rand = mulberry32(seed);
  t.fillStyle = base;
  t.fillRect(0, 0, 128, 128);
  t.strokeStyle = grain;
  t.lineCap = 'round';
  for (let i = 0; i < 48; i++) {
    const y = rand() * 128;
    t.globalAlpha = 0.06 + rand() * 0.2;
    t.lineWidth = 0.6 + rand() * 1.4;
    t.beginPath();
    t.moveTo(-4, y);
    t.bezierCurveTo(
      32,
      y + (rand() - 0.5) * 10,
      96,
      y + (rand() - 0.5) * 10,
      132,
      y + (rand() - 0.5) * 4,
    );
    t.stroke();
  }
  t.globalAlpha = 1;
  return ctx.createPattern(tile, 'repeat');
}

/**
 * 绘制一根木条。(x, y) 是木条左上角的位置，w、h 是宽和高。
 * 纹理沿木条的长轴方向，木条中间的箭头指向抽出方向。
 */
export function drawPiece(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pull: Dir,
  wood: CanvasPattern | null,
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
    // 纵向木条：旋转画布，让纹理沿木条的长轴方向
    ctx.rotate(Math.PI / 2);
    ctx.translate(0, -w);
  }

  // 木条本体
  ctx.fillStyle = wood ?? '#e0b273';
  roundRectPath(ctx, 0, 0, long, short, radius);
  ctx.fill();
  ctx.strokeStyle = 'rgba(92, 56, 24, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 两端的截面
  ctx.save();
  roundRectPath(ctx, 0, 0, long, short, radius);
  ctx.clip();
  ctx.fillStyle = 'rgba(120, 74, 34, 0.35)';
  ctx.fillRect(0, 0, 4, short);
  ctx.fillRect(long - 4, 0, 4, short);
  ctx.restore();

  // 一侧的高光：横向木条在上方，纵向木条因为画布旋转而落在右侧
  ctx.fillStyle = 'rgba(255, 245, 220, 0.22)';
  roundRectPath(ctx, 4, 3, long - 8, short * 0.3, radius);
  ctx.fill();

  // 指向抽出方向的箭头
  const cx = long / 2;
  const cy = short / 2;
  const arrow = 'rgba(78, 46, 16, 0.7)';
  ctx.strokeStyle = arrow;
  ctx.fillStyle = arrow;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - sign * 10, cy);
  ctx.lineTo(cx + sign * 4, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + sign * 12, cy);
  ctx.lineTo(cx + sign * 4, cy - 5);
  ctx.lineTo(cx + sign * 4, cy + 5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * 绘制一帧锁体所需的状态，以及画在三维视图上的提示箭头。
 * 锁体本身由 WebGL 渲染器绘制（见 gl.ts），这里只有与画布相关的小工具。
 */
import { project, type Camera, type Viewport } from './camera.js';
import { AXIS_VEC, type BurrPieceDef, type Sign, type Vec3 } from './types.js';

/** 木条在动画中的姿态 */
export interface PiecePose {
  /** 沿长轴的位移（网格单位，可为小数），正值朝坐标增大的一端 */
  readonly offset: number;
  /** 不透明度，0 到 1 */
  readonly alpha: number;
}

/** 绘制一帧锁体所需的全部状态 */
export interface LockView {
  /** 网格边长 */
  readonly size: number;
  /** 本关的全部木条 */
  readonly pieces: readonly BurrPieceDef[];
  /** 已移除木条的编号 */
  readonly removed: ReadonlySet<number>;
  /** 正在动画中的木条；未列出的木条 offset=0、alpha=1 */
  readonly poses: ReadonlyMap<number, PiecePose>;
  /** 提示高亮的木条编号，null 表示没有提示 */
  readonly hintId: number | null;
  /** 提示木条的抽出方向，null 表示没有提示 */
  readonly hintDir: Sign | null;
  /** 提示脉冲，0 到 1 */
  readonly hintPulse: number;
  /** 挡住别人的木条编号；没有时为空 */
  readonly blockIds: readonly number[];
  /** 挡路高亮的脉冲，0 到 1 */
  readonly blockPulse: number;
}

/** 木条颜色，按木条编号取模使用 */
export const PIECE_COLORS: readonly string[] = [
  '#d9b27c', // 浅枫木
  '#b98548', // 柚木
  '#a66c48', // 樱桃木
  '#8b4a2b', // 酸枝
  '#6e472b', // 胡桃木
  '#5a3524', // 紫檀
  '#c49a62', // 榉木
  '#9c5535', // 红花梨
];

/** 木条编号对应的木色 */
export function pieceColor(id: number): string {
  return PIECE_COLORS[id % PIECE_COLORS.length];
}

/** 木条占据的体素范围 */
export function pieceBounds(piece: BurrPieceDef): { min: Vec3; max: Vec3 } {
  const first = piece.cells[0];
  const min: Vec3 = { x: first.x, y: first.y, z: first.z };
  const max: Vec3 = { x: first.x, y: first.y, z: first.z };
  for (const c of piece.cells) {
    min.x = Math.min(min.x, c.x);
    min.y = Math.min(min.y, c.y);
    min.z = Math.min(min.z, c.z);
    max.x = Math.max(max.x, c.x);
    max.y = Math.max(max.y, c.y);
    max.z = Math.max(max.z, c.z);
  }
  return { min, max };
}

/** 提示箭头伸出的长度，单位是网格单位 */
const ARROW_LENGTH = 1.25;

/**
 * 在提示木条朝抽出方向的一端画一个箭头。
 * 箭头从端面中心沿抽出方向伸出，亮度随提示脉冲起伏。
 */
export function drawHintArrow(
  ctx: CanvasRenderingContext2D,
  view: LockView,
  camera: Camera,
  vp: Viewport,
): void {
  if (view.hintId === null || view.hintDir === null) return;
  const piece = view.pieces.find((p) => p.id === view.hintId);
  if (piece === undefined || view.removed.has(piece.id)) return;

  const { min, max } = pieceBounds(piece);
  const axis = AXIS_VEC[piece.axis];
  const dir = view.hintDir;
  // 展开视图里木条已经沿长轴错开，起点要跟着位移走
  const offset = view.poses.get(piece.id)?.offset ?? 0;
  // 起点在木条截面中心
  const start: Vec3 = {
    x: (min.x + max.x + 1) / 2,
    y: (min.y + max.y + 1) / 2,
    z: (min.z + max.z + 1) / 2,
  };
  // 再挪到朝抽出方向的那一端的端面上：体素占 [min, max+1]
  start[piece.axis] = (dir > 0 ? max[piece.axis] + 1 : min[piece.axis]) + offset + dir * 0.12;
  const end: Vec3 = {
    x: start.x + axis.x * dir * ARROW_LENGTH,
    y: start.y + axis.y * dir * ARROW_LENGTH,
    z: start.z + axis.z * dir * ARROW_LENGTH,
  };

  const a = project(start, camera, view.size, vp);
  const b = project(end, camera, view.size, vp);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return;
  const ux = dx / len;
  const uy = dy / len;

  // 箭杆宽度和箭头大小都跟着视口缩放走
  const width = Math.max(2, vp.scale * 0.2 * camera.zoom);
  const head = width * 2.6;
  const half = width * 1.7;

  ctx.save();
  ctx.globalAlpha = 0.6 + 0.4 * view.hintPulse;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 先画深色描边，再画亮色本体，保证在浅色和深色木头上都看得清
  for (const pass of [0, 1]) {
    const grow = pass === 0 ? 1.8 : 0;
    ctx.strokeStyle = pass === 0 ? 'rgba(74, 42, 10, 0.85)' : '#ffd76a';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = width + grow;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x - ux * head * 0.6, b.y - uy * head * 0.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(b.x + ux * grow, b.y + uy * grow);
    ctx.lineTo(b.x - ux * head - uy * (half + grow), b.y - uy * head + ux * (half + grow));
    ctx.lineTo(b.x - ux * head + uy * (half + grow), b.y - uy * head - ux * (half + grow));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

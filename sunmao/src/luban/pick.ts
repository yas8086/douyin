import { screenRay, type Camera, type Viewport } from './camera.js';
import { collectFaces } from './mesh.js';
import type { LockView } from './render.js';
import { axisCoord, type BurrPieceDef, type Sign, type Voxel } from './types.js';

/** 拾取结果 */
export interface PickResult {
  /** 命中木条的编号 */
  readonly pieceId: number;
  /** 命中的体素（未位移的网格坐标） */
  readonly cell: Voxel;
  /** 按命中体素在长轴上的位置决定的抽出方向 */
  readonly dir: Sign;
}

/** 不透明度低于这个值的面不参与拾取 */
const MIN_PICK_ALPHA = 0.05;

/** 命中点允许超出面边界的容差，避免边界上的点击落空 */
const EDGE_EPS = 1e-9;

/**
 * 从屏幕上的一个点发出视线，找出最先碰到的面，返回木条、命中体素与抽出方向。
 * 面列表与渲染时完全一致，所以看到哪根木条就点中哪根。
 */
export function pickPiece(
  view: LockView,
  camera: Camera,
  size: number,
  vp: Viewport,
  x: number,
  y: number,
): PickResult | null {
  const { origin, dir } = screenRay(camera, size, vp, x, y);
  const faces = collectFaces(view);

  let nearest = Infinity;
  let hit: (typeof faces)[number] | null = null;
  for (const face of faces) {
    const alpha = view.poses.get(face.pieceId)?.alpha ?? 1;
    if (alpha < MIN_PICK_ALPHA) continue;
    // 面与视线平行时不会相交
    const along = dir[face.axis];
    if (Math.abs(along) < 1e-12) continue;
    // 面所在的平面与视线求交
    const low = face.corners[0];
    const high = face.corners[2];
    const t = (low[face.axis] - origin[face.axis]) / along;
    if (t <= 0 || t >= nearest) continue;
    const hx = origin.x + dir.x * t;
    const hy = origin.y + dir.y * t;
    const hz = origin.z + dir.z * t;
    if (
      hx < low.x - EDGE_EPS ||
      hx > high.x + EDGE_EPS ||
      hy < low.y - EDGE_EPS ||
      hy > high.y + EDGE_EPS ||
      hz < low.z - EDGE_EPS ||
      hz > high.z + EDGE_EPS
    ) {
      continue;
    }
    nearest = t;
    hit = face;
  }

  if (hit === null) return null;
  const piece = view.pieces.find((p) => p.id === hit.pieceId);
  if (piece === undefined) return null;
  return { pieceId: hit.pieceId, cell: hit.cell, dir: pullDirection(piece, hit.cell) };
}

/**
 * 按命中体素沿长轴的位置决定抽出方向：靠近哪一端就朝哪一端。
 * 以木条体素沿长轴的最小、最大坐标的中点为界，命中体素的坐标不小于中点时返回 1。
 */
export function pullDirection(piece: BurrPieceDef, cell: Voxel): Sign {
  let min = axisCoord(piece.cells[0], piece.axis);
  let max = min;
  for (const c of piece.cells) {
    const t = axisCoord(c, piece.axis);
    if (t < min) min = t;
    if (t > max) max = t;
  }
  const mid = (min + max) / 2;
  return axisCoord(cell, piece.axis) >= mid ? 1 : -1;
}

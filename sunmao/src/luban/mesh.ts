/**
 * 把锁体状态变成渲染用的三角网格。
 * 网格按体素逐面生成，遮挡交给深度缓冲；每个面带上四条棱的种类，
 * 着色时据此在凸棱处做倒角、在凹角和接缝处压暗。木纹按世界坐标连续生成，
 * 同一平面上相邻的面之间没有接缝，所以看不出体素格子。
 * 不依赖任何浏览器接口。
 */
import type { LockView } from './render.js';
import { AXIS_VEC, cellKey, type Axis, type Sign, type Vec3, type Voxel } from './types.js';

/** 棱的种类：0 与同根木条的相邻面平接，1 凸棱，2 凹角或两根木条的接缝 */
export type EdgeKind = 0 | 1 | 2;

/** 锁体上的一个外表面 */
export interface MeshFace {
  /** 所属木条的编号 */
  readonly pieceId: number;
  /** 该面所属的体素（未位移的网格坐标） */
  readonly cell: Voxel;
  /** 面法线所在的轴 */
  readonly axis: Axis;
  /** 面法线的方向 */
  readonly dir: Sign;
  /**
   * 面的四个角，世界坐标，已含位移。
   * 顺序是面内坐标 (0,0) (1,0) (1,1) (0,1)，其中第一条轴是 (axis+1)%3，第二条是 (axis+2)%3。
   */
  readonly corners: readonly [Vec3, Vec3, Vec3, Vec3];
  /** 四条棱的种类，依次是第一条轴的负端、正端，第二条轴的负端、正端 */
  readonly edges: readonly [EdgeKind, EdgeKind, EdgeKind, EdgeKind];
}

/** 每个顶点的浮点数个数：位置 3、法线 3、面内坐标 2、四条棱 4 */
export const FLOATS_PER_VERTEX = 12;
/** 每个面拆成两个三角形 */
export const VERTICES_PER_FACE = 6;

/** 一根木条在顶点缓冲里的范围 */
export interface PieceRange {
  readonly pieceId: number;
  /** 起始顶点序号 */
  readonly start: number;
  /** 顶点个数 */
  readonly count: number;
  /** 不透明度 */
  readonly alpha: number;
}

/** 一帧锁体的网格数据 */
export interface Mesh {
  /** 顶点数据，按木条分段排列 */
  readonly data: Float32Array;
  readonly ranges: readonly PieceRange[];
  readonly faces: readonly MeshFace[];
}

const AXES: readonly Axis[] = ['x', 'y', 'z'];

/** 面内两条轴的下标：法线在第 a 轴时，U 是第 (a+1)%3 轴，V 是第 (a+2)%3 轴，U × V 与法线同向 */
function planeAxes(a: number): [number, number] {
  return [(a + 1) % 3, (a + 2) % 3];
}

/** 偏移后的体素编号 */
function shiftedKey(p: readonly number[], shift: Vec3): string {
  return cellKey(p[0] + shift.x, p[1] + shift.y, p[2] + shift.z);
}

/**
 * 列出当前状态下需要画的所有面。
 * 同根木条内部的面，以及被静止木条盖住的接触面都不画；
 * 被盖住的面在对方移走后会重新出现，所以每次状态变化都重新生成。
 */
export function collectFaces(view: LockView): MeshFace[] {
  /** 静止木条占据的体素 */
  const fixed = new Set<string>();
  for (const piece of view.pieces) {
    if (view.removed.has(piece.id) || view.poses.has(piece.id)) continue;
    for (const c of piece.cells) fixed.add(cellKey(c.x, c.y, c.z));
  }

  const faces: MeshFace[] = [];
  for (const piece of view.pieces) {
    if (view.removed.has(piece.id)) continue;
    const offset = view.poses.get(piece.id)?.offset ?? 0;
    const axis = AXIS_VEC[piece.axis];
    const shift: Vec3 = { x: axis.x * offset, y: axis.y * offset, z: axis.z * offset };
    /** 位移是整数时，木条与静止木条的接触才能按体素对齐判断 */
    const aligned = Number.isInteger(offset);
    const own = new Set<string>();
    for (const c of piece.cells) own.add(cellKey(c.x, c.y, c.z));

    for (const cell of piece.cells) {
      const base = [cell.x, cell.y, cell.z];
      for (let a = 0; a < 3; a++) {
        const [u, w] = planeAxes(a);
        for (const dir of [1, -1] as const) {
          // 面外侧紧邻的体素：属于自己就是内部面，属于静止木条就是被盖住的接触面
          const front = base.slice();
          front[a] += dir;
          if (own.has(cellKey(front[0], front[1], front[2]))) continue;
          if (aligned && fixed.has(shiftedKey(front, shift))) continue;

          const edges: EdgeKind[] = [];
          for (const [e, s] of [
            [u, -1],
            [u, 1],
            [w, -1],
            [w, 1],
          ] as const) {
            // 沿面内方向相邻的体素，以及面外侧紧挨着这根棱的体素
            const side = base.slice();
            side[e] += s;
            const wall = side.slice();
            wall[a] += dir;
            const ownSide = own.has(cellKey(side[0], side[1], side[2]));
            // 自己的体素从面外侧挡在这条棱前：同一根木条上的凹角
            if (own.has(cellKey(wall[0], wall[1], wall[2]))) {
              edges.push(2);
              continue;
            }
            if (ownSide) {
              // 同一个平面继续延伸过去
              edges.push(0);
              continue;
            }
            if (!aligned) {
              edges.push(1);
              continue;
            }
            // 别的木条贴在这条棱旁，或从面外侧挡在前面：接缝或凹角
            edges.push(fixed.has(shiftedKey(side, shift)) || fixed.has(shiftedKey(wall, shift)) ? 2 : 1);
          }

          const corners = (
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ] as const
          ).map(([du, dw]) => {
            const p = base.slice();
            p[u] += du;
            p[w] += dw;
            // 朝正方向的面在体素的上沿，朝负方向的面在体素的下沿
            p[a] += dir > 0 ? 1 : 0;
            return { x: p[0] + shift.x, y: p[1] + shift.y, z: p[2] + shift.z };
          });

          faces.push({
            pieceId: piece.id,
            cell,
            axis: AXES[a],
            dir,
            corners: corners as [Vec3, Vec3, Vec3, Vec3],
            edges: edges as [EdgeKind, EdgeKind, EdgeKind, EdgeKind],
          });
        }
      }
    }
  }
  return faces;
}

/** 把一个面写成六个顶点，返回写完后的下标 */
function writeFace(out: Float32Array, at: number, face: MeshFace): number {
  const n = AXIS_VEC[face.axis];
  const corners = face.corners;
  const uvs = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  // 法线朝正方向时按 (0,1,2) (0,2,3) 逆时针排列，朝负方向时反向
  const order = face.dir > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  for (const i of order) {
    const c = corners[i];
    out[at++] = c.x;
    out[at++] = c.y;
    out[at++] = c.z;
    out[at++] = n.x * face.dir;
    out[at++] = n.y * face.dir;
    out[at++] = n.z * face.dir;
    out[at++] = uvs[i][0];
    out[at++] = uvs[i][1];
    out[at++] = face.edges[0];
    out[at++] = face.edges[1];
    out[at++] = face.edges[2];
    out[at++] = face.edges[3];
  }
  return at;
}

/** 复用的顶点缓冲，避免每帧重新分配 */
let scratch = new Float32Array(0);

/** 生成一帧锁体的网格：顶点按木条分段，每段可以单独绘制 */
export function buildMesh(view: LockView): Mesh {
  const faces = collectFaces(view);
  const need = faces.length * VERTICES_PER_FACE * FLOATS_PER_VERTEX;
  if (scratch.length < need) scratch = new Float32Array(need * 2);

  const ranges: PieceRange[] = [];
  let cursor = 0;
  for (const piece of view.pieces) {
    if (view.removed.has(piece.id)) continue;
    const start = cursor / FLOATS_PER_VERTEX;
    let count = 0;
    for (const face of faces) {
      if (face.pieceId !== piece.id) continue;
      cursor = writeFace(scratch, cursor, face);
      count++;
    }
    if (count === 0) continue;
    ranges.push({
      pieceId: piece.id,
      start,
      count: count * VERTICES_PER_FACE,
      alpha: view.poses.get(piece.id)?.alpha ?? 1,
    });
  }
  return { data: scratch.subarray(0, cursor), ranges, faces };
}

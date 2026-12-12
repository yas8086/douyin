/** 坐标轴 */
export type Axis = 'x' | 'y' | 'z';

/** 抽出方向：1 朝坐标增大的一端，-1 朝坐标减小的一端 */
export type Sign = 1 | -1;

/** 网格中的一个体素 */
export interface Voxel {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** 三维点或向量 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 关卡数据中的一根木条 */
export interface BurrPieceDef {
  /** 关卡内唯一的编号 */
  readonly id: number;
  /** 木条的长轴，木条只能沿这条轴移动 */
  readonly axis: Axis;
  /** 木条占据的体素 */
  readonly cells: readonly Voxel[];
}

/** 一关的数据 */
export interface BurrLevelDef {
  /** 关卡序号，从 1 开始 */
  readonly index: number;
  /** 网格边长 */
  readonly size: number;
  /** 木条列表 */
  readonly pieces: readonly BurrPieceDef[];
}

/** 抽出判定的结果 */
export interface PullResult {
  /** 为 true 表示路径畅通，木条可以滑出台面 */
  readonly ok: boolean;
  /**
   * 木条沿抽出方向滑动的单位数。
   * 路径畅通时是木条滑出网格所需的单位数；
   * 被挡住时是滑到阻挡物之前所需的单位数，可能为 0。
   */
  readonly slide: number;
  /** 被挡住时，挡在滑动路径上的木条编号；路径畅通时为空 */
  readonly blockedBy: readonly number[];
}

/** 沿各轴走一步的增量 */
export const AXIS_VEC: Record<Axis, Voxel> = {
  x: { x: 1, y: 0, z: 0 },
  y: { x: 0, y: 1, z: 0 },
  z: { x: 0, y: 0, z: 1 },
};

/** 取出体素沿木条长轴的坐标 */
export function axisCoord(v: Voxel, axis: Axis): number {
  return axis === 'x' ? v.x : axis === 'y' ? v.y : v.z;
}

/** 体素在网格内的编号 key（用于占位表） */
export function cellKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

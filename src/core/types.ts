/** 抽出方向 */
export type Dir = 'up' | 'down' | 'left' | 'right';

/** 坐标或偏移 */
export interface Point {
  x: number;
  y: number;
}

/** 矩形，x、y 为左上角的坐标 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 关卡数据中的一根木条 */
export interface PieceDef {
  /** 关卡内唯一的编号 */
  id: number;
  /** 起点格子的列坐标，从 0 开始 */
  x: number;
  /** 起点格子的行坐标，从 0 开始 */
  y: number;
  /** 长度，单位是格子数 */
  length: number;
  /** true 表示横向木条，false 表示纵向木条 */
  horizontal: boolean;
  /** 抽出方向 */
  pull: Dir;
}

/** 一关的数据 */
export interface LevelDef {
  /** 关卡序号，从 1 开始 */
  index: number;
  /** 网格边长 */
  size: number;
  /** 木条列表 */
  pieces: PieceDef[];
}

/** 各抽出方向上每走一步的格子增量 */
export const DIR_VEC: Record<Dir, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** 返回木条占据的全部格子 */
export function pieceCells(p: PieceDef): Point[] {
  const cells: Point[] = [];
  for (let i = 0; i < p.length; i++) {
    cells.push({ x: p.x + (p.horizontal ? i : 0), y: p.y + (p.horizontal ? 0 : i) });
  }
  return cells;
}

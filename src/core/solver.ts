import { Board } from './board.js';
import type { LevelDef } from './types.js';

/** 关卡是否有解，以及设计难度时的参考数值 */
export interface SolveReport {
  /** 是否有解 */
  solvable: boolean;
  /** 开局时能直接抽出的木条数 */
  initialPullable: number;
  /** 按每轮移除全部可抽出木条的方式清空台面所需的轮数 */
  rounds: number;
}

/**
 * 判断关卡是否有解。
 * 移除木条只会解除阻挡，不会产生新的阻挡，
 * 所以反复移除当前能直接抽出的木条，直到没有可抽出的木条为止。
 */
export function solve(level: LevelDef): SolveReport {
  const board = new Board(level);
  const initialPullable = board.pullableIds().length;
  let rounds = 0;
  for (;;) {
    const ids = board.pullableIds();
    if (ids.length === 0) break;
    rounds++;
    for (const id of ids) board.remove(id);
  }
  return { solvable: board.isClear(), initialPullable, rounds };
}

/** 检查关卡数据是否合法，返回全部问题的描述；空数组表示通过检查 */
export function validateLevel(level: LevelDef): string[] {
  const issues: string[] = [];
  if (!Number.isInteger(level.size) || level.size < 2) {
    issues.push(`关卡 ${level.index}：网格边长必须是不小于 2 的整数`);
  }
  const seenIds = new Set<number>();
  const occupied = new Map<string, number>();
  for (const p of level.pieces) {
    if (seenIds.has(p.id)) issues.push(`关卡 ${level.index}：木条编号 ${p.id} 重复`);
    seenIds.add(p.id);
    if (!Number.isInteger(p.length) || p.length < 1 || p.length > 4) {
      issues.push(`关卡 ${level.index}：木条 ${p.id} 的长度必须是 1 到 4`);
    }
    const pullIsHorizontal = p.pull === 'left' || p.pull === 'right';
    if (pullIsHorizontal !== p.horizontal) {
      issues.push(`关卡 ${level.index}：木条 ${p.id} 的抽出方向与长轴方向不一致`);
    }
    for (let i = 0; i < p.length; i++) {
      const x = p.x + (p.horizontal ? i : 0);
      const y = p.y + (p.horizontal ? 0 : i);
      if (x < 0 || x >= level.size || y < 0 || y >= level.size) {
        issues.push(`关卡 ${level.index}：木条 ${p.id} 越出网格`);
        break;
      }
      const key = `${x},${y}`;
      const other = occupied.get(key);
      if (other !== undefined) {
        issues.push(`关卡 ${level.index}：木条 ${p.id} 与木条 ${other} 重叠`);
        break;
      }
      occupied.set(key, p.id);
    }
  }
  return issues;
}

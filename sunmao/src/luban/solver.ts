import { Board } from './board.js';
import type { BurrLevelDef } from './types.js';

/** 关卡是否有解，以及设计难度时的参考数值 */
export interface SolveReport {
  /** 是否有解 */
  readonly solvable: boolean;
  /** 开局时能直接抽出的木条数 */
  readonly initialPullable: number;
  /** 按每轮移除全部可抽出木条的方式清空台面所需的轮数 */
  readonly rounds: number;
}

/**
 * 判断关卡是否有解。
 * 移除木条只会解除阻挡，不会产生新的阻挡，
 * 所以反复移除当前能抽出的木条，直到没有可抽出的木条为止。
 */
export function solve(level: BurrLevelDef): SolveReport {
  const board = new Board(level);
  const initialPullable = board.pullable().length;
  let rounds = 0;
  for (;;) {
    const moves = board.pullable();
    if (moves.length === 0) break;
    rounds++;
    for (const m of moves) board.remove(m.id, m.dir);
  }
  return { solvable: board.isClear(), initialPullable, rounds };
}

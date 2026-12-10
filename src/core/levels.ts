import type { LevelDef } from './types.js';
import { GENERATED_LEVELS } from './levels.generated.js';

/**
 * 原型的 10 个手工关卡，木条数量和清空所需的轮数都随序号递增。
 * 坐标 x 为列，y 为行，都从 0 开始。
 * 除第 1 关外，每关开局只有一根木条能抽出。
 * 木条按抽出的先后编号，同一轮抽出的木条编号相邻。
 */
export const TUTORIAL_LEVELS: LevelDef[] = [
  // 第 1 关：4 根木条，全部能直接抽出，清空需要 1 轮
  {
    index: 1,
    size: 6,
    pieces: [
      { id: 1, x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
      { id: 2, x: 5, y: 1, length: 3, horizontal: false, pull: 'down' },
      { id: 3, x: 2, y: 4, length: 3, horizontal: true, pull: 'left' },
      { id: 4, x: 0, y: 5, length: 2, horizontal: true, pull: 'right' },
    ],
  },
  // 第 2 关：5 根木条，清空需要 3 轮
  {
    index: 2,
    size: 6,
    pieces: [
      { id: 1, x: 5, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 2, x: 1, y: 1, length: 3, horizontal: true, pull: 'right' },
      { id: 3, x: 2, y: 3, length: 3, horizontal: true, pull: 'right' },
      { id: 4, x: 1, y: 2, length: 2, horizontal: false, pull: 'up' },
      { id: 5, x: 3, y: 4, length: 2, horizontal: false, pull: 'up' },
    ],
  },
  // 第 3 关：6 根木条，清空需要 4 轮
  {
    index: 3,
    size: 6,
    pieces: [
      { id: 1, x: 1, y: 3, length: 4, horizontal: true, pull: 'left' },
      { id: 2, x: 3, y: 4, length: 2, horizontal: false, pull: 'up' },
      { id: 3, x: 1, y: 4, length: 2, horizontal: true, pull: 'right' },
      { id: 4, x: 1, y: 5, length: 2, horizontal: true, pull: 'right' },
      { id: 5, x: 1, y: 1, length: 2, horizontal: false, pull: 'down' },
      { id: 6, x: 2, y: 1, length: 2, horizontal: false, pull: 'down' },
    ],
  },
  // 第 4 关：7 根木条，清空需要 5 轮
  {
    index: 4,
    size: 7,
    pieces: [
      { id: 1, x: 5, y: 2, length: 4, horizontal: false, pull: 'up' },
      { id: 2, x: 1, y: 4, length: 4, horizontal: true, pull: 'right' },
      { id: 3, x: 1, y: 5, length: 4, horizontal: true, pull: 'right' },
      { id: 4, x: 4, y: 1, length: 3, horizontal: false, pull: 'down' },
      { id: 5, x: 3, y: 1, length: 3, horizontal: false, pull: 'down' },
      { id: 6, x: 1, y: 3, length: 2, horizontal: true, pull: 'right' },
      { id: 7, x: 2, y: 1, length: 2, horizontal: false, pull: 'down' },
    ],
  },
  // 第 5 关：8 根木条，清空需要 6 轮
  {
    index: 5,
    size: 7,
    pieces: [
      { id: 1, x: 1, y: 3, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 2, y: 4, length: 3, horizontal: false, pull: 'up' },
      { id: 3, x: 1, y: 4, length: 3, horizontal: false, pull: 'up' },
      { id: 4, x: 3, y: 4, length: 3, horizontal: true, pull: 'left' },
      { id: 5, x: 3, y: 5, length: 2, horizontal: false, pull: 'up' },
      { id: 6, x: 4, y: 5, length: 2, horizontal: true, pull: 'left' },
      { id: 7, x: 4, y: 6, length: 2, horizontal: true, pull: 'left' },
      { id: 8, x: 4, y: 0, length: 3, horizontal: false, pull: 'down' },
    ],
  },
  // 第 6 关：9 根木条，清空需要 7 轮
  {
    index: 6,
    size: 7,
    pieces: [
      { id: 1, x: 1, y: 3, length: 4, horizontal: false, pull: 'down' },
      { id: 2, x: 2, y: 6, length: 4, horizontal: true, pull: 'left' },
      { id: 3, x: 2, y: 5, length: 4, horizontal: true, pull: 'left' },
      { id: 4, x: 2, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 5, x: 3, y: 4, length: 3, horizontal: true, pull: 'left' },
      { id: 6, x: 3, y: 1, length: 3, horizontal: false, pull: 'down' },
      { id: 7, x: 4, y: 3, length: 2, horizontal: true, pull: 'left' },
      { id: 8, x: 4, y: 1, length: 2, horizontal: false, pull: 'down' },
      { id: 9, x: 5, y: 1, length: 2, horizontal: false, pull: 'down' },
    ],
  },
  // 第 7 关：10 根木条，清空需要 8 轮
  {
    index: 7,
    size: 7,
    pieces: [
      { id: 1, x: 2, y: 1, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 5, y: 2, length: 4, horizontal: false, pull: 'up' },
      { id: 3, x: 1, y: 2, length: 4, horizontal: true, pull: 'right' },
      { id: 4, x: 4, y: 3, length: 4, horizontal: false, pull: 'up' },
      { id: 5, x: 3, y: 3, length: 4, horizontal: false, pull: 'up' },
      { id: 6, x: 0, y: 3, length: 3, horizontal: true, pull: 'right' },
      { id: 7, x: 0, y: 4, length: 3, horizontal: true, pull: 'right' },
      { id: 8, x: 2, y: 5, length: 2, horizontal: false, pull: 'up' },
      { id: 9, x: 0, y: 5, length: 2, horizontal: true, pull: 'right' },
      { id: 10, x: 1, y: 0, length: 2, horizontal: false, pull: 'down' },
    ],
  },
  // 第 8 关：11 根木条，8×8 网格，清空需要 9 轮
  {
    index: 8,
    size: 8,
    pieces: [
      { id: 1, x: 3, y: 6, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 3, y: 2, length: 4, horizontal: false, pull: 'down' },
      { id: 3, x: 4, y: 5, length: 4, horizontal: true, pull: 'left' },
      { id: 4, x: 4, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 5, x: 5, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 6, x: 1, y: 1, length: 4, horizontal: true, pull: 'right' },
      { id: 7, x: 2, y: 2, length: 3, horizontal: false, pull: 'up' },
      { id: 8, x: 6, y: 4, length: 2, horizontal: true, pull: 'left' },
      { id: 9, x: 6, y: 2, length: 2, horizontal: false, pull: 'down' },
      { id: 10, x: 0, y: 2, length: 2, horizontal: true, pull: 'right' },
      { id: 11, x: 0, y: 3, length: 2, horizontal: true, pull: 'right' },
    ],
  },
  // 第 9 关：13 根木条，清空需要 10 轮
  {
    index: 9,
    size: 8,
    pieces: [
      { id: 1, x: 1, y: 0, length: 4, horizontal: false, pull: 'up' },
      { id: 2, x: 2, y: 1, length: 4, horizontal: true, pull: 'left' },
      { id: 3, x: 2, y: 0, length: 4, horizontal: true, pull: 'left' },
      { id: 4, x: 2, y: 2, length: 4, horizontal: false, pull: 'up' },
      { id: 5, x: 3, y: 2, length: 4, horizontal: true, pull: 'left' },
      { id: 6, x: 3, y: 3, length: 4, horizontal: true, pull: 'left' },
      { id: 7, x: 3, y: 4, length: 3, horizontal: false, pull: 'up' },
      { id: 8, x: 4, y: 4, length: 4, horizontal: true, pull: 'left' },
      { id: 9, x: 4, y: 5, length: 2, horizontal: false, pull: 'up' },
      { id: 10, x: 5, y: 5, length: 3, horizontal: true, pull: 'left' },
      { id: 11, x: 7, y: 0, length: 4, horizontal: false, pull: 'down' },
      { id: 12, x: 5, y: 6, length: 2, horizontal: false, pull: 'up' },
      { id: 13, x: 1, y: 6, length: 2, horizontal: true, pull: 'right' },
    ],
  },
  // 第 10 关：14 根木条，清空需要 11 轮
  {
    index: 10,
    size: 8,
    pieces: [
      { id: 1, x: 3, y: 5, length: 3, horizontal: false, pull: 'down' },
      { id: 2, x: 4, y: 6, length: 4, horizontal: true, pull: 'left' },
      { id: 3, x: 4, y: 5, length: 4, horizontal: true, pull: 'left' },
      { id: 4, x: 4, y: 7, length: 4, horizontal: true, pull: 'left' },
      { id: 5, x: 7, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 6, x: 6, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 7, x: 3, y: 4, length: 3, horizontal: true, pull: 'right' },
      { id: 8, x: 5, y: 0, length: 4, horizontal: false, pull: 'down' },
      { id: 9, x: 1, y: 3, length: 4, horizontal: true, pull: 'right' },
      { id: 10, x: 4, y: 0, length: 3, horizontal: false, pull: 'down' },
      { id: 11, x: 0, y: 2, length: 4, horizontal: true, pull: 'right' },
      { id: 12, x: 3, y: 0, length: 2, horizontal: false, pull: 'down' },
      { id: 13, x: 0, y: 1, length: 3, horizontal: true, pull: 'right' },
      { id: 14, x: 0, y: 3, length: 2, horizontal: false, pull: 'up' },
    ],
  },
];

/** 全部 1000 个关卡：前 10 关为手工教学关，第 11-1000 关由脚本生成 */
export const LEVELS: LevelDef[] = [...TUTORIAL_LEVELS, ...GENERATED_LEVELS];

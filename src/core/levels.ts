import type { LevelDef } from './types.js';

/**
 * 原型的 10 个关卡，难度随序号递增。
 * 坐标 x 为列，y 为行，都从 0 开始。
 * 每关的木条按正确顺序中较早抽出的在前。
 */
export const LEVELS: LevelDef[] = [
  // 第 1 关：4 根木条，全部能直接抽出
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
  // 第 2 关：5 根木条，顺序为 5 → 3 → 4 → 2 → 1
  {
    index: 2,
    size: 6,
    pieces: [
      { id: 1, x: 0, y: 0, length: 3, horizontal: true, pull: 'right' },
      { id: 2, x: 4, y: 0, length: 3, horizontal: false, pull: 'down' },
      { id: 3, x: 1, y: 1, length: 3, horizontal: false, pull: 'down' },
      { id: 4, x: 2, y: 3, length: 3, horizontal: true, pull: 'left' },
      { id: 5, x: 0, y: 5, length: 2, horizontal: true, pull: 'right' },
    ],
  },
  // 第 3 关：6 根木条，顺序为 1 → 2 → 3 → 4 → 5 → 6
  {
    index: 3,
    size: 6,
    pieces: [
      { id: 1, x: 1, y: 5, length: 3, horizontal: true, pull: 'right' },
      { id: 2, x: 3, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 3, x: 3, y: 0, length: 1, horizontal: false, pull: 'down' },
      { id: 4, x: 0, y: 0, length: 3, horizontal: true, pull: 'right' },
      { id: 5, x: 1, y: 1, length: 2, horizontal: false, pull: 'up' },
      { id: 6, x: 1, y: 3, length: 1, horizontal: false, pull: 'up' },
    ],
  },
  // 第 4 关：7 根木条，先抽出最下面一行靠右的木条 2，再依次抽出其余木条
  {
    index: 4,
    size: 7,
    pieces: [
      { id: 1, x: 0, y: 6, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 4, y: 6, length: 3, horizontal: true, pull: 'right' },
      { id: 3, x: 1, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 4, x: 0, y: 3, length: 1, horizontal: true, pull: 'right' },
      { id: 5, x: 0, y: 4, length: 2, horizontal: false, pull: 'up' },
      { id: 6, x: 5, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 7, x: 3, y: 3, length: 1, horizontal: true, pull: 'right' },
    ],
  },
  // 第 5 关：8 根木条，在第 4 关的基础上加入木条 8，左侧的木条 4 要等木条 7 抽出后才能抽出
  {
    index: 5,
    size: 7,
    pieces: [
      { id: 1, x: 0, y: 6, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 4, y: 6, length: 3, horizontal: true, pull: 'right' },
      { id: 3, x: 1, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 4, x: 0, y: 3, length: 1, horizontal: true, pull: 'right' },
      { id: 5, x: 0, y: 4, length: 2, horizontal: false, pull: 'up' },
      { id: 6, x: 5, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 7, x: 3, y: 3, length: 1, horizontal: true, pull: 'right' },
      { id: 8, x: 2, y: 3, length: 1, horizontal: true, pull: 'right' },
    ],
  },
  // 第 6 关：9 根木条，在第 5 关的基础上加入木条 9，它要等木条 7 抽出后才能抽出
  {
    index: 6,
    size: 7,
    pieces: [
      { id: 1, x: 0, y: 6, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 4, y: 6, length: 3, horizontal: true, pull: 'right' },
      { id: 3, x: 1, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 4, x: 0, y: 3, length: 1, horizontal: true, pull: 'right' },
      { id: 5, x: 0, y: 4, length: 2, horizontal: false, pull: 'up' },
      { id: 6, x: 5, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 7, x: 3, y: 3, length: 1, horizontal: true, pull: 'right' },
      { id: 8, x: 2, y: 3, length: 1, horizontal: true, pull: 'right' },
      { id: 9, x: 3, y: 0, length: 3, horizontal: false, pull: 'down' },
    ],
  },
  // 第 7 关：10 根木条，在第 6 关的基础上加入木条 10，它要等木条 9 抽出后才能抽出
  {
    index: 7,
    size: 7,
    pieces: [
      { id: 1, x: 0, y: 6, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 4, y: 6, length: 3, horizontal: true, pull: 'right' },
      { id: 3, x: 1, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 4, x: 0, y: 3, length: 1, horizontal: true, pull: 'right' },
      { id: 5, x: 0, y: 4, length: 2, horizontal: false, pull: 'up' },
      { id: 6, x: 5, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 7, x: 3, y: 3, length: 1, horizontal: true, pull: 'right' },
      { id: 8, x: 2, y: 3, length: 1, horizontal: true, pull: 'right' },
      { id: 9, x: 3, y: 0, length: 3, horizontal: false, pull: 'down' },
      { id: 10, x: 4, y: 0, length: 3, horizontal: true, pull: 'left' },
    ],
  },
  // 第 8 关：11 根木条，8×8 网格
  {
    index: 8,
    size: 8,
    pieces: [
      { id: 1, x: 0, y: 0, length: 4, horizontal: false, pull: 'down' },
      { id: 2, x: 0, y: 5, length: 3, horizontal: true, pull: 'right' },
      { id: 3, x: 4, y: 2, length: 4, horizontal: false, pull: 'down' },
      { id: 4, x: 3, y: 7, length: 3, horizontal: true, pull: 'right' },
      { id: 5, x: 6, y: 4, length: 4, horizontal: false, pull: 'up' },
      { id: 6, x: 4, y: 0, length: 3, horizontal: true, pull: 'right' },
      { id: 7, x: 1, y: 2, length: 3, horizontal: true, pull: 'right' },
      { id: 8, x: 1, y: 3, length: 2, horizontal: false, pull: 'up' },
      { id: 9, x: 2, y: 4, length: 2, horizontal: true, pull: 'right' },
      { id: 10, x: 2, y: 6, length: 1, horizontal: false, pull: 'up' },
      { id: 11, x: 5, y: 4, length: 1, horizontal: true, pull: 'right' },
    ],
  },
  // 第 9 关：13 根木条，在第 8 关的基础上加入木条 12 和 13，顺序为 12 → 6 和 13 → 5
  {
    index: 9,
    size: 8,
    pieces: [
      { id: 1, x: 0, y: 0, length: 4, horizontal: false, pull: 'down' },
      { id: 2, x: 0, y: 5, length: 3, horizontal: true, pull: 'right' },
      { id: 3, x: 4, y: 2, length: 4, horizontal: false, pull: 'down' },
      { id: 4, x: 3, y: 7, length: 3, horizontal: true, pull: 'right' },
      { id: 5, x: 6, y: 4, length: 4, horizontal: false, pull: 'up' },
      { id: 6, x: 4, y: 0, length: 3, horizontal: true, pull: 'right' },
      { id: 7, x: 1, y: 2, length: 3, horizontal: true, pull: 'right' },
      { id: 8, x: 1, y: 3, length: 2, horizontal: false, pull: 'up' },
      { id: 9, x: 2, y: 4, length: 2, horizontal: true, pull: 'right' },
      { id: 10, x: 2, y: 6, length: 1, horizontal: false, pull: 'up' },
      { id: 11, x: 5, y: 4, length: 1, horizontal: true, pull: 'right' },
      { id: 12, x: 7, y: 0, length: 3, horizontal: false, pull: 'down' },
      { id: 13, x: 6, y: 1, length: 1, horizontal: true, pull: 'right' },
    ],
  },
  // 第 10 关：14 根木条，在第 9 关的基础上加入木条 14，它要等木条 1 抽出后才能抽出
  {
    index: 10,
    size: 8,
    pieces: [
      { id: 1, x: 0, y: 0, length: 4, horizontal: false, pull: 'down' },
      { id: 2, x: 0, y: 5, length: 3, horizontal: true, pull: 'right' },
      { id: 3, x: 4, y: 2, length: 4, horizontal: false, pull: 'down' },
      { id: 4, x: 3, y: 7, length: 3, horizontal: true, pull: 'right' },
      { id: 5, x: 6, y: 4, length: 4, horizontal: false, pull: 'up' },
      { id: 6, x: 4, y: 0, length: 3, horizontal: true, pull: 'right' },
      { id: 7, x: 1, y: 2, length: 3, horizontal: true, pull: 'right' },
      { id: 8, x: 1, y: 3, length: 2, horizontal: false, pull: 'up' },
      { id: 9, x: 2, y: 4, length: 2, horizontal: true, pull: 'right' },
      { id: 10, x: 2, y: 6, length: 1, horizontal: false, pull: 'up' },
      { id: 11, x: 5, y: 4, length: 1, horizontal: true, pull: 'right' },
      { id: 12, x: 7, y: 0, length: 3, horizontal: false, pull: 'down' },
      { id: 13, x: 6, y: 1, length: 1, horizontal: true, pull: 'right' },
      { id: 14, x: 1, y: 0, length: 2, horizontal: true, pull: 'left' },
    ],
  },
];

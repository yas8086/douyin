import { Board } from './core/board.js';
import { LEVELS } from './core/levels.js';
import { Renderer } from './render/renderer.js';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (canvas === null) throw new Error('找不到画布');

const board = new Board(LEVELS[0]);
const renderer = new Renderer(canvas);
renderer.draw({
  levelIndex: LEVELS[0].index,
  size: board.size,
  pieces: board.pieces,
  removed: new Set(),
  offsets: new Map(),
  mistakes: 0,
  stars: 3,
  undoEnabled: false,
  panel: 'none',
  resultStars: 0,
  bestStars: new Map(),
  unlocked: 1,
  levelCount: LEVELS.length,
});

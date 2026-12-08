import { Board, starsFor } from './core/board.js';
import { LEVELS } from './core/levels.js';
import { solve, validateLevel } from './core/solver.js';
import { LAYOUT, LOGICAL_W, Renderer, hit, levelButtonRect, type Panel, type ViewState } from './render/renderer.js';
import { browserStorage, loadProgress, saveProgress, type Progress } from './storage.js';
import { Animator } from './ui/animation.js';
import { bindPointer } from './ui/input.js';
import type { Point } from './core/types.js';

/** 跳过数据有误的关卡，并说明原因 */
function loadableLevels() {
  return LEVELS.filter((level) => {
    const issues = validateLevel(level);
    if (issues.length === 0 && !solve(level).solvable) {
      issues.push(`关卡 ${level.index}：无解`);
    }
    if (issues.length > 0) {
      console.warn('已跳过这一关', issues);
      return false;
    }
    return true;
  });
}

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (canvas === null) throw new Error('找不到画布');

const storage = browserStorage();
const levels = loadableLevels();
if (levels.length === 0) throw new Error('没有可以游玩的关卡');

let current = 0;
let board = new Board(levels[0]);
let mistakes = 0;
let panel: Panel = 'none';
let resultStars = 0;
let progress: Progress = loadProgress(storage);

const animator = new Animator();
const renderer = new Renderer(canvas);

/** 实际可以游玩的关卡中最大的序号 */
function maxLevelIndex(): number {
  return levels.length === 0 ? 0 : levels[levels.length - 1].index;
}

/**
 * 可以进入的最大关卡序号：
 * 已通关的关卡之后第一个存在的关卡；全部通关时返回实际的最大序号。
 * 只统计 levels 中存在的关卡，存档中指向已跳过关卡的记录会被忽略。
 */
function unlockedIndex(): number {
  let lastCleared = 0;
  for (const level of levels) {
    if ((progress.stars[level.index] ?? 0) > 0) {
      lastCleared = Math.max(lastCleared, level.index);
    }
  }
  const next = levels.find((level) => level.index > lastCleared);
  return next === undefined ? maxLevelIndex() : next.index;
}

/** 进入指定序号的关卡，序号从 1 开始；该序号的关卡不存在时不做任何事 */
function enterLevel(index: number): void {
  const i = levels.findIndex((level) => level.index === index);
  if (i < 0) return;
  current = i;
  board = new Board(levels[current]);
  mistakes = 0;
  resultStars = 0;
  panel = 'none';
}

/** 木条滑出的动画结束后，检查本关是否完成 */
function afterPull(): void {
  if (!board.isClear()) return;
  resultStars = starsFor(mistakes);
  const index = levels[current].index;
  const best = Math.max(progress.stars[index] ?? 0, resultStars);
  progress = { stars: { ...progress.stars, [index]: best } };
  saveProgress(storage, progress);
  panel = 'result';
}

/** 汇总当前状态，供绘制使用 */
function buildView(): ViewState {
  const offsets = new Map<number, Point>();
  for (const id of animator.activeIds()) {
    offsets.set(id, animator.offsetOf(id));
  }
  const bestStars = new Map<number, number>();
  for (const [key, value] of Object.entries(progress.stars)) {
    bestStars.set(Number(key), value);
  }
  return {
    levelIndex: levels[current].index,
    size: board.size,
    pieces: board.pieces,
    removed: board.removedIds,
    offsets,
    mistakes,
    stars: starsFor(mistakes),
    undoEnabled: panel === 'none' && !animator.busy && !board.isInitial(),
    panel,
    resultStars,
    bestStars,
    unlocked: unlockedIndex(),
    levels: levels.map((level) => level.index),
    busy: animator.busy,
  };
}

/** 处理一次点击 */
function onPointer(p: Point): void {
  if (panel === 'result') {
    if (hit(LAYOUT.nextBtn, p)) {
      if (current + 1 < levels.length) {
        enterLevel(levels[current + 1].index);
      } else {
        panel = 'levels';
      }
    }
    return;
  }

  if (panel === 'levels') {
    if (hit(LAYOUT.levelBtn, p)) {
      // 从最后一关的结算进入关卡面板时，关闭面板后回到结算面板
      panel = board.isClear() ? 'result' : 'none';
      return;
    }
    for (const level of levels) {
      if (level.index <= unlockedIndex() && hit(levelButtonRect(level.index), p)) {
        enterLevel(level.index);
        return;
      }
    }
    return;
  }

  if (hit(LAYOUT.undoBtn, p)) {
    if (!animator.busy) board.undo();
    return;
  }

  if (hit(LAYOUT.restartBtn, p)) {
    if (!animator.busy) {
      board.reset();
      mistakes = 0;
    }
    return;
  }

  if (hit(LAYOUT.levelBtn, p)) {
    if (!animator.busy) panel = 'levels';
    return;
  }

  if (animator.busy) return;

  const cell = LAYOUT.board.w / board.size;
  const col = Math.floor((p.x - LAYOUT.board.x) / cell);
  const row = Math.floor((p.y - LAYOUT.board.y) / cell);
  if (col < 0 || col >= board.size || row < 0 || row >= board.size) return;
  const piece = board.pieceAt(col, row);
  if (piece === null) return;

  const result = board.pullResult(piece.id);
  const distance = result.slide * cell;
  if (result.ok) {
    board.remove(piece.id);
    animator.start(piece.id, 'slide-out', piece.pull, distance, afterPull);
  } else {
    mistakes++;
    animator.start(piece.id, 'bump', piece.pull, distance, () => {});
  }
}

function frame(now: number): void {
  animator.update(now);
  renderer.draw(buildView());
  requestAnimationFrame(frame);
}

bindPointer(canvas, LOGICAL_W, onPointer);
requestAnimationFrame(frame);

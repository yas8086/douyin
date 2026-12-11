import { Board, starsFor } from '../core/board.js';
import { LEVELS, TUTORIAL_LEVELS } from '../core/levels.js';
import { totalStars, unlockedIndex } from '../core/progress.js';
import { solve, validateLevel } from '../core/solver.js';
import type { LevelDef, Point } from '../core/types.js';
import { hit, LEVEL_PAGE_SIZE, levelButtonRect, type Panel, type ViewState } from '../render/renderer.js';
import { loadSettings } from '../settings.js';
import { loadProgress, saveProgress, type Progress } from '../storage.js';
import { Animator } from '../ui/animation.js';
import type { GameHost, GameModule, GameSummary } from './types.js';

/** 提示高亮的持续时间，单位毫秒 */
const HINT_DURATION = 2500;
/** 结算面板星级弹出的持续时间，单位毫秒 */
const RESULT_POP_DURATION = 420;
/** 切换关卡后短暂忽略输入，避免同一次点击穿透到新台面 */
const INPUT_LOCK = 250;

/** 手工教学关的序号，启动时额外做可解性校验 */
const TUTORIAL_INDICES = new Set(TUTORIAL_LEVELS.map((level) => level.index));

/**
 * 跳过数据有误的关卡，并说明原因。
 * 1000 关全量求解在真机上会明显拖慢启动，所以生成关卡只做结构校验，
 * 可解性由单元测试和生成脚本保证；手工教学关数量少，额外做求解校验。
 */
function loadableLevels(): LevelDef[] {
  return LEVELS.filter((level) => {
    const issues = validateLevel(level);
    if (issues.length === 0 && TUTORIAL_INDICES.has(level.index) && !solve(level).solvable) {
      issues.push(`关卡 ${level.index}：无解`);
    }
    if (issues.length > 0) {
      console.warn('已跳过这一关', issues);
      return false;
    }
    return true;
  });
}

/** 创建“卷一 · 拆榫”玩法模块，全部状态和流程都收在这个闭包里 */
export function createChaisunGame(host: GameHost): GameModule {
  const levels = loadableLevels();
  if (levels.length === 0) throw new Error('没有可以游玩的关卡');

  const levelIndices = levels.map((level) => level.index);
  const animator = new Animator();

  let current = 0;
  let board = new Board(levels[0]);
  let mistakes = 0;
  let panel: Panel = 'none';
  let levelsReturn: Panel = 'none';
  let levelsPage = 0;
  let resultStars = 0;
  let progress: Progress = loadProgress(host.storage);
  let inputLockUntil = 0;
  /** 提示高亮的木条编号和过期时间 */
  let hintId: number | null = null;
  let hintUntil = 0;
  /** 结算面板出现的时间，用于星级弹出动画 */
  let resultShownAt = 0;
  /** 是否开启音效；设置只在工坊首页改动，进入玩法时重新读取 */
  let soundOn = loadSettings(host.storage).sound;

  /** 只在状态变化或动画播放时重绘，空闲时停止绘制以降低耗电 */
  let dirty = true;
  let wasAnimating = false;

  /** 进度相关的派生数据，仅在进度变化时重新计算 */
  let cachedProgress: Progress | null = null;
  let cachedBestStars = new Map<number, number>();
  let cachedTotalStars = 0;
  let cachedClearedCount = 0;
  let cachedUnlocked = levelIndices[0] ?? 0;
  let cachedStartLevel = levelIndices[0] ?? 0;

  /** 重新计算依赖进度的缓存；进度没有变化时直接返回 */
  function refreshProgressCache(): void {
    if (cachedProgress === progress) return;
    cachedProgress = progress;
    const bestStars = new Map<number, number>();
    for (const [key, value] of Object.entries(progress.stars)) {
      bestStars.set(Number(key), value);
    }
    cachedBestStars = bestStars;
    cachedTotalStars = totalStars(levels, progress.stars);
    cachedClearedCount = levels.filter((level) => (progress.stars[level.index] ?? 0) > 0).length;
    cachedUnlocked = unlockedIndex(levels, progress.stars);
    const all = levels.every((level) => (progress.stars[level.index] ?? 0) > 0);
    cachedStartLevel = all ? levelIndices[0] : cachedUnlocked;
  }
  refreshProgressCache();

  /** 清除提示高亮 */
  function clearHint(): void {
    hintId = null;
    hintUntil = 0;
  }

  /** 高亮一根当前可以抽出的木条 */
  function showHint(): void {
    const ids = board.pullableIds();
    if (ids.length === 0) return;
    hintId = ids[0];
    hintUntil = Date.now() + HINT_DURATION;
    dirty = true;
  }

  /** 进入指定序号的关卡，序号从 1 开始；该序号的关卡不存在时不做任何事 */
  function enterLevel(index: number): void {
    const i = levels.findIndex((level) => level.index === index);
    if (i < 0) return;
    animator.reset();
    clearHint();
    current = i;
    board = new Board(levels[current]);
    mistakes = 0;
    resultStars = 0;
    resultShownAt = 0;
    panel = 'none';
    inputLockUntil = Date.now() + INPUT_LOCK;
    dirty = true;
    host.setShareTitle(`榫卯工坊 · 第 ${index} 关`);
  }

  /** 打开关卡列表，并定位到当前可进入的最大关卡所在页，关闭后回到 from 指定的面板 */
  function openLevels(from: Panel): void {
    refreshProgressCache();
    const pageCount = Math.max(1, Math.ceil(levels.length / LEVEL_PAGE_SIZE));
    levelsPage = Math.min(pageCount - 1, Math.floor((cachedUnlocked - 1) / LEVEL_PAGE_SIZE));
    levelsReturn = from;
    panel = 'levels';
    clearHint();
  }

  /** 木条滑出的动画结束后，检查本关是否完成 */
  function afterPull(): void {
    if (!board.isClear()) return;
    resultStars = starsFor(mistakes);
    const index = levels[current].index;
    const best = Math.max(progress.stars[index] ?? 0, resultStars);
    progress = { stars: { ...progress.stars, [index]: best } };
    saveProgress(host.storage, progress);
    panel = 'result';
    resultShownAt = Date.now();
    dirty = true;
    host.playSound('clear');
    host.setShareTitle(`我在榫卯工坊拆开了第 ${index} 关，获得 ${resultStars} 星`);
    console.info(`[sunmao] clear level=${index} stars=${resultStars}`);
  }

  /** 汇总当前状态，供绘制使用 */
  function buildView(): ViewState {
    refreshProgressCache();
    const offsets = new Map<number, Point>();
    for (const id of animator.activeIds()) {
      offsets.set(id, animator.offsetOf(id));
    }
    const hintVisible = hintId !== null && Date.now() < hintUntil;
    const resultPop =
      panel === 'result' ? Math.min(1, (Date.now() - resultShownAt) / RESULT_POP_DURATION) : 1;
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
      levelsReturn,
      levelsPage,
      startLevel: cachedStartLevel,
      homeTip: '',
      resultStars,
      bestStars: cachedBestStars,
      unlocked: cachedUnlocked,
      totalStars: cachedTotalStars,
      clearedCount: cachedClearedCount,
      soundOn,
      hintId: hintVisible ? hintId : null,
      hintPulse: 0.5 + 0.5 * Math.sin(Date.now() / 160),
      resultPop,
      levels: levelIndices,
      busy: animator.busy,
    };
  }

  /** 处理一次点击 */
  function onPointer(p: Point): void {
    dirty = true;
    if (Date.now() < inputLockUntil) return;
    refreshProgressCache();
    const layout = host.renderer.layout;

    // 任意游戏界面都可以回到工坊首页
    if (hit(layout.homeBackBtn, p)) {
      animator.reset();
      clearHint();
      host.requestHome();
      return;
    }

    if (panel === 'result') {
      if (hit(layout.nextBtn, p)) {
        if (current + 1 < levels.length) {
          enterLevel(levels[current + 1].index);
        } else {
          openLevels('result');
        }
        return;
      }
      if (hit(layout.replayBtn, p)) {
        board.reset();
        mistakes = 0;
        resultStars = 0;
        resultShownAt = 0;
        panel = 'none';
        clearHint();
        inputLockUntil = Date.now() + INPUT_LOCK;
        host.setShareTitle(`榫卯工坊 · 第 ${levels[current].index} 关`);
      }
      return;
    }

    if (panel === 'levels') {
      if (hit(layout.levelBtn, p)) {
        // 关闭关卡列表，回到打开它的面板
        panel = levelsReturn;
        return;
      }
      const pageCount = Math.max(1, Math.ceil(levels.length / LEVEL_PAGE_SIZE));
      if (hit(layout.pagePrevBtn, p) && levelsPage > 0) {
        levelsPage--;
        return;
      }
      if (hit(layout.pageNextBtn, p) && levelsPage < pageCount - 1) {
        levelsPage++;
        return;
      }
      const start = levelsPage * LEVEL_PAGE_SIZE;
      for (let slot = 0; slot < LEVEL_PAGE_SIZE; slot++) {
        if (!hit(levelButtonRect(layout, slot), p)) continue;
        const index = start + slot + 1;
        // 该序号不存在（最后一页的空槽位）或尚未解锁时，点击无效
        if (index > cachedUnlocked || !levels.some((level) => level.index === index)) continue;
        enterLevel(index);
        return;
      }
      return;
    }

    if (hit(layout.hintBtn, p)) {
      if (!animator.busy) showHint();
      return;
    }

    if (hit(layout.undoBtn, p)) {
      if (!animator.busy) {
        board.undo();
        clearHint();
      }
      return;
    }

    if (hit(layout.restartBtn, p)) {
      if (!animator.busy) {
        board.reset();
        mistakes = 0;
        clearHint();
      }
      return;
    }

    if (hit(layout.levelBtn, p)) {
      if (!animator.busy) openLevels('none');
      return;
    }

    if (animator.busy) return;

    const cell = layout.board.w / board.size;
    const col = Math.floor((p.x - layout.board.x) / cell);
    const row = Math.floor((p.y - layout.board.y) / cell);
    if (col < 0 || col >= board.size || row < 0 || row >= board.size) return;
    const piece = board.pieceAt(col, row);
    if (piece === null) return;

    const result = board.pullResult(piece.id);
    const distance = result.slide * cell;
    clearHint();
    if (result.ok) {
      board.remove(piece.id);
      host.playSound('pull');
      host.vibrate('light');
      console.info(
        `[sunmao] pull ${piece.id} ok level=${levels[current].index} remaining=${board.pieces.length - board.removedIds.size}`,
      );
      animator.start(piece.id, 'slide-out', piece.pull, distance, afterPull);
    } else {
      mistakes++;
      host.playSound('bump');
      host.vibrate('heavy');
      console.info(`[sunmao] pull ${piece.id} blocked level=${levels[current].index} mistakes=${mistakes}`);
      animator.start(piece.id, 'bump', piece.pull, distance, () => {});
    }
  }

  return {
    id: 'chaisun',

    enter(): void {
      // 设置只在工坊首页改动，进入时重新读取一次
      soundOn = loadSettings(host.storage).sound;
      refreshProgressCache();
      enterLevel(cachedStartLevel);
    },

    leave(): void {
      animator.reset();
      clearHint();
      wasAnimating = false;
    },

    update(now: number): boolean {
      animator.update(now);
      // 提示到期后清除高亮，并补画一帧让描边消失
      if (hintId !== null && Date.now() >= hintUntil) {
        hintId = null;
        dirty = true;
      }
      const resultAnimating = panel === 'result' && Date.now() - resultShownAt < RESULT_POP_DURATION;
      // 空闲（没有动画、提示、结算弹出或状态变化）时跳过绘制
      const needRedraw =
        animator.busy || wasAnimating || dirty || resultAnimating || hintId !== null;
      wasAnimating = animator.busy;
      return needRedraw;
    },

    draw(): void {
      host.renderer.draw(buildView());
      dirty = false;
    },

    onPointer,

    // 卷一只用点击，不处理拖动
    onPointerMove(): void {},
    onPointerUp(): void {},

    summary(): GameSummary {
      refreshProgressCache();
      return {
        total: levels.length,
        cleared: cachedClearedCount,
        stars: cachedTotalStars,
        startLevel: cachedStartLevel,
      };
    },

    debugState(): Record<string, unknown> {
      return {
        panel,
        level: levels[current].index,
        remaining: board.pieces.length - board.removedIds.size,
        mistakes,
        totalStars: totalStars(levels, progress.stars),
        hint: hintId !== null && Date.now() < hintUntil,
        sound: soundOn,
      };
    },
  };
}

import { Board, starsFor } from './core/board.js';
import { LEVELS, TUTORIAL_LEVELS } from './core/levels.js';
import { totalStars, unlockedIndex } from './core/progress.js';
import { solve, validateLevel } from './core/solver.js';
import type { Point } from './core/types.js';
import type { Env, SoundKind } from './platform/env.js';
import { hit, LEVEL_PAGE_SIZE, levelButtonRect, Renderer, type Panel, type ViewState } from './render/renderer.js';
import { loadSettings, saveSettings } from './settings.js';
import { loadProgress, saveProgress, type Progress } from './storage.js';
import { Animator } from './ui/animation.js';

/** 默认分享标题 */
const DEFAULT_SHARE_TITLE = '榫卯工坊：按正确顺序抽出木条，拆开榫卯结构';
/** 提示高亮的持续时间，单位毫秒 */
const HINT_DURATION = 2500;
/** 结算面板星级弹出的持续时间，单位毫秒 */
const RESULT_POP_DURATION = 420;
/** 切换关卡后短暂忽略输入，避免同一次点击穿透到新台面 */
const INPUT_LOCK = 250;

/** 手工教学关的序号，启动时额外做可解性校验 */
const TUTORIAL_INDICES = new Set(TUTORIAL_LEVELS.map((level) => level.index));

/** 自动化验证读取的只读状态 */
interface DebugState {
  /** 当前面板 */
  panel: Panel;
  /** 当前关卡序号 */
  level: number;
  /** 台面上剩余的木条数 */
  remaining: number;
  /** 本关失误次数 */
  mistakes: number;
  /** 存档中的星星总数 */
  totalStars: number;
  /** 是否正在显示提示高亮 */
  hint: boolean;
  /** 是否开启音效 */
  sound: boolean;
}

/**
 * 跳过数据有误的关卡，并说明原因。
 * 1000 关全量求解在真机上会明显拖慢启动，所以生成关卡只做结构校验，
 * 可解性由单元测试和生成脚本保证；手工教学关数量少，额外做求解校验。
 */
function loadableLevels() {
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

/** 在指定环境中启动游戏，浏览器和抖音小游戏共用这一套流程 */
export function startGame(env: Env): void {
  const levels = loadableLevels();
  if (levels.length === 0) throw new Error('没有可以游玩的关卡');

  const levelIndices = levels.map((level) => level.index);
  const storage = env.storage();
  let settings = loadSettings(storage);

  let current = 0;
  let board = new Board(levels[0]);
  let mistakes = 0;
  let panel: Panel = 'home';
  let levelsReturn: Panel = 'none';
  let levelsPage = 0;
  let resultStars = 0;
  let progress: Progress = loadProgress(storage);
  /** 首页占位卡片的提示文字，以及提示的过期时间 */
  let homeTip = '';
  let homeTipUntil = 0;
  let homeTipTimer: ReturnType<typeof setTimeout> | null = null;
  let inputLockUntil = 0;
  /** 提示高亮的木条编号和过期时间 */
  let hintId: number | null = null;
  let hintUntil = 0;
  /** 结算面板出现的时间，用于星级弹出动画 */
  let resultShownAt = 0;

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

  const animator = new Animator();
  const renderer = new Renderer(env);
  // 尺寸变化后重新绘制一帧
  env.onResize(() => {
    dirty = true;
  });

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

  /** 播放音效；设置关闭或不支持时静默跳过 */
  function playSound(kind: SoundKind): void {
    if (!settings.sound) return;
    try {
      env.playSound(kind);
    } catch {
      // 音效失败不影响游戏
    }
  }

  /** 更新分享标题；平台不支持时忽略 */
  function setShareTitle(title: string): void {
    try {
      env.setShareTitle(title);
    } catch {
      // 分享能力不可用时忽略
    }
  }

  // 延后到启动完成后再接入分享，减少启动阶段的原生调用
  setTimeout(() => {
    try {
      env.enableShare(DEFAULT_SHARE_TITLE);
      env.setShareTitle(DEFAULT_SHARE_TITLE);
    } catch {
      // 分享能力不可用时忽略
    }
  }, 0);

  let reportedError = false;
  /** 上报运行错误；只提示第一次，避免连续弹窗 */
  function reportError(error: unknown): void {
    if (reportedError) return;
    reportedError = true;
    const message = error instanceof Error ? error.message : String(error);
    console.error('[sunmao] caught', error);
    try {
      env.reportError(message);
    } catch {
      // 上报失败时只保留控制台日志
    }
  }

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

  /** 显示一条首页提示，并在 2 秒后自动消失 */
  function showHomeTip(text: string): void {
    homeTip = text;
    homeTipUntil = Date.now() + 2000;
    dirty = true;
    if (homeTipTimer !== null) clearTimeout(homeTipTimer);
    homeTipTimer = setTimeout(() => {
      homeTip = '';
      homeTipUntil = 0;
      homeTipTimer = null;
      dirty = true;
    }, 2000);
  }

  /** 清除首页提示和定时器 */
  function clearHomeTip(): void {
    if (homeTipTimer !== null) {
      clearTimeout(homeTipTimer);
      homeTipTimer = null;
    }
    homeTip = '';
    homeTipUntil = 0;
  }

  /** 进入指定序号的关卡，序号从 1 开始；该序号的关卡不存在时不做任何事 */
  function enterLevel(index: number): void {
    const i = levels.findIndex((level) => level.index === index);
    if (i < 0) return;
    animator.reset();
    clearHint();
    clearHomeTip();
    current = i;
    board = new Board(levels[current]);
    mistakes = 0;
    resultStars = 0;
    resultShownAt = 0;
    panel = 'none';
    inputLockUntil = Date.now() + INPUT_LOCK;
    setShareTitle(`榫卯工坊 · 第 ${index} 关`);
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
    saveProgress(storage, progress);
    panel = 'result';
    resultShownAt = Date.now();
    dirty = true;
    playSound('clear');
    setShareTitle(`我在榫卯工坊拆开了第 ${index} 关，获得 ${resultStars} 星`);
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
      homeTip: Date.now() < homeTipUntil ? homeTip : '',
      resultStars,
      bestStars: cachedBestStars,
      unlocked: cachedUnlocked,
      totalStars: cachedTotalStars,
      clearedCount: cachedClearedCount,
      soundOn: settings.sound,
      hintId: hintVisible ? hintId : null,
      hintPulse: 0.5 + 0.5 * Math.sin(Date.now() / 160),
      resultPop,
      levels: levelIndices,
      busy: animator.busy,
    };
  }

  // 暴露只读状态，供小游戏模拟器的自动化验证读取。
  // 部分真机引擎没有 globalThis，必须先判断，否则启动即报错。
  if (typeof globalThis !== 'undefined') {
    (globalThis as unknown as { __sunmaoDebug?: () => DebugState }).__sunmaoDebug = () => ({
      panel,
      level: levels[current].index,
      remaining: board.pieces.length - board.removedIds.size,
      mistakes,
      totalStars: totalStars(levels, progress.stars),
      hint: hintId !== null && Date.now() < hintUntil,
      sound: settings.sound,
    });
  }

  /** 处理一次点击 */
  function onPointer(p: Point): void {
    dirty = true;
    if (Date.now() < inputLockUntil) return;
    refreshProgressCache();
    const layout = renderer.layout;

    if (panel === 'home') {
      if (hit(layout.soundBtn, p)) {
        settings = { sound: !settings.sound };
        saveSettings(storage, settings);
        if (settings.sound) playSound('pull');
        return;
      }
      // 整张“卷一 · 拆榫”卡片和卡片里的按钮都可以进入游戏
      if (hit(layout.startBtn, p) || hit(layout.homeCard, p)) {
        enterLevel(cachedStartLevel);
        return;
      }
      // 卷二、卷三还是占位，点击后给一条短暂的提示
      const tips = ['卷二 · 鲁班锁筹备中，敬请期待', '卷三 · 斗拱筹备中，敬请期待'];
      layout.homeFuture.forEach((rect, i) => {
        if (!hit(rect, p)) return;
        showHomeTip(tips[i]);
      });
      return;
    }

    // 任意游戏界面都可以回到工坊首页
    if (hit(layout.homeBackBtn, p)) {
      animator.reset();
      clearHint();
      clearHomeTip();
      panel = 'home';
      setShareTitle(DEFAULT_SHARE_TITLE);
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
        setShareTitle(`榫卯工坊 · 第 ${levels[current].index} 关`);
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
      playSound('pull');
      env.vibrate('light');
      console.info(
        `[sunmao] pull ${piece.id} ok level=${levels[current].index} remaining=${board.pieces.length - board.removedIds.size}`,
      );
      animator.start(piece.id, 'slide-out', piece.pull, distance, afterPull);
    } else {
      mistakes++;
      playSound('bump');
      env.vibrate('heavy');
      console.info(`[sunmao] pull ${piece.id} blocked level=${levels[current].index} mistakes=${mistakes}`);
      animator.start(piece.id, 'bump', piece.pull, distance, () => {});
    }
  }

  function frame(now: number): void {
    try {
      animator.update(now);
      // 提示到期后清除高亮，并补画一帧让描边消失
      if (hintId !== null && Date.now() >= hintUntil) {
        hintId = null;
        dirty = true;
      }
      const resultAnimating = panel === 'result' && Date.now() - resultShownAt < RESULT_POP_DURATION;
      // 空闲（没有动画、提示、结算弹出或状态变化）时跳过绘制
      if (animator.busy || wasAnimating || dirty || resultAnimating || hintId !== null) {
        renderer.draw(buildView());
        dirty = false;
      }
      wasAnimating = animator.busy;
    } catch (error) {
      reportError(error);
    }
    // 即使这一帧出错也继续调度，避免被平台判定为卡死
    requestAnimationFrame(frame);
  }

  env.onTap((x, y) => {
    try {
      onPointer(renderer.toLogical(x, y));
    } catch (error) {
      reportError(error);
    }
  });
  requestAnimationFrame(frame);
}

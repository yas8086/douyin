import { starsFor } from '../core/board.js';
import { totalStars, unlockedIndex } from '../core/progress.js';
import type { Point, Rect } from '../core/types.js';
import { Board } from '../luban/board.js';
import {
  createCamera,
  flipCamera,
  resetCamera,
  rotateCamera,
  type Camera,
  type Viewport,
} from '../luban/camera.js';
import { createLockRenderer, type LockRenderer } from '../luban/gl.js';
import { drawInfoPanel, infoLayout } from '../luban/info.js';
import { BURR_LEVELS } from '../luban/levels.js';
import { pickPiece } from '../luban/pick.js';
import { drawHintArrow, type LockView, type PiecePose } from '../luban/render.js';
import type { BurrLevelDef, Sign } from '../luban/types.js';
import { validateLevel } from '../luban/validate.js';
import { hit, LEVEL_PAGE_SIZE, levelButtonRect, type Layout } from '../render/renderer.js';
import {
  COLOR,
  drawButton,
  drawPrimaryButton,
  drawStars,
  drawText,
  roundRectPath,
} from '../render/widgets.js';
import { loadProgress, saveProgress, type Progress } from '../storage.js';
import { DURATION } from '../ui/animation.js';
import type { GameHost, GameModule, GameSummary } from './types.js';

/** 卷二进度在本地存储中的键，与卷一互不干扰 */
const PROGRESS_KEY = 'sunmao-workshop-burr-progress-v1';
/** 提示高亮的持续时间，单位毫秒 */
const HINT_DURATION = 2500;
/** 结算面板星级弹出的持续时间，单位毫秒 */
const RESULT_POP_DURATION = 420;
/** 进入关卡后短暂忽略输入，避免同一次点击穿透到新台面 */
const INPUT_LOCK = 250;
/** 按下后累计位移超过这个逻辑像素数就算拖动，抬起时不再触发点击 */
const DRAG_THRESHOLD = 6;
/** 锁体占视口的比例 */
const LOCK_FILL = 0.7;
/** 被挡木条回弹时的抖动幅度，单位是网格单位 */
const BUMP_SHAKE = 0.12;
/** 缩放按钮循环的倍数 */
const ZOOM_STEPS: readonly number[] = [1, 1.25, 1.5, 0.8];
/** 视口内小按钮的宽高、间距和边距 */
const VIEW_BTN_W = 56;
const VIEW_BTN_H = 28;
const VIEW_BTN_GAP = 8;
const VIEW_BTN_MARGIN = 10;
/** 「小识」按钮的宽度 */
const INFO_BTN_W = 52;

/** 当前面板 */
type LubanPanel = 'none' | 'result' | 'levels' | 'info';

/** 正在播放的动画：木条滑出并淡出，或滑到阻挡处后弹回 */
interface Motion {
  /** 木条编号 */
  readonly id: number;
  /** 动画类型 */
  readonly kind: 'out' | 'bump';
  /** 抽出方向 */
  readonly dir: Sign;
  /** 沿抽出方向滑动的距离，单位是网格单位 */
  readonly distance: number;
  /** 滑出阶段的时长；紧贴阻挡物时为 0 */
  readonly out: number;
  /** 回弹阶段的时长；滑出动画没有回弹阶段，为 0 */
  readonly back: number;
  /** 开始时间 */
  readonly start: number;
  /** 动画结束时的回调 */
  readonly onDone: () => void;
}

/** 跳过数据有误的关卡，并说明原因 */
function loadableLevels(): BurrLevelDef[] {
  return BURR_LEVELS.filter((level) => {
    const issues = validateLevel(level);
    if (issues.length > 0) {
      console.warn('已跳过这一关', issues);
      return false;
    }
    return true;
  });
}

/** 缓出曲线 */
function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

/** 缩放按钮的下一个倍数：1 → 1.25 → 1.5 → 0.8 → 1 循环 */
function nextZoom(current: number): number {
  for (let i = 0; i < ZOOM_STEPS.length; i++) {
    if (Math.abs(ZOOM_STEPS[i] - current) < 1e-6) return ZOOM_STEPS[(i + 1) % ZOOM_STEPS.length];
  }
  return ZOOM_STEPS[0];
}

/**
 * 三维视图的视口：投影中心取视图中心，
 * scale 让锁体包围盒的体对角线约占视口短边的 70%，任何角度下都留在视图内。
 */
export function lockViewport(view: Rect, size: number): Viewport {
  return {
    cx: view.x + view.w / 2,
    cy: view.y + view.h / 2,
    scale: (Math.min(view.w, view.h) * LOCK_FILL) / (size * Math.sqrt(3)),
  };
}

/** 视口内的三个小按钮：左下角「翻转」，右下角「缩放」和「复位」 */
export function viewButtons(layout: Layout): { flip: Rect; zoom: Rect; reset: Rect } {
  const b = layout.board;
  const y = b.y + b.h - VIEW_BTN_MARGIN - VIEW_BTN_H;
  const right = b.x + b.w - VIEW_BTN_MARGIN - VIEW_BTN_W;
  return {
    flip: { x: b.x + VIEW_BTN_MARGIN, y, w: VIEW_BTN_W, h: VIEW_BTN_H },
    zoom: { x: right, y, w: VIEW_BTN_W, h: VIEW_BTN_H },
    reset: { x: right - VIEW_BTN_GAP - VIEW_BTN_W, y, w: VIEW_BTN_W, h: VIEW_BTN_H },
  };
}

/**
 * 「小识」按钮：紧跟在关卡号文字之后。
 * 关卡号在 20px 粗体下的宽度按两个汉字各 20px、两个空格各 5px、每个数字 11px 估算，
 * 这样点击判定和绘制用同一个位置，不需要先画一帧。
 */
export function infoButtonRect(layout: Layout, levelIndex: number): Rect {
  const back = layout.homeBackBtn;
  const labelW = 50 + String(levelIndex).length * 11;
  return {
    x: back.x + back.w + 16 + labelW + 12,
    y: back.y,
    w: INFO_BTN_W,
    h: back.h,
  };
}

/** 创建“卷二 · 鲁班锁”玩法模块，全部状态和流程都收在这个闭包里 */
export function createLubanGame(host: GameHost): GameModule {
  const levels = loadableLevels();
  if (levels.length === 0) throw new Error('没有可以游玩的关卡');

  const levelIndices = levels.map((level) => level.index);

  let current = 0;
  let board = new Board(levels[0]);
  let mistakes = 0;
  let panel: LubanPanel = 'none';
  /** 关闭关卡列表后回到哪个面板 */
  let levelsReturn: LubanPanel = 'none';
  let levelsPage = 0;
  let resultStars = 0;
  let progress: Progress = loadProgress(host.storage, PROGRESS_KEY);
  let inputLockUntil = 0;
  /** 提示高亮的木条编号、抽出方向和过期时间 */
  let hintId: number | null = null;
  let hintDir: Sign | null = null;
  let hintUntil = 0;
  /** 结算面板出现的时间，用于星级弹出动画 */
  let resultShownAt = 0;
  let camera: Camera = createCamera();
  /** 正在播放动画的木条；动画期间不接受操作 */
  let motion: Motion | null = null;
  /** 说明面板当前页码 */
  let infoPage = 0;

  /** 只在状态变化或动画播放时重绘，空闲时停止绘制以降低耗电 */
  let dirty = true;
  let wasAnimating = false;

  /** 三维锁体的 WebGL 渲染器；第一次绘制时才创建，设备不支持时保持为 null */
  let lockRenderer: LockRenderer | null = null;
  let lockRendererTried = false;

  /** 取得锁体渲染器，创建失败时返回 null */
  function renderer(): LockRenderer | null {
    if (!lockRendererTried) {
      lockRendererTried = true;
      try {
        lockRenderer = createLockRenderer(host.createCanvas());
      } catch (error) {
        console.error('[sunmao] 无法创建 WebGL 渲染器', error);
      }
    }
    return lockRenderer;
  }

  /** 按下中的指针：起点、上一次的位置、是否已经算拖动、拖动是否作用在三维视图上 */
  let tracking = false;
  let tapPoint: Point = { x: 0, y: 0 };
  let lastX = 0;
  let lastY = 0;
  let dragging = false;
  let dragInView = false;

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
    hintDir = null;
    hintUntil = 0;
  }

  /** 高亮一根当前可以抽出的木条，并标出抽出方向 */
  function showHint(): void {
    const moves = board.pullable();
    if (moves.length === 0) return;
    hintId = moves[0].id;
    hintDir = moves[0].dir;
    hintUntil = Date.now() + HINT_DURATION;
    dirty = true;
  }

  /** 进入指定序号的关卡，序号从 1 开始；该序号的关卡不存在时不做任何事 */
  function enterLevel(index: number): void {
    const i = levels.findIndex((level) => level.index === index);
    if (i < 0) return;
    motion = null;
    clearHint();
    // 换一把锁时回到默认视角，重玩本关时保留玩家转好的角度
    if (i !== current) camera = resetCamera();
    current = i;
    board = new Board(levels[current]);
    mistakes = 0;
    resultStars = 0;
    resultShownAt = 0;
    panel = 'none';
    inputLockUntil = Date.now() + INPUT_LOCK;
    dirty = true;
    host.setShareTitle(`榫卯工坊 · 鲁班锁 第 ${index} 关`);
  }

  /** 打开关卡列表，并定位到当前可进入的最大关卡所在页，关闭后回到 from 指定的面板 */
  function openLevels(from: LubanPanel): void {
    refreshProgressCache();
    const pageCount = Math.max(1, Math.ceil(levels.length / LEVEL_PAGE_SIZE));
    levelsPage = Math.min(pageCount - 1, Math.floor((cachedUnlocked - 1) / LEVEL_PAGE_SIZE));
    levelsReturn = from;
    panel = 'levels';
    clearHint();
    dirty = true;
  }

  /** 木条滑出的动画结束后，检查本关是否完成 */
  function afterPull(): void {
    if (!board.isClear()) return;
    resultStars = starsFor(mistakes);
    const index = levels[current].index;
    const best = Math.max(progress.stars[index] ?? 0, resultStars);
    progress = { stars: { ...progress.stars, [index]: best } };
    saveProgress(host.storage, progress, PROGRESS_KEY);
    panel = 'result';
    resultShownAt = Date.now();
    dirty = true;
    host.playSound('clear');
    host.setShareTitle(`我在榫卯工坊拆开了第 ${index} 把鲁班锁，获得 ${resultStars} 星`);
    console.info(`[sunmao] clear burr level=${index} stars=${resultStars}`);
  }

  /** 开始一段木条动画；同一时间只播放一段 */
  function startMotion(
    id: number,
    kind: 'out' | 'bump',
    dir: Sign,
    distance: number,
    onDone: () => void,
  ): void {
    motion = {
      id,
      kind,
      dir,
      distance,
      out: kind === 'out' ? DURATION.slideOut : distance === 0 ? 0 : DURATION.bumpOut,
      back: kind === 'out' ? 0 : DURATION.bumpBack,
      start: Date.now(),
      onDone,
    };
    dirty = true;
  }

  /** 木条在动画中的位移与透明度 */
  function poseOf(m: Motion, now: number): PiecePose {
    const t = Math.max(0, now - m.start);
    if (m.kind === 'out') {
      // 沿长轴滑出，同时从 1 淡出到 0
      const p = Math.min(1, t / m.out);
      return { offset: m.dir * m.distance * easeOut(p), alpha: 1 - p };
    }
    if (t < m.out) return { offset: m.dir * m.distance * easeOut(t / m.out), alpha: 1 };
    // 弹回原位，并在回弹过程中沿抽出方向来回抖动
    const u = Math.min(1, (t - m.out) / m.back);
    const shake = Math.sin(u * Math.PI * 4) * BUMP_SHAKE * (1 - u);
    return { offset: m.dir * (m.distance * (1 - easeOut(u)) + shake), alpha: 1 };
  }

  /** 汇总当前状态，供绘制和拾取使用 */
  function buildLockView(now: number): LockView {
    const poses = new Map<number, PiecePose>();
    if (motion !== null) poses.set(motion.id, poseOf(motion, now));
    const hintVisible = hintId !== null && now < hintUntil;
    return {
      size: board.size,
      pieces: board.pieces,
      removed: board.removedIds,
      poses,
      hintId: hintVisible ? hintId : null,
      hintDir: hintVisible ? hintDir : null,
      hintPulse: 0.5 + 0.5 * Math.sin(now / 160),
    };
  }

  /** 处理一次点击，p 是按下时的逻辑坐标 */
  function handleClick(p: Point): void {
    dirty = true;
    if (Date.now() < inputLockUntil) return;
    refreshProgressCache();
    const layout = host.renderer.layout;
    const levelIndex = levels[current].index;

    // 任意界面都可以回到工坊首页
    if (hit(layout.homeBackBtn, p)) {
      motion = null;
      clearHint();
      host.requestHome();
      return;
    }

    if (panel === 'info') {
      // 按钮位置与 drawInfoPanel 返回的一致：首页没有上一页，末页没有下一页
      const buttons = infoLayout(layout.board, infoPage);
      if (hit(buttons.close, p)) {
        panel = 'none';
        return;
      }
      if (buttons.prev !== null && hit(buttons.prev, p)) {
        infoPage--;
        return;
      }
      if (buttons.next !== null && hit(buttons.next, p)) {
        infoPage++;
      }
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
        host.setShareTitle(`榫卯工坊 · 鲁班锁 第 ${levelIndex} 关`);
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
        const index: number | undefined = levelIndices[start + slot];
        // 该序号不存在（最后一页的空槽位）或尚未解锁时，点击无效
        if (index === undefined || index > cachedUnlocked) continue;
        enterLevel(index);
        return;
      }
      return;
    }

    if (hit(layout.hintBtn, p)) {
      if (motion === null) showHint();
      return;
    }

    if (hit(layout.undoBtn, p)) {
      if (motion === null) {
        board.undo();
        clearHint();
      }
      return;
    }

    if (hit(layout.restartBtn, p)) {
      if (motion === null) {
        board.reset();
        mistakes = 0;
        clearHint();
      }
      return;
    }

    if (hit(layout.levelBtn, p)) {
      if (motion === null) openLevels('none');
      return;
    }

    const buttons = viewButtons(layout);
    if (hit(buttons.flip, p)) {
      camera = flipCamera(camera);
      return;
    }
    if (hit(buttons.zoom, p)) {
      camera = { yaw: camera.yaw, pitch: camera.pitch, zoom: nextZoom(camera.zoom) };
      return;
    }
    if (hit(buttons.reset, p)) {
      camera = resetCamera();
      return;
    }

    if (hit(infoButtonRect(layout, levelIndex), p)) {
      infoPage = 0;
      panel = 'info';
      return;
    }

    // 动画期间不接受操作
    if (motion !== null) return;

    // 只有三维视图里的点击才拾取木条
    if (!hit(layout.board, p)) return;
    const size = board.size;
    const picked = pickPiece(
      buildLockView(Date.now()),
      camera,
      size,
      lockViewport(layout.board, size),
      p.x,
      p.y,
    );
    if (picked === null) return;

    const result = board.pullResult(picked.pieceId, picked.dir);
    clearHint();
    if (result.ok) {
      board.remove(picked.pieceId, picked.dir);
      host.playSound('pull');
      host.vibrate('light');
      console.info(
        `[sunmao] burr pull ${picked.pieceId} ok level=${levelIndex} remaining=${board.pieces.length - board.removedIds.size}`,
      );
      startMotion(picked.pieceId, 'out', picked.dir, result.slide, afterPull);
    } else {
      mistakes++;
      host.playSound('bump');
      host.vibrate('heavy');
      console.info(
        `[sunmao] burr pull ${picked.pieceId} blocked level=${levelIndex} mistakes=${mistakes}`,
      );
      startMotion(picked.pieceId, 'bump', picked.dir, result.slide, () => {});
    }
  }

  /** 顶部：返回工坊、关卡号和「小识」 */
  function drawTopBar(ctx: CanvasRenderingContext2D, layout: Layout): void {
    // 右上角留给抖音小游戏的胶囊按钮
    drawButton(ctx, layout.homeBackBtn, '‹ 工坊', true, 13);
    const index = levels[current].index;
    drawText(
      ctx,
      `第 ${index} 关`,
      layout.homeBackBtn.x + layout.homeBackBtn.w + 16,
      layout.titleY,
      20,
      COLOR.ink,
      'left',
      'bold',
    );
    drawButton(ctx, infoButtonRect(layout, index), '小识', true, 13);
  }

  /** 三维视图：锁体和视口内的三个小按钮 */
  function drawLockArea(ctx: CanvasRenderingContext2D, layout: Layout): void {
    const b = layout.board;
    const bg = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    bg.addColorStop(0, '#f1e3cb');
    bg.addColorStop(1, '#dcc8a6');
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = COLOR.homeCardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 锁体只画在视图范围内，滑出的木条不会画到状态栏和按钮上
    ctx.save();
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.clip();
    const size = board.size;
    const view = buildLockView(Date.now());
    const vp = lockViewport(b, size);
    const lock = renderer();
    if (lock === null) {
      drawText(ctx, '当前设备不支持 WebGL，无法显示三维鲁班锁', b.x + b.w / 2, b.y + b.h / 2, 13, COLOR.inkSoft);
    } else {
      // 离屏画布按屏幕像素比取尺寸，再整体贴回三维视图
      const ratio = host.renderer.pixelScale;
      lock.render(view, camera, vp, Math.max(1, Math.round(b.w * ratio)), Math.max(1, Math.round(b.h * ratio)));
      ctx.drawImage(lock.canvas, b.x, b.y, b.w, b.h);
      drawHintArrow(ctx, view, camera, vp);
    }
    ctx.restore();

    const buttons = viewButtons(layout);
    drawButton(ctx, buttons.flip, '翻转', true, 12);
    drawButton(ctx, buttons.zoom, '缩放', true, 12);
    drawButton(ctx, buttons.reset, '复位', true, 12);
  }

  /** 状态栏：左侧失误次数，右侧星级 */
  function drawStatus(ctx: CanvasRenderingContext2D, layout: Layout): void {
    drawText(ctx, `失误 ${mistakes} 次`, 24, layout.statusY, 16, COLOR.ink, 'left');
    drawStars(ctx, layout.width - 34, layout.statusY, starsFor(mistakes), 22, 'right');
  }

  /** 底部：操作提示和四个按钮 */
  function drawBottom(ctx: CanvasRenderingContext2D, layout: Layout): void {
    const hintActive = hintId !== null;
    drawText(
      ctx,
      hintActive ? '试试发光的木条，朝箭头方向抽出' : '点木条的一端抽出，拖动可旋转视角',
      layout.width / 2,
      layout.hintY,
      14,
      hintActive ? COLOR.primary : COLOR.inkSoft,
    );
    const playing = panel === 'none' && motion === null;
    const levelEnabled = (panel === 'none' || panel === 'levels') && motion === null;
    drawButton(ctx, layout.hintBtn, '提示', playing, 14);
    drawButton(ctx, layout.undoBtn, '撤销', playing && !board.isInitial(), 14);
    drawButton(ctx, layout.levelBtn, '选择关卡', levelEnabled, 13);
    drawButton(ctx, layout.restartBtn, '重开', playing, 14);
  }

  /** 结算面板：覆盖三维视图 */
  function drawResultPanel(ctx: CanvasRenderingContext2D, layout: Layout): void {
    const b = layout.board;
    ctx.fillStyle = COLOR.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    const c = layout.resultCard;
    roundRectPath(ctx, c.x, c.y, c.w, c.h, 12);
    ctx.fillStyle = COLOR.card;
    ctx.fill();
    drawText(ctx, '拆解完成', layout.width / 2, c.y + 38, 20, COLOR.ink, 'center', 'bold');
    const pop = Math.max(0, Math.min(1, (Date.now() - resultShownAt) / RESULT_POP_DURATION));
    const eased = 1 - (1 - pop) * (1 - pop);
    ctx.save();
    ctx.globalAlpha = 0.35 + eased * 0.65;
    drawStars(ctx, layout.width / 2, c.y + 88, resultStars, 30, 'center', 15 * (0.7 + eased * 0.3));
    ctx.restore();
    drawText(ctx, `失误 ${mistakes} 次`, layout.width / 2, c.y + 120, 13, COLOR.inkSoft);
    const last = levelIndices[levelIndices.length - 1];
    drawPrimaryButton(ctx, layout.nextBtn, levels[current].index >= last ? '返回关卡选择' : '下一关');
    drawButton(ctx, layout.replayBtn, '重玩本关', true, 12);
  }

  /** 分页关卡选择面板：覆盖三维视图 */
  function drawLevelsPanel(ctx: CanvasRenderingContext2D, layout: Layout): void {
    const b = layout.board;
    ctx.fillStyle = COLOR.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    drawText(ctx, '选择关卡', layout.width / 2, layout.levelsTitleY, 18, COLOR.card, 'center', 'bold');

    // 按每页 15 关切片绘制，页码越界时收敛到合法范围
    const pageCount = Math.max(1, Math.ceil(levels.length / LEVEL_PAGE_SIZE));
    const page = Math.min(pageCount - 1, Math.max(0, levelsPage));
    const start = page * LEVEL_PAGE_SIZE;
    const pageLevels = levelIndices.slice(start, start + LEVEL_PAGE_SIZE);
    pageLevels.forEach((index, slot) => {
      const r = levelButtonRect(layout, slot);
      const locked = index > cachedUnlocked;
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
      ctx.fillStyle = locked ? COLOR.cellLocked : COLOR.cell;
      ctx.fill();
      // 当前正在游玩的关卡用金色描边标出
      if (index === levels[current].index) {
        roundRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 7);
        ctx.strokeStyle = COLOR.primary;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      // 三位数的关卡号用更小的字号，避免溢出按钮
      const size = index >= 100 ? 13 : 16;
      drawText(
        ctx,
        String(index),
        r.x + r.w / 2,
        r.y + r.h / 2 - 6,
        size,
        locked ? COLOR.btnTextDisabled : COLOR.ink,
      );
      drawStars(ctx, r.x + r.w / 2, r.y + r.h - 12, cachedBestStars.get(index) ?? 0, 11, 'center', 4);
    });

    drawButton(ctx, layout.pagePrevBtn, '上一页', page > 0);
    drawButton(ctx, layout.pageNextBtn, '下一页', page < pageCount - 1);
    drawText(ctx, `第 ${page + 1} / ${pageCount} 页`, layout.width / 2, layout.levelsPageY, 13, COLOR.card);
    drawText(
      ctx,
      `已获得 ${cachedTotalStars} / ${levels.length * 3} 颗星`,
      layout.width / 2,
      layout.levelsStarsY,
      13,
      COLOR.card,
    );
  }

  return {
    id: 'luban',

    enter(): void {
      refreshProgressCache();
      enterLevel(cachedStartLevel);
    },

    leave(): void {
      motion = null;
      clearHint();
      tracking = false;
      dragging = false;
      wasAnimating = false;
    },

    // 动画、提示、结算弹出和输入锁都读同一个时钟，测试里可以整体推进时间
    update(): boolean {
      const now = Date.now();
      if (motion !== null) {
        const m = motion;
        if (now - m.start >= m.out + m.back) {
          motion = null;
          m.onDone();
        }
      }
      // 提示到期后清除高亮，并补画一帧让描边和箭头消失
      if (hintId !== null && now >= hintUntil) {
        clearHint();
        dirty = true;
      }
      const resultAnimating = panel === 'result' && now - resultShownAt < RESULT_POP_DURATION;
      // 空闲（没有动画、提示、结算弹出或状态变化）时跳过绘制
      const needRedraw =
        motion !== null || wasAnimating || dirty || resultAnimating || hintId !== null;
      wasAnimating = motion !== null;
      return needRedraw;
    },

    draw(): void {
      host.renderer.drawWith((ctx, layout) => {
        drawTopBar(ctx, layout);
        drawLockArea(ctx, layout);
        drawStatus(ctx, layout);
        drawBottom(ctx, layout);
        if (panel === 'result' || (panel === 'levels' && levelsReturn === 'result')) {
          drawResultPanel(ctx, layout);
        }
        if (panel === 'levels') drawLevelsPanel(ctx, layout);
        if (panel === 'info') drawInfoPanel(ctx, layout.board, infoPage);
      });
      dirty = false;
    },

    onPointer(p: Point): void {
      const layout = host.renderer.layout;
      const buttons = viewButtons(layout);
      const onButton = hit(buttons.flip, p) || hit(buttons.zoom, p) || hit(buttons.reset, p);
      tracking = true;
      dragging = false;
      tapPoint = { x: p.x, y: p.y };
      lastX = p.x;
      lastY = p.y;
      // 拖动只作用在三维视图上，按钮和面板上的按下按点击处理
      dragInView = panel === 'none' && hit(layout.board, p) && !onButton;
    },

    onPointerMove(p: Point): void {
      if (!tracking) return;
      const dx = p.x - lastX;
      const dy = p.y - lastY;
      lastX = p.x;
      lastY = p.y;
      if (!dragging) {
        // 累计位移超过阈值才算拖动，抬起时不再触发点击
        if (Math.hypot(p.x - tapPoint.x, p.y - tapPoint.y) <= DRAG_THRESHOLD) return;
        dragging = true;
      }
      if (!dragInView) return;
      camera = rotateCamera(camera, dx, dy);
      dirty = true;
    },

    onPointerUp(): void {
      if (!tracking) return;
      tracking = false;
      if (dragging) {
        dragging = false;
        return;
      }
      handleClick(tapPoint);
    },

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
      };
    },
  };
}

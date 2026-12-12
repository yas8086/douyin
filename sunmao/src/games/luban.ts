import { starsFor } from '../core/board.js';
import { totalStars, unlockedIndex } from '../core/progress.js';
import type { Point, Rect } from '../core/types.js';
import { Board } from '../luban/board.js';
import {
  ZOOM_MAX,
  ZOOM_MIN,
  createCamera,
  flipCamera,
  resetCamera,
  rotateCamera,
  zoomCamera,
  type Camera,
  type Viewport,
} from '../luban/camera.js';
import { createLockRenderer, type LockRenderer } from '../luban/gl.js';
import { drawInfoPanel, infoLayout } from '../luban/info.js';
import { BURR_LEVELS } from '../luban/levels.js';
import { pickPiece } from '../luban/pick.js';
import { drawHintArrow, type LockView, type PiecePose } from '../luban/render.js';
import type { BurrLevelDef, BurrPieceDef, Sign } from '../luban/types.js';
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
import type { GameHost, GameModule, GameSummary } from './types.js';

/** 卷二进度在本地存储中的键，与卷一互不干扰 */
const PROGRESS_KEY = 'sunmao-workshop-burr-progress-v1';
/** 第一次进入时自动打开「怎么玩」，看过之后不再自动打开 */
const GUIDE_KEY = 'sunmao-workshop-burr-guide-v1';
/** 提示高亮的持续时间，单位毫秒 */
const HINT_DURATION = 2500;
/** 挡路木条发红的持续时间，单位毫秒 */
const BLOCK_DURATION = 1500;
/** 结算面板星级弹出的持续时间，单位毫秒 */
const RESULT_POP_DURATION = 420;
/** 进入关卡后短暂忽略输入，避免同一次点击穿透到新台面 */
const INPUT_LOCK = 250;
/** 在三维视图里按下后，累计位移超过这个逻辑像素数就算拖动，抬起时不再触发点击 */
const DRAG_THRESHOLD = 10;
/** 在按钮上按下后，累计位移超过这个逻辑像素数就算拖走，抬起时不再触发按钮 */
const TAP_SLOP = 30;
/** 锁体占视口的比例 */
const LOCK_FILL = 0.7;
/** 木条滑出并淡出的时长，单位毫秒 */
const SLIDE_OUT_MS = 420;
/** 被挡木条滑到阻挡处的时长，单位毫秒 */
const BUMP_OUT_MS = 160;
/** 被挡木条弹回并抖动的时长，单位毫秒 */
const BUMP_BACK_MS = 280;
/** 被挡木条回弹时的抖动幅度，单位是网格单位 */
const BUMP_SHAKE = 0.12;
/** 缩放按钮每按一次的倍数，以及缩放过渡的时长 */
const ZOOM_STEP = 1.25;
const ZOOM_DURATION = 180;
/** 展开视图里每根木条沿长轴错开的距离，单位是网格单位；以及展开、收拢的过渡时长 */
const EXPLODE_GAP = 1.4;
const EXPLODE_DURATION = 320;
/** 视口内小按钮的宽高、间距和边距 */
const VIEW_BTN_W = 48;
const VIEW_BTN_H = 28;
const VIEW_BTN_GAP = 6;
const VIEW_BTN_MARGIN = 10;
/** 「小识」按钮的宽度 */
const INFO_BTN_W = 52;
/** 小识里三维演示的节奏：装好停留、每根木条抽出的时长、拆完停留，单位都是毫秒 */
const DEMO_HOLD_MS = 1800;
const DEMO_PULL_MS = 900;
const DEMO_EMPTY_MS = 1200;

/** 当前面板 */
type LubanPanel = 'none' | 'result' | 'levels' | 'info';

/** 拖动或捏合作用在哪个三维视图上 */
type ViewTarget = 'lock' | 'demo';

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

/** 一段数值过渡：缩放和展开都按时间插值 */
interface Tween {
  readonly from: number;
  readonly to: number;
  readonly start: number;
  readonly duration: number;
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

/** 进度从 from 之后平滑升到 1，之前保持为 0 */
function smooth(p: number, from: number): number {
  const t = Math.min(1, Math.max(0, (p - from) / (1 - from)));
  return t * t * (3 - 2 * t);
}

/** 两根手指之间的距离；不足两根手指时返回 0 */
function spread(touches: readonly Point[]): number {
  if (touches.length < 2) return 0;
  return Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y);
}

/** 推进一段过渡：返回这一帧的数值和剩余的过渡，过渡播完时后者为 null */
function stepTween(tween: Tween, now: number): { value: number; rest: Tween | null } {
  const p = Math.min(1, (now - tween.start) / tween.duration);
  return {
    value: tween.from + (tween.to - tween.from) * easeOut(p),
    rest: p >= 1 ? null : tween,
  };
}

/** 一把锁的一种拆解顺序：每次抽第一根能抽出的木条 */
function solveOrder(level: BurrLevelDef): Array<{ id: number; dir: Sign; slide: number }> {
  const board = new Board(level);
  const order: Array<{ id: number; dir: Sign; slide: number }> = [];
  while (!board.isClear()) {
    const move = board.pullable()[0];
    // 关卡无解时到此为止，演示只会拆到能拆的部分
    if (move === undefined) break;
    const { slide } = board.pullResult(move.id, move.dir);
    board.remove(move.id, move.dir);
    order.push({ id: move.id, dir: move.dir, slide });
  }
  return order;
}

/**
 * 三维视图的视口：投影中心取视图中心，
 * scale 让锁体包围盒的体对角线约占视口短边的 70%，任何角度下都留在视图内。
 * extra 是展开视图里木条沿长轴多占的长度。
 */
export function lockViewport(view: Rect, size: number, extra = 0): Viewport {
  return {
    cx: view.x + view.w / 2,
    cy: view.y + view.h / 2,
    scale: (Math.min(view.w, view.h) * LOCK_FILL) / ((size + extra) * Math.sqrt(3)),
  };
}

/** 视口内的五个小按钮：左下角「翻转」「展开」，右下角「缩小」「放大」「复位」 */
export function viewButtons(layout: Layout): {
  flip: Rect;
  explode: Rect;
  zoomOut: Rect;
  zoomIn: Rect;
  reset: Rect;
} {
  const b = layout.board;
  const y = b.y + b.h - VIEW_BTN_MARGIN - VIEW_BTN_H;
  const right = b.x + b.w - VIEW_BTN_MARGIN - VIEW_BTN_W;
  const step = VIEW_BTN_W + VIEW_BTN_GAP;
  return {
    flip: { x: b.x + VIEW_BTN_MARGIN, y, w: VIEW_BTN_W, h: VIEW_BTN_H },
    explode: { x: b.x + VIEW_BTN_MARGIN + step, y, w: VIEW_BTN_W, h: VIEW_BTN_H },
    zoomOut: { x: right - step * 2, y, w: VIEW_BTN_W, h: VIEW_BTN_H },
    zoomIn: { x: right - step, y, w: VIEW_BTN_W, h: VIEW_BTN_H },
    reset: { x: right, y, w: VIEW_BTN_W, h: VIEW_BTN_H },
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
  /** 小识里演示用的锁：最后一把「钥匙」型六根，以及它的一种拆解顺序 */
  const demoLevel = levels[levels.length - 1];
  const demoOrder = solveOrder(demoLevel);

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
  /** 挡住刚才那根木条的木条编号和过期时间 */
  let blockIds: readonly number[] = [];
  let blockUntil = 0;
  /** 结算面板出现的时间，用于星级弹出动画 */
  let resultShownAt = 0;
  let camera: Camera = createCamera();
  /** 按钮触发的缩放过渡；捏合缩放直接生效 */
  let zoomTween: Tween | null = null;
  /** 展开视图是否打开、当前的展开程度（0 收拢，1 完全展开）和过渡 */
  let exploded = false;
  let explodeAmount = 0;
  let explodeTween: Tween | null = null;
  /** 正在播放动画的木条；动画期间不接受操作 */
  let motion: Motion | null = null;
  /** 说明面板当前页码 */
  let infoPage = 0;
  /** 说明面板里三维演示的相机和本轮开始的时间 */
  let demoCamera: Camera = createCamera();
  let demoStart = 0;
  /** 「怎么玩」是否已经自动展示过 */
  let guideSeen = false;
  try {
    guideSeen = host.storage?.getItem(GUIDE_KEY) === '1';
  } catch {
    // 存储不可用时按没看过处理，下次进入还会再展示
  }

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

  /** 按下中的指针：起点、上一次的位置、是否已经算拖动、拖动作用在哪个视图上 */
  let tracking = false;
  let tapPoint: Point = { x: 0, y: 0 };
  let lastX = 0;
  let lastY = 0;
  let dragging = false;
  let dragTarget: ViewTarget | null = null;
  /** 捏合缩放：上一帧两根手指之间的距离和作用在哪个视图上 */
  let pinchGap = 0;
  let pinchTarget: ViewTarget | null = null;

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

  /** 清除挡路木条的红光 */
  function clearBlock(): void {
    blockIds = [];
    blockUntil = 0;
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

  /** 打开「小识」面板的指定页，演示从装好的状态开始 */
  function openInfo(page: number): void {
    infoPage = page;
    panel = 'info';
    demoStart = Date.now();
    demoCamera = resetCamera();
    clearHint();
    clearBlock();
    dirty = true;
  }

  /** 进入指定序号的关卡，序号从 1 开始；该序号的关卡不存在时不做任何事 */
  function enterLevel(index: number): void {
    const i = levels.findIndex((level) => level.index === index);
    if (i < 0) return;
    motion = null;
    clearHint();
    clearBlock();
    // 换一把锁时回到默认视角并收拢，重玩本关时保留玩家转好的角度
    if (i !== current) {
      camera = resetCamera();
      zoomTween = null;
      exploded = false;
      explodeAmount = 0;
      explodeTween = null;
    }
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
    clearBlock();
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
      out: kind === 'out' ? SLIDE_OUT_MS : distance === 0 ? 0 : BUMP_OUT_MS,
      back: kind === 'out' ? 0 : BUMP_BACK_MS,
      start: Date.now(),
      onDone,
    };
    dirty = true;
  }

  /** 木条在动画中的位移与透明度 */
  function poseOf(m: Motion, now: number): PiecePose {
    const t = Math.max(0, now - m.start);
    if (m.kind === 'out') {
      // 沿长轴滑出，滑过大半之后才开始淡出
      const p = Math.min(1, t / m.out);
      return { offset: m.dir * m.distance * easeOut(p), alpha: 1 - smooth(p, 0.5) };
    }
    if (t < m.out) return { offset: m.dir * m.distance * easeOut(t / m.out), alpha: 1 };
    // 弹回原位，并在回弹过程中沿抽出方向来回抖动
    const u = Math.min(1, (t - m.out) / m.back);
    const shake = Math.sin(u * Math.PI * 4) * BUMP_SHAKE * (1 - u);
    return { offset: m.dir * (m.distance * (1 - easeOut(u)) + shake), alpha: 1 };
  }

  /** 展开视图里木条沿长轴错开的距离：同一方向上的木条依次一正一负 */
  function explodeShift(piece: BurrPieceDef): number {
    let order = 0;
    for (const other of board.pieces) {
      if (other.axis === piece.axis && other.id < piece.id) order++;
    }
    return (order % 2 === 0 ? EXPLODE_GAP : -EXPLODE_GAP) * explodeAmount;
  }

  /** 汇总当前状态，供绘制和拾取使用 */
  function buildLockView(now: number): LockView {
    const poses = new Map<number, PiecePose>();
    if (explodeAmount > 0) {
      for (const piece of board.pieces) {
        if (board.removedIds.has(piece.id)) continue;
        poses.set(piece.id, { offset: explodeShift(piece), alpha: 1 });
      }
    }
    let removed: ReadonlySet<number> = board.removedIds;
    if (motion !== null) {
      const m = motion;
      const piece = board.pieces.find((p) => p.id === m.id);
      const pose = poseOf(m, now);
      const shift = piece !== undefined && explodeAmount > 0 ? explodeShift(piece) : 0;
      poses.set(m.id, { offset: shift + pose.offset, alpha: pose.alpha });
      // 滑出的木条已经记入台面的移除列表，但动画播完之前仍然要画出来
      if (board.removedIds.has(m.id)) {
        const rest = new Set(board.removedIds);
        rest.delete(m.id);
        removed = rest;
      }
    }
    const hintVisible = hintId !== null && now < hintUntil;
    const blockVisible = now < blockUntil;
    return {
      size: board.size,
      pieces: board.pieces,
      removed,
      poses,
      hintId: hintVisible ? hintId : null,
      hintDir: hintVisible ? hintDir : null,
      hintPulse: 0.5 + 0.5 * Math.sin(now / 160),
      blockIds: blockVisible ? blockIds : [],
      blockPulse: 0.65 + 0.35 * Math.sin(now / 110),
    };
  }

  /** 小识里演示在某一时刻的状态：装好时钥匙发亮，然后按顺序逐根抽出，拆完再重新装回 */
  function buildDemoView(now: number): LockView {
    const count = demoOrder.length;
    const cycle = DEMO_HOLD_MS + count * DEMO_PULL_MS + DEMO_EMPTY_MS;
    let t = Math.max(0, now - demoStart) % cycle;
    const removed = new Set<number>();
    const poses = new Map<number, PiecePose>();
    let hintId: number | null = null;
    let hintDir: Sign | null = null;
    if (t < DEMO_HOLD_MS || count === 0) {
      const key = demoOrder[0];
      if (key !== undefined) {
        hintId = key.id;
        hintDir = key.dir;
      }
    } else {
      t -= DEMO_HOLD_MS;
      const step = Math.min(count - 1, Math.floor(t / DEMO_PULL_MS));
      for (let i = 0; i < step; i++) removed.add(demoOrder[i].id);
      const move = demoOrder[step];
      const p = Math.min(1, (t - step * DEMO_PULL_MS) / DEMO_PULL_MS);
      // 正在抽出的木条不记入移除列表：它沿长轴滑出，滑过大半之后淡出
      poses.set(move.id, { offset: move.dir * move.slide * easeOut(p), alpha: 1 - smooth(p, 0.5) });
      // 钥匙滑出时仍然发亮
      if (step === 0) {
        hintId = move.id;
        hintDir = move.dir;
      }
    }
    return {
      size: demoLevel.size,
      pieces: demoLevel.pieces,
      removed,
      poses,
      hintId,
      hintDir,
      hintPulse: 0.5 + 0.5 * Math.sin(now / 160),
      blockIds: [],
      blockPulse: 0,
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
      clearBlock();
      host.requestHome();
      return;
    }

    if (panel === 'info') {
      // 按钮位置与 drawInfoPanel 返回的一致：首页没有上一页，末页没有下一页
      const buttons = infoLayout(layout.infoPanel, infoPage);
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
        clearBlock();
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
      if (motion === null) {
        clearBlock();
        showHint();
      }
      return;
    }

    if (hit(layout.undoBtn, p)) {
      if (motion === null) {
        board.undo();
        clearHint();
        clearBlock();
      }
      return;
    }

    if (hit(layout.restartBtn, p)) {
      if (motion === null) {
        board.reset();
        mistakes = 0;
        clearHint();
        clearBlock();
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
    if (hit(buttons.explode, p)) {
      exploded = !exploded;
      explodeTween = {
        from: explodeAmount,
        to: exploded ? 1 : 0,
        start: Date.now(),
        duration: EXPLODE_DURATION,
      };
      return;
    }
    if (hit(buttons.zoomOut, p) || hit(buttons.zoomIn, p)) {
      // 连续按按钮时从上一次的目标倍数接着放大或缩小
      const from = zoomTween?.to ?? camera.zoom;
      const to = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, from * (hit(buttons.zoomIn, p) ? ZOOM_STEP : 1 / ZOOM_STEP)));
      if (Math.abs(to - camera.zoom) > 1e-6) {
        zoomTween = { from: camera.zoom, to, start: Date.now(), duration: ZOOM_DURATION };
      }
      return;
    }
    if (hit(buttons.reset, p)) {
      camera = resetCamera();
      zoomTween = null;
      return;
    }

    if (hit(infoButtonRect(layout, levelIndex), p)) {
      openInfo(0);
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
      lockViewport(layout.board, size, 2 * EXPLODE_GAP * explodeAmount),
      p.x,
      p.y,
    );
    if (picked === null) return;

    const result = board.pullResult(picked.pieceId, picked.dir);
    clearHint();
    if (result.ok) {
      clearBlock();
      board.remove(picked.pieceId, picked.dir);
      host.playSound('pull');
      host.vibrate('light');
      console.info(
        `[sunmao] burr pull ${picked.pieceId} ok level=${levelIndex} remaining=${board.pieces.length - board.removedIds.size}`,
      );
      startMotion(picked.pieceId, 'out', picked.dir, result.slide, afterPull);
    } else {
      mistakes++;
      // 挡住它的木条发红，提示先拆哪一根
      blockIds = result.blockedBy;
      blockUntil = Date.now() + BLOCK_DURATION;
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

  /** 三维视图：锁体和视口内的五个小按钮 */
  function drawLockArea(ctx: CanvasRenderingContext2D, layout: Layout): void {
    const b = layout.board;
    const bg = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    bg.addColorStop(0, '#f1e3cb');
    bg.addColorStop(1, '#dcc8a6');
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.fillStyle = bg;
    ctx.fill();
    // 中心提亮、四周压暗的柔光，让锁体从背景里跳出来
    const spot = ctx.createRadialGradient(
      b.x + b.w / 2,
      b.y + b.h * 0.46,
      b.w * 0.1,
      b.x + b.w / 2,
      b.y + b.h / 2,
      b.w * 0.75,
    );
    spot.addColorStop(0, 'rgba(255, 250, 238, 0.55)');
    spot.addColorStop(1, 'rgba(120, 84, 48, 0.16)');
    ctx.fillStyle = spot;
    ctx.fill();
    ctx.strokeStyle = COLOR.homeCardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 锁体只画在视图范围内，滑出的木条不会画到状态栏和按钮上
    ctx.save();
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.clip();
    // 面板盖住视图时不画锁体
    if (panel === 'none') {
      const size = board.size;
      const view = buildLockView(Date.now());
      const vp = lockViewport(b, size, 2 * EXPLODE_GAP * explodeAmount);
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
    }
    ctx.restore();

    const buttons = viewButtons(layout);
    drawButton(ctx, buttons.flip, '翻转', true, 12);
    drawButton(ctx, buttons.explode, exploded ? '收拢' : '展开', true, 12);
    drawButton(ctx, buttons.zoomOut, '缩小', true, 12);
    drawButton(ctx, buttons.zoomIn, '放大', true, 12);
    drawButton(ctx, buttons.reset, '复位', true, 12);
  }

  /** 小识面板里的三维演示：按拆解顺序逐根抽出「钥匙」型六根，可拖动旋转 */
  function drawDemo(ctx: CanvasRenderingContext2D, area: Rect): void {
    const lock = renderer();
    if (lock === null) {
      drawText(ctx, '当前设备不支持 WebGL，无法显示三维演示', area.x + area.w / 2, area.y + area.h / 2, 12, COLOR.inkSoft);
      return;
    }
    const view = buildDemoView(Date.now());
    const base = lockViewport(area, view.size);
    // 模型放大一些并略微上移，给底部的说明文字留出位置
    const vp: Viewport = { ...base, cy: area.y + area.h / 2 - 8, scale: base.scale * 1.15 };
    const ratio = host.renderer.pixelScale;
    ctx.save();
    roundRectPath(ctx, area.x, area.y, area.w, area.h, 8);
    ctx.clip();
    lock.render(view, demoCamera, vp, Math.max(1, Math.round(area.w * ratio)), Math.max(1, Math.round(area.h * ratio)));
    ctx.drawImage(lock.canvas, area.x, area.y, area.w, area.h);
    drawHintArrow(ctx, view, demoCamera, vp);
    ctx.restore();
    drawText(
      ctx,
      '先抽出发光的钥匙，其余木条再逐根抽出 · 可拖动旋转',
      area.x + area.w / 2,
      area.y + area.h - 12,
      11,
      COLOR.inkSoft,
    );
  }

  /** 状态栏：左侧失误次数，中间剩余根数，右侧星级 */
  function drawStatus(ctx: CanvasRenderingContext2D, layout: Layout): void {
    drawText(ctx, `失误 ${mistakes} 次`, 24, layout.statusY, 16, COLOR.ink, 'left');
    const remaining = board.pieces.length - board.removedIds.size;
    drawText(ctx, `还剩 ${remaining} 根`, layout.width / 2, layout.statusY, 13, COLOR.inkSoft);
    drawStars(ctx, layout.width - 34, layout.statusY, starsFor(mistakes), 22, 'right');
  }

  /** 底部：按当前情况给出下一步的操作提示，以及四个按钮 */
  function drawBottom(ctx: CanvasRenderingContext2D, layout: Layout): void {
    const now = Date.now();
    const hintActive = hintId !== null && now < hintUntil;
    const blockActive = now < blockUntil;
    const text = hintActive
      ? '发光的木条能抽出：点它靠近箭头的一端'
      : blockActive
        ? '被发红的木条挡住了，先拆掉它'
        : '点木条的一端抽出 · 拖动旋转 · 双指缩放';
    drawText(ctx, text, layout.width / 2, layout.hintY, 14, hintActive || blockActive ? COLOR.primary : COLOR.inkSoft);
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
      // 第一次进入时自动打开「怎么玩」
      if (!guideSeen) {
        guideSeen = true;
        try {
          host.storage?.setItem(GUIDE_KEY, '1');
        } catch {
          // 存储不可用时下次进入还会再展示
        }
        openInfo(0);
      }
    },

    leave(): void {
      motion = null;
      clearHint();
      clearBlock();
      tracking = false;
      dragging = false;
      dragTarget = null;
      pinchTarget = null;
      pinchGap = 0;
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
      if (blockIds.length > 0 && now >= blockUntil) {
        clearBlock();
        dirty = true;
      }
      if (zoomTween !== null) {
        const step = stepTween(zoomTween, now);
        camera = { ...camera, zoom: step.value };
        zoomTween = step.rest;
        dirty = true;
      }
      if (explodeTween !== null) {
        const step = stepTween(explodeTween, now);
        explodeAmount = step.value;
        explodeTween = step.rest;
        dirty = true;
      }
      const resultAnimating = panel === 'result' && now - resultShownAt < RESULT_POP_DURATION;
      // 小识里的演示一直在播放
      const demoPlaying =
        panel === 'info' && infoLayout(host.renderer.layout.infoPanel, infoPage).demo !== null;
      // 空闲（没有动画、提示、结算弹出或状态变化）时跳过绘制
      const needRedraw =
        motion !== null ||
        wasAnimating ||
        dirty ||
        resultAnimating ||
        hintId !== null ||
        blockIds.length > 0 ||
        demoPlaying;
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
        if (panel === 'info') drawInfoPanel(ctx, layout.infoPanel, infoPage, drawDemo);
      });
      dirty = false;
    },

    onPointer(p: Point, touches: readonly Point[]): void {
      const gap = spread(touches);
      if (gap > 0) {
        // 第二根手指按下：改成捏合缩放，这次手势不再触发点击
        if (panel === 'none') pinchTarget = 'lock';
        else if (panel === 'info') pinchTarget = 'demo';
        pinchGap = gap;
        tracking = false;
        dragging = false;
        return;
      }
      const layout = host.renderer.layout;
      const buttons = viewButtons(layout);
      const onButton =
        hit(buttons.flip, p) ||
        hit(buttons.explode, p) ||
        hit(buttons.zoomOut, p) ||
        hit(buttons.zoomIn, p) ||
        hit(buttons.reset, p);
      tracking = true;
      dragging = false;
      pinchTarget = null;
      pinchGap = 0;
      tapPoint = { x: p.x, y: p.y };
      lastX = p.x;
      lastY = p.y;
      // 拖动只作用在三维视图或演示区上，按钮和面板上的按下按点击处理
      dragTarget = null;
      if (panel === 'none' && hit(layout.board, p) && !onButton) {
        dragTarget = 'lock';
      } else if (panel === 'info') {
        const demo = infoLayout(layout.infoPanel, infoPage).demo;
        if (demo !== null && hit(demo, p)) dragTarget = 'demo';
      }
    },

    onPointerMove(p: Point, touches: readonly Point[]): void {
      const gap = spread(touches);
      if (pinchTarget !== null) {
        if (gap > 0) {
          const factor = gap / pinchGap;
          pinchGap = gap;
          if (pinchTarget === 'lock') {
            camera = zoomCamera(camera, factor);
            zoomTween = null;
          } else {
            demoCamera = zoomCamera(demoCamera, factor);
          }
          dirty = true;
        }
        return;
      }
      if (!tracking) return;
      const dx = p.x - lastX;
      const dy = p.y - lastY;
      lastX = p.x;
      lastY = p.y;
      if (!dragging) {
        // 累计位移超过阈值才算拖动；按钮上的按下要更大幅度的移动才算拖走
        const limit = dragTarget === null ? TAP_SLOP : DRAG_THRESHOLD;
        if (Math.hypot(p.x - tapPoint.x, p.y - tapPoint.y) <= limit) return;
        dragging = true;
      }
      if (dragTarget === 'lock') {
        camera = rotateCamera(camera, dx, dy);
        dirty = true;
      } else if (dragTarget === 'demo') {
        demoCamera = rotateCamera(demoCamera, dx, dy);
        dirty = true;
      }
    },

    onPointerUp(): void {
      // 捏合手势在第一根手指抬起时结束，剩下的那根手指不再触发任何操作
      if (pinchTarget !== null) {
        pinchTarget = null;
        pinchGap = 0;
        tracking = false;
        return;
      }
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
      const now = Date.now();
      const view = buildLockView(now);
      return {
        panel,
        level: levels[current].index,
        remaining: board.pieces.length - board.removedIds.size,
        mistakes,
        totalStars: totalStars(levels, progress.stars),
        hint: hintId !== null && now < hintUntil,
        blocked: now < blockUntil ? [...blockIds] : [],
        zoom: camera.zoom,
        exploded,
        moving: motion === null ? null : motion.kind,
        // 当前这一帧画出来的木条：哪些已经移除，哪些带着位移
        view: {
          removed: [...view.removed],
          poses: [...view.poses].map(([id, pose]) => [id, pose.offset]),
        },
      };
    },
  };
}

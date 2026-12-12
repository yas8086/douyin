import type { PieceDef, Point, Rect } from '../core/types.js';
import type { GameSummary } from '../games/types.js';
import type { Env } from '../platform/env.js';
import {
  COLOR,
  drawButton,
  drawPrimaryButton,
  drawStars,
  drawText,
  roundRectPath,
} from './widgets.js';
import { drawPiece } from './wood.js';

/** 逻辑宽度固定，高度按屏幕比例在下面范围内变化，保证全面屏铺满 */
export const LOGICAL_W = 360;
export const MIN_LOGICAL_H = 600;
export const MAX_LOGICAL_H = 900;

/** 关卡列表面板每页显示的关卡数，5 列 × 3 行 */
export const LEVEL_PAGE_SIZE = 15;
const LEVEL_COLS = 5;
const LEVEL_ROWS = 3;

/** 还没有任何关卡的玩法在首页按占位卡片绘制 */
const EMPTY_SUMMARY: GameSummary = { total: 0, cleared: 0, stars: 0, startLevel: 1 };

/** 当前屏幕下的界面布局 */
export interface Layout {
  width: number;
  height: number;
  safeTop: number;
  safeBottom: number;
  titleY: number;
  board: Rect;
  statusY: number;
  hintY: number;
  hintBtn: Rect;
  undoBtn: Rect;
  levelBtn: Rect;
  restartBtn: Rect;
  soundBtn: Rect;
  resultCard: Rect;
  nextBtn: Rect;
  replayBtn: Rect;
  /** 首页“卷一 · 拆榫”卡片里的按钮 */
  startBtn: Rect;
  levelCell: number;
  levelGap: number;
  levelTop: number;
  homeTitleY: number;
  homeSubtitleY: number;
  homeFooterY: number;
  /** 首页的“卷一 · 拆榫”入口卡片 */
  homeCard: Rect;
  /** 首页的“卷二 · 鲁班锁”入口卡片 */
  lubanCard: Rect;
  /** 首页“卷二 · 鲁班锁”卡片里的按钮 */
  lubanBtn: Rect;
  /** 首页“卷三 · 斗拱”占位卡片，独占一行 */
  homeFuture: Rect;
  /** 首页提示条的位置 */
  homeTip: Rect;
  /** 游戏内返回工坊首页的按钮 */
  homeBackBtn: Rect;
  /** 「小识」说明面板：从标题栏下方一直铺到操作提示上方 */
  infoPanel: Rect;
  levelsTitleY: number;
  levelsStarsY: number;
  /** 关卡列表面板的上一页、下一页按钮 */
  pagePrevBtn: Rect;
  pageNextBtn: Rect;
  /** 页码文本的垂直中心，与翻页按钮同一条中线 */
  levelsPageY: number;
}

/** 按逻辑宽高和安全区计算全部界面区域 */
export function computeLayout(
  width: number,
  height: number,
  safeTop: number,
  safeBottom: number,
): Layout {
  const margin = 24;
  const top = Math.max(0, Math.min(safeTop, height * 0.2));
  const bottom = Math.max(0, Math.min(safeBottom, height * 0.2));
  const boardSize = Math.min(312, width - margin * 2);
  const boardX = (width - boardSize) / 2;
  const bottomBtnY = height - bottom - 64;
  const extra = Math.max(0, height - 640);
  const boardMaxY = bottomBtnY - boardSize - 92;
  const boardY = Math.max(top + 64, Math.min(boardMaxY, top + 80 + extra * 0.25));
  const statusY = boardY + boardSize + 28;
  const hintY = bottomBtnY - 26;
  const levelCell = 48;
  const levelGap = 16;
  // 3 行关卡网格高度，网格整体在台面中略偏上，给下方翻页按钮留出空间
  const levelGridH = levelCell * LEVEL_ROWS + levelGap * (LEVEL_ROWS - 1);
  const levelTop = boardY + (boardSize - levelGridH) / 2 - 10;
  // 底部一行四个按钮：提示、撤销、选择关卡、重开
  const bottomGap = 8;
  const hintW = 64;
  const undoW = 64;
  const levelW = 96;
  const restartW = 64;
  const totalBottom = hintW + undoW + levelW + restartW + bottomGap * 3;
  const bottomX = (width - totalBottom) / 2;
  const cardW = 240;
  const cardH = 228;
  const cardX = (width - cardW) / 2;
  const cardY = boardY + (boardSize - cardH) / 2;

  // 首页：三张卡片自上而下排成一列，卡片高度固定，位置随屏幕高度变化
  const homeCardW = Math.min(312, width - margin * 2);
  const homeCardX = (width - homeCardW) / 2;
  const homeCardH = 200;
  const lubanCardH = 132;
  const futureCardH = 52;
  const homeGap = 12;
  // 品牌区到第一张卡片的距离：标题、副标题，以及副标题下方的留白
  const homeBrandH = 92;
  const homeStackH = homeCardH + lubanCardH + futureCardH + homeGap * 2;
  const homeFooterY = height - bottom - 24;
  // 品牌装饰在标题上方 92 像素处：标题区不低于安全区顶部，也不让装饰越出屏幕
  const homeTopMin = Math.max(top + 8, 56);
  // 卡片不能压到底部文案：空间不足时先把品牌区整体上移
  const homeTopMax = homeFooterY - 20 - homeStackH - homeBrandH;
  const homeTopIdeal = top + Math.max(60, (height - top - bottom - 560) * 0.5);
  // 空间仍然不足时允许品牌装饰上移出屏幕，保证卡片始终留在屏幕内
  const homeTopFit = height - bottom - homeStackH - homeBrandH - 8;
  const homeTop = Math.min(Math.max(homeTopMin, Math.min(homeTopIdeal, homeTopMax)), homeTopFit);
  const homeTitleY = homeTop + 36;
  const homeSubtitleY = homeTitleY + 30;
  const homeCardY = homeSubtitleY + 26;
  const lubanCardY = homeCardY + homeCardH + homeGap;
  const futureCardY = lubanCardY + lubanCardH + homeGap;
  const tipW = 260;
  const tipH = 36;

  return {
    width,
    height,
    safeTop: top,
    safeBottom: bottom,
    titleY: top + 28,
    board: { x: boardX, y: boardY, w: boardSize, h: boardSize },
    statusY,
    hintY,
    hintBtn: { x: bottomX, y: bottomBtnY, w: hintW, h: 48 },
    undoBtn: { x: bottomX + hintW + bottomGap, y: bottomBtnY, w: undoW, h: 48 },
    levelBtn: { x: bottomX + hintW + bottomGap + undoW + bottomGap, y: bottomBtnY, w: levelW, h: 48 },
    restartBtn: {
      x: bottomX + hintW + bottomGap + undoW + bottomGap + levelW + bottomGap,
      y: bottomBtnY,
      w: restartW,
      h: 48,
    },
    resultCard: { x: cardX, y: cardY, w: cardW, h: cardH },
    nextBtn: { x: width / 2 - 70, y: cardY + 142, w: 140, h: 42 },
    replayBtn: { x: width / 2 - 60, y: cardY + 188, w: 120, h: 34 },
    startBtn: { x: homeCardX + 24, y: homeCardY + 136, w: homeCardW - 48, h: 48 },
    levelCell,
    levelGap,
    levelTop,
    homeTitleY,
    homeSubtitleY,
    homeFooterY,
    homeCard: { x: homeCardX, y: homeCardY, w: homeCardW, h: homeCardH },
    lubanCard: { x: homeCardX, y: lubanCardY, w: homeCardW, h: lubanCardH },
    lubanBtn: { x: homeCardX + 24, y: lubanCardY + 92, w: homeCardW - 48, h: 34 },
    homeFuture: { x: homeCardX, y: futureCardY, w: homeCardW, h: futureCardH },
    homeTip: {
      x: (width - tipW) / 2,
      // 提示条优先落在第三张卡片下方；下方空间不足时贴到屏幕底部
      y: Math.min(futureCardY + futureCardH + 8, height - tipH - 4),
      w: tipW,
      h: tipH,
    },
    homeBackBtn: { x: 16, y: top + 10, w: 68, h: 36 },
    infoPanel: {
      x: boardX,
      y: top + 56,
      w: boardSize,
      h: Math.max(boardSize, hintY - 20 - (top + 56)),
    },
    soundBtn: { x: 16, y: top + 10, w: 88, h: 34 },
    levelsTitleY: boardY + 28,
    levelsStarsY: boardY + boardSize - 12,
    pagePrevBtn: { x: width / 2 - 120, y: boardY + boardSize - 64, w: 76, h: 36 },
    pageNextBtn: { x: width / 2 + 44, y: boardY + boardSize - 64, w: 76, h: 36 },
    levelsPageY: boardY + boardSize - 46,
  };
}

/** 当前面板：首页、没有面板、结算面板、关卡列表面板 */
export type Panel = 'home' | 'none' | 'result' | 'levels';

/** 绘制一帧画面所需的全部状态 */
export interface ViewState {
  /** 当前关卡的序号 */
  levelIndex: number;
  /** 网格边长 */
  size: number;
  /** 当前关卡的全部木条 */
  pieces: readonly PieceDef[];
  /** 已移除木条的编号 */
  removed: ReadonlySet<number>;
  /** 正在播放动画的木条的位置偏移，键是木条编号 */
  offsets: ReadonlyMap<number, Point>;
  /** 本关当前的失误次数 */
  mistakes: number;
  /** 按当前失误次数计算的星级 */
  stars: number;
  /** 撤销按钮是否可用 */
  undoEnabled: boolean;
  /** 当前的面板 */
  panel: Panel;
  /** 从关卡列表面板返回时显示的面板 */
  levelsReturn: Panel;
  /** 关卡列表面板当前页码，从 0 开始 */
  levelsPage: number;
  /** 首页“开始游戏”按钮进入的关卡序号 */
  startLevel: number;
  /** 首页点击占位卡片后的提示，空字符串表示不显示 */
  homeTip: string;
  /** 结算面板显示的星级 */
  resultStars: number;
  /** 每一关在存档中的最高星级，键是关卡序号 */
  bestStars: ReadonlyMap<number, number>;
  /** 可以进入的最大关卡序号 */
  unlocked: number;
  /** 存档中的星星总数 */
  totalStars: number;
  /** 已通关的关卡数 */
  clearedCount: number;
  /** 是否开启音效 */
  soundOn: boolean;
  /** 提示高亮的木条编号，null 表示没有提示 */
  hintId: number | null;
  /** 提示高亮的脉冲值，0 到 1 */
  hintPulse: number;
  /** 结算面板星级的弹出进度，0 到 1 */
  resultPop: number;
  /** 实际可以游玩的关卡序号，按从小到大的顺序 */
  levels: readonly number[];
  /** 是否有动画正在播放 */
  busy: boolean;
}

/** 绘制工坊首页所需的全部状态 */
export interface HomeView {
  /** 是否开启音效 */
  soundOn: boolean;
  /** “卷一 · 拆榫”的进度摘要 */
  chaisun: GameSummary;
  /** “卷二 · 鲁班锁”的进度摘要 */
  luban: GameSummary;
  /** 点击占位卡片后的提示，空字符串表示不显示 */
  tip: string;
}

/** 按进度给出入口按钮的文案 */
function startLabel(summary: GameSummary): string {
  if (summary.cleared >= summary.total) return '重新挑战';
  if (summary.cleared > 0) return `继续第 ${summary.startLevel} 关`;
  return '开始游戏';
}

/** 返回木条在台面中的位置和尺寸 */
export function pieceRect(p: PieceDef, size: number, board: Rect): Rect {
  const cell = board.w / size;
  const gap = 4;
  return {
    x: board.x + p.x * cell + gap,
    y: board.y + p.y * cell + gap,
    w: (p.horizontal ? p.length : 1) * cell - gap * 2,
    h: (p.horizontal ? 1 : p.length) * cell - gap * 2,
  };
}

/** 返回页内第 slot 个关卡按钮的位置，slot 从 0 开始，范围 0–14 */
export function levelButtonRect(layout: Layout, slot: number): Rect {
  const step = layout.levelCell + layout.levelGap;
  const row = Math.floor(slot / LEVEL_COLS);
  const col = slot % LEVEL_COLS;
  const gridW = LEVEL_COLS * step - layout.levelGap;
  const x0 = (layout.width - gridW) / 2;
  return {
    x: x0 + col * step,
    y: layout.levelTop + row * step,
    w: layout.levelCell,
    h: layout.levelCell,
  };
}

/** 判断点 p 是否在矩形 r 内 */
export function hit(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export class Renderer {
  private readonly env: Env;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** 画布的 CSS 显示尺寸 */
  private cssWidth = LOGICAL_W;
  private cssHeight = MIN_LOGICAL_H;
  /** 逻辑画面在画布像素中的缩放和偏移 */
  private view = { scale: 1, x: 0, y: 0 };
  /** 当前界面布局 */
  private currentLayout: Layout = computeLayout(LOGICAL_W, MIN_LOGICAL_H, 0, 0);

  constructor(env: Env) {
    this.env = env;
    this.canvas = env.canvas;
    const ctx = this.canvas.getContext('2d');
    if (ctx === null) throw new Error('当前环境不支持 Canvas 2D');
    this.ctx = ctx;
    this.resize();
    env.onResize(() => this.resize());
  }

  /** 当前界面布局，供点击判定使用 */
  get layout(): Layout {
    return this.currentLayout;
  }

  /** 一个逻辑像素对应多少画布像素，离屏画布按这个比例取尺寸 */
  get pixelScale(): number {
    return this.view.scale;
  }

  /**
   * 按平台给出的显示尺寸调整画布像素，并计算逻辑画面在屏幕中的位置。
   * 画面高度随屏幕比例变化，通常会铺满整块屏幕。
   */
  resize(): void {
    const { width, height, dpr, safeTop, safeBottom } = this.env.screenSize();
    this.cssWidth = Math.max(1, width);
    this.cssHeight = Math.max(1, height);

    const canvas = this.canvas;
    // 抖音小游戏的画布没有 style 属性，只有浏览器需要设置显示尺寸
    const style = (canvas as unknown as { style?: CSSStyleDeclaration }).style;
    if (style !== undefined) {
      style.width = `${this.cssWidth}px`;
      style.height = `${this.cssHeight}px`;
    }
    canvas.width = Math.max(1, Math.round(this.cssWidth * dpr));
    canvas.height = Math.max(1, Math.round(this.cssHeight * dpr));

    const logicalH = Math.min(
      MAX_LOGICAL_H,
      Math.max(MIN_LOGICAL_H, (LOGICAL_W * this.cssHeight) / this.cssWidth),
    );
    const scale = Math.min(canvas.width / LOGICAL_W, canvas.height / logicalH);
    this.view = {
      scale,
      x: (canvas.width - LOGICAL_W * scale) / 2,
      y: (canvas.height - logicalH * scale) / 2,
    };

    const top = Math.max(0, safeTop) * (LOGICAL_W / this.cssWidth);
    const bottom = Math.max(0, safeBottom) * (LOGICAL_W / this.cssWidth);
    this.currentLayout = computeLayout(LOGICAL_W, logicalH, top, bottom);
  }

  /** 把相对画布左上角的 CSS 像素坐标换算成逻辑坐标 */
  toLogical(x: number, y: number): Point {
    const k = this.canvas.width / this.cssWidth;
    return {
      x: (x * k - this.view.x) / this.view.scale,
      y: (y * k - this.view.y) / this.view.scale,
    };
  }

  /**
   * 铺好纸色背景并进入逻辑坐标系，然后调用 draw 绘制整屏内容。
   * 其他玩法模块可以直接复用这一层，只负责自己的画面。
   */
  drawWith(draw: (ctx: CanvasRenderingContext2D, layout: Layout) => void): void {
    const ctx = this.ctx;
    const layout = this.currentLayout;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 全面屏背景：整块画布都用纸色，避免出现黑边
    ctx.fillStyle = COLOR.paper;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.setTransform(this.view.scale, 0, 0, this.view.scale, this.view.x, this.view.y);
    const bg = ctx.createLinearGradient(0, 0, 0, layout.height);
    bg.addColorStop(0, '#f6ecd9');
    bg.addColorStop(0.5, COLOR.paper);
    bg.addColorStop(1, '#edddc4');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LOGICAL_W, layout.height);

    draw(ctx, layout);
  }

  /** 绘制一帧“卷一 · 拆榫”的画面 */
  draw(view: ViewState): void {
    this.drawWith((ctx, layout) => {
      if (view.panel === 'home') {
        this.drawHomeContent(ctx, layout, {
          soundOn: view.soundOn,
          chaisun: {
            total: view.levels.length,
            cleared: view.clearedCount,
            stars: view.totalStars,
            startLevel: view.startLevel,
          },
          luban: EMPTY_SUMMARY,
          tip: view.homeTip,
        });
        return;
      }

      this.drawTopBar(view);
      this.drawBoard(view);
      this.drawStatus(view);
      this.drawBottom(view);
      if (view.panel === 'result' || (view.panel === 'levels' && view.levelsReturn === 'result')) {
        this.drawResultPanel(view);
      }
      if (view.panel === 'levels') this.drawLevelsPanel(view);
    });
  }

  /** 绘制工坊首页 */
  drawHome(view: HomeView): void {
    this.drawWith((ctx, layout) => this.drawHomeContent(ctx, layout, view));
  }

  private drawHomeContent(ctx: CanvasRenderingContext2D, layout: Layout, view: HomeView): void {
    const cx = LOGICAL_W / 2;

    drawButton(ctx, layout.soundBtn, view.soundOn ? '音效 开' : '音效 关', true, 12);

    // 品牌装饰：一横一竖两根木条拼成榫卯的形状
    drawPiece(ctx, cx - 34, layout.homeTitleY - 72, 68, 16, 'right');
    drawPiece(ctx, cx - 8, layout.homeTitleY - 92, 16, 48, 'down');

    drawText(ctx, '榫卯工坊', cx, layout.homeTitleY, 34, COLOR.ink, 'center', 'bold');
    drawText(ctx, '中国榫卯主题解谜系列', cx, layout.homeSubtitleY, 13, COLOR.inkSoft);

    this.drawChaisunCard(layout.homeCard, layout.startBtn, view.chaisun);
    this.drawLubanCard(layout.lubanCard, layout.lubanBtn, view.luban);
    // 卷三还是占位，先把合集的骨架立起来
    this.drawFutureCard(layout.homeFuture, '卷三 · 斗拱');

    // 提示条出现时盖住底部文案的位置，两者不同时显示；空间不足时不再绘制底部文案
    if (view.tip !== '') {
      this.drawHomeTip(layout.homeTip, view.tip);
    } else if (layout.homeFooterY - 8 >= layout.homeFuture.y + layout.homeFuture.h) {
      drawText(ctx, '更多榫卯玩法，陆续开工', cx, layout.homeFooterY, 12, COLOR.inkSoft);
    }
  }

  /** 首页“卷一 · 拆榫”入口卡片 */
  private drawChaisunCard(card: Rect, btn: Rect, summary: GameSummary): void {
    const ctx = this.ctx;
    roundRectPath(ctx, card.x, card.y, card.w, card.h, 12);
    ctx.fillStyle = COLOR.homeCard;
    ctx.fill();
    ctx.strokeStyle = COLOR.homeCardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 卡片左侧的榫卯小图形，同时点出“抽出方向”
    drawPiece(ctx, card.x + 22, card.y + 26, 40, 14, 'right');
    drawPiece(ctx, card.x + 35, card.y + 15, 14, 36, 'down');

    this.drawSeal(card.x + 76, card.y + 18, '卷一');

    drawText(ctx, '拆榫', card.x + 76, card.y + 66, 26, COLOR.ink, 'left', 'bold');
    drawText(ctx, '按箭头方向抽出木条，拆开结构', card.x + 76, card.y + 90, 12, COLOR.inkSoft, 'left');

    ctx.strokeStyle = COLOR.homeCardLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(card.x + 24, card.y + 106);
    ctx.lineTo(card.x + card.w - 24, card.y + 106);
    ctx.stroke();

    drawText(ctx, `已通关 ${summary.cleared} / ${summary.total} 关`, card.x + 24, card.y + 122, 12, COLOR.inkSoft, 'left');
    drawText(ctx, `${summary.stars} 颗星`, card.x + card.w - 24, card.y + 122, 12, COLOR.inkSoft, 'right');

    drawPrimaryButton(ctx, btn, startLabel(summary));
  }

  /** 首页“卷二 · 鲁班锁”入口卡片；还没有任何关卡时按占位卡片绘制 */
  private drawLubanCard(card: Rect, btn: Rect, summary: GameSummary): void {
    if (summary.total === 0) {
      this.drawFutureCard(card, '卷二 · 鲁班锁');
      return;
    }

    const ctx = this.ctx;
    roundRectPath(ctx, card.x, card.y, card.w, card.h, 12);
    ctx.fillStyle = COLOR.homeCard;
    ctx.fill();
    ctx.strokeStyle = COLOR.homeCardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 两根木条交叉咬合，点出“锁”的意象
    drawPiece(ctx, card.x + 22, card.y + 26, 40, 14, 'left');
    drawPiece(ctx, card.x + 35, card.y + 15, 14, 36, 'up');

    this.drawSeal(card.x + 76, card.y + 16, '卷二');
    drawText(ctx, '鲁班锁', card.x + 128, card.y + 25, 20, COLOR.ink, 'left', 'bold');
    drawText(ctx, '转动视角，按顺序抽出木条，拆开结构', card.x + 76, card.y + 50, 12, COLOR.inkSoft, 'left');

    ctx.strokeStyle = COLOR.homeCardLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(card.x + 24, card.y + 64);
    ctx.lineTo(card.x + card.w - 24, card.y + 64);
    ctx.stroke();

    drawText(ctx, `已通关 ${summary.cleared} / ${summary.total} 关`, card.x + 24, card.y + 80, 12, COLOR.inkSoft, 'left');
    drawText(ctx, `${summary.stars} 颗星`, card.x + card.w - 24, card.y + 80, 12, COLOR.inkSoft, 'right');

    drawPrimaryButton(ctx, btn, startLabel(summary));
  }

  /** 绘制卷次的印章标签，(x, y) 是标签左上角 */
  private drawSeal(x: number, y: number, text: string): void {
    const ctx = this.ctx;
    const tagW = 42;
    const tagH = 18;
    roundRectPath(ctx, x, y, tagW, tagH, tagH / 2);
    ctx.fillStyle = COLOR.seal;
    ctx.fill();
    drawText(ctx, text, x + tagW / 2, y + 10, 11, COLOR.sealText);
  }

  /** 绘制还没开工的占位卡片 */
  private drawFutureCard(r: Rect, title: string): void {
    const ctx = this.ctx;
    const cy = r.y + r.h / 2;
    ctx.save();
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = COLOR.futureFill;
    ctx.fill();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = COLOR.futureBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    drawText(ctx, title, r.x + r.w / 2, cy - 9, 13, COLOR.inkSoft);
    drawText(ctx, '筹备中', r.x + r.w / 2, cy + 9, 11, COLOR.btnTextDisabled);
  }

  /** 在首页底部显示一条短暂的提示 */
  private drawHomeTip(r: Rect, text: string): void {
    const ctx = this.ctx;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, r.h / 2);
    ctx.fillStyle = 'rgba(74, 55, 40, 0.92)';
    ctx.fill();
    drawText(ctx, text, r.x + r.w / 2, r.y + r.h / 2, 13, COLOR.sealText);
  }

  private drawTopBar(view: ViewState): void {
    const ctx = this.ctx;
    const layout = this.currentLayout;
    // 右上角留给抖音小游戏的胶囊按钮，这里放返回入口和关卡号
    drawButton(ctx, layout.homeBackBtn, '‹ 工坊', true, 13);
    drawText(
      ctx,
      `第 ${view.levelIndex} 关`,
      layout.homeBackBtn.x + layout.homeBackBtn.w + 16,
      layout.titleY,
      20,
      COLOR.ink,
      'left',
      'bold',
    );
  }

  private drawBoard(view: ViewState): void {
    const ctx = this.ctx;
    const b = this.currentLayout.board;
    const wood = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    wood.addColorStop(0, '#a86b36');
    wood.addColorStop(1, '#7d4c22');
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.fillStyle = wood;
    ctx.fill();
    ctx.strokeStyle = 'rgba(60, 36, 14, 0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = COLOR.boardLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < view.size; i++) {
      const t = (i / view.size) * b.w;
      ctx.moveTo(b.x + t, b.y + 2);
      ctx.lineTo(b.x + t, b.y + b.h - 2);
      ctx.moveTo(b.x + 2, b.y + t);
      ctx.lineTo(b.x + b.w - 2, b.y + t);
    }
    ctx.stroke();

    // 木条只在台面范围内绘制，滑出台面的部分被台面边缘遮挡
    ctx.save();
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.clip();
    for (const p of view.pieces) {
      // 已移除、并且不在动画中的木条不再绘制
      if (view.removed.has(p.id) && !view.offsets.has(p.id)) continue;
      const r = pieceRect(p, view.size, b);
      const off = view.offsets.get(p.id) ?? { x: 0, y: 0 };
      drawPiece(ctx, r.x + off.x, r.y + off.y, r.w, r.h, p.pull);
    }

    // 提示高亮：在待抽木条外围画两层脉冲描边
    const hint = view.hintId === null ? undefined : view.pieces.find((p) => p.id === view.hintId);
    if (hint !== undefined && !view.removed.has(hint.id)) {
      const r = pieceRect(hint, view.size, b);
      const off = view.offsets.get(hint.id) ?? { x: 0, y: 0 };
      const pulse = view.hintPulse;
      roundRectPath(ctx, r.x + off.x - 3, r.y + off.y - 3, r.w + 6, r.h + 6, 11);
      ctx.lineWidth = 6;
      ctx.strokeStyle = `rgba(255, 205, 110, ${0.16 + pulse * 0.18})`;
      ctx.stroke();
      roundRectPath(ctx, r.x + off.x - 2, r.y + off.y - 2, r.w + 4, r.h + 4, 10);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = `rgba(255, 240, 200, ${0.65 + pulse * 0.35})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawStatus(view: ViewState): void {
    const ctx = this.ctx;
    drawText(ctx, `失误 ${view.mistakes} 次`, 24, this.currentLayout.statusY, 16, COLOR.ink, 'left');
    drawStars(ctx, LOGICAL_W - 34, this.currentLayout.statusY, view.stars, 22, 'right');
  }

  private drawBottom(view: ViewState): void {
    const ctx = this.ctx;
    const layout = this.currentLayout;
    const hintActive = view.hintId !== null;
    drawText(
      ctx,
      hintActive ? '试试发光的木条' : '点击木条，按正确顺序拆开',
      LOGICAL_W / 2,
      layout.hintY,
      14,
      hintActive ? COLOR.primary : COLOR.inkSoft,
    );
    const playing = view.panel === 'none' && !view.busy;
    const levelEnabled = (view.panel === 'none' || view.panel === 'levels') && !view.busy;
    drawButton(ctx, layout.hintBtn, '提示', playing, 14);
    drawButton(ctx, layout.undoBtn, '撤销', view.undoEnabled, 14);
    drawButton(ctx, layout.levelBtn, '选择关卡', levelEnabled, 13);
    drawButton(ctx, layout.restartBtn, '重开', playing, 14);
  }

  private drawResultPanel(view: ViewState): void {
    const ctx = this.ctx;
    const layout = this.currentLayout;
    const b = layout.board;
    ctx.fillStyle = COLOR.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    const c = layout.resultCard;
    roundRectPath(ctx, c.x, c.y, c.w, c.h, 12);
    ctx.fillStyle = COLOR.card;
    ctx.fill();
    drawText(ctx, '拆解完成', LOGICAL_W / 2, c.y + 38, 20, COLOR.ink, 'center', 'bold');
    const pop = Math.max(0, Math.min(1, view.resultPop));
    const eased = 1 - (1 - pop) * (1 - pop);
    ctx.save();
    ctx.globalAlpha = 0.35 + eased * 0.65;
    drawStars(ctx, LOGICAL_W / 2, c.y + 88, view.resultStars, 30, 'center', 15 * (0.7 + eased * 0.3));
    ctx.restore();
    drawText(ctx, `失误 ${view.mistakes} 次`, LOGICAL_W / 2, c.y + 120, 13, COLOR.inkSoft);
    const last = view.levels.length > 0 ? view.levels[view.levels.length - 1] : view.levelIndex;
    const label = view.levelIndex >= last ? '返回关卡选择' : '下一关';
    drawPrimaryButton(ctx, layout.nextBtn, label);
    drawButton(ctx, layout.replayBtn, '重玩本关', true, 12);
  }

  private drawLevelsPanel(view: ViewState): void {
    const ctx = this.ctx;
    const layout = this.currentLayout;
    const b = layout.board;
    ctx.fillStyle = COLOR.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    drawText(ctx, '选择关卡', LOGICAL_W / 2, layout.levelsTitleY, 18, COLOR.card, 'center', 'bold');

    // 按每页 15 关切片绘制，页码越界时收敛到合法范围
    const pageCount = Math.max(1, Math.ceil(view.levels.length / LEVEL_PAGE_SIZE));
    const page = Math.min(pageCount - 1, Math.max(0, view.levelsPage));
    const start = page * LEVEL_PAGE_SIZE;
    const pageLevels = view.levels.slice(start, start + LEVEL_PAGE_SIZE);
    pageLevels.forEach((index, slot) => {
      const r = levelButtonRect(layout, slot);
      const locked = index > view.unlocked;
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
      ctx.fillStyle = locked ? COLOR.cellLocked : COLOR.cell;
      ctx.fill();
      // 当前正在游玩的关卡用金色描边标出
      if (index === view.levelIndex) {
        roundRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 7);
        ctx.strokeStyle = COLOR.primary;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      // 三位数的关卡号用更小的字号，避免溢出按钮
      const size = index >= 100 ? 13 : 16;
      drawText(ctx, String(index), r.x + r.w / 2, r.y + r.h / 2 - 6, size, locked ? COLOR.btnTextDisabled : COLOR.ink);
      drawStars(ctx, r.x + r.w / 2, r.y + r.h - 12, view.bestStars.get(index) ?? 0, 11, 'center', 4);
    });

    drawButton(ctx, layout.pagePrevBtn, '上一页', page > 0);
    drawButton(ctx, layout.pageNextBtn, '下一页', page < pageCount - 1);
    drawText(ctx, `第 ${page + 1} / ${pageCount} 页`, LOGICAL_W / 2, layout.levelsPageY, 13, COLOR.card);
    drawText(ctx, `已获得 ${view.totalStars} / ${view.levels.length * 3} 颗星`, LOGICAL_W / 2, layout.levelsStarsY, 13, COLOR.card);
  }
}

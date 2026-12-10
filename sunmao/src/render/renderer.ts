import type { PieceDef, Point, Rect } from '../core/types.js';
import type { Env } from '../platform/env.js';
import { drawPiece, roundRectPath } from './wood.js';

/** 逻辑宽度固定，高度按屏幕比例在下面范围内变化，保证全面屏铺满 */
export const LOGICAL_W = 360;
export const MIN_LOGICAL_H = 600;
export const MAX_LOGICAL_H = 900;

/** 关卡列表面板每页显示的关卡数，5 列 × 3 行 */
export const LEVEL_PAGE_SIZE = 15;
const LEVEL_COLS = 5;
const LEVEL_ROWS = 3;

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
  startBtn: Rect;
  levelCell: number;
  levelGap: number;
  levelTop: number;
  homeTitleY: number;
  homeSubtitleY: number;
  homeFooterY: number;
  /** 首页的“卷一 · 拆榫”入口卡片 */
  homeCard: Rect;
  /** 首页后续卷的占位卡片 */
  homeFuture: Rect[];
  /** 游戏内返回工坊首页的按钮 */
  homeBackBtn: Rect;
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
  const homeTop = top + Math.max(60, (height - top - bottom - 560) * 0.35);
  const homeTitleY = homeTop + 36;
  const homeSubtitleY = homeTitleY + 30;
  const homeCardW = Math.min(312, width - margin * 2);
  const homeCardH = 200;
  const homeCardX = (width - homeCardW) / 2;
  const homeCardY = homeSubtitleY + 26;
  const homeFutureGap = 12;
  const homeFutureW = (homeCardW - homeFutureGap) / 2;
  const homeFutureY = homeCardY + homeCardH + 16;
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
    homeFooterY: height - bottom - 24,
    homeCard: { x: homeCardX, y: homeCardY, w: homeCardW, h: homeCardH },
    homeFuture: [
      { x: homeCardX, y: homeFutureY, w: homeFutureW, h: 80 },
      { x: homeCardX + homeFutureW + homeFutureGap, y: homeFutureY, w: homeFutureW, h: 80 },
    ],
    homeBackBtn: { x: 16, y: top + 10, w: 68, h: 36 },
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

const COLOR = {
  paper: '#f3e7d3',
  ink: '#4a3728',
  inkSoft: '#8a7663',
  boardLine: 'rgba(255, 235, 205, 0.2)',
  btnFill: '#fffaf0',
  btnFillDisabled: '#e6d9c6',
  btnBorder: '#c9b29c',
  btnTextDisabled: '#b3a290',
  panel: 'rgba(43, 33, 24, 0.55)',
  card: '#fffaf0',
  star: '#e5a33b',
  starEmpty: '#d8c9b4',
  primary: '#b5802f',
  primaryText: '#fffaf0',
  cell: '#fdf5e6',
  cellLocked: '#e6d9c6',
  homeCard: '#f8ecd6',
  homeCardBorder: '#c9a87a',
  homeCardLine: 'rgba(122, 90, 55, 0.18)',
  seal: '#b23a2e',
  sealText: '#fff6ea',
  futureFill: '#eadcc6',
  futureBorder: '#bfae95',
};

const FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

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

  /** 绘制一帧画面 */
  draw(view: ViewState): void {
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

    if (view.panel === 'home') {
      this.drawHome(view);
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
  }

  private drawHome(view: ViewState): void {
    const ctx = this.ctx;
    const layout = this.currentLayout;
    const cx = LOGICAL_W / 2;
    const card = layout.homeCard;

    this.drawButton(layout.soundBtn, view.soundOn ? '音效 开' : '音效 关', true, 12);

    // 品牌装饰：一横一竖两根木条拼成榫卯的形状
    drawPiece(ctx, cx - 34, layout.homeTitleY - 72, 68, 16, 'right');
    drawPiece(ctx, cx - 8, layout.homeTitleY - 92, 16, 48, 'down');

    this.drawText('榫卯工坊', cx, layout.homeTitleY, 34, COLOR.ink, 'center', 'bold');
    this.drawText('中国榫卯主题解谜系列', cx, layout.homeSubtitleY, 13, COLOR.inkSoft);

    // 主入口卡片：卷一 · 拆榫
    roundRectPath(ctx, card.x, card.y, card.w, card.h, 12);
    ctx.fillStyle = COLOR.homeCard;
    ctx.fill();
    ctx.strokeStyle = COLOR.homeCardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 卡片左侧的榫卯小图形，同时点出“抽出方向”
    drawPiece(ctx, card.x + 22, card.y + 26, 40, 14, 'right');
    drawPiece(ctx, card.x + 35, card.y + 15, 14, 36, 'down');

    const tagW = 42;
    const tagH = 18;
    roundRectPath(ctx, card.x + 76, card.y + 18, tagW, tagH, tagH / 2);
    ctx.fillStyle = COLOR.seal;
    ctx.fill();
    this.drawText('卷一', card.x + 76 + tagW / 2, card.y + 28, 11, COLOR.sealText);

    this.drawText('拆榫', card.x + 76, card.y + 66, 26, COLOR.ink, 'left', 'bold');
    this.drawText('按箭头方向抽出木条，拆开结构', card.x + 76, card.y + 90, 12, COLOR.inkSoft, 'left');

    ctx.strokeStyle = COLOR.homeCardLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(card.x + 24, card.y + 106);
    ctx.lineTo(card.x + card.w - 24, card.y + 106);
    ctx.stroke();

    const cleared = view.clearedCount;
    this.drawText(`已通关 ${cleared} / ${view.levels.length} 关`, card.x + 24, card.y + 122, 12, COLOR.inkSoft, 'left');
    this.drawText(`${view.totalStars} 颗星`, card.x + card.w - 24, card.y + 122, 12, COLOR.inkSoft, 'right');

    const all = view.levels.every((index) => (view.bestStars.get(index) ?? 0) > 0);
    const any = view.levels.some((index) => (view.bestStars.get(index) ?? 0) > 0);
    const label = all ? '重新挑战' : any ? `继续第 ${view.startLevel} 关` : '开始游戏';
    this.drawPrimaryButton(layout.startBtn, label);

    // 后续卷的占位，先把合集的骨架立起来
    this.drawFutureCard(layout.homeFuture[0], '卷二 · 鲁班锁');
    this.drawFutureCard(layout.homeFuture[1], '卷三 · 斗拱');

    if (view.homeTip !== '') this.drawHomeTip(view.homeTip);

    this.drawText('更多榫卯玩法，陆续开工', cx, layout.homeFooterY, 12, COLOR.inkSoft);
  }

  /** 在占位卡片下方显示一条短暂的提示 */
  private drawHomeTip(text: string): void {
    const ctx = this.ctx;
    const w = 260;
    const h = 40;
    const x = (LOGICAL_W - w) / 2;
    const y = this.currentLayout.homeFuture[0].y + 100;
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = 'rgba(74, 55, 40, 0.92)';
    ctx.fill();
    this.drawText(text, LOGICAL_W / 2, y + h / 2, 13, COLOR.sealText);
  }

  private drawFutureCard(r: Rect, title: string): void {
    const ctx = this.ctx;
    ctx.save();
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = COLOR.futureFill;
    ctx.fill();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = COLOR.futureBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    this.drawText(title, r.x + r.w / 2, r.y + 30, 13, COLOR.inkSoft);
    this.drawText('筹备中', r.x + r.w / 2, r.y + 54, 11, COLOR.btnTextDisabled);
  }

  private drawTopBar(view: ViewState): void {
    const layout = this.currentLayout;
    // 右上角留给抖音小游戏的胶囊按钮，这里放返回入口和关卡号
    this.drawButton(layout.homeBackBtn, '‹ 工坊', true, 13);
    this.drawText(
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
    this.drawText(`失误 ${view.mistakes} 次`, 24, this.currentLayout.statusY, 16, COLOR.ink, 'left');
    this.drawStars(LOGICAL_W - 34, this.currentLayout.statusY, view.stars, 22, 'right');
  }

  private drawBottom(view: ViewState): void {
    const layout = this.currentLayout;
    const hintActive = view.hintId !== null;
    this.drawText(
      hintActive ? '试试发光的木条' : '点击木条，按正确顺序拆开',
      LOGICAL_W / 2,
      layout.hintY,
      14,
      hintActive ? COLOR.primary : COLOR.inkSoft,
    );
    const playing = view.panel === 'none' && !view.busy;
    const levelEnabled = (view.panel === 'none' || view.panel === 'levels') && !view.busy;
    this.drawButton(layout.hintBtn, '提示', playing, 14);
    this.drawButton(layout.undoBtn, '撤销', view.undoEnabled, 14);
    this.drawButton(layout.levelBtn, '选择关卡', levelEnabled, 13);
    this.drawButton(layout.restartBtn, '重开', playing, 14);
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
    this.drawText('拆解完成', LOGICAL_W / 2, c.y + 38, 20, COLOR.ink, 'center', 'bold');
    const pop = Math.max(0, Math.min(1, view.resultPop));
    const eased = 1 - (1 - pop) * (1 - pop);
    ctx.save();
    ctx.globalAlpha = 0.35 + eased * 0.65;
    this.drawStars(LOGICAL_W / 2, c.y + 88, view.resultStars, 30, 'center', 15 * (0.7 + eased * 0.3));
    ctx.restore();
    this.drawText(`失误 ${view.mistakes} 次`, LOGICAL_W / 2, c.y + 120, 13, COLOR.inkSoft);
    const last = view.levels.length > 0 ? view.levels[view.levels.length - 1] : view.levelIndex;
    const label = view.levelIndex >= last ? '返回关卡选择' : '下一关';
    this.drawPrimaryButton(layout.nextBtn, label);
    this.drawButton(layout.replayBtn, '重玩本关', true, 12);
  }

  private drawLevelsPanel(view: ViewState): void {
    const ctx = this.ctx;
    const layout = this.currentLayout;
    const b = layout.board;
    ctx.fillStyle = COLOR.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    this.drawText('选择关卡', LOGICAL_W / 2, layout.levelsTitleY, 18, COLOR.card, 'center', 'bold');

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
      this.drawText(String(index), r.x + r.w / 2, r.y + r.h / 2 - 6, size, locked ? COLOR.btnTextDisabled : COLOR.ink);
      this.drawStars(r.x + r.w / 2, r.y + r.h - 12, view.bestStars.get(index) ?? 0, 11, 'center', 4);
    });

    this.drawButton(layout.pagePrevBtn, '上一页', page > 0);
    this.drawButton(layout.pageNextBtn, '下一页', page < pageCount - 1);
    this.drawText(`第 ${page + 1} / ${pageCount} 页`, LOGICAL_W / 2, layout.levelsPageY, 13, COLOR.card);
    this.drawText(`已获得 ${view.totalStars} / ${view.levels.length * 3} 颗星`, LOGICAL_W / 2, layout.levelsStarsY, 13, COLOR.card);
  }

  private drawButton(r: Rect, text: string, enabled: boolean, size = 15): void {
    const ctx = this.ctx;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fillStyle = enabled ? COLOR.btnFill : COLOR.btnFillDisabled;
    ctx.fill();
    ctx.strokeStyle = enabled ? COLOR.btnBorder : COLOR.btnFillDisabled;
    ctx.lineWidth = 1;
    ctx.stroke();
    this.drawText(text, r.x + r.w / 2, r.y + r.h / 2, size, enabled ? COLOR.ink : COLOR.btnTextDisabled);
  }

  private drawPrimaryButton(r: Rect, text: string): void {
    const ctx = this.ctx;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fillStyle = COLOR.primary;
    ctx.fill();
    this.drawText(text, r.x + r.w / 2, r.y + r.h / 2, 16, COLOR.primaryText);
  }

  /** 绘制一行三颗星，filled 是点亮的数量，spacing 是相邻两颗星的间距 */
  private drawStars(cx: number, cy: number, filled: number, spacing: number, align: 'center' | 'right', radius = 10): void {
    for (let i = 0; i < 3; i++) {
      const offset = (i - 1) * spacing;
      const x = align === 'center' ? cx + offset : cx - (2 - i) * spacing;
      this.drawStar(x, cy, radius, i < filled);
    }
  }

  private drawStar(cx: number, cy: number, r: number, filled: boolean): void {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const radius = i % 2 === 0 ? r : r * 0.45;
      const px = cx + Math.cos(angle) * radius;
      const py = cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = filled ? COLOR.star : COLOR.starEmpty;
    ctx.fill();
  }

  private drawText(
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: CanvasTextAlign = 'center',
    weight: 'normal' | 'bold' = 'normal',
  ): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }
}

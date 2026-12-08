import type { PieceDef, Point, Rect } from '../core/types.js';
import { createWoodPattern, drawPiece, roundRectPath } from './wood.js';

/** 画布的逻辑尺寸 */
export const LOGICAL_W = 360;
export const LOGICAL_H = 640;

/** 各界面区域在逻辑坐标中的位置 */
export const LAYOUT = {
  undoBtn: { x: 232, y: 16, w: 56, h: 32 },
  restartBtn: { x: 296, y: 16, w: 56, h: 32 },
  board: { x: 24, y: 88, w: 312, h: 312 },
  /** 状态栏文字的纵坐标 */
  statusY: 428,
  /** 提示文字的纵坐标 */
  hintY: 472,
  levelBtn: { x: 88, y: 496, w: 184, h: 48 },
  /** 结算面板中央的卡片 */
  resultCard: { x: 60, y: 144, w: 240, h: 200 },
  nextBtn: { x: 110, y: 292, w: 140, h: 44 },
  /** 关卡按钮的边长 */
  levelCell: 48,
  /** 关卡按钮之间的间距 */
  levelGap: 16,
  /** 第一行关卡按钮的纵坐标 */
  levelTop: 150,
} as const;

/** 当前面板：没有面板、结算面板、关卡列表面板 */
export type Panel = 'none' | 'result' | 'levels';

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
  /** 结算面板显示的星级 */
  resultStars: number;
  /** 每一关在存档中的最高星级，键是关卡序号 */
  bestStars: ReadonlyMap<number, number>;
  /** 可以进入的最大关卡序号 */
  unlocked: number;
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
  boardFill: '#9a6432',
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
};

const FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

/** 返回木条在逻辑坐标中的位置和尺寸 */
export function pieceRect(p: PieceDef, size: number): Rect {
  const cell = LAYOUT.board.w / size;
  const gap = 4;
  return {
    x: LAYOUT.board.x + p.x * cell + gap,
    y: LAYOUT.board.y + p.y * cell + gap,
    w: (p.horizontal ? p.length : 1) * cell - gap * 2,
    h: (p.horizontal ? 1 : p.length) * cell - gap * 2,
  };
}

/** 返回第 index 关在关卡列表面板中的按钮位置，index 是关卡序号，从 1 开始 */
export function levelButtonRect(index: number): Rect {
  const step = LAYOUT.levelCell + LAYOUT.levelGap;
  const row = Math.floor((index - 1) / 5);
  const col = (index - 1) % 5;
  return {
    x: LOGICAL_W / 2 + (col - 2) * step - LAYOUT.levelCell / 2,
    y: LAYOUT.levelTop + row * step,
    w: LAYOUT.levelCell,
    h: LAYOUT.levelCell,
  };
}

/** 判断点 p 是否在矩形 r 内 */
export function hit(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly boardWood: CanvasPattern | null;
  private readonly pieceWood: CanvasPattern | null;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('浏览器不支持 Canvas 2D');
    this.canvas = canvas;
    this.ctx = ctx;
    this.boardWood = createWoodPattern(ctx, '#9a6432', '#5c3717', 7);
    this.pieceWood = createWoodPattern(ctx, '#e0b273', '#8a5a26', 11);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** 按窗口大小等比缩放画布，保持 9:16 并居中 */
  resize(): void {
    const maxW = window.innerWidth;
    const maxH = window.innerHeight;
    let cssW = (maxH * LOGICAL_W) / LOGICAL_H;
    let cssH = maxH;
    if (cssW > maxW) {
      cssW = maxW;
      cssH = (maxW * LOGICAL_H) / LOGICAL_W;
    }
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
  }

  /** 绘制一帧画面 */
  draw(view: ViewState): void {
    const ctx = this.ctx;
    const scaleX = this.canvas.width / LOGICAL_W;
    const scaleY = this.canvas.height / LOGICAL_H;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.fillStyle = COLOR.paper;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    this.drawTopBar(view);
    this.drawBoard(view);
    this.drawStatus(view);
    this.drawBottom(view);
    if (view.panel === 'result') this.drawResultPanel(view);
    if (view.panel === 'levels') this.drawLevelsPanel(view);
  }

  private drawTopBar(view: ViewState): void {
    this.drawText(`第 ${view.levelIndex} 关`, 24, 32, 20, COLOR.ink, 'left', 'bold');
    this.drawButton(LAYOUT.undoBtn, '撤销', view.undoEnabled);
    this.drawButton(LAYOUT.restartBtn, '重开', view.panel === 'none' && !view.busy);
  }

  private drawBoard(view: ViewState): void {
    const ctx = this.ctx;
    const b = LAYOUT.board;
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.fillStyle = this.boardWood ?? COLOR.boardFill;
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
      const r = pieceRect(p, view.size);
      const off = view.offsets.get(p.id) ?? { x: 0, y: 0 };
      drawPiece(this.ctx, r.x + off.x, r.y + off.y, r.w, r.h, p.pull, this.pieceWood);
    }
    ctx.restore();
  }

  private drawStatus(view: ViewState): void {
    this.drawText(`失误 ${view.mistakes} 次`, 24, LAYOUT.statusY, 16, COLOR.ink, 'left');
    this.drawStars(326, LAYOUT.statusY, view.stars, 22, 'right');
  }

  private drawBottom(view: ViewState): void {
    this.drawText('点击木条，按正确顺序拆开', LOGICAL_W / 2, LAYOUT.hintY, 14, COLOR.inkSoft);
    this.drawButton(LAYOUT.levelBtn, '选择关卡', true);
  }

  private drawResultPanel(view: ViewState): void {
    const ctx = this.ctx;
    const b = LAYOUT.board;
    ctx.fillStyle = COLOR.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    const c = LAYOUT.resultCard;
    roundRectPath(ctx, c.x, c.y, c.w, c.h, 12);
    ctx.fillStyle = COLOR.card;
    ctx.fill();
    this.drawText('拆解完成', LOGICAL_W / 2, c.y + 44, 20, COLOR.ink, 'center', 'bold');
    this.drawStars(LOGICAL_W / 2, c.y + 104, view.resultStars, 30, 'center');
    const last = view.levels.length > 0 ? view.levels[view.levels.length - 1] : view.levelIndex;
    const label = view.levelIndex >= last ? '返回关卡选择' : '下一关';
    this.drawPrimaryButton(LAYOUT.nextBtn, label);
  }

  private drawLevelsPanel(view: ViewState): void {
    const ctx = this.ctx;
    const b = LAYOUT.board;
    ctx.fillStyle = COLOR.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    this.drawText('选择关卡', LOGICAL_W / 2, LAYOUT.levelTop - 28, 18, COLOR.card, 'center', 'bold');
    for (const index of view.levels) {
      const r = levelButtonRect(index);
      const locked = index > view.unlocked;
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
      ctx.fillStyle = locked ? COLOR.cellLocked : COLOR.cell;
      ctx.fill();
      this.drawText(String(index), r.x + r.w / 2, r.y + r.h / 2 - 6, 16, locked ? COLOR.btnTextDisabled : COLOR.ink);
      this.drawStars(r.x + r.w / 2, r.y + r.h - 12, view.bestStars.get(index) ?? 0, 11, 'center', 4);
    }
  }

  private drawButton(r: Rect, text: string, enabled: boolean): void {
    const ctx = this.ctx;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fillStyle = enabled ? COLOR.btnFill : COLOR.btnFillDisabled;
    ctx.fill();
    ctx.strokeStyle = enabled ? COLOR.btnBorder : COLOR.btnFillDisabled;
    ctx.lineWidth = 1;
    ctx.stroke();
    this.drawText(text, r.x + r.w / 2, r.y + r.h / 2, 15, enabled ? COLOR.ink : COLOR.btnTextDisabled);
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

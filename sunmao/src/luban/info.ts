import type { Rect } from '../core/types.js';
import { COLOR, FONT, drawButton, drawText, roundRectPath } from '../render/widgets.js';

/** 说明面板的一页：一个标题加若干段正文 */
export interface InfoPage {
  readonly title: string;
  readonly lines: readonly string[];
}

/**
 * 「鲁班锁小识」的文案，按页切分。
 * 起源部分只写流传的两说并注明没有史料证实，不把传说写成史实。
 */
export const INFO_PAGES: readonly InfoPage[] = [
  {
    title: '名称与别称',
    lines: [
      '鲁班锁又称孔明锁、八卦锁，是用木条互相咬合、彼此锁紧的益智玩具。',
      '六根款在文献里叫「六子连芳」，也写作「六子联方」。',
      '它是玩具，不是家具或建筑上的榫卯结构。',
    ],
  },
  {
    title: '起源与记载',
    lines: [
      '起源有两说：一说鲁班为考儿子而作，一说诸葛亮据八卦原理而作。',
      '这两种说法都属传说，目前没有史料能证实。',
      '最早的文字记载是 1889 年出版的《中外戏法图说》，书中称「六子连芳」，并提到它的起源并不清楚。',
    ],
  },
  {
    title: '六根与钥匙',
    lines: [
      '六根等长的方木条，分在三个互相垂直的方向上，每个方向两根。',
      '缺口都藏在交叉区域，装好之后外观严丝合缝。',
      '最后一根推入即锁死，必须先抽出「钥匙」才能拆开。',
      '多数实心六根的钥匙，就是那根不开槽的实心木条。',
    ],
  },
  {
    title: '常见锁型',
    lines: [
      '六根：第一、二代，分 A 类、B 类。',
      '九根：第三代 / C 类，可组成六合榫、七星结、八达扣。',
      '十二根、二十四根：木条更多，拆解更复杂。',
      '三通（三根）、梅花锁、笼中取珠、鲁班球。',
      '对组式：两半相对推拉。',
    ],
  },
  {
    title: '本次范围',
    lines: [
      '本卷只做「直接抽出」型的实心六根：先找到钥匙，再按顺序把其余木条逐根抽出。',
      '九根和三通要先滑 1 格再抽，梅花锁要转动花瓣，对组式要两半对推。',
      '这些动作各不相同，十二根、二十四根体量又太大，所以留到以后。',
    ],
  },
];

/** 面板四周的留白 */
const PAD = 16;
/** 标题中线到面板顶边的距离 */
const TITLE_Y = 30;
/** 正文首行顶边到面板顶边的距离 */
const BODY_TOP = 50;
/** 正文字号 */
const BODY_SIZE = 12;
/** 正文行高 */
const LINE_H = 18;
/** 段落之间的额外间距 */
const PARA_GAP = 6;
/** 正文底边到底部按钮顶边的距离 */
const BODY_GAP = 10;
/** 底部翻页按钮的宽高 */
const PAGE_BTN_W = 72;
const PAGE_BTN_H = 32;
/** 右上角关闭按钮的宽高，以及它到面板顶边的距离 */
const CLOSE_W = 44;
const CLOSE_H = 24;
const CLOSE_TOP = 12;

/** 说明面板里各按钮的位置与页码文字 */
export interface InfoLayout {
  readonly close: Rect;
  readonly prev: Rect | null;
  readonly next: Rect | null;
  readonly pageText: string;
}

/** 说明面板的总页数 */
export function infoPageCount(): number {
  return INFO_PAGES.length;
}

/** 把页码收敛到合法范围；非数字按第一页处理 */
function clampPage(pageIndex: number): number {
  const last = INFO_PAGES.length - 1;
  if (Number.isNaN(pageIndex)) return 0;
  return Math.min(last, Math.max(0, Math.floor(pageIndex)));
}

/**
 * 计算第 pageIndex 页在面板矩形内的按钮位置与页码文字。
 * 纯函数，不依赖画布；首页没有上一页，末页没有下一页。
 */
export function infoLayout(rect: Rect, pageIndex: number): InfoLayout {
  const page = clampPage(pageIndex);
  const last = INFO_PAGES.length - 1;
  const btnY = rect.y + rect.h - PAD - PAGE_BTN_H;
  return {
    close: { x: rect.x + rect.w - PAD - CLOSE_W, y: rect.y + CLOSE_TOP, w: CLOSE_W, h: CLOSE_H },
    prev: page > 0 ? { x: rect.x + PAD, y: btnY, w: PAGE_BTN_W, h: PAGE_BTN_H } : null,
    next: page < last ? { x: rect.x + rect.w - PAD - PAGE_BTN_W, y: btnY, w: PAGE_BTN_W, h: PAGE_BTN_H } : null,
    pageText: `第 ${page + 1} / ${INFO_PAGES.length} 页`,
  };
}

/**
 * 按可用宽度折行，中文逐字累加。
 * 各行按顺序拼起来等于原文；单个字符本身就超宽时独占一行，保证总能结束。
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    const next = line + ch;
    if (line !== '' && measure(next) > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

/**
 * 在 rect 内绘制说明面板的第 pageIndex 页，返回按钮位置供点击判定。
 * 正文超出正文区时不绘制，并裁剪到正文区内，保证任何内容都不会溢出面板。
 */
export function drawInfoPanel(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  pageIndex: number,
): InfoLayout {
  const layout = infoLayout(rect, pageIndex);
  const page = INFO_PAGES[clampPage(pageIndex)];

  // 纸色卡片
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fillStyle = COLOR.card;
  ctx.fill();
  ctx.strokeStyle = COLOR.homeCardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  drawText(ctx, page.title, rect.x + rect.w / 2, rect.y + TITLE_Y, 16, COLOR.ink, 'center', 'bold');
  drawButton(ctx, layout.close, '关闭', true, 12);

  // 正文：逐段折行后按行高往下排，放不下的行直接不画
  const maxWidth = rect.w - PAD * 2;
  const bodyTop = rect.y + BODY_TOP;
  const bodyBottom = rect.y + rect.h - PAD - PAGE_BTN_H - BODY_GAP;
  ctx.font = `normal ${BODY_SIZE}px ${FONT}`;
  const measure = (s: string): number => ctx.measureText(s).width;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x + PAD, bodyTop, maxWidth, Math.max(0, bodyBottom - bodyTop));
  ctx.clip();
  let y = bodyTop;
  outer: for (const paragraph of page.lines) {
    for (const row of wrapText(paragraph, maxWidth, measure)) {
      if (y + LINE_H > bodyBottom) break outer;
      drawText(ctx, row, rect.x + PAD, y + LINE_H / 2, BODY_SIZE, COLOR.ink, 'left');
      y += LINE_H;
    }
    y += PARA_GAP;
  }
  ctx.restore();

  if (layout.prev !== null) drawButton(ctx, layout.prev, '上一页', true, 13);
  if (layout.next !== null) drawButton(ctx, layout.next, '下一页', true, 13);
  drawText(
    ctx,
    layout.pageText,
    rect.x + rect.w / 2,
    rect.y + rect.h - PAD - PAGE_BTN_H / 2,
    12,
    COLOR.inkSoft,
  );
  return layout;
}

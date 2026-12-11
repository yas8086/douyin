import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INFO_PAGES,
  drawInfoPanel,
  infoLayout,
  infoPageCount,
  wrapText,
} from '../build/luban/info.js';

/** 参考面板：与卷二台面同宽同高 */
const PANEL = { x: 24, y: 96, w: 312, h: 312 };

/** 近似 12px 字号下的文字宽度：汉字与全角符号按 12px 计，其余按 7px 计 */
function measure(text) {
  let width = 0;
  for (const ch of text) width += ch.codePointAt(0) > 0x2e7f ? 12 : 7;
  return width;
}

/** 与实现一致的面板排版参数：左右留白 16、正文顶边 50、底部按钮高 32、正文与按钮间距 10 */
const CONTENT_W = PANEL.w - 16 * 2;
const BODY_H = PANEL.h - 50 - (16 + 32 + 10);
/** 正文行高与段落间距 */
const LINE_H = 18;
const PARA_GAP = 6;

/** 某一页按正文宽度折行后的全部行 */
function rowsOf(page) {
  return page.lines.flatMap((line) => wrapText(line, CONTENT_W, measure));
}

/** 一个记录 fillText 调用的假画布 */
function stubCtx() {
  const calls = [];
  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillText(text, x, y) {
      calls.push({ text: String(text), x, y, align: this.textAlign });
    },
    measureText(text) {
      return { width: measure(String(text)) };
    },
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    setLineDash() {},
  };
  return { ctx, calls };
}

/** 断言矩形 r 完全落在面板内 */
function assertInside(r, panel = PANEL) {
  assert.ok(r.x >= panel.x, `x ${r.x} 越出面板左边 ${panel.x}`);
  assert.ok(r.y >= panel.y, `y ${r.y} 越出面板上边 ${panel.y}`);
  assert.ok(r.x + r.w <= panel.x + panel.w, `右边缘 ${r.x + r.w} 越出面板右边 ${panel.x + panel.w}`);
  assert.ok(r.y + r.h <= panel.y + panel.h, `下边缘 ${r.y + r.h} 越出面板下边 ${panel.y + panel.h}`);
  assert.ok(r.w > 0 && r.h > 0, '按钮尺寸必须为正');
}

test('说明共 4 到 5 页，每页都有标题和正文', () => {
  assert.ok(INFO_PAGES.length >= 4 && INFO_PAGES.length <= 5, `页数 ${INFO_PAGES.length} 不在 4 到 5 之间`);
  assert.equal(infoPageCount(), INFO_PAGES.length);
  for (const page of INFO_PAGES) {
    assert.ok(page.title.length > 0, '标题不能为空');
    assert.ok(page.lines.length > 0, `${page.title} 没有正文`);
    for (const line of page.lines) assert.ok(line.length > 0, `${page.title} 有空行`);
  }
});

test('文案覆盖名称、起源、结构、锁型与范围的全部要点', () => {
  const all = INFO_PAGES.map((page) => [page.title, ...page.lines].join('')).join('');
  const keywords = [
    '鲁班锁', '孔明锁', '八卦锁', '六子连芳', '六子联方',
    '鲁班', '诸葛亮', '1889', '《中外戏法图说》',
    '六根', '钥匙', '实心', '不开槽',
    '九根', '十二根', '二十四根', '三通', '梅花锁', '笼中取珠', '鲁班球', '对组式',
    '六合榫', '七星结', '八达扣', 'A 类', 'B 类', 'C 类',
    '直接抽出', '滑 1 格', '转动花瓣', '两半对推',
  ];
  for (const word of keywords) assert.ok(all.includes(word), `文案里缺少「${word}」`);
});

test('起源只写成两说，并注明传说没有史料证实', () => {
  const all = INFO_PAGES.map((page) => page.lines.join('')).join('');
  assert.ok(all.includes('起源有两说'), '没有写出起源有两说');
  assert.ok(all.includes('传说'), '没有说明起源说法属于传说');
  assert.ok(all.includes('没有史料能证实'), '没有说明传说缺少史料');
  assert.ok(all.includes('起源并不清楚'), '没有引用最早记载里起源不明的说法');
});

test('wrapText 折出的每一行都不超宽，拼起来等于原文', () => {
  for (const page of INFO_PAGES) {
    for (const line of page.lines) {
      const rows = wrapText(line, CONTENT_W, measure);
      assert.ok(rows.length >= 1, `「${line}」没有折出任何行`);
      for (const row of rows) {
        assert.ok(measure(row) <= CONTENT_W, `「${row}」宽度 ${measure(row)} 超过 ${CONTENT_W}`);
      }
      assert.equal(rows.join(''), line);
    }
  }
  // 宽度只够一个字时逐字折行，同样不丢字
  const rows = wrapText('鲁班锁又称孔明锁', 12, measure);
  assert.deepEqual(rows, ['鲁', '班', '锁', '又', '称', '孔', '明', '锁']);
});

test('wrapText 的边界情况', () => {
  assert.deepEqual(wrapText('', CONTENT_W, measure), []);
  assert.deepEqual(wrapText('鲁班锁', 1000, measure), ['鲁班锁']);
  // 单个字本身就超宽时独占一行，不会死循环，也不丢字
  const rows = wrapText('鲁班', 1, measure);
  assert.deepEqual(rows, ['鲁', '班']);
  assert.equal(rows.join(''), '鲁班');
});

test('infoLayout 的按钮都在面板内，首页没有上一页，末页没有下一页', () => {
  const last = infoPageCount() - 1;
  for (let i = 0; i <= last; i++) {
    const layout = infoLayout(PANEL, i);
    assertInside(layout.close);
    assert.equal(layout.pageText, `第 ${i + 1} / ${infoPageCount()} 页`);
    if (i === 0) {
      assert.equal(layout.prev, null);
    } else {
      assert.ok(layout.prev !== null);
      assertInside(layout.prev);
    }
    if (i === last) {
      assert.equal(layout.next, null);
    } else {
      assert.ok(layout.next !== null);
      assertInside(layout.next);
    }
    // 上一页、页码、下一页互不重叠
    if (layout.prev !== null && layout.next !== null) {
      assert.ok(layout.prev.x + layout.prev.w < layout.next.x, '翻页按钮重叠');
    }
  }
  // 面板尺寸不同、位置不同时按钮同样留在面板内
  const small = { x: 0, y: 0, w: 280, h: 420 };
  for (let i = 0; i <= last; i++) {
    const layout = infoLayout(small, i);
    assertInside(layout.close, small);
    if (layout.prev !== null) assertInside(layout.prev, small);
    if (layout.next !== null) assertInside(layout.next, small);
  }
});

test('infoLayout 把非法页码收敛到合法范围', () => {
  const last = infoPageCount() - 1;
  assert.deepEqual(infoLayout(PANEL, -1), infoLayout(PANEL, 0));
  assert.deepEqual(infoLayout(PANEL, -Infinity), infoLayout(PANEL, 0));
  assert.deepEqual(infoLayout(PANEL, NaN), infoLayout(PANEL, 0));
  assert.deepEqual(infoLayout(PANEL, last + 1), infoLayout(PANEL, last));
  assert.deepEqual(infoLayout(PANEL, 999), infoLayout(PANEL, last));
  assert.deepEqual(infoLayout(PANEL, Infinity), infoLayout(PANEL, last));
  assert.deepEqual(infoLayout(PANEL, 1.9), infoLayout(PANEL, 1));
  assert.equal(infoLayout(PANEL, 999).next, null);
  assert.equal(infoLayout(PANEL, -1).prev, null);
});

test('每页正文在 312 宽的面板里都放得下', () => {
  for (const page of INFO_PAGES) {
    const rows = rowsOf(page);
    const height = rows.length * LINE_H + (page.lines.length - 1) * PARA_GAP;
    assert.ok(
      height <= BODY_H,
      `「${page.title}」需要 ${height}px，正文区只有 ${BODY_H}px（折出 ${rows.length} 行）`,
    );
  }
});

test('drawInfoPanel 画出标题、正文、页码与按钮，并返回与 infoLayout 一致的位置', () => {
  const last = infoPageCount() - 1;
  for (let i = 0; i <= last; i++) {
    const { ctx, calls } = stubCtx();
    const layout = drawInfoPanel(ctx, PANEL, i);
    assert.deepEqual(layout, infoLayout(PANEL, i));

    const texts = calls.map((c) => c.text);
    assert.ok(texts.includes(INFO_PAGES[i].title), '没有画出标题');
    assert.ok(texts.includes(layout.pageText), '没有画出页码');
    assert.ok(texts.includes('关闭'), '没有画出关闭按钮');
    assert.equal(texts.includes('上一页'), i > 0, '上一页按钮与页码不符');
    assert.equal(texts.includes('下一页'), i < last, '下一页按钮与页码不符');

    // 左对齐的文字只有正文，逐行等于按正文宽度折行的结果
    const body = calls.filter((c) => c.align === 'left').map((c) => c.text);
    assert.deepEqual(body, rowsOf(INFO_PAGES[i]));

    for (const c of calls) {
      assert.ok(c.x >= PANEL.x && c.x <= PANEL.x + PANEL.w, `「${c.text}」的 x ${c.x} 越出面板`);
      assert.ok(c.y >= PANEL.y && c.y <= PANEL.y + PANEL.h, `「${c.text}」的 y ${c.y} 越出面板`);
      if (c.align === 'left') {
        assert.ok(c.x + measure(c.text) <= PANEL.x + PANEL.w - 16, `「${c.text}」越出正文区`);
      }
    }
  }
});

test('面板很矮时正文不绘制，也不越出面板', () => {
  const tiny = { x: 10, y: 10, w: 312, h: 60 };
  const { ctx, calls } = stubCtx();
  const layout = drawInfoPanel(ctx, tiny, 3);
  assertInside(layout.close, tiny);
  for (const c of calls) {
    assert.ok(c.y >= tiny.y && c.y <= tiny.y + tiny.h, `「${c.text}」的 y ${c.y} 越出面板`);
  }
  assert.equal(calls.filter((c) => c.align === 'left').length, 0, '正文区放不下时不应绘制正文');
});

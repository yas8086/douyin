import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INFO_PAGES,
  drawInfoPanel,
  infoLayout,
  infoPageCount,
  wrapText,
} from '../build/luban/info.js';

/** 参考面板：与卷二在 360×640 逻辑画面里的说明面板同宽同高 */
const PANEL = { x: 24, y: 56, w: 312, h: 474 };

/** 近似 13px 字号下的文字宽度：汉字与全角符号按 13px 计，其余按 7.5px 计 */
function measure(text) {
  let width = 0;
  for (const ch of text) width += ch.codePointAt(0) > 0x2e7f ? 13 : 7.5;
  return width;
}

/** 与实现一致的面板排版参数：左右留白 16、正文行高 20、段落间距 8 */
const CONTENT_W = PANEL.w - 16 * 2;
const LINE_H = 20;
const PARA_GAP = 8;

/** 某一页按正文宽度折行后的全部行 */
function rowsOf(page) {
  return page.lines.flatMap((line) => wrapText(line, CONTENT_W, measure));
}

/** 某一页正文排完需要的高度 */
function heightOf(page) {
  return rowsOf(page).length * LINE_H + (page.lines.length - 1) * PARA_GAP;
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

test('说明共 6 到 8 页，每页都有标题和正文，只有一页带三维演示', () => {
  assert.ok(INFO_PAGES.length >= 6 && INFO_PAGES.length <= 8, `页数 ${INFO_PAGES.length} 不在 6 到 8 之间`);
  assert.equal(infoPageCount(), INFO_PAGES.length);
  for (const page of INFO_PAGES) {
    assert.ok(page.title.length > 0, '标题不能为空');
    assert.ok(page.lines.length > 0, `${page.title} 没有正文`);
    for (const line of page.lines) assert.ok(line.length > 0, `${page.title} 有空行`);
  }
  assert.equal(INFO_PAGES.filter((page) => page.demo === true).length, 1, '应该恰好有一页带演示');
});

test('文案覆盖玩法、名称、起源、结构、榫卯、锁型与范围的全部要点', () => {
  const all = INFO_PAGES.map((page) => [page.title, ...page.lines].join('')).join('');
  const keywords = [
    '怎么玩', '旋转', '双指', '提示', '展开',
    '鲁班锁', '孔明锁', '八卦锁', '六子连芳', '六子联方',
    '鲁班', '诸葛亮', '1889', '《中外戏法图说》',
    '六根', '钥匙', '实心', '不开槽', '榫头', '卯眼',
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

test('wrapText 折出的每一行都不超宽，拼起来等于原文，标点不出现在行首', () => {
  const PUNCTUATION = '。，、；：！？）」』》…';
  for (const page of INFO_PAGES) {
    for (const line of page.lines) {
      const rows = wrapText(line, CONTENT_W, measure);
      assert.ok(rows.length >= 1, `「${line}」没有折出任何行`);
      for (const row of rows) {
        // 挂在行尾的标点允许超出一个字的宽度
        assert.ok(measure(row) <= CONTENT_W + 13, `「${row}」宽度 ${measure(row)} 超过 ${CONTENT_W}`);
        assert.equal(PUNCTUATION.includes(row[0]), false, `「${row}」以标点开头`);
      }
      assert.equal(rows.join(''), line);
    }
  }
  // 宽度只够一个字时逐字折行，同样不丢字
  const rows = wrapText('鲁班锁又称孔明锁', 13, measure);
  assert.deepEqual(rows, ['鲁', '班', '锁', '又', '称', '孔', '明', '锁']);
  // 句号超宽时挂在上一行末尾，不另起一行
  assert.deepEqual(wrapText('木条木。', 40, measure), ['木条木。']);
});

test('wrapText 的边界情况', () => {
  assert.deepEqual(wrapText('', CONTENT_W, measure), []);
  assert.deepEqual(wrapText('鲁班锁', 1000, measure), ['鲁班锁']);
  // 单个字本身就超宽时独占一行，不会死循环，也不丢字
  const rows = wrapText('鲁班', 1, measure);
  assert.deepEqual(rows, ['鲁', '班']);
  assert.equal(rows.join(''), '鲁班');
});

test('infoLayout 的按钮和演示区都在面板内，首页没有上一页，末页没有下一页', () => {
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
    // 只有带演示的页面有演示区，它在标题下方、正文上方，不压住按钮
    const demo = layout.demo;
    assert.equal(demo !== null, INFO_PAGES[i].demo === true, `第 ${i + 1} 页的演示区不对`);
    if (demo !== null) {
      assertInside(demo);
      assert.ok(demo.y + demo.h <= layout.textTop, '演示区压住了正文');
      assert.ok(layout.textBottom <= (layout.next ?? layout.prev).y, '正文压住了按钮');
    }
  }
  // 面板尺寸不同、位置不同时按钮同样留在面板内
  const small = { x: 0, y: 0, w: 280, h: 420 };
  for (let i = 0; i <= last; i++) {
    const layout = infoLayout(small, i);
    assertInside(layout.close, small);
    if (layout.prev !== null) assertInside(layout.prev, small);
    if (layout.next !== null) assertInside(layout.next, small);
    if (layout.demo !== null) assertInside(layout.demo, small);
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

test('每页正文在面板里都放得下，带演示的一页演示区足够高', () => {
  for (let i = 0; i < INFO_PAGES.length; i++) {
    const page = INFO_PAGES[i];
    const layout = infoLayout(PANEL, i);
    const height = heightOf(page);
    assert.ok(
      height <= layout.textBottom - layout.textTop,
      `「${page.title}」需要 ${height}px，正文区只有 ${layout.textBottom - layout.textTop}px（折出 ${rowsOf(page).length} 行）`,
    );
    if (layout.demo !== null) {
      assert.ok(layout.demo.h >= 90, `演示区只有 ${layout.demo.h}px`);
    }
  }
  // 面板矮一些时，演示区先让出正文需要的高度
  const shorter = { ...PANEL, h: 400 };
  const demoPage = INFO_PAGES.findIndex((page) => page.demo === true);
  const layout = infoLayout(shorter, demoPage);
  assert.ok(layout.demo !== null && layout.demo.h < infoLayout(PANEL, demoPage).demo.h);
  assert.ok(heightOf(INFO_PAGES[demoPage]) <= layout.textBottom - layout.textTop);
});

test('drawInfoPanel 画出标题、正文、页码与按钮，带演示的一页调用 drawDemo', () => {
  const last = infoPageCount() - 1;
  for (let i = 0; i <= last; i++) {
    const { ctx, calls } = stubCtx();
    const demos = [];
    const layout = drawInfoPanel(ctx, PANEL, i, (c, area) => demos.push(area));
    assert.deepEqual(layout, infoLayout(PANEL, i));
    assert.deepEqual(demos, layout.demo === null ? [] : [layout.demo]);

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
        // 挂在行尾的标点允许超出一个字的宽度
        assert.ok(c.x + measure(c.text) <= PANEL.x + PANEL.w - 16 + 13, `「${c.text}」越出正文区`);
        assert.ok(c.y >= layout.textTop && c.y <= layout.textBottom, `「${c.text}」不在正文区内`);
      }
    }
  }
});

test('面板很矮时正文不绘制，也不越出面板；演示区放不下时不演示', () => {
  const tiny = { x: 10, y: 10, w: 312, h: 60 };
  for (let i = 0; i < INFO_PAGES.length; i++) {
    const { ctx, calls } = stubCtx();
    const demos = [];
    const layout = drawInfoPanel(ctx, tiny, i, (c, area) => demos.push(area));
    assertInside(layout.close, tiny);
    assert.equal(layout.demo, null);
    assert.deepEqual(demos, []);
    for (const c of calls) {
      assert.ok(c.y >= tiny.y && c.y <= tiny.y + tiny.h, `「${c.text}」的 y ${c.y} 越出面板`);
    }
    assert.equal(calls.filter((c) => c.align === 'left').length, 0, '正文区放不下时不应绘制正文');
  }
});

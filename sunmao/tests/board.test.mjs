import test from 'node:test';
import assert from 'node:assert/strict';
import { Board, starsFor } from '../build/core/board.js';

/** 按顺序给木条编号，并组装成一关 */
function level(size, pieces) {
  return { index: 1, size, pieces: pieces.map((p, i) => ({ ...p, id: i + 1 })) };
}

test('路径畅通的木条可以抽出，滑动格数等于完全离开网格所需的格数', () => {
  // 3 格长的横向木条从 x=0 向右抽，需要滑 6 格才能完全离开 6×6 网格
  const b = new Board(level(6, [{ x: 0, y: 0, length: 3, horizontal: true, pull: 'right' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 6 });
});

test('前端贴住网格边缘的木条只需滑动自身长度即可离开', () => {
  const b = new Board(level(6, [{ x: 3, y: 2, length: 3, horizontal: true, pull: 'right' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 3 });
});

test('木条自身占据的格子不构成阻挡', () => {
  const b = new Board(level(6, [{ x: 2, y: 1, length: 4, horizontal: false, pull: 'up' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 5 });
});

test('不在滑动路径上的木条不构成阻挡', () => {
  const b = new Board(level(6, [
    { x: 0, y: 2, length: 2, horizontal: true, pull: 'right' }, // 路径在第 2 行
    { x: 4, y: 3, length: 1, horizontal: false, pull: 'up' }, // 位于第 3 行
  ]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 6 });
});

test('路径上有木条时被挡住，滑到阻挡物的前一格', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' }, // 前端在 x=1
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' }, // 阻挡物在 x=4
  ]));
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 2 }); // 前端停在 x=3
});

test('前端紧贴阻挡物时滑动格数为 0', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' }, // 前端在 x=1
    { x: 2, y: 0, length: 1, horizontal: false, pull: 'up' }, // 阻挡物在 x=2
  ]));
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 0 });
});

test('移除阻挡物后木条可以抽出', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.equal(b.remove(2), true);
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 6 });
});

test('被挡住的木条无法移除', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 2, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.equal(b.remove(1), false);
  assert.equal(b.isRemoved(1), false);
});

test('撤销把最近一次移除的木条放回原位，并恢复它构成的阻挡', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  b.remove(2);
  b.remove(1);
  assert.equal(b.isClear(), true);
  assert.equal(b.undo(), 1);
  assert.equal(b.isRemoved(1), false);
  assert.equal(b.canPull(1), true); // 木条 2 仍然处于移除状态
  assert.equal(b.undo(), 2);
  assert.equal(b.canPull(1), false); // 木条 2 放回后重新构成阻挡
  assert.equal(b.undo(), null); // 已经恢复到初始布局
  assert.equal(b.isInitial(), true);
});

test('重开后恢复初始布局', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  b.remove(2);
  b.remove(1);
  assert.equal(b.isClear(), true);
  b.reset();
  assert.equal(b.isClear(), false);
  assert.equal(b.isInitial(), true);
  assert.deepEqual(b.pullableIds(), [2]);
});

test('pieceAt 返回格子上的木条，木条被移除后返回 null', () => {
  const b = new Board(level(6, [{ x: 0, y: 0, length: 2, horizontal: true, pull: 'right' }]));
  assert.equal(b.pieceAt(1, 0).id, 1);
  assert.equal(b.pieceAt(2, 0), null);
  b.remove(1);
  assert.equal(b.pieceAt(1, 0), null);
  assert.deepEqual([...b.removedIds], [1]);
});

test('星级按失误次数计算', () => {
  assert.equal(starsFor(0), 3);
  assert.equal(starsFor(1), 2);
  assert.equal(starsFor(2), 2);
  assert.equal(starsFor(3), 1);
  assert.equal(starsFor(9), 1);
});

test('向左抽出的木条路径畅通时可以抽出', () => {
  const b = new Board(level(6, [{ x: 1, y: 1, length: 3, horizontal: true, pull: 'left' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 4 });
});

test('向下抽出的木条路径畅通时可以抽出', () => {
  const b = new Board(level(6, [{ x: 1, y: 1, length: 3, horizontal: false, pull: 'down' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 5 });
});

test('向左和向下抽出被挡住时，滑到阻挡物的前一格', () => {
  const b = new Board(level(6, [
    { x: 3, y: 2, length: 2, horizontal: true, pull: 'left' },
    { x: 1, y: 2, length: 1, horizontal: true, pull: 'left' },
    { x: 2, y: 0, length: 2, horizontal: false, pull: 'down' },
    { x: 2, y: 4, length: 1, horizontal: false, pull: 'down' },
  ]));
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 1 });
  assert.deepEqual(b.pullResult(3), { ok: false, slide: 2 });
});

test('阻挡物在网格边缘时木条被挡住', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 5, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 3 });
});

test('传入不存在的编号或操作已移除的木条时，不做任何处理', () => {
  const b = new Board(level(6, [{ x: 0, y: 0, length: 2, horizontal: true, pull: 'right' }]));
  assert.deepEqual(b.pullResult(99), { ok: false, slide: 0 });
  assert.equal(b.remove(1), true);
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 0 });
  assert.equal(b.remove(1), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { DIR_VEC, pieceCells } from '../build/core/types.js';

test('横向木条占据同一行的连续格子', () => {
  const cells = pieceCells({ id: 1, x: 2, y: 3, length: 3, horizontal: true, pull: 'right' });
  assert.deepEqual(cells, [{ x: 2, y: 3 }, { x: 3, y: 3 }, { x: 4, y: 3 }]);
});

test('纵向木条占据同一列的连续格子', () => {
  const cells = pieceCells({ id: 1, x: 2, y: 3, length: 3, horizontal: false, pull: 'up' });
  assert.deepEqual(cells, [{ x: 2, y: 3 }, { x: 2, y: 4 }, { x: 2, y: 5 }]);
});

test('四个抽出方向的格子增量', () => {
  assert.deepEqual(DIR_VEC.up, { x: 0, y: -1 });
  assert.deepEqual(DIR_VEC.down, { x: 0, y: 1 });
  assert.deepEqual(DIR_VEC.left, { x: -1, y: 0 });
  assert.deepEqual(DIR_VEC.right, { x: 1, y: 0 });
});

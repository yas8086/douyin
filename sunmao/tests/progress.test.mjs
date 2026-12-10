import test from 'node:test';
import assert from 'node:assert/strict';
import { unlockedIndex, totalStars } from '../build/core/progress.js';

/** 按给定序号组装关卡列表 */
function levels(...indices) {
  return indices.map((index) => ({ index, size: 2, pieces: [] }));
}

test('没有通关记录时从第一关开始', () => {
  assert.equal(unlockedIndex(levels(1, 2, 3), {}), 1);
});

test('通关后解锁下一关', () => {
  assert.equal(unlockedIndex(levels(1, 2, 3), { 1: 3 }), 2);
  assert.equal(unlockedIndex(levels(1, 2, 3), { 1: 2, 2: 1 }), 3);
});

test('全部通关后停留在最后一关', () => {
  assert.equal(unlockedIndex(levels(1, 2, 3), { 1: 3, 2: 3, 3: 3 }), 3);
});

test('存档中不存在或靠后的关卡记录不影响解锁', () => {
  assert.equal(unlockedIndex(levels(1, 3, 5), { 2: 3 }), 1);
  assert.equal(unlockedIndex(levels(1, 3, 5), { 3: 2 }), 5);
});

test('没有关卡时返回 0', () => {
  assert.equal(unlockedIndex([], {}), 0);
});

test('星星总数只统计存在的关卡', () => {
  assert.equal(totalStars(levels(1, 2, 3), { 1: 3, 2: 2, 3: 1 }), 6);
  assert.equal(totalStars(levels(1, 2), { 1: 3, 9: 3 }), 3);
  assert.equal(totalStars(levels(1, 2), {}), 0);
});

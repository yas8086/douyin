import test from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_KEY, loadProgress, saveProgress } from '../build/storage.js';

/** 行为与浏览器本地存储一致的内存替身 */
function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

test('没有存档时进度为空', () => {
  assert.deepEqual(loadProgress(memoryStorage()), { stars: {} });
});

test('存储不可用时进度为空', () => {
  assert.deepEqual(loadProgress(null), { stars: {} });
});

test('保存后可以读回每一关的最高星级', () => {
  const s = memoryStorage();
  saveProgress(s, { stars: { 1: 3, 2: 2 } });
  assert.deepEqual(loadProgress(s), { stars: { 1: 3, 2: 2 } });
});

test('存档内容损坏时按没有进度处理', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, '{not json');
  assert.deepEqual(loadProgress(s), { stars: {} });
  s.setItem(STORAGE_KEY, JSON.stringify([1, 2, 3]));
  assert.deepEqual(loadProgress(s), { stars: {} });
});

test('星级超出范围的条目会被丢弃', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: { 1: 5, 2: 'x', 3: 2 } }));
  assert.deepEqual(loadProgress(s), { stars: { 3: 2 } });
});

test('存储不可用时保存不会报错', () => {
  assert.doesNotThrow(() => saveProgress(null, { stars: { 1: 1 } }));
});

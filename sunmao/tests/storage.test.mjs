import test from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_KEY, loadProgress, saveProgress } from '../build/storage.js';

/** 行为与浏览器本地存储一致的内存替身 */
function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(String(key), String(value)),
  };
}

/** 调用时会抛出错误的存储替身 */
function brokenStorage() {
  return {
    getItem: () => { throw new Error('存储不可用'); },
    setItem: () => { throw new Error('存储不可用'); },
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

test('读取时存储抛出错误，按没有进度处理', () => {
  assert.deepEqual(loadProgress(brokenStorage()), { stars: {} });
});

test('保存时存储抛出错误，不会向外抛出', () => {
  assert.doesNotThrow(() => saveProgress(brokenStorage(), { stars: { 1: 1 } }));
});

test('关卡序号不是正整数的条目会被丢弃', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: { abc: 2, 0: 3, '1.5': 2, '-1': 1, '01': 3, 2: 2 } }));
  assert.deepEqual(loadProgress(s), { stars: { 2: 2 } });
});

test('星级不是 1 到 3 的整数时，条目会被丢弃', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: { 1: 1.5, 2: 0, 3: -1, 4: 3 } }));
  assert.deepEqual(loadProgress(s), { stars: { 4: 3 } });
});

test('stars 不是对象或者存档内容不是对象时，按没有进度处理', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: [3, 3, 3] }));
  assert.deepEqual(loadProgress(s), { stars: {} });
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: null }));
  assert.deepEqual(loadProgress(s), { stars: {} });
  s.setItem(STORAGE_KEY, JSON.stringify(null));
  assert.deepEqual(loadProgress(s), { stars: {} });
});

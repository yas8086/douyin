import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_KEY, loadSettings, saveSettings } from '../build/settings.js';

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
    getItem: () => {
      throw new Error('存储不可用');
    },
    setItem: () => {
      throw new Error('存储不可用');
    },
  };
}

test('没有设置时默认开启音效', () => {
  assert.deepEqual(loadSettings(memoryStorage()), { sound: true });
  assert.deepEqual(loadSettings(null), { sound: true });
});

test('保存后可以读回音效开关', () => {
  const s = memoryStorage();
  saveSettings(s, { sound: false });
  assert.deepEqual(loadSettings(s), { sound: false });
});

test('设置内容损坏时使用默认设置', () => {
  const s = memoryStorage();
  s.setItem(SETTINGS_KEY, '{not json');
  assert.deepEqual(loadSettings(s), { sound: true });
  s.setItem(SETTINGS_KEY, JSON.stringify([false]));
  assert.deepEqual(loadSettings(s), { sound: true });
  s.setItem(SETTINGS_KEY, JSON.stringify(null));
  assert.deepEqual(loadSettings(s), { sound: true });
});

test('sound 不是布尔值时回退到默认值', () => {
  const s = memoryStorage();
  s.setItem(SETTINGS_KEY, JSON.stringify({ sound: 'no' }));
  assert.deepEqual(loadSettings(s), { sound: true });
  s.setItem(SETTINGS_KEY, JSON.stringify({}));
  assert.deepEqual(loadSettings(s), { sound: true });
});

test('存储抛出错误时读取回退默认值，保存不向外抛出', () => {
  assert.deepEqual(loadSettings(brokenStorage()), { sound: true });
  assert.doesNotThrow(() => saveSettings(brokenStorage(), { sound: false }));
  assert.doesNotThrow(() => saveSettings(null, { sound: false }));
});

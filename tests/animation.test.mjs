import test from 'node:test';
import assert from 'node:assert/strict';
import { Animator, DURATION } from '../build/ui/animation.js';

test('没有动画时处于空闲状态，偏移为 0', () => {
  const a = new Animator();
  assert.equal(a.busy, false);
  assert.deepEqual(a.offsetOf(1), { x: 0, y: 0 });
  assert.deepEqual(a.activeIds(), []);
});

test('动画开始后处于忙碌状态，结束后恢复空闲并触发回调', () => {
  const a = new Animator();
  let done = 0;
  a.update(0);
  a.start(1, 'slide-out', 'right', 120, () => { done++; });
  assert.equal(a.busy, true);
  assert.deepEqual(a.activeIds(), [1]);
  a.update(DURATION.slideOut - 1);
  assert.equal(done, 0);
  assert.equal(a.busy, true);
  a.update(DURATION.slideOut);
  assert.equal(done, 1);
  assert.equal(a.busy, false);
});

test('滑出动画从原位平滑移动到终点，方向决定偏移的轴向', () => {
  const a = new Animator();
  a.update(0);
  a.start(1, 'slide-out', 'left', 120, () => {});
  a.update(0);
  assert.deepEqual(a.offsetOf(1), { x: 0, y: 0 });
  a.update(DURATION.slideOut / 2);
  const mid = a.offsetOf(1);
  assert.ok(mid.x < -60 && mid.x > -120, `中点偏移 ${mid.x} 应在 -60 到 -120 之间`);
  assert.equal(mid.y, 0);
  a.update(DURATION.slideOut - 1);
  assert.ok(Math.abs(a.slideOf(1) - 120) < 0.01);
});

test('被挡住的木条先滑到阻挡处，再弹回原位', () => {
  const a = new Animator();
  a.update(0);
  a.start(1, 'bump', 'down', 40, () => {});
  a.update(DURATION.bumpOut);
  assert.ok(Math.abs(a.slideOf(1) - 40) < 0.001);
  a.update(DURATION.bumpOut + DURATION.bumpBack);
  assert.equal(a.busy, false);
  assert.equal(a.slideOf(1), 0);
});

test('前端紧贴阻挡物时，木条只在原位抖动', () => {
  const a = new Animator();
  a.update(0);
  a.start(1, 'bump', 'up', 0, () => {});
  a.update(DURATION.bumpOut + DURATION.bumpBack / 8);
  const shake = a.offsetOf(1).y;
  assert.ok(Math.abs(shake) > 0.5, `抖动偏移 ${shake} 应明显大于 0`);
});

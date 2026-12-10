import test from 'node:test';
import assert from 'node:assert/strict';
import { solve, validateLevel } from '../build/core/solver.js';

function level(size, pieces) {
  return { index: 1, size, pieces: pieces.map((p, i) => ({ ...p, id: i + 1 })) };
}

test('全部能直接抽出的关卡有解，只需要 1 轮', () => {
  const r = solve(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 3, length: 2, horizontal: false, pull: 'down' },
  ]));
  assert.deepEqual(r, { solvable: true, initialPullable: 2, rounds: 1 });
});

test('互相挡住的两根木条无解', () => {
  const r = solve(level(6, [
    { x: 0, y: 2, length: 2, horizontal: true, pull: 'right' }, // 路径经过 x=2
    { x: 2, y: 2, length: 2, horizontal: true, pull: 'left' }, // 路径经过 x=1
  ]));
  assert.equal(r.solvable, false);
  assert.equal(r.initialPullable, 0);
});

test('有先后依赖的关卡有解，轮数等于依赖的层数', () => {
  const r = solve(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.deepEqual(r, { solvable: true, initialPullable: 1, rounds: 2 });
});

test('validateLevel 对合法关卡返回空数组', () => {
  assert.deepEqual(validateLevel(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ])), []);
});

test('validateLevel 发现越出网格', () => {
  const issues = validateLevel(level(6, [
    { x: 5, y: 0, length: 2, horizontal: true, pull: 'right' },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /越出网格/);
});

test('validateLevel 发现重叠', () => {
  const issues = validateLevel(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 1, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /重叠/);
});

test('validateLevel 发现抽出方向与长轴方向不一致', () => {
  const issues = validateLevel(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'down' },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /抽出方向/);
});

test('validateLevel 发现长度超出范围', () => {
  const issues = validateLevel(level(6, [
    { x: 0, y: 0, length: 5, horizontal: true, pull: 'right' },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /长度/);
});

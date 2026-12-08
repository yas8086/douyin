import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../build/core/levels.js';
import { solve, validateLevel } from '../build/core/solver.js';

test('原型包含 10 个关卡，序号从 1 到 10', () => {
  assert.equal(LEVELS.length, 10);
  assert.deepEqual(LEVELS.map((l) => l.index), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('全部关卡数据合法，没有越界也没有重叠', () => {
  for (const level of LEVELS) {
    assert.deepEqual(validateLevel(level), [], `关卡 ${level.index}`);
  }
});

test('全部关卡都有解', () => {
  for (const level of LEVELS) {
    assert.equal(solve(level).solvable, true, `关卡 ${level.index}`);
  }
});

test('木条数量从 4 根逐步增加到 14 根', () => {
  const counts = LEVELS.map((l) => l.pieces.length);
  assert.deepEqual(counts, [4, 5, 6, 7, 8, 9, 10, 11, 13, 14]);
  for (let i = 1; i < counts.length; i++) {
    assert.ok(counts[i] > counts[i - 1], `关卡 ${i + 1} 的木条数应多于关卡 ${i}`);
  }
});

test('除第 1 关外，每关开局只有一根木条能直接抽出', () => {
  for (const level of LEVELS) {
    const expected = level.index === 1 ? level.pieces.length : 1;
    assert.equal(solve(level).initialPullable, expected, `关卡 ${level.index}`);
  }
});

test('输出各关卡的难度参考', () => {
  for (const level of LEVELS) {
    const r = solve(level);
    console.log(`关卡 ${level.index}：${level.pieces.length} 根木条，开局可抽出 ${r.initialPullable} 根，共 ${r.rounds} 轮`);
  }
});

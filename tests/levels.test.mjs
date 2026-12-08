import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../build/core/levels.js';
import { solve, validateLevel } from '../build/core/solver.js';

test('原型包含 10 个关卡，序号从 1 到 10', () => {
  assert.equal(LEVELS.length, 10);
  assert.deepEqual(LEVELS.map((l) => l.index), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('全部关卡数据合法，没有越界也没有重叠', () => {
  const issues = LEVELS.flatMap((level) => validateLevel(level));
  assert.deepEqual(issues, []);
});

test('全部关卡都有解', () => {
  const unsolvable = LEVELS.filter((level) => !solve(level).solvable).map((level) => level.index);
  assert.deepEqual(unsolvable, []);
});

test('木条数量从 4 根逐步增加到 14 根', () => {
  const counts = LEVELS.map((l) => l.pieces.length);
  assert.deepEqual(counts, [4, 5, 6, 7, 8, 9, 10, 11, 13, 14]);
});

test('除第 1 关外，每关开局只有一根木条能直接抽出', () => {
  const wrong = LEVELS
    .filter((level) => solve(level).initialPullable !== (level.index === 1 ? level.pieces.length : 1))
    .map((level) => `关卡 ${level.index} 开局可抽出 ${solve(level).initialPullable} 根`);
  assert.deepEqual(wrong, []);
});

test('清空台面所需的轮数随关卡序号不减少', () => {
  const rounds = LEVELS.map((level) => solve(level).rounds);
  for (let i = 1; i < rounds.length; i++) {
    assert.ok(rounds[i] >= rounds[i - 1], `关卡 ${i + 1} 需要 ${rounds[i]} 轮，少于关卡 ${i} 的 ${rounds[i - 1]} 轮`);
  }
});

test('输出各关卡的难度参考', () => {
  for (const level of LEVELS) {
    const r = solve(level);
    console.log(`关卡 ${level.index}：${level.pieces.length} 根木条，开局可抽出 ${r.initialPullable} 根，共 ${r.rounds} 轮`);
    assert.ok(r.rounds >= 1 && r.rounds <= level.pieces.length, `关卡 ${level.index} 需要 ${r.rounds} 轮，应在 1 到 ${level.pieces.length} 之间`);
  }
});

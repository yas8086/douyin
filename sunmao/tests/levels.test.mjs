import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../build/core/levels.js';
import { solve, validateLevel } from '../build/core/solver.js';

test('共有 1000 个关卡，序号从 1 到 1000 连续', () => {
  assert.equal(LEVELS.length, 1000);
  const expected = Array.from({ length: 1000 }, (_, i) => i + 1);
  assert.deepEqual(LEVELS.map((l) => l.index), expected);
});

test('全部关卡数据合法，没有越界也没有重叠', () => {
  const issues = LEVELS.flatMap((level) => validateLevel(level));
  assert.deepEqual(issues, []);
});

test('全部关卡都有解', () => {
  const unsolvable = LEVELS.filter((level) => !solve(level).solvable).map((level) => level.index);
  assert.deepEqual(unsolvable, []);
});

test('第 1 关所有木条开局都能抽出，其余关卡开局只有一根木条能抽出', () => {
  for (const level of LEVELS) {
    const report = solve(level);
    const expected = level.index === 1 ? level.pieces.length : 1;
    assert.equal(
      report.initialPullable,
      expected,
      `关卡 ${level.index} 开局可抽出 ${report.initialPullable} 根，应为 ${expected} 根`,
    );
  }
});

test('难度随关卡序号单调不减（木条数、轮数、网格尺寸）', () => {
  for (let i = 1; i < LEVELS.length; i++) {
    const prev = LEVELS[i - 1];
    const cur = LEVELS[i];
    const prevReport = solve(prev);
    const curReport = solve(cur);
    assert.ok(
      cur.pieces.length >= prev.pieces.length,
      `关卡 ${cur.index} 有 ${cur.pieces.length} 根木条，少于关卡 ${prev.index} 的 ${prev.pieces.length} 根`,
    );
    assert.ok(
      curReport.rounds >= prevReport.rounds,
      `关卡 ${cur.index} 需要 ${curReport.rounds} 轮，少于关卡 ${prev.index} 的 ${prevReport.rounds} 轮`,
    );
    assert.ok(
      cur.size >= prev.size,
      `关卡 ${cur.index} 网格边长 ${cur.size}，小于关卡 ${prev.index} 的 ${prev.size}`,
    );
  }
});

test('难度下限：第 1 关最基础，第 1000 关达到最高难度', () => {
  const first = LEVELS[0];
  const last = LEVELS[LEVELS.length - 1];
  const firstReport = solve(first);
  const lastReport = solve(last);
  assert.equal(first.pieces.length, 4);
  assert.equal(first.size, 6);
  assert.ok(
    last.pieces.length >= 55,
    `第 ${last.index} 关只有 ${last.pieces.length} 根木条，应不少于 55 根`,
  );
  assert.ok(
    lastReport.rounds >= 32,
    `第 ${last.index} 关只需 ${lastReport.rounds} 轮，应不少于 32 轮`,
  );
  assert.equal(last.size, 15);
  assert.ok(firstReport.rounds >= 1);
});

test('输出各关卡的难度参考', () => {
  for (const level of LEVELS) {
    const r = solve(level);
    if (level.index % 50 === 0 || level.index === 1) {
      console.log(`关卡 ${level.index}：${level.pieces.length} 根木条，开局可抽出 ${r.initialPullable} 根，共 ${r.rounds} 轮`);
    }
    assert.ok(r.rounds >= 1 && r.rounds <= level.pieces.length, `关卡 ${level.index} 需要 ${r.rounds} 轮，应在 1 到 ${level.pieces.length} 之间`);
  }
});

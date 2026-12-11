import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BURR_LEVELS } from '../build/luban/levels.js';
import { BURR_LEVEL_DATA } from '../build/luban/levels.generated.js';
import { Board } from '../build/luban/board.js';
import { solve } from '../build/luban/solver.js';
import { findDuplicateLevels, validateLevel } from '../build/luban/validate.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GENERATED_FILE = path.join(root, 'src', 'luban', 'levels.generated.ts');
const SCRIPT_FILE = path.join(root, 'scripts', 'generate-burr-levels.mjs');

/** 坐标轴名字，下标就是轴的序号 */
const AXES = ['x', 'y', 'z'];

/** 一关是否为经典「钥匙」型：实心木条只有一根，并且开局只有它能抽出 */
function isKeyLevel(level) {
  const board = new Board(level);
  const pullable = board.pullable();
  if (pullable.length !== 1) return false;
  const piece = level.pieces.find((p) => p.id === pullable[0].id);
  return piece.cells.length === 4 * level.size;
}

test('关卡数不少于 12', () => {
  assert.ok(BURR_LEVELS.length >= 12, `只有 ${BURR_LEVELS.length} 关，应不少于 12 关`);
});

test('关卡序号从 1 开始连续', () => {
  const expected = Array.from({ length: BURR_LEVELS.length }, (_, i) => i + 1);
  assert.deepEqual(BURR_LEVELS.map((level) => level.index), expected);
});

test('全部关卡通过校验且可解', () => {
  const issues = BURR_LEVELS.flatMap((level) => validateLevel(level));
  assert.deepEqual(issues, []);
  const unsolvable = BURR_LEVELS.filter((level) => !solve(level).solvable).map((level) => level.index);
  assert.deepEqual(unsolvable, []);
});

test('难度随关卡序号单调：开局可抽出数不增加、清空轮数不减少', () => {
  for (let i = 1; i < BURR_LEVELS.length; i++) {
    const prev = solve(BURR_LEVELS[i - 1]);
    const cur = solve(BURR_LEVELS[i]);
    assert.ok(
      cur.initialPullable <= prev.initialPullable,
      `关卡 ${BURR_LEVELS[i].index} 开局可抽出 ${cur.initialPullable} 根，多于关卡 ${BURR_LEVELS[i - 1].index} 的 ${prev.initialPullable} 根`,
    );
    assert.ok(
      cur.rounds >= prev.rounds,
      `关卡 ${BURR_LEVELS[i].index} 需要 ${cur.rounds} 轮，少于关卡 ${BURR_LEVELS[i - 1].index} 的 ${prev.rounds} 轮`,
    );
  }
});

test('至少有一关是经典「钥匙」型', () => {
  const keys = BURR_LEVELS.filter(isKeyLevel).map((level) => level.index);
  assert.ok(keys.length >= 1, '没有找到「钥匙」型关卡');
});

test('没有互相重复的关卡', () => {
  assert.deepEqual(findDuplicateLevels(BURR_LEVELS), []);
});

test('关卡数据的编码与解码往返一致', () => {
  assert.equal(BURR_LEVELS.length, BURR_LEVEL_DATA.length);
  for (let i = 0; i < BURR_LEVEL_DATA.length; i++) {
    const raw = BURR_LEVEL_DATA[i];
    const level = BURR_LEVELS[i];
    assert.equal(level.index, raw.index);
    assert.equal(level.size, raw.size);
    assert.equal(level.pieces.length, raw.pieces.length);
    for (let k = 0; k < raw.pieces.length; k++) {
      const [axisIndex, x, y, z, mask] = raw.pieces[k];
      const piece = level.pieces[k];
      assert.equal(piece.id, k + 1);
      assert.equal(piece.axis, AXES[axisIndex]);

      // 按解码后的体素重新编码，应得到同一份数据
      const a1 = axisIndex === 0 ? 1 : 0;
      const a2 = axisIndex === 2 ? 1 : 2;
      const min = [Infinity, Infinity, Infinity];
      for (const c of piece.cells) {
        const v = [c.x, c.y, c.z];
        for (let j = 0; j < 3; j++) min[j] = Math.min(min[j], v[j]);
      }
      assert.deepEqual(min, [x, y, z]);
      let encoded = 0;
      for (const c of piece.cells) {
        const v = [c.x, c.y, c.z];
        encoded += 2 ** ((v[axisIndex] - min[axisIndex]) * 4 + (v[a1] - min[a1]) * 2 + (v[a2] - min[a2]));
      }
      assert.equal(encoded, mask, `关卡 ${level.index} 的木条 ${piece.id} 重新编码后掩码不一致`);
    }
  }
});

test('生成脚本重复运行产出完全相同的关卡数据', () => {
  const before = readFileSync(GENERATED_FILE, 'utf8');
  execFileSync(process.execPath, [SCRIPT_FILE], { cwd: root, stdio: 'pipe' });
  const first = readFileSync(GENERATED_FILE, 'utf8');
  execFileSync(process.execPath, [SCRIPT_FILE], { cwd: root, stdio: 'pipe' });
  const second = readFileSync(GENERATED_FILE, 'utf8');
  assert.equal(first, second);
  assert.equal(first, before);
});

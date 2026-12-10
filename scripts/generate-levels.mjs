// 确定性生成第 11-1000 关。
// 思路：先构造一条“锁链”P1..Pk —— 每根木条都挡在前一根的抽出路径上，
// 且自身抽出路径在放置时畅通；这样开局只有 Pk 能抽出，抽完恰好解锁 Pk-1，
// 清空所需轮数正好等于链长。再在链上补充“叶子”木条（被链木条挡住、
// 自身抽出路径含阻挡物、且不落在任何已放置木条的抽出路径上），
// 从而在不增加轮数的前提下补足木条数量。
// 全部关卡最终都用 validateLevel / solve 复核。
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { solve, validateLevel } from '../build/core/solver.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = path.join(root, 'src', 'core', 'levels.generated.ts');

const BASE_SEED = 20261209;
const FIRST_INDEX = 11;
const LAST_INDEX = 1000;

/** 抽出方向编码：0=up, 1=down, 2=left, 3=right */
const PULL_NAMES = ['up', 'down', 'left', 'right'];
const DX = [0, 0, -1, 1];
const DY = [-1, 1, 0, 0];

/** mulberry32 伪随机数生成器，返回 [0, 1) */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function targetSize(index) {
  if (index <= 20) return 8;
  if (index <= 60) return 9;
  if (index <= 150) return 10;
  if (index <= 260) return 11;
  if (index <= 370) return 12;
  if (index <= 440) return 13;
  if (index <= 700) return 14;
  return 15;
}

/** 在难度锚点之间线性插值（向下取整），锚点必须按关卡序号升序 */
function interpolate(index, anchors) {
  if (index <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    const [x1, y1] = anchors[i - 1];
    const [x2, y2] = anchors[i];
    if (index <= x2) {
      return y1 + Math.floor(((index - x1) * (y2 - y1)) / (x2 - x1));
    }
  }
  return anchors[anchors.length - 1][1];
}

function targetPieces(index) {
  return interpolate(index, [
    [11, 15],
    [60, 22],
    [150, 28],
    [260, 31],
    [370, 34],
    [440, 37],
    [500, 40],
    [700, 45],
    [850, 50],
    [1000, 55],
  ]);
}

function targetRounds(index) {
  return interpolate(index, [
    [11, 12],
    [60, 16],
    [150, 21],
    [260, 23],
    [370, 25],
    [440, 27],
    [500, 30],
    [700, 31],
    [850, 32],
    [1000, 32],
  ]);
}

/** 预先枚举某个网格边长下的全部可能摆放 */
function placementTable(size) {
  const table = [];
  let order = 0;
  for (let pull = 0; pull < 4; pull++) {
    const horizontal = pull >= 2;
    for (let length = 1; length <= 4; length++) {
      const maxX = horizontal ? size - length : size - 1;
      const maxY = horizontal ? size - 1 : size - length;
      for (let y = 0; y <= maxY; y++) {
        for (let x = 0; x <= maxX; x++) {
          const cells = [];
          for (let i = 0; i < length; i++) {
            cells.push([x + (horizontal ? i : 0), y + (horizontal ? 0 : i)]);
          }
          // 前端沿抽出方向到网格边缘的格子序列
          const back = length - 1;
          let fx;
          let fy;
          if (horizontal) {
            fx = DX[pull] > 0 ? x + back : x;
            fy = y;
          } else {
            fx = x;
            fy = DY[pull] > 0 ? y + back : y;
          }
          const ray = [];
          for (let k = 1; ; k++) {
            const rx = fx + DX[pull] * k;
            const ry = fy + DY[pull] * k;
            if (rx < 0 || rx >= size || ry < 0 || ry >= size) break;
            ray.push([rx, ry]);
          }
          table.push({ x, y, length, pull, horizontal, cells, ray, order });
          order++;
        }
      }
    }
  }
  return table;
}

const tableCache = new Map();
function tableFor(size) {
  let table = tableCache.get(size);
  if (table === undefined) {
    table = placementTable(size);
    tableCache.set(size, table);
  }
  return table;
}

function cellsFree(cells, grid, size) {
  for (const [x, y] of cells) {
    if (x < 0 || x >= size || y < 0 || y >= size) return false;
    if (grid[y * size + x] !== -1) return false;
  }
  return true;
}

function rayClear(ray, grid, size) {
  for (const [x, y] of ray) {
    if (grid[y * size + x] !== -1) return false;
  }
  return true;
}

function containsCell(cells, x, y) {
  for (const [cx, cy] of cells) {
    if (cx === x && cy === y) return true;
  }
  return false;
}

/**
 * 构造长度为 chainLen 的锁链。
 * 返回从 P1（最后抽出）到 Pk（最先抽出）的摆放列表，失败返回 null。
 */
export function buildChain(size, chainLen, rng) {
  const table = tableFor(size);
  const grid = new Int32Array(size * size).fill(-1);
  const pieces = [];

  // 第一根：抽出路径至少要留出一格，便于继续接链
  let firstCandidates = table.filter((p) => p.ray.length >= 2);
  if (firstCandidates.length === 0) {
    firstCandidates = table.filter((p) => p.ray.length >= 1);
  }
  if (firstCandidates.length === 0) return null;
  firstCandidates.sort((a, b) => b.ray.length - a.ray.length || a.order - b.order);
  const first = firstCandidates[Math.floor(rng() * Math.min(firstCandidates.length, 24))];
  for (const [x, y] of first.cells) grid[y * size + x] = 0;
  pieces.push(first);

  for (let step = 1; step < chainLen; step++) {
    const prev = pieces[pieces.length - 1];
    const isLast = step === chainLen - 1;
    const candidates = [];
    for (const p of table) {
      if (!cellsFree(p.cells, grid, size)) continue;
      if (!rayClear(p.ray, grid, size)) continue;
      if (!isLast && p.ray.length === 0) continue;
      // 必须落在前一根的抽出路径上
      let dist = -1;
      for (let i = 0; i < prev.ray.length; i++) {
        const [rx, ry] = prev.ray[i];
        if (containsCell(p.cells, rx, ry)) {
          dist = i;
          break;
        }
      }
      if (dist < 0) continue;
      candidates.push({ p, score: p.ray.length * 10 + Math.min(dist, 9) });
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score || a.p.order - b.p.order);
    const top = candidates.slice(0, Math.min(candidates.length, 16));
    const chosen = top[Math.floor(rng() * top.length)].p;
    for (const [x, y] of chosen.cells) grid[y * size + x] = pieces.length;
    pieces.push(chosen);
  }

  return pieces;
}

/**
 * 在已有锁链上补充 need 根叶子木条，保持轮数不变。
 * 设链为 P1..Pk（下标 0..k-1，Pk 最先抽出、P1 最后抽出）。
 * 叶子要求：
 *  - 自身抽出路径上至少有链木条阻挡，且最晚移除的阻挡木条是 P_t（t>=1），
 *    于是在第 k-t+1 轮被清掉；
 *  - 叶子可以挡在 P_j 的抽出路径上，但必须 j <= t-2，
 *    保证叶子先于 P_j 被清掉，从而不拖延链条。
 * 失败时返回 null。
 */
export function addLeaves(size, chain, need, rng) {
  if (need === 0) return chain.slice();
  const table = tableFor(size);
  const pieces = chain.slice();
  const chainCount = chain.length;
  const grid = new Int32Array(size * size).fill(-1);
  pieces.forEach((p, idx) => {
    for (const [x, y] of p.cells) grid[y * size + x] = idx;
  });
  // 每个格子被哪些链木条的抽出路径覆盖，记录其中最大的链下标
  const maxChainRayAt = new Int8Array(size * size).fill(-1);
  for (let j = 0; j < chainCount; j++) {
    for (const [x, y] of chain[j].ray) {
      const key = y * size + x;
      if (maxChainRayAt[key] < j) maxChainRayAt[key] = j;
    }
  }
  // 已有叶子的抽出路径，新叶子不能落在其中，避免叶子互相牵制
  const leafRayCells = new Set();

  for (let n = 0; n < need; n++) {
    const candidates = [];
    for (const p of table) {
      if (!cellsFree(p.cells, grid, size)) continue;
      // 自身抽出路径上的阻挡：最晚移除的链木条下标 minT
      let minT = Infinity;
      let blockedByLeaf = false;
      for (const [x, y] of p.ray) {
        const id = grid[y * size + x];
        if (id === -1) continue;
        if (id >= chainCount) {
          blockedByLeaf = true;
          break;
        }
        if (id < minT) minT = id;
      }
      if (blockedByLeaf || minT === Infinity || minT < 1) continue;
      // 叶子覆盖的格子不能拖延链木条：所在路径的链下标都需 <= minT-2
      let ok = true;
      for (const [x, y] of p.cells) {
        const key = y * size + x;
        if (leafRayCells.has(key) || maxChainRayAt[key] > minT - 2) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      candidates.push(p);
    }
    if (candidates.length === 0) return null;
    // 优先短木条，给后续叶子留出空间
    candidates.sort((a, b) => a.cells.length - b.cells.length || a.order - b.order);
    const top = candidates.slice(0, Math.min(candidates.length, 20));
    const chosen = top[Math.floor(rng() * top.length)];
    const id = pieces.length;
    for (const [x, y] of chosen.cells) grid[y * size + x] = id;
    for (const [x, y] of chosen.ray) leafRayCells.add(y * size + x);
    pieces.push(chosen);
  }

  return pieces;
}

function toLevelDef(index, size, pieces) {
  return {
    index,
    size,
    pieces: pieces.map((p, i) => ({
      id: i + 1,
      x: p.x,
      y: p.y,
      length: p.length,
      horizontal: p.horizontal,
      pull: PULL_NAMES[p.pull],
    })),
  };
}

/** 生成第 11-1000 关 */
export function generateLevels() {
  const levels = [];
  const stats = [];
  let prevPieces = 0;
  let prevRounds = 0;

  for (let index = FIRST_INDEX; index <= LAST_INDEX; index++) {
    const size = targetSize(index);
    const minPieces = Math.max(targetPieces(index), prevPieces);
    const minRounds = Math.max(targetRounds(index), prevRounds);
    const rng = mulberry32((BASE_SEED + Math.imul(index, 0x9e3779b1)) >>> 0);

    // 链长严格等于目标轮数，避免多出的轮数把后续关卡的难度基线抬高；
    // 轮数不够时用叶子补足木条数。
    const chainLen = minRounds;
    const needLeaves = minPieces - chainLen;
    let chosen = null;
    for (const attempts of [300, 1200, 4000]) {
      for (let attempt = 0; attempt < attempts; attempt++) {
        const chain = buildChain(size, chainLen, rng);
        if (chain === null) continue;
        const pieces = addLeaves(size, chain, needLeaves, rng);
        if (pieces === null) continue;
        const level = toLevelDef(index, size, pieces);
        const issues = validateLevel(level);
        if (issues.length > 0) continue;
        const report = solve(level);
        if (
          report.solvable &&
          report.initialPullable === 1 &&
          report.rounds === chainLen &&
          level.pieces.length === minPieces
        ) {
          chosen = { level, report };
          break;
        }
      }
      if (chosen !== null) break;
    }

    if (chosen === null) {
      throw new Error(`第 ${index} 关生成失败（目标 ${minPieces} 根 / ${minRounds} 轮）`);
    }

    const { level, report } = chosen;
    levels.push(level);
    stats.push({
      index,
      size,
      pieces: level.pieces.length,
      rounds: report.rounds,
      initialPullable: report.initialPullable,
    });
    prevPieces = level.pieces.length;
    prevRounds = report.rounds;
  }

  return { levels, stats };
}

function serialize(levels) {
  const lines = [];
  lines.push('// 由 scripts/generate-levels.mjs 自动生成，请勿手工修改。');
  lines.push("import type { LevelDef } from './types.js';");
  lines.push('');
  lines.push('// [x, y, length, pull]，pull：0=up, 1=down, 2=left, 3=right');
  lines.push('type EncodedPiece = readonly [number, number, number, number];');
  lines.push('');
  lines.push('interface EncodedLevel {');
  lines.push('  readonly index: number;');
  lines.push('  readonly size: number;');
  lines.push('  readonly pieces: readonly EncodedPiece[];');
  lines.push('}');
  lines.push('');
  lines.push('const DATA: readonly EncodedLevel[] = [');
  for (const level of levels) {
    const pieces = level.pieces
      .map((p) => `[${p.x}, ${p.y}, ${p.length}, ${PULL_NAMES.indexOf(p.pull)}]`)
      .join(', ');
    lines.push(`  { index: ${level.index}, size: ${level.size}, pieces: [${pieces}] },`);
  }
  lines.push('];');
  lines.push('');
  lines.push("const PULLS = ['up', 'down', 'left', 'right'] as const;");
  lines.push('');
  lines.push('export const GENERATED_LEVELS: LevelDef[] = DATA.map((level) => ({');
  lines.push('  index: level.index,');
  lines.push('  size: level.size,');
  lines.push('  pieces: level.pieces.map(([x, y, length, pull], i) => ({');
  lines.push('    id: i + 1,');
  lines.push('    x,');
  lines.push('    y,');
  lines.push('    length,');
  lines.push('    horizontal: pull >= 2,');
  lines.push('    pull: PULLS[pull],');
  lines.push('  })),');
  lines.push('}));');
  return `${lines.join('\n')}\n`;
}

function main() {
  const { levels, stats } = generateLevels();
  writeFileSync(OUT_FILE, serialize(levels), 'utf8');
  const miles = [11, 60, 150, 260, 370, 440, 500, 700, 850, 1000];
  for (const s of stats) {
    if (miles.includes(s.index)) {
      console.log(`关卡 ${s.index}：size=${s.size}，pieces=${s.pieces}，rounds=${s.rounds}`);
    }
  }
  console.log(`已生成 ${levels.length} 关 -> ${path.relative(root, OUT_FILE)}`);
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();

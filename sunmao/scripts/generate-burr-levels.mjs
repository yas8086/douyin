// 确定性生成卷二（鲁班锁）的全部关卡。
//
// 规则回顾：木条只能沿长轴滑动，滑出网格的整条路径上不能有其他未移除木条的体素；
// 移除只会解锁，所以「反复移除当前能抽出的木条」等价于「按某个顺序依次抽出」。
//
// 构型：六个 2×2×L 的木条盒，三个方向各两根，并集就是装配体形状；
// 并集里的每个体素恰好归属一根木条（被多根覆盖的体素只留给其中一根，其余木条在此形成缺口）。
//
// 经典六根构型为什么用不了：
//   经典构型里每根木条两端的截面都没有别的木条覆盖，所以每根木条都占满整条轴，
//   任何重叠体素都落在它的滑动路径上。于是抽出顺序里最后抽出的那块木条占不到任何重叠体素，
//   只剩下自己的固有体素；而经典构型里每根木条的固有体素都被另外两对木条切成两段，
//   所以最后一块木条必然不连通 —— 经典六根构型（以及 2×2×8 的同族构型）
//   产不出任何既通过校验又可解的关卡，脚本里也复核过这一点。
//
// 因此这里改用「错位六根」构型：三对木条的并排方向互相错开，
// 每根木条都留有一条不被切穿的固有体素通道，最后一块木条可以连通。
// 形状仍是六个 2×2×L 木条互相咬合的立体锁，只是三对木条不再两两居中交叉。
//
// 生成方式：候选关卡有两个来源 —— 按抽出顺序枚举（每个重叠体素归最先抽出的那根木条），
// 以及固定种子的随机归属采样。全部候选都先过 solve、再过 validateLevel，
// 用 canonicalKey 判重，最后按难度挑出一条单调序列。
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { solve } from '../build/luban/solver.js';
import { canonicalKey, validateLevel } from '../build/luban/validate.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = path.join(root, 'src', 'luban', 'levels.generated.ts');

/** 随机种子，固定不变 */
const SEED = 20261210;

/** 每个构型的随机采样次数 */
const SAMPLE_ATTEMPTS = 2000;

/** 每个构型里，每根木条各试多少次「钥匙」候选 */
const KEY_ATTEMPTS = 400;

/** 坐标轴名字，下标就是轴的序号 */
const AXES = ['x', 'y', 'z'];

/**
 * 构型列表。每项给出网格边长与六个木条盒：
 * [长轴, 盒子最小角 x, y, z]。盒子的长轴方向占满整条轴，截面是 2×2。
 */
const FAMILIES = [
  {
    name: '经典六根 2×2×6',
    note: '标准构型，产不出合法且可解的关卡（见文件头注释）',
    size: 6,
    boxes: [
      ['x', 0, 2, 1],
      ['x', 0, 2, 3],
      ['y', 1, 0, 2],
      ['y', 3, 0, 2],
      ['z', 2, 1, 0],
      ['z', 2, 3, 0],
    ],
  },
  {
    name: '经典六根 2×2×8',
    note: '同族的长木条构型，同样产不出合法且可解的关卡',
    size: 8,
    boxes: [
      ['x', 0, 3, 2],
      ['x', 0, 3, 4],
      ['y', 2, 0, 3],
      ['y', 4, 0, 3],
      ['z', 3, 2, 0],
      ['z', 3, 4, 0],
    ],
  },
  {
    name: '错位六根 2×2×6',
    note: '三对木条错开并排，每根木条都留有固有体素通道',
    size: 6,
    boxes: [
      ['x', 0, 1, 0],
      ['x', 0, 3, 0],
      ['y', 0, 0, 1],
      ['y', 0, 0, 3],
      ['z', 1, 2, 0],
      ['z', 3, 2, 0],
    ],
  },
];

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

/** 盒子内的全部体素，顺序为：沿长轴第 t 格 × 截面偏移 (u, w) */
function boxCells(axisIndex, min, size) {
  const a1 = axisIndex === 0 ? 1 : 0;
  const a2 = axisIndex === 2 ? 1 : 2;
  const cells = [];
  for (let t = 0; t < size; t++) {
    for (let u = 0; u < 2; u++) {
      for (let w = 0; w < 2; w++) {
        const c = [min[0], min[1], min[2]];
        c[axisIndex] = min[axisIndex] + t;
        c[a1] = min[a1] + u;
        c[a2] = min[a2] + w;
        cells.push({ x: c[0], y: c[1], z: c[2] });
      }
    }
  }
  return cells;
}

/** 全部 n! 种抽出顺序 */
function allOrders(n) {
  const orders = [];
  const current = [];
  const used = new Array(n).fill(false);
  const walk = () => {
    if (current.length === n) {
      orders.push(current.slice());
      return;
    }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true;
      current.push(i);
      walk();
      current.pop();
      used[i] = false;
    }
  };
  walk();
  return orders;
}

/** Fisher-Yates 洗牌，原地修改 */
function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

/** 预先算好一个构型的盒子、覆盖关系与并集 */
function prepare(family) {
  const boxes = family.boxes.map(([axis, x, y, z]) => {
    const axisIndex = AXES.indexOf(axis);
    return { axisIndex, min: [x, y, z], cells: boxCells(axisIndex, [x, y, z], family.size) };
  });
  /** 体素编号 key 到覆盖它的木条下标列表 */
  const cover = new Map();
  boxes.forEach((box, i) => {
    for (const c of box.cells) {
      const key = `${c.x},${c.y},${c.z}`;
      let list = cover.get(key);
      if (list === undefined) {
        list = [];
        cover.set(key, list);
      }
      list.push(i);
    }
  });
  /** 并集，按坐标排序，保证遍历顺序稳定 */
  const union = [];
  for (const [key, list] of cover) {
    const [x, y, z] = key.split(',').map(Number);
    union.push({ x, y, z, list });
  }
  union.sort((p, q) => p.x - q.x || p.y - q.y || p.z - q.z);
  return { size: family.size, boxes, union };
}

/**
 * 按「每个体素归哪根木条」构造关卡。
 * 返回关卡与它的归属签名（签名相同的两个候选得到同一把锁）。
 */
function buildLevel(prep, ownerOf) {
  const cells = prep.boxes.map(() => []);
  const signature = [];
  for (const v of prep.union) {
    const owner = ownerOf(v);
    cells[owner].push({ x: v.x, y: v.y, z: v.z });
    if (v.list.length > 1) signature.push(owner);
  }
  return {
    signature: signature.join(''),
    level: {
      index: 1,
      size: prep.size,
      pieces: cells.map((cs, i) => ({ id: i + 1, axis: AXES[prep.boxes[i].axisIndex], cells: cs })),
    },
  };
}

/** 按抽出顺序枚举：每个重叠体素归最先抽出的那根木条 */
function orderCandidates(prep, rng) {
  const candidates = [];
  for (const order of shuffle(allOrders(prep.boxes.length), rng)) {
    const position = new Array(prep.boxes.length);
    order.forEach((pieceIndex, k) => {
      position[pieceIndex] = k;
    });
    candidates.push(
      buildLevel(prep, (v) => {
        let owner = v.list[0];
        for (const p of v.list) {
          if (position[p] < position[owner]) owner = p;
        }
        return owner;
      }),
    );
  }
  return candidates;
}

/** 随机采样：每个重叠体素随机归其中一根木条 */
function sampleCandidates(prep, rng, attempts) {
  const candidates = [];
  for (let n = 0; n < attempts; n++) {
    candidates.push(buildLevel(prep, (v) => v.list[Math.floor(rng() * v.list.length)]));
  }
  return candidates;
}

/** 钥匙候选：指定一根木条占满自己的盒子（不开槽），其余重叠体素随机归属 */
function keyCandidates(prep, rng, attemptsPerPiece) {
  const candidates = [];
  for (let piece = 0; piece < prep.boxes.length; piece++) {
    for (let n = 0; n < attemptsPerPiece; n++) {
      candidates.push(
        buildLevel(prep, (v) => {
          if (v.list.includes(piece)) return piece;
          return v.list[Math.floor(rng() * v.list.length)];
        }),
      );
    }
  }
  return candidates;
}

/** 一关是否属于「钥匙」型：只有一根木条是实心的，并且开局只有它能抽出 */
function isKeyLevel(level, report) {
  if (report.initialPullable !== 1) return false;
  const solid = level.pieces.filter((p) => p.cells.length === 4 * level.size).length;
  return solid === 1;
}

/** 把候选关卡过一遍求解器与校验，判重后返回关卡池 */
function collectLevels(family, rng) {
  const prep = prepare(family);
  const candidates = [
    ...orderCandidates(prep, rng),
    ...sampleCandidates(prep, rng, SAMPLE_ATTEMPTS),
    ...keyCandidates(prep, rng, KEY_ATTEMPTS),
  ];
  const seenSignatures = new Set();
  const seenKeys = new Set();
  const pool = [];
  for (const { signature, level } of candidates) {
    if (seenSignatures.has(signature)) continue;
    seenSignatures.add(signature);
    // 求解器便宜，先过它；只有可解的候选才值得花校验的开销
    const report = solve(level);
    if (!report.solvable) continue;
    if (validateLevel(level).length > 0) continue;
    const key = canonicalKey(level);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    pool.push({
      level,
      rounds: report.rounds,
      initialPullable: report.initialPullable,
      keyLevel: isKeyLevel(level, report),
    });
  }
  return pool;
}

/**
 * 从候选池里挑出难度单调的序列：开局可抽出数不增加、清空轮数不减少。
 * 按（轮数升序、开局可抽出数降序）给分桶排序后做带权最长链，
 * 并要求链上至少有一个含「钥匙」型关卡的分桶。链上每个分桶里的关卡全部保留。
 */
function selectMonotone(pool) {
  const buckets = new Map();
  for (const item of pool) {
    const id = `${item.rounds}/${item.initialPullable}`;
    let bucket = buckets.get(id);
    if (bucket === undefined) {
      bucket = { rounds: item.rounds, initialPullable: item.initialPullable, items: [] };
      buckets.set(id, bucket);
    }
    bucket.items.push(item);
  }
  const sorted = [...buckets.values()].sort(
    (a, b) => a.rounds - b.rounds || b.initialPullable - a.initialPullable,
  );
  const hasKey = sorted.map((bucket) => bucket.items.some((item) => item.keyLevel));

  // best[i][k]：以第 i 个分桶结尾、链上是否已含钥匙型关卡为 k 的最长链长度（0 表示走不通）；
  // from[i][k]：这条链的前驱分桶下标与前驱的状态
  const best = sorted.map(() => [0, 0]);
  const from = sorted.map(() => [[-1, 0], [-1, 0]]);
  for (let i = 0; i < sorted.length; i++) {
    // 只含这一个分桶的链
    best[i][hasKey[i] ? 1 : 0] = sorted[i].items.length;
    for (let j = 0; j < i; j++) {
      // 前驱必须轮数不增、开局可抽出数不降
      if (sorted[j].rounds > sorted[i].rounds) continue;
      if (sorted[j].initialPullable < sorted[i].initialPullable) continue;
      for (let kj = 0; kj < 2; kj++) {
        if (best[j][kj] === 0) continue;
        const k = kj === 1 || hasKey[i] ? 1 : 0;
        const length = best[j][kj] + sorted[i].items.length;
        if (length > best[i][k]) {
          best[i][k] = length;
          from[i][k] = [j, kj];
        }
      }
    }
  }

  let end = -1;
  for (let i = 0; i < sorted.length; i++) {
    if (best[i][1] > 0 && (end === -1 || best[i][1] > best[end][1])) end = i;
  }
  if (end === -1) {
    throw new Error('候选池里没有能组成单调序列的「钥匙」型关卡');
  }

  const chain = [];
  for (let i = end, k = 1; i !== -1; ) {
    chain.push(sorted[i]);
    const [prev, prevKey] = from[i][k];
    i = prev;
    k = prevKey;
  }
  chain.reverse();

  const selected = chain.flatMap((bucket) => bucket.items);
  if (!selected.some((item) => item.keyLevel)) {
    throw new Error('选出的关卡序列里没有「钥匙」型关卡');
  }
  return selected;
}

/** 把木条编码成 [轴序号, 盒子最小角 x, y, z, 盒内体素位掩码] */
function encodePiece(piece, size) {
  const axisIndex = AXES.indexOf(piece.axis);
  const a1 = axisIndex === 0 ? 1 : 0;
  const a2 = axisIndex === 2 ? 1 : 2;
  // 盒子最小角取木条自身的包围盒最小角，掩码相对它计算
  const min = [Infinity, Infinity, Infinity];
  for (const c of piece.cells) {
    const v = [c.x, c.y, c.z];
    for (let i = 0; i < 3; i++) if (v[i] < min[i]) min[i] = v[i];
  }
  let mask = 0;
  for (const c of piece.cells) {
    const v = [c.x, c.y, c.z];
    const t = v[axisIndex] - min[axisIndex];
    const u = v[a1] - min[a1];
    const w = v[a2] - min[a2];
    if (t < 0 || t >= size || u < 0 || u > 1 || w < 0 || w > 1) {
      throw new Error(`木条 ${piece.id} 的体素超出了 2×2×${size} 的盒子`);
    }
    mask += 2 ** (t * 4 + u * 2 + w);
  }
  return [axisIndex, min[0], min[1], min[2], mask];
}

function serialize(levels) {
  const lines = [];
  lines.push('// 由 scripts/generate-burr-levels.mjs 自动生成，请勿手工修改。');
  lines.push('');
  lines.push('// [轴序号, 盒子最小角 x, y, z, 盒内体素位掩码]；轴序号 0=x、1=y、2=z');
  lines.push('// 掩码的第 t*4+u*2+w 位对应盒内沿长轴第 t 格、截面偏移 (u, w) 的体素，');
  lines.push('// 截面偏移按另外两个轴的 x、y、z 顺序排列。');
  lines.push('type EncodedPiece = readonly [number, number, number, number, number];');
  lines.push('');
  lines.push('interface EncodedLevel {');
  lines.push('  readonly index: number;');
  lines.push('  readonly size: number;');
  lines.push('  readonly pieces: readonly EncodedPiece[];');
  lines.push('}');
  lines.push('');
  lines.push('export const BURR_LEVEL_DATA: readonly EncodedLevel[] = [');
  for (const level of levels) {
    const pieces = level.pieces
      .map((p) => `[${encodePiece(p, level.size).join(', ')}]`)
      .join(', ');
    lines.push(`  { index: ${level.index}, size: ${level.size}, pieces: [${pieces}] },`);
  }
  lines.push('];');
  return `${lines.join('\n')}\n`;
}

/** 生成全部关卡 */
export function generateBurrLevels() {
  const rng = mulberry32(SEED);
  const pool = [];
  const stats = [];
  for (const family of FAMILIES) {
    const levels = collectLevels(family, rng);
    stats.push({ name: family.name, note: family.note, count: levels.length });
    pool.push(...levels);
  }
  const selected = selectMonotone(pool);
  const levels = selected.map((item, i) => ({
    index: i + 1,
    size: item.level.size,
    pieces: item.level.pieces,
  }));
  return { levels, stats, selected };
}

function main() {
  const { levels, stats, selected } = generateBurrLevels();
  writeFileSync(OUT_FILE, serialize(levels), 'utf8');
  for (const s of stats) {
    console.log(`${s.name}：${s.count} 关（${s.note}）`);
  }
  const keyLevels = selected
    .map((item, i) => (item.keyLevel ? i + 1 : 0))
    .filter((i) => i > 0);
  console.log(`共生成 ${levels.length} 关，钥匙型关卡：${keyLevels.join('、')}`);
  console.log(`已写入 ${path.relative(root, OUT_FILE)}`);
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();

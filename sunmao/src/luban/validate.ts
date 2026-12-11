import { axisCoord, cellKey, type Axis, type BurrLevelDef, type BurrPieceDef, type Voxel } from './types.js';

/** 坐标轴名字，下标就是轴的序号 */
const AXES: readonly Axis[] = ['x', 'y', 'z'];

/** 6 邻域的偏移 */
const NEIGHBORS: readonly Voxel[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
];

/** 立方体对称变换中的轴排列，共 6 种 */
const PERMS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

/** 立方体对称变换中各轴是否取反，共 8 种 */
const SIGNS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 1, 1],
  [1, 1, -1],
  [1, -1, 1],
  [1, -1, -1],
  [-1, 1, 1],
  [-1, 1, -1],
  [-1, -1, 1],
  [-1, -1, -1],
];

function inGrid(c: Voxel, size: number): boolean {
  return c.x >= 0 && c.x < size && c.y >= 0 && c.y < size && c.z >= 0 && c.z < size;
}

/** 一组体素在各轴上的最小与最大坐标 */
function bounds(cells: readonly Voxel[]): { min: Voxel; max: Voxel } {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const c of cells) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.z < minZ) minZ = c.z;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
    if (c.z > maxZ) maxZ = c.z;
  }
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
}

/** 木条的全部体素是否连通（6 邻域） */
function isConnected(cells: readonly Voxel[]): boolean {
  const keys = new Set(cells.map((c) => cellKey(c.x, c.y, c.z)));
  if (keys.size === 0) return true;
  const visited = new Set<string>([cellKey(cells[0].x, cells[0].y, cells[0].z)]);
  const queue: Voxel[] = [cells[0]];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    for (const n of NEIGHBORS) {
      const x = c.x + n.x;
      const y = c.y + n.y;
      const z = c.z + n.z;
      const key = cellKey(x, y, z);
      if (!keys.has(key) || visited.has(key)) continue;
      visited.add(key);
      queue.push({ x, y, z });
    }
  }
  return visited.size === keys.size;
}

/** 装配体包围盒内被完全封闭的空格子数量 */
function countCavities(cells: readonly Voxel[]): number {
  if (cells.length === 0) return 0;
  const b = bounds(cells);
  const occupied = new Set(cells.map((c) => cellKey(c.x, c.y, c.z)));

  // 从包围盒外一格开始泛洪，空格子可以通行
  const start: Voxel = { x: b.min.x - 1, y: b.min.y - 1, z: b.min.z - 1 };
  const visited = new Set<string>([cellKey(start.x, start.y, start.z)]);
  const queue: Voxel[] = [start];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    for (const n of NEIGHBORS) {
      const x = c.x + n.x;
      const y = c.y + n.y;
      const z = c.z + n.z;
      if (
        x < b.min.x - 1 || x > b.max.x + 1 ||
        y < b.min.y - 1 || y > b.max.y + 1 ||
        z < b.min.z - 1 || z > b.max.z + 1
      ) continue;
      const key = cellKey(x, y, z);
      if (visited.has(key) || occupied.has(key)) continue;
      visited.add(key);
      queue.push({ x, y, z });
    }
  }

  let cavities = 0;
  for (let x = b.min.x; x <= b.max.x; x++) {
    for (let y = b.min.y; y <= b.max.y; y++) {
      for (let z = b.min.z; z <= b.max.z; z++) {
        const key = cellKey(x, y, z);
        if (!occupied.has(key) && !visited.has(key)) cavities++;
      }
    }
  }
  return cavities;
}

/** 检查关卡数据是否合法，返回全部问题的描述；空数组表示通过检查 */
export function validateLevel(level: BurrLevelDef): string[] {
  const issues: string[] = [];
  const { size } = level;
  if (!Number.isInteger(size) || size < 2) {
    issues.push(`关卡 ${level.index}：网格边长必须是不小于 2 的整数`);
  }

  const seenIds = new Set<number>();
  /** 体素编号 key 到木条在数组中下标的映射 */
  const occupied = new Map<string, number>();
  const allCells: Voxel[] = [];

  for (let i = 0; i < level.pieces.length; i++) {
    const p: BurrPieceDef = level.pieces[i];
    if (seenIds.has(p.id)) issues.push(`关卡 ${level.index}：木条编号 ${p.id} 重复`);
    seenIds.add(p.id);

    if (p.cells.length === 0) {
      issues.push(`关卡 ${level.index}：木条 ${p.id} 没有体素`);
      continue;
    }

    if (p.cells.some((c) => !inGrid(c, size))) {
      issues.push(`关卡 ${level.index}：木条 ${p.id} 越出网格`);
    }

    let overlapped: number | undefined;
    for (const c of p.cells) {
      const key = cellKey(c.x, c.y, c.z);
      const other = occupied.get(key);
      if (other !== undefined && other !== i && overlapped === undefined) overlapped = other;
      occupied.set(key, i);
      allCells.push(c);
    }
    if (overlapped !== undefined) {
      issues.push(`关卡 ${level.index}：木条 ${p.id} 与木条 ${level.pieces[overlapped].id} 重叠`);
    }

    if (!isConnected(p.cells)) {
      issues.push(`关卡 ${level.index}：木条 ${p.id} 不连通`);
    }

    // 方木条：沿长轴的跨度不超过网格边长，截面落在同一个 2×2 区域内
    const b = bounds(p.cells);
    if (axisCoord(b.max, p.axis) - axisCoord(b.min, p.axis) + 1 > size) {
      issues.push(`关卡 ${level.index}：木条 ${p.id} 沿长轴的跨度超过网格边长`);
    }
    for (const axis of AXES) {
      if (axis === p.axis) continue;
      if (axisCoord(b.max, axis) - axisCoord(b.min, axis) + 1 > 2) {
        issues.push(`关卡 ${level.index}：木条 ${p.id} 的截面不在同一个 2×2 区域内`);
        break;
      }
    }
  }

  const cavities = countCavities(allCells);
  if (cavities > 0) {
    issues.push(`关卡 ${level.index}：装配体内部存在被完全封闭的空腔（${cavities} 格）`);
  }

  return issues;
}

/**
 * 立方体全部对称（旋转与镜像）下的规范形式，用于判重。
 * 木条按规范顺序排列后序列化，取全部 48 个对称变换下字典序最小的结果；
 * 整体平移、木条编号与关卡序号都不影响结果。
 */
export function canonicalKey(level: BurrLevelDef): string {
  let best: string | null = null;
  for (const perm of PERMS) {
    for (const sign of SIGNS) {
      const moved = level.pieces.map((p) => {
        const coords = p.cells.map((c): [number, number, number] => [c.x, c.y, c.z]);
        return {
          axis: AXES[perm.indexOf(AXES.indexOf(p.axis))],
          cells: coords.map((v) => ({
            x: sign[0] * v[perm[0]],
            y: sign[1] * v[perm[1]],
            z: sign[2] * v[perm[2]],
          })),
        };
      });

      // 平移到包围盒的最小角落在原点
      let minX = Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      for (const p of moved) {
        for (const c of p.cells) {
          if (c.x < minX) minX = c.x;
          if (c.y < minY) minY = c.y;
          if (c.z < minZ) minZ = c.z;
        }
      }

      const parts = moved
        .map((p) => {
          const cells = p.cells
            .map((c) => `${c.x - minX},${c.y - minY},${c.z - minZ}`)
            .sort();
          return `${p.axis}:${cells.join(' ')}`;
        })
        .sort();
      const key = parts.join('|');
      if (best === null || key < best) best = key;
    }
  }
  return best ?? '';
}

/**
 * 返回互相重复的关卡序号（按规范形式判重）。
 * 同一把锁的全部关卡都会出现在结果里，按序号升序排列。
 */
export function findDuplicateLevels(levels: readonly BurrLevelDef[]): number[] {
  const byKey = new Map<string, number[]>();
  for (const level of levels) {
    const key = canonicalKey(level);
    const group = byKey.get(key);
    if (group === undefined) byKey.set(key, [level.index]);
    else group.push(level.index);
  }
  const duplicates: number[] = [];
  for (const group of byKey.values()) {
    if (group.length > 1) duplicates.push(...group);
  }
  return duplicates.sort((a, b) => a - b);
}

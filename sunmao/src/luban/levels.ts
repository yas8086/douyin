import type { Axis, BurrLevelDef, BurrPieceDef, Voxel } from './types.js';
import { BURR_LEVEL_DATA } from './levels.generated.js';

/** 坐标轴名字，下标就是轴的序号 */
const AXES: readonly Axis[] = ['x', 'y', 'z'];

/** 掩码的第 index 位是否为 1（掩码可能超过 32 位，所以用除法取位） */
function hasBit(mask: number, index: number): boolean {
  return Math.floor(mask / 2 ** index) % 2 === 1;
}

/**
 * 把一根木条的紧凑编码还原成体素列表。
 * 编码是 [轴序号, 盒子最小角 x, y, z, 盒内体素位掩码]：
 * 盒子是 2×2×L（L 为网格边长），掩码的第 t*4+u*2+w 位对应盒内沿长轴第 t 格、
 * 截面偏移 (u, w) 的体素，截面偏移按另外两个轴的 x、y、z 顺序排列。
 */
function decodePiece(
  encoded: readonly [number, number, number, number, number],
  id: number,
  size: number,
): BurrPieceDef {
  const [axisIndex, x, y, z, mask] = encoded;
  const a1 = axisIndex === 0 ? 1 : 0;
  const a2 = axisIndex === 2 ? 1 : 2;
  const min = [x, y, z];
  const cells: Voxel[] = [];
  for (let t = 0; min[axisIndex] + t < size; t++) {
    for (let u = 0; u < 2; u++) {
      for (let w = 0; w < 2; w++) {
        if (!hasBit(mask, t * 4 + u * 2 + w)) continue;
        const c = [min[0], min[1], min[2]];
        c[axisIndex] = min[axisIndex] + t;
        c[a1] = min[a1] + u;
        c[a2] = min[a2] + w;
        cells.push({ x: c[0], y: c[1], z: c[2] });
      }
    }
  }
  return { id, axis: AXES[axisIndex], cells };
}

/** 卷二的全部关卡，数据由 scripts/generate-burr-levels.mjs 生成 */
export const BURR_LEVELS: BurrLevelDef[] = BURR_LEVEL_DATA.map((level) => ({
  index: level.index,
  size: level.size,
  pieces: level.pieces.map((encoded, i) => decodePiece(encoded, i + 1, level.size)),
}));

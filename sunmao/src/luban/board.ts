import { AXIS_VEC, axisCoord, cellKey, type BurrLevelDef, type BurrPieceDef, type PullResult, type Sign } from './types.js';

/**
 * 台面状态：木条的移除与放回，以及抽出判定。
 * 不依赖任何浏览器接口。
 */
export class Board {
  private readonly level: BurrLevelDef;
  private readonly piecesById: Map<number, BurrPieceDef> = new Map();
  /** 体素编号 key 到木条编号的映射 */
  private readonly owner: Map<string, number> = new Map();
  private readonly removed: Set<number> = new Set();
  /** 按移除先后顺序记录的木条编号，供撤销使用 */
  private readonly undoStack: number[] = [];

  constructor(level: BurrLevelDef) {
    this.level = level;
    for (const p of level.pieces) {
      this.piecesById.set(p.id, p);
      for (const c of p.cells) {
        this.owner.set(cellKey(c.x, c.y, c.z), p.id);
      }
    }
  }

  /** 网格边长 */
  get size(): number {
    return this.level.size;
  }

  /** 本关的全部木条 */
  get pieces(): readonly BurrPieceDef[] {
    return this.level.pieces;
  }

  /** 已移除木条的编号 */
  get removedIds(): ReadonlySet<number> {
    return this.removed;
  }

  /** 返回指定体素上的木条；体素为空或木条已被移除时返回 null */
  pieceAt(x: number, y: number, z: number): BurrPieceDef | null {
    const id = this.owner.get(cellKey(x, y, z));
    if (id === undefined || this.removed.has(id)) return null;
    return this.piecesById.get(id) ?? null;
  }

  isRemoved(id: number): boolean {
    return this.removed.has(id);
  }

  /** 判断木条朝 dir 方向能否抽出，并给出滑动的单位数；被挡住时同时给出挡路的木条 */
  pullResult(id: number, dir: Sign): PullResult {
    const p = this.piecesById.get(id);
    if (p === undefined || this.removed.has(id) || p.cells.length === 0) {
      return { ok: false, slide: 0, blockedBy: [] };
    }

    const size = this.level.size;
    const v = AXIS_VEC[p.axis];
    const dx = v.x * dir;
    const dy = v.y * dir;
    const dz = v.z * dir;

    // 木条沿长轴的最小与最大坐标
    let min = axisCoord(p.cells[0], p.axis);
    let max = min;
    for (const c of p.cells) {
      const t = axisCoord(c, p.axis);
      if (t < min) min = t;
      if (t > max) max = t;
    }

    // 平移 k 格之后仍有体素留在网格内的最大步数，
    // 阻挡要一直检查到整根木条完全离开网格为止
    const limit = dir === 1 ? size - 1 - min : max;

    for (let k = 1; k <= limit; k++) {
      // 挡在这一步上的全部木条
      const blockedBy: number[] = [];
      for (const c of p.cells) {
        const x = c.x + dx * k;
        const y = c.y + dy * k;
        const z = c.z + dz * k;
        // 网格之外不构成阻挡
        if (x < 0 || x >= size || y < 0 || y >= size || z < 0 || z >= size) continue;
        const blocker = this.owner.get(cellKey(x, y, z));
        // 木条自身的体素不构成阻挡
        if (
          blocker !== undefined &&
          blocker !== id &&
          !this.removed.has(blocker) &&
          !blockedBy.includes(blocker)
        ) {
          blockedBy.push(blocker);
        }
      }
      // 木条滑到阻挡物之前
      if (blockedBy.length > 0) return { ok: false, slide: k - 1, blockedBy };
    }

    // 整根木条完全离开网格所需的步数：朝正端是 size - 最小坐标，朝负端是最大坐标 + 1
    return { ok: true, slide: dir === 1 ? size - min : max + 1, blockedBy: [] };
  }

  /** 木条朝 dir 方向能否抽出 */
  canPull(id: number, dir: Sign): boolean {
    return this.pullResult(id, dir).ok;
  }

  /** 木条是否有任意一端可以抽出 */
  isPullable(id: number): boolean {
    return this.canPull(id, 1) || this.canPull(id, -1);
  }

  /** 当前所有能抽出的木条，每根给出一个可抽方向 */
  pullable(): Array<{ id: number; dir: Sign }> {
    const result: Array<{ id: number; dir: Sign }> = [];
    for (const p of this.level.pieces) {
      if (this.removed.has(p.id)) continue;
      if (this.canPull(p.id, 1)) result.push({ id: p.id, dir: 1 });
      else if (this.canPull(p.id, -1)) result.push({ id: p.id, dir: -1 });
    }
    return result;
  }

  /** 移除一根朝 dir 方向能抽出的木条，并记入撤销记录。返回是否移除成功 */
  remove(id: number, dir: Sign): boolean {
    if (!this.canPull(id, dir)) return false;
    this.removed.add(id);
    this.undoStack.push(id);
    return true;
  }

  /**
   * 把最近一次移除的木条放回原位，返回它的编号。
   * 没有可以撤销的木条时返回 null。
   */
  undo(): number | null {
    const id = this.undoStack.pop();
    if (id === undefined) return null;
    this.removed.delete(id);
    return id;
  }

  /** 恢复到本关的初始布局 */
  reset(): void {
    this.removed.clear();
    this.undoStack.length = 0;
  }

  /** 是否处于初始布局，也就是没有任何木条被移除 */
  isInitial(): boolean {
    return this.undoStack.length === 0;
  }

  /** 台面是否已清空 */
  isClear(): boolean {
    return this.removed.size === this.level.pieces.length;
  }
}

import { DIR_VEC, pieceCells, type LevelDef, type PieceDef, type Point } from './types.js';

/** 抽出判定的结果 */
export interface PullResult {
  /** 为 true 表示路径畅通，木条可以完全滑出台面 */
  ok: boolean;
  /**
   * 木条沿抽出方向滑动的格数。
   * 路径畅通时是完全离开网格所需的格数；
   * 被挡住时是滑到阻挡物前一格所需的格数，可能为 0。
   */
  slide: number;
}

/** 按本关的失误次数计算星级 */
export function starsFor(mistakes: number): number {
  if (mistakes === 0) return 3;
  if (mistakes <= 2) return 2;
  return 1;
}

/**
 * 台面状态：木条的移除与放回，以及抽出判定。
 * 不依赖任何浏览器接口。
 */
export class Board {
  private readonly level: LevelDef;
  private readonly piecesById: Map<number, PieceDef> = new Map();
  /** 格子坐标到木条编号的映射，键为 "x,y" */
  private readonly owner: Map<string, number> = new Map();
  private readonly removed: Set<number> = new Set();
  /** 按移除先后顺序记录的木条编号，供撤销使用 */
  private readonly undoStack: number[] = [];

  constructor(level: LevelDef) {
    this.level = level;
    for (const p of level.pieces) {
      this.piecesById.set(p.id, p);
      for (const c of pieceCells(p)) {
        this.owner.set(`${c.x},${c.y}`, p.id);
      }
    }
  }

  /** 网格边长 */
  get size(): number {
    return this.level.size;
  }

  /** 本关的全部木条 */
  get pieces(): readonly PieceDef[] {
    return this.level.pieces;
  }

  /** 已移除木条的编号 */
  get removedIds(): ReadonlySet<number> {
    return this.removed;
  }

  /** 返回指定格子上的木条；格子为空或木条已被移除时返回 null */
  pieceAt(x: number, y: number): PieceDef | null {
    const id = this.owner.get(`${x},${y}`);
    if (id === undefined || this.removed.has(id)) return null;
    return this.piecesById.get(id) ?? null;
  }

  isRemoved(id: number): boolean {
    return this.removed.has(id);
  }

  /** 判断木条能否抽出，并给出滑动的格数 */
  pullResult(id: number): PullResult {
    const p = this.piecesById.get(id);
    if (p === undefined || this.removed.has(id)) return { ok: false, slide: 0 };

    const size = this.level.size;
    const { x: dx, y: dy } = DIR_VEC[p.pull];
    const back = p.length - 1;

    // 前端是木条沿抽出方向最靠前的一端
    // steps 是前端前方仍然位于网格内的格子数
    let front: Point;
    let steps: number;
    if (p.horizontal) {
      front = dx > 0 ? { x: p.x + back, y: p.y } : { x: p.x, y: p.y };
      steps = dx > 0 ? size - 1 - front.x : front.x;
    } else {
      front = dy > 0 ? { x: p.x, y: p.y + back } : { x: p.x, y: p.y };
      steps = dy > 0 ? size - 1 - front.y : front.y;
    }

    for (let k = 1; k <= steps; k++) {
      const blocker = this.owner.get(`${front.x + dx * k},${front.y + dy * k}`);
      if (blocker !== undefined && !this.removed.has(blocker)) {
        // 前端滑到阻挡物的前一格
        return { ok: false, slide: k - 1 };
      }
    }

    // 前端滑出网格需要 steps + 1 格，尾端还要再滑 back 格
    return { ok: true, slide: steps + p.length };
  }

  /** 木条能否抽出 */
  canPull(id: number): boolean {
    return this.pullResult(id).ok;
  }

  /** 移除一根能抽出的木条，并记入撤销记录。返回是否移除成功 */
  remove(id: number): boolean {
    if (!this.pullResult(id).ok) return false;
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

  /** 当前所有能直接抽出的木条编号 */
  pullableIds(): number[] {
    return this.level.pieces.filter((p) => this.pullResult(p.id).ok).map((p) => p.id);
  }
}

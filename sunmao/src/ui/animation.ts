import { DIR_VEC, type Dir, type Point } from '../core/types.js';

/** 动画类型：滑出台面，或滑到阻挡处后弹回 */
export type MotionKind = 'slide-out' | 'bump';

/** 各段动画的时长，单位是毫秒 */
export const DURATION = {
  /** 木条滑出台面 */
  slideOut: 250,
  /** 木条滑到阻挡处 */
  bumpOut: 150,
  /** 木条从阻挡处弹回并抖动 */
  bumpBack: 200,
};

interface Motion {
  kind: MotionKind;
  /** 抽出方向 */
  dir: Dir;
  /** 滑动的像素距离 */
  distance: number;
  /** 滑动阶段的时长；木条紧贴阻挡物时没有滑动阶段，为 0 */
  out: number;
  /** 回弹阶段的时长；滑出动画没有回弹阶段，为 0 */
  back: number;
  /** 开始时间 */
  start: number;
  /** 动画结束时的回调 */
  onDone: () => void;
}

function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

/**
 * 计算木条在动画过程中每一帧的位置偏移。
 * 时间由调用方传入，不依赖浏览器接口。
 */
export class Animator {
  private readonly motions: Map<number, Motion> = new Map();
  private now: number = 0;

  /** 是否有动画正在播放 */
  get busy(): boolean {
    return this.motions.size > 0;
  }

  /** 清空全部动画，不触发回调；切换或重置界面时使用 */
  reset(): void {
    this.motions.clear();
  }

  /** 正在播放动画的木条编号 */
  activeIds(): number[] {
    return [...this.motions.keys()];
  }

  /**
   * 开始一段动画。
   * 动画从最近一次调用 update 时的时间开始播放，所以调用 start 之前必须先调用过 update。
   */
  start(id: number, kind: MotionKind, dir: Dir, distance: number, onDone: () => void): void {
    const slideOut = kind === 'slide-out';
    this.motions.set(id, {
      kind,
      dir,
      distance,
      out: slideOut ? DURATION.slideOut : distance === 0 ? 0 : DURATION.bumpOut,
      back: slideOut ? 0 : DURATION.bumpBack,
      start: this.now,
      onDone,
    });
  }

  /** 更新当前时间，结束已经播完的动画并触发回调 */
  update(now: number): void {
    this.now = now;
    for (const [id, m] of [...this.motions]) {
      if (now - m.start < m.out + m.back) continue;
      // 回调里可能对同一根木条开始新的动画，所以只移除当前这段已经播完的动画
      if (this.motions.get(id) === m) this.motions.delete(id);
      m.onDone();
    }
  }

  /** 返回木条沿抽出方向偏移的像素数；木条不在动画中时返回 0 */
  slideOf(id: number): number {
    const m = this.motions.get(id);
    if (m === undefined) return 0;
    // 时间早于动画开始时间时，按开始时间计算
    const t = Math.max(this.now - m.start, 0);
    if (m.kind === 'slide-out') {
      return m.distance * easeOut(Math.min(t / m.out, 1));
    }
    if (t < m.out) {
      return m.distance * easeOut(t / m.out);
    }
    const u = Math.min((t - m.out) / m.back, 1);
    // 弹回原位，并在弹回过程中沿抽出方向来回抖动
    const shake = Math.sin(u * Math.PI * 4) * 4 * (1 - u);
    return m.distance * (1 - easeOut(u)) + shake;
  }

  /** 返回木条在画布上的位置偏移 */
  offsetOf(id: number): Point {
    const slide = this.slideOf(id);
    const dir = this.motions.get(id)?.dir ?? 'right';
    // 滑动量为 0 时不产生负零
    return { x: DIR_VEC[dir].x * slide || 0, y: DIR_VEC[dir].y * slide || 0 };
  }
}

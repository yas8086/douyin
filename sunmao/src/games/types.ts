import type { Point } from '../core/types.js';
import type { SoundKind } from '../platform/env.js';
import type { KeyValueStorage } from '../storage.js';
import type { Renderer } from '../render/renderer.js';

/** 玩法的编号，与壳层切换的界面一一对应 */
export type GameId = 'chaisun' | 'luban';

/** 首页展示某个玩法所需的进度摘要 */
export interface GameSummary {
  /** 关卡总数，0 表示玩法还没有任何关卡 */
  total: number;
  /** 已通关的关卡数 */
  cleared: number;
  /** 存档中的星星总数 */
  stars: number;
  /** 从首页进入时应该进入的关卡序号 */
  startLevel: number;
}

/** 壳层提供给玩法模块的能力，玩法只依赖这个接口，不直接访问平台 */
export interface GameHost {
  /** 渲染器，用于取布局、换算坐标和绘制 */
  readonly renderer: Renderer;
  /** 本地存储；不可用时为 null */
  readonly storage: KeyValueStorage | null;
  /** 创建一块离屏画布，给需要独立渲染上下文的玩法用 */
  createCanvas(): HTMLCanvasElement;
  /** 请求回到工坊首页 */
  requestHome(): void;
  /** 更新分享标题 */
  setShareTitle(title: string): void;
  /** 播放音效；设置关闭或不支持时静默跳过 */
  playSound(kind: SoundKind): void;
  /** 震动反馈 */
  vibrate(kind: 'light' | 'heavy'): void;
}

/** 一个可以独立进入和离开的玩法 */
export interface GameModule {
  /** 玩法编号 */
  readonly id: GameId;
  /** 进入玩法 */
  enter(): void;
  /** 离开玩法，释放动画和提示等临时状态 */
  leave(): void;
  /** 推进动画；返回 true 表示这一帧需要重绘 */
  update(now: number): boolean;
  /** 绘制当前画面 */
  draw(): void;
  /** 处理一次按下，p 是逻辑坐标，touches 是此刻按在屏幕上的全部指针；卷一直接在这里处理点击 */
  onPointer(p: Point, touches: readonly Point[]): void;
  /** 处理按下之后的移动，p 是逻辑坐标，touches 是此刻按在屏幕上的全部指针；卷一不处理拖动 */
  onPointerMove(p: Point, touches: readonly Point[]): void;
  /** 处理抬起或取消；卷一不处理拖动 */
  onPointerUp(): void;
  /** 首页展示用的进度摘要 */
  summary(): GameSummary;
  /** 自动化验证读取的只读状态 */
  debugState(): Record<string, unknown>;
}

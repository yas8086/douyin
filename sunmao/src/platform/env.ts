import type { Point } from '../core/types.js';
import type { KeyValueStorage } from '../storage.js';

/** 画布的显示尺寸，单位是 CSS 像素 */
export interface ScreenSize {
  width: number;
  height: number;
  /** 设备像素比，可能已被限制以控制画布内存 */
  dpr: number;
  /** 安全区顶部，单位 CSS 像素 */
  safeTop: number;
  /** 安全区底部，单位 CSS 像素 */
  safeBottom: number;
}

/** 音效类型 */
export type SoundKind = 'pull' | 'bump' | 'clear';

/** 指针事件的阶段：按下、移动、抬起（含取消） */
export type PointerPhase = 'down' | 'move' | 'up';

/** 一次指针采样，坐标是相对画布左上角的 CSS 像素 */
export interface PointerSample {
  readonly phase: PointerPhase;
  readonly x: number;
  readonly y: number;
  /** 这一刻仍然按在屏幕上的全部指针；两只手指时用来识别捏合缩放 */
  readonly touches: readonly Point[];
}

/**
 * 游戏运行环境：浏览器和抖音小游戏分别实现。
 * 渲染、输入和存档只依赖这个接口，不直接访问 window、document 或 tt。
 */
export interface Env {
  /** 主画布，在抖音小游戏中是上屏画布 */
  readonly canvas: HTMLCanvasElement;
  /** 创建一块离屏画布；在抖音小游戏里第二次调用 createCanvas 得到的就是离屏画布 */
  createCanvas(): HTMLCanvasElement;
  /** 当前画布的显示尺寸和安全区，每次调用都返回最新值 */
  screenSize(): ScreenSize;
  /** 读取本地存储；不可用时返回 null */
  storage(): KeyValueStorage | null;
  /** 监听画布尺寸变化 */
  onResize(listener: () => void): void;
  /** 监听指针事件，坐标是相对画布左上角的 CSS 像素 */
  onPointer(listener: (sample: PointerSample) => void): void;
  /** 轻震动反馈，用于成功抽出和失误 */
  vibrate(kind: 'light' | 'heavy'): void;
  /** 播放音效；不支持或播放失败时静默忽略 */
  playSound(kind: SoundKind): void;
  /** 开启分享，title 是默认分享标题 */
  enableShare(title: string): void;
  /** 更新之后的分享标题，例如带上当前关卡或成绩 */
  setShareTitle(title: string): void;
  /** 显示运行错误；浏览器输出到控制台，小游戏弹窗提示 */
  reportError(message: string): void;
}

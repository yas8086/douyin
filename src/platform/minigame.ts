import type { KeyValueStorage } from '../storage.js';
import type { Env } from './env.js';

/** 抖音小游戏画布，只声明游戏用到的部分 */
interface TtCanvas {
  width: number;
  height: number;
  getContext(type: '2d'): CanvasRenderingContext2D | null;
  style?: { width: string; height: string };
}

interface TtTouch {
  clientX?: number;
  clientY?: number;
  pageX?: number;
  pageY?: number;
}

interface TtTouchEvent {
  touches?: TtTouch[];
  changedTouches?: TtTouch[];
}

interface TtSafeArea {
  top: number;
  bottom: number;
}

interface TtSystemInfo {
  screenWidth: number;
  screenHeight: number;
  pixelRatio: number;
  safeArea?: TtSafeArea;
  statusBarHeight?: number;
}

/** 抖音小游戏全局对象 tt，只声明游戏用到的接口 */
interface TtApi {
  createCanvas(): TtCanvas;
  getSystemInfoSync(): TtSystemInfo;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: unknown): void;
  onTouchStart(listener: (event: TtTouchEvent) => void): void;
  onWindowResize?(listener: () => void): void;
  vibrateShort?(options: { type?: 'light' | 'medium' | 'heavy' }): void;
  showShareMenu?(options: Record<string, unknown>): void;
  onShareAppMessage?(listener: () => { title: string }): void;
  showModal?(options: { title?: string; content?: string; showCancel?: boolean }): void;
}

/** 抖音小游戏全局对象，由运行环境注入 */
declare const tt: TtApi | undefined;

function ttApi(): TtApi {
  // 用 typeof 判断，浏览器环境中不存在 tt 时也不会报错
  if (typeof tt === 'undefined') throw new Error('未检测到抖音小游戏运行环境');
  return tt;
}

/**
 * 限制画布像素比，避免高分辨率真机上画布缓冲区过大导致内存问题。
 * 最多使用 2 倍像素比，并保证总像素数不超过约 400 万。
 */
function safeRatio(width: number, height: number, pixelRatio: number): number {
  const ratio = Math.min(pixelRatio || 1, 2);
  const pixels = width * height;
  if (pixels <= 0) return 1;
  const maxPixels = 4_000_000;
  if (pixels * ratio * ratio <= maxPixels) return ratio;
  return Math.max(1, Math.sqrt(maxPixels / pixels));
}

/** 创建抖音小游戏环境：首次创建的上屏画布铺满全屏 */
export function createMinigameEnv(): Env {
  const tt = ttApi();
  // 第一次调用创建的是铺满屏幕的上屏画布
  const canvas = tt.createCanvas();
  const system = tt.getSystemInfoSync();
  const ratio = safeRatio(system.screenWidth, system.screenHeight, system.pixelRatio);
  const safeTop = system.safeArea !== undefined ? system.safeArea.top : system.statusBarHeight ?? 0;
  const safeBottom =
    system.safeArea !== undefined ? Math.max(0, system.screenHeight - system.safeArea.bottom) : 0;

  const storage: KeyValueStorage = {
    getItem(key) {
      const value = tt.getStorageSync(key);
      return typeof value === 'string' ? value : null;
    },
    setItem(key, value) {
      tt.setStorageSync(key, value);
    },
  };

  return {
    canvas: canvas as unknown as HTMLCanvasElement,
    screenSize: () => ({
      width: system.screenWidth,
      height: system.screenHeight,
      dpr: ratio,
      safeTop,
      safeBottom,
    }),
    storage: () => storage,
    onResize(listener) {
      tt.onWindowResize?.(listener);
    },
    onTap(listener) {
      tt.onTouchStart((event) => {
        try {
          const touch = event.touches?.[0] ?? event.changedTouches?.[0];
          if (touch === undefined) return;
          // 部分机型只提供 pageX/pageY，坐标兜底后再交给游戏
          const x = touch.clientX ?? touch.pageX;
          const y = touch.clientY ?? touch.pageY;
          if (typeof x === 'number' && typeof y === 'number') listener(x, y);
        } catch (error) {
          console.error('[sunmao] touch error', error);
        }
      });
    },
    vibrate(kind) {
      try {
        tt.vibrateShort?.({ type: kind === 'heavy' ? 'medium' : 'light' });
      } catch {
        // 设备不支持震动时忽略
      }
    },
    enableShare(title) {
      try {
        tt.showShareMenu?.({});
        tt.onShareAppMessage?.(() => ({ title }));
      } catch {
        // 分享能力不可用时忽略
      }
    },
    reportError(message) {
      console.error('[sunmao] error', message);
      try {
        tt.showModal?.({ title: '运行错误', content: message, showCancel: false });
      } catch {
        // 弹窗不可用时只保留控制台日志
      }
    },
  };
}

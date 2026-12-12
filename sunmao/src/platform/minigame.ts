import type { Point } from '../core/types.js';
import type { KeyValueStorage } from '../storage.js';
import type { Env, PointerPhase, ScreenSize, SoundKind } from './env.js';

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
  windowWidth?: number;
  windowHeight?: number;
  pixelRatio: number;
  safeArea?: TtSafeArea;
  statusBarHeight?: number;
}

/** 抖音小游戏内部音频，只声明游戏用到的部分 */
interface TtInnerAudioContext {
  src: string;
  volume: number;
  play(): void;
  stop(): void;
}

/** 抖音小游戏全局对象 tt，只声明游戏用到的接口 */
interface TtApi {
  createCanvas(): TtCanvas;
  getSystemInfoSync(): TtSystemInfo;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: unknown): void;
  onTouchStart(listener: (event: TtTouchEvent) => void): void;
  onTouchMove(listener: (event: TtTouchEvent) => void): void;
  onTouchEnd(listener: (event: TtTouchEvent) => void): void;
  onTouchCancel(listener: (event: TtTouchEvent) => void): void;
  onWindowResize?(listener: () => void): void;
  vibrateShort?(options: { type?: 'light' | 'medium' | 'heavy' }): void;
  createInnerAudioContext?(): TtInnerAudioContext;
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

/** 触点坐标；部分机型只提供 pageX/pageY，取不到坐标时返回 null */
function touchPoint(touch: TtTouch): Point | null {
  const x = touch.clientX ?? touch.pageX;
  const y = touch.clientY ?? touch.pageY;
  if (typeof x !== 'number' || typeof y !== 'number') return null;
  return { x, y };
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

/** 读取当前屏幕信息；窗口尺寸变化后再次调用即可得到新值 */
function readScreenSize(info: TtSystemInfo): ScreenSize {
  const width = info.windowWidth ?? info.screenWidth;
  const height = info.windowHeight ?? info.screenHeight;
  const safeTop = info.safeArea !== undefined ? info.safeArea.top : info.statusBarHeight ?? 0;
  // 安全区坐标以屏幕为准，换算成相对窗口底部的内边距
  const screenBottomInset = info.safeArea !== undefined ? Math.max(0, info.screenHeight - info.safeArea.bottom) : 0;
  const windowBottomInset = Math.max(0, screenBottomInset - Math.max(0, info.screenHeight - height));
  return {
    width,
    height,
    dpr: safeRatio(width, height, info.pixelRatio),
    safeTop,
    safeBottom: windowBottomInset,
  };
}

/** 创建抖音小游戏环境：首次创建的上屏画布铺满全屏 */
export function createMinigameEnv(): Env {
  const api = ttApi();
  // 第一次调用创建的是铺满屏幕的上屏画布
  const canvas = api.createCanvas();
  const sounds: Partial<Record<SoundKind, TtInnerAudioContext>> = {};
  let shareTitle = '榫卯工坊';

  const storage: KeyValueStorage = {
    getItem(key) {
      const value = api.getStorageSync(key);
      return typeof value === 'string' ? value : null;
    },
    setItem(key, value) {
      api.setStorageSync(key, value);
    },
  };

  return {
    canvas: canvas as unknown as HTMLCanvasElement,
    // 第二次调用创建的是离屏画布，这里用来放 WebGL 渲染结果
    createCanvas: () => api.createCanvas() as unknown as HTMLCanvasElement,
    screenSize: () => readScreenSize(api.getSystemInfoSync()),
    storage: () => storage,
    onResize(listener) {
      api.onWindowResize?.(listener);
    },
    onPointer(listener) {
      const emit = (phase: PointerPhase, event: TtTouchEvent): void => {
        try {
          // 抬起时 touches 里已经没有离开的那根手指，主坐标从 changedTouches 里取
          const primary = touchPoint(event.touches?.[0] ?? event.changedTouches?.[0] ?? {});
          if (primary === null) return;
          const touches: Point[] = [];
          for (const touch of event.touches ?? []) {
            const point = touchPoint(touch);
            if (point !== null) touches.push(point);
          }
          listener({ phase, x: primary.x, y: primary.y, touches });
        } catch (error) {
          console.error('[sunmao] touch error', error);
        }
      };
      api.onTouchStart((event) => emit('down', event));
      api.onTouchMove((event) => emit('move', event));
      api.onTouchEnd((event) => emit('up', event));
      api.onTouchCancel((event) => emit('up', event));
    },
    vibrate(kind) {
      try {
        api.vibrateShort?.({ type: kind === 'heavy' ? 'medium' : 'light' });
      } catch {
        // 设备不支持震动时忽略
      }
    },
    playSound(kind) {
      try {
        if (api.createInnerAudioContext === undefined) return;
        let audio = sounds[kind];
        if (audio === undefined) {
          audio = api.createInnerAudioContext();
          audio.src = `assets/audio/${kind}.wav`;
          audio.volume = 0.6;
          sounds[kind] = audio;
        }
        try {
          audio.stop();
        } catch {
          // 尚未播放过时忽略
        }
        audio.play();
      } catch {
        // 音频不可用时静默忽略
      }
    },
    enableShare(title) {
      shareTitle = title;
      try {
        api.showShareMenu?.({});
        api.onShareAppMessage?.(() => ({ title: shareTitle }));
      } catch {
        // 分享能力不可用时忽略
      }
    },
    setShareTitle(title) {
      shareTitle = title;
    },
    reportError(message) {
      console.error('[sunmao] error', message);
      try {
        api.showModal?.({ title: '运行错误', content: message, showCancel: false });
      } catch {
        // 弹窗不可用时只保留控制台日志
      }
    },
  };
}

import type { Point } from '../core/types.js';
import { LOGICAL_W } from '../render/renderer.js';
import { browserStorage } from '../storage.js';
import type { Env, PointerPhase, SoundKind } from './env.js';

/** 网页预览保持 9:16 的竖屏比例 */
const DESIGN_H = 640;

/** 音效文件相对页面入口的路径 */
const SOUND_SRC: Record<SoundKind, string> = {
  pull: 'assets/audio/pull.wav',
  bump: 'assets/audio/bump.wav',
  clear: 'assets/audio/clear.wav',
};

/** 浏览器环境：画布按窗口大小等比缩放，输入使用鼠标或触摸 */
export function createBrowserEnv(): Env {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (canvas === null) throw new Error('找不到画布');

  // 每种音效准备两个播放器，连续抽出时不会互相打断
  const pools: Partial<Record<SoundKind, HTMLAudioElement[]>> = {};
  const cursors: Record<SoundKind, number> = { pull: 0, bump: 0, clear: 0 };

  return {
    canvas,
    createCanvas: () => document.createElement('canvas'),
    screenSize() {
      const maxW = window.innerWidth;
      const maxH = window.innerHeight;
      let width = (maxH * LOGICAL_W) / DESIGN_H;
      let height = maxH;
      if (width > maxW) {
        width = maxW;
        height = (maxW * DESIGN_H) / LOGICAL_W;
      }
      return {
        width,
        height,
        dpr: Math.min(window.devicePixelRatio || 1, 2),
        safeTop: 0,
        safeBottom: 0,
      };
    },
    storage: browserStorage,
    onResize(listener) {
      window.addEventListener('resize', listener);
    },
    onPointer(listener) {
      // 记下此刻按着的全部指针，捏合缩放要用到两根手指的位置
      const active = new Map<number, Point>();
      const emit = (phase: PointerPhase, event: PointerEvent): void => {
        const rect = canvas.getBoundingClientRect();
        const p = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        if (phase === 'up') active.delete(event.pointerId);
        // 没有按下的鼠标移动不算触摸
        else if (phase === 'down' || active.has(event.pointerId)) active.set(event.pointerId, p);
        listener({ phase, x: p.x, y: p.y, touches: [...active.values()] });
      };
      canvas.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        emit('down', event);
      });
      // 移动和抬起挂在 window 上，拖出画布也能继续
      window.addEventListener('pointermove', (event) => emit('move', event));
      window.addEventListener('pointerup', (event) => emit('up', event));
      window.addEventListener('pointercancel', (event) => emit('up', event));
    },
    vibrate(kind) {
      try {
        navigator.vibrate?.(kind === 'heavy' ? 30 : 10);
      } catch {
        // 桌面浏览器通常不支持震动，忽略即可
      }
    },
    playSound(kind) {
      try {
        let pool = pools[kind];
        if (pool === undefined) {
          pool = [new Audio(SOUND_SRC[kind]), new Audio(SOUND_SRC[kind])];
          for (const audio of pool) {
            audio.preload = 'auto';
            audio.volume = 0.5;
          }
          pools[kind] = pool;
        }
        const audio = pool[cursors[kind]++ % pool.length];
        audio.currentTime = 0;
        void audio.play().catch(() => {
          // 浏览器未获得播放许可时忽略
        });
      } catch {
        // 音频不可用时静默忽略
      }
    },
    enableShare() {
      // 浏览器没有小游戏的分享面板
    },
    setShareTitle() {
      // 浏览器没有小游戏的分享面板
    },
    reportError(message) {
      console.error('[sunmao]', message);
    },
  };
}

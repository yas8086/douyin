import { LOGICAL_W } from '../render/renderer.js';
import { browserStorage } from '../storage.js';
import type { Env } from './env.js';

/** 网页预览保持 9:16 的竖屏比例 */
const DESIGN_H = 640;

/** 浏览器环境：画布按窗口大小等比缩放，输入使用鼠标或触摸 */
export function createBrowserEnv(): Env {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (canvas === null) throw new Error('找不到画布');

  return {
    canvas,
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
    onTap(listener) {
      canvas.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        listener(event.clientX - rect.left, event.clientY - rect.top);
      });
    },
    vibrate(kind) {
      try {
        navigator.vibrate?.(kind === 'heavy' ? 30 : 10);
      } catch {
        // 桌面浏览器通常不支持震动，忽略即可
      }
    },
    enableShare() {
      // 浏览器没有小游戏的分享面板
    },
    reportError(message) {
      console.error('[sunmao]', message);
    },
  };
}

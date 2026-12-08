import type { Point } from '../core/types.js';

/** 把鼠标或触摸位置换算成画布的逻辑坐标 */
export function pointerToLogical(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  logicalWidth: number,
): Point {
  const rect = canvas.getBoundingClientRect();
  const scale = logicalWidth / rect.width;
  return { x: (clientX - rect.left) * scale, y: (clientY - rect.top) * scale };
}

/** 监听画布上的按下事件，鼠标和触摸都会触发 */
export function bindPointer(
  canvas: HTMLCanvasElement,
  logicalWidth: number,
  onPointer: (p: Point) => void,
): void {
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    onPointer(pointerToLogical(canvas, event.clientX, event.clientY, logicalWidth));
  });
}

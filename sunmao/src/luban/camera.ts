/**
 * 三维相机与透视投影。
 * 世界坐标就是网格坐标，z 轴朝上；相机绕网格中心旋转，距离固定，透视强度不随视角变化。
 * 不依赖任何浏览器接口。
 */
import type { Vec3 } from './types.js';

/** 相机状态 */
export interface Camera {
  /** 水平方位角（弧度）：相机位于网格中心的 +y 方向时为 0，朝 +x 方向转动时增大 */
  readonly yaw: number;
  /** 俯仰角（弧度）：正值俯视，负值仰视 */
  readonly pitch: number;
  /** 缩放倍数 */
  readonly zoom: number;
}

/** 视口：投影中心，以及中心深度处每个网格单位对应的逻辑像素数 */
export interface Viewport {
  readonly cx: number;
  readonly cy: number;
  readonly scale: number;
}

/** 俯仰角下限，12° */
export const PITCH_MIN = (12 * Math.PI) / 180;
/** 俯仰角上限，78° */
export const PITCH_MAX = (78 * Math.PI) / 180;
/** 缩放下限 */
export const ZOOM_MIN = 0.8;
/** 缩放上限 */
export const ZOOM_MAX = 1.6;

/** 默认方位角，35° */
const DEFAULT_YAW = (35 * Math.PI) / 180;
/** 默认俯仰角，30° */
const DEFAULT_PITCH = (30 * Math.PI) / 180;
/** 拖动 1 个逻辑像素转过的角度 */
const ROTATE_SPEED = 0.008;
/**
 * 相机到网格中心的距离是网格边长的多少倍。
 * 遮挡由深度缓冲负责，相机不需要退到包围盒之外，所以取固定值，任意角度下透视强度一致。
 */
const CAMERA_DISTANCE = 4;

/** 默认视角：yaw 35°、pitch 30°、zoom 1 */
export function createCamera(): Camera {
  return { yaw: DEFAULT_YAW, pitch: DEFAULT_PITCH, zoom: 1 };
}

/** 回到默认视角 */
export function resetCamera(): Camera {
  return createCamera();
}

/** 把俯仰角的绝对值收进 [PITCH_MIN, PITCH_MAX]，符号保持不变 */
function clampPitch(pitch: number): number {
  const magnitude = Math.min(PITCH_MAX, Math.max(PITCH_MIN, Math.abs(pitch)));
  return pitch < 0 ? -magnitude : magnitude;
}

/** 俯仰角钳制到 ±[PITCH_MIN, PITCH_MAX]，缩放钳制到 [ZOOM_MIN, ZOOM_MAX]，方位角不限制 */
export function clampCamera(c: Camera): Camera {
  return {
    yaw: c.yaw,
    pitch: clampPitch(c.pitch),
    zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, c.zoom)),
  };
}

/**
 * 按拖动的逻辑像素转动相机：向右拖动时锁体跟着向右转，向下拖动时相机升高。
 * 方位角可以任意转动，俯仰角始终留在合法范围内。
 */
export function rotateCamera(c: Camera, dx: number, dy: number): Camera {
  return clampCamera({
    yaw: c.yaw + dx * ROTATE_SPEED,
    pitch: c.pitch + dy * ROTATE_SPEED,
    zoom: c.zoom,
  });
}

/** 俯视与仰视互换 */
export function flipCamera(c: Camera): Camera {
  return clampCamera({ yaw: c.yaw, pitch: -c.pitch, zoom: c.zoom });
}

/** 按倍数缩放 */
export function zoomCamera(c: Camera, factor: number): Camera {
  return clampCamera({ yaw: c.yaw, pitch: c.pitch, zoom: c.zoom * factor });
}

/** 相机到网格中心的距离 */
export function cameraDistance(size: number): number {
  return CAMERA_DISTANCE * size;
}

/** 相机的位置与三条互相垂直的方向：屏幕向右、屏幕向上、视线 */
export interface ViewBasis {
  readonly eye: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
  /** 相机到网格中心的距离 */
  readonly distance: number;
}

/** 钳制后的相机位置与朝向 */
export function viewBasis(c: Camera, size: number): ViewBasis {
  const cam = clampCamera(c);
  const center = size / 2;
  const distance = CAMERA_DISTANCE * size;
  const flat = distance * Math.cos(cam.pitch);
  const eye: Vec3 = {
    x: center + flat * Math.sin(cam.yaw),
    y: center + flat * Math.cos(cam.yaw),
    z: center + distance * Math.sin(cam.pitch),
  };
  // 视线：从相机指向网格中心，长度正好是 distance
  const forward: Vec3 = {
    x: (center - eye.x) / distance,
    y: (center - eye.y) / distance,
    z: (center - eye.z) / distance,
  };
  // 屏幕向右：视线 × z 轴；俯仰角不超过 78°，水平分量不会为 0
  const h = Math.hypot(forward.x, forward.y);
  const right: Vec3 = { x: forward.y / h, y: -forward.x / h, z: 0 };
  // 屏幕向上：向右 × 视线
  const up: Vec3 = {
    x: right.y * forward.z,
    y: -right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x,
  };
  return { eye, right, up, forward, distance };
}

/** 相机相对网格中心的位置 */
export function cameraPosition(c: Camera, size: number): Vec3 {
  return viewBasis(c, size).eye;
}

/**
 * 把三维点投影到视口内的逻辑坐标。
 * 透视投影：视口中心是网格中心的投影，scale 表示中心深度处每个网格单位的逻辑像素数，
 * 相机缩放再乘在 scale 上。
 */
export function project(
  p: Vec3,
  c: Camera,
  size: number,
  vp: Viewport,
): { x: number; y: number } {
  const cam = clampCamera(c);
  const basis = viewBasis(cam, size);
  const dx = p.x - basis.eye.x;
  const dy = p.y - basis.eye.y;
  const dz = p.z - basis.eye.z;
  const depth = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
  // 深度为 distance 时一个网格单位正好是 scale × zoom 个逻辑像素
  const k = (vp.scale * cam.zoom * basis.distance) / depth;
  return {
    x: vp.cx + (dx * basis.right.x + dy * basis.right.y) * k,
    y: vp.cy - (dx * basis.up.x + dy * basis.up.y + dz * basis.up.z) * k,
  };
}

/** 屏幕上一点对应的视线：起点是相机，方向指向这个像素 */
export function screenRay(
  c: Camera,
  size: number,
  vp: Viewport,
  x: number,
  y: number,
): { origin: Vec3; dir: Vec3 } {
  const cam = clampCamera(c);
  const basis = viewBasis(cam, size);
  // 中心深度处的焦距（逻辑像素）：横向偏移与深度的比值就是屏幕偏移与焦距的比值
  const focal = vp.scale * cam.zoom * basis.distance;
  const ax = (x - vp.cx) / focal;
  const ay = (vp.cy - y) / focal;
  const dx = basis.forward.x + basis.right.x * ax + basis.up.x * ay;
  const dy = basis.forward.y + basis.right.y * ax + basis.up.y * ay;
  const dz = basis.forward.z + basis.right.z * ax + basis.up.z * ay;
  const len = Math.hypot(dx, dy, dz);
  return { origin: basis.eye, dir: { x: dx / len, y: dy / len, z: dz / len } };
}

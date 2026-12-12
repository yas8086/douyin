/**
 * 鲁班锁的 WebGL 渲染器。
 * 把木条网格画到一块离屏画布上：按世界坐标生成的木纹（年轮、纤维、棕眼），
 * 凸棱倒角高光，凹角与接缝的遮蔽，半球环境光加一盏方向光，阴影贴图负责木条之间的投影。
 * 阴影贴图不可用时自动退化为没有投影的着色。
 */
import { clampCamera, viewBasis, type Camera, type Viewport } from './camera.js';
import { FLOATS_PER_VERTEX, buildMesh } from './mesh.js';
import { PIECE_COLORS, pieceBounds, type LockView } from './render.js';
import { AXIS_VEC, type Vec3 } from './types.js';

/** 锁体渲染器 */
export interface LockRenderer {
  /** 渲染结果所在的离屏画布 */
  readonly canvas: HTMLCanvasElement;
  /** 画一帧；pxW、pxH 是离屏画布的像素尺寸 */
  render(view: LockView, camera: Camera, vp: Viewport, pxW: number, pxH: number): void;
}

/** 阴影贴图的边长，单位像素 */
const SHADOW_SIZE = 1024;
/** 属性位置：阴影通道只用到位置 */
const ATTR_POS = 0;
const ATTR_NORMAL = 1;
const ATTR_UV = 2;
const ATTR_EDGE = 3;

const MAIN_VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUV;
attribute vec4 aEdge;
uniform mat4 uViewProj;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUV;
varying vec4 vEdge;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  vUV = aUV;
  vEdge = aEdge;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const MAIN_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUV;
varying vec4 vEdge;

uniform vec3 uEye;
uniform vec3 uLightDir;
uniform vec3 uTint;
uniform vec3 uAxis;
uniform vec3 uCenter;
uniform float uSeed;
uniform float uAlpha;
uniform float uGlow;
uniform float uBlock;
uniform mat4 uLightVP;
uniform sampler2D uShadow;
uniform float uShadowTexel;
uniform float uShadowOn;

const float BEVEL = 0.13;
const float AO_WIDTH = 0.55;
const float AO_STRENGTH = 0.66;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}

// 方向光下的可见度：1 表示受光，0 表示落在阴影里
float shadowAt(vec3 world, vec3 n) {
  if (uShadowOn < 0.5) return 1.0;
  vec4 lp = uLightVP * vec4(world + n * 0.05, 1.0);
  vec3 sc = lp.xyz * 0.5 + 0.5;
  if (sc.x <= 0.0 || sc.x >= 1.0 || sc.y <= 0.0 || sc.y >= 1.0 || sc.z >= 1.0) return 1.0;
  // 5×5 的帐篷形权重，采样间隔拉宽到 1.5 个纹素：阴影边缘是一条柔和的过渡带
  float lit = 0.0;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec2 o = vec2(float(i), float(j)) * uShadowTexel * 1.5;
      vec4 bits = texture2D(uShadow, sc.xy + o);
      float depth = dot(bits, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0));
      lit += (3.0 - abs(float(i))) * (3.0 - abs(float(j))) * step(sc.z - 0.0012, depth);
    }
  }
  return lit / 81.0;
}

float ramp(float d, float width) {
  return clamp(1.0 - d / width, 0.0, 1.0);
}

void main() {
  vec3 n = normalize(vNormal);
  // 面内的两条轴，与 mesh.ts 里角点的顺序一致
  vec3 U = abs(n.x) > 0.5 ? vec3(0.0, 1.0, 0.0) : (abs(n.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));
  vec3 W = abs(n.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : (abs(n.y) > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0));

  // 凸棱：靠近棱边时把法线朝相邻面扳过去，两侧各扳一半，看起来像倒了圆角
  float convexU0 = step(0.5, vEdge.x) * step(vEdge.x, 1.5);
  float convexU1 = step(0.5, vEdge.y) * step(vEdge.y, 1.5);
  float convexV0 = step(0.5, vEdge.z) * step(vEdge.z, 1.5);
  float convexV1 = step(0.5, vEdge.w) * step(vEdge.w, 1.5);
  float bu = ramp(vUV.x, BEVEL) * convexU0 - ramp(1.0 - vUV.x, BEVEL) * convexU1;
  float bv = ramp(vUV.y, BEVEL) * convexV0 - ramp(1.0 - vUV.y, BEVEL) * convexV1;
  vec3 N = normalize(n + (U * bu + W * bv));

  // 凹角和接缝：越靠近棱边越暗
  float concaveU0 = step(1.5, vEdge.x);
  float concaveU1 = step(1.5, vEdge.y);
  float concaveV0 = step(1.5, vEdge.z);
  float concaveV1 = step(1.5, vEdge.w);
  float ou = pow(ramp(vUV.x, AO_WIDTH), 1.6) * concaveU0 + pow(ramp(1.0 - vUV.x, AO_WIDTH), 1.6) * concaveU1;
  float ov = pow(ramp(vUV.y, AO_WIDTH), 1.6) * concaveV0 + pow(ramp(1.0 - vUV.y, AO_WIDTH), 1.6) * concaveV1;
  float ao = 1.0 - AO_STRENGTH * min(ou + ov, 1.0);

  // 木纹：w 的两个分量在截面内，第三个分量沿长轴
  vec3 e1 = abs(uAxis.x) > 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 e2 = cross(uAxis, e1);
  vec3 p = vWorld - uCenter;
  vec3 w = vec3(dot(p, e1), dot(p, e2), dot(p, uAxis));
  // 髓心在截面之外：侧面是沿长轴的细长条纹，端面是弧形年轮
  vec2 q = w.xy - vec2(-2.4, -1.8);
  float warp = vnoise(vec3(w.xy * 0.7, w.z * 0.1) + uSeed) * 0.9 + vnoise(vec3(w.xy * 1.9, w.z * 0.25) + uSeed * 1.7) * 0.3;
  float ring = fract(length(q) * 4.2 + warp * 2.2);
  float late = smoothstep(0.35, 0.8, ring) * (1.0 - smoothstep(0.84, 1.0, ring));
  float fiber = vnoise(vec3(w.xy * 20.0, w.z * 0.9) + uSeed * 3.1);
  float pore = smoothstep(0.74, 0.9, vnoise(vec3(w.xy * 40.0, w.z * 2.2) + uSeed * 5.3));
  float drift = vnoise(vec3(w.xy * 0.35, w.z * 0.05) + uSeed * 9.1);
  float tone = (1.0 - 0.2 * late + 0.13 * (fiber - 0.5)) * (0.92 + 0.16 * drift);
  // 端面是横截面：吸光更多，看上去比侧面深一点；每根木条再带一点各自的明暗
  float endGrain = abs(dot(n, uAxis));
  vec3 albedo = pow(uTint, vec3(2.2)) * tone * (1.0 - 0.2 * pore) * (1.0 - 0.1 * endGrain) * (0.94 + 0.12 * fract(uSeed * 0.618));

  vec3 L = normalize(uLightDir);
  vec3 V = normalize(uEye - vWorld);
  float shadow = shadowAt(vWorld, n);
  float ndl = max(dot(N, L), 0.0);
  float hemi = 0.5 + 0.5 * N.z;
  vec3 ambient = mix(vec3(0.22, 0.17, 0.13), vec3(0.48, 0.48, 0.5), hemi) * ao;
  vec3 light = vec3(1.0, 0.95, 0.86) * 1.3;
  // 相机右侧补一盏偏冷的弱光，把背光面的木纹托出来
  vec3 fillDir = normalize(V + normalize(cross(vec3(0.0, 0.0, 1.0), V)) * 0.9);
  vec3 fill = vec3(0.55, 0.6, 0.7) * 0.2 * max(dot(N, fillDir), 0.0) * ao;
  // 直射光也受凹角遮蔽影响，只是没有环境光那么明显
  vec3 col = albedo * (ambient + fill + light * ndl * shadow * mix(1.0, ao, 0.7));

  // 清漆的镜面高光：晚材更致密，高光更强
  vec3 H = normalize(L + V);
  float gloss = 20.0 + 30.0 * late;
  float spec = pow(max(dot(N, H), 0.0), gloss) * (0.16 + 0.16 * late) * shadow * step(0.0, dot(n, L));
  col += light * spec * ao;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
  col += vec3(0.5, 0.48, 0.45) * fres * 0.1 * ao;

  // 提示高亮：整根木条泛出暖光
  col += vec3(1.0, 0.55, 0.12) * uGlow * (0.3 + 0.6 * fres);
  // 挡路提示：挡住别人的木条泛出红光
  col += vec3(1.0, 0.13, 0.05) * uBlock * (0.35 + 0.55 * fres);

  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, uAlpha);
}
`;

const SHADOW_VERT = `
attribute vec3 aPos;
uniform mat4 uLightVP;
void main() {
  gl_Position = uLightVP * vec4(aPos, 1.0);
}
`;

const SHADOW_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
void main() {
  // 把深度拆进四个字节，WebGL 1 没有深度纹理也能存阴影贴图
  vec4 bits = fract(gl_FragCoord.z * vec4(1.0, 255.0, 65025.0, 16581375.0));
  bits.xyz -= bits.yzw / 255.0;
  gl_FragColor = bits;
}
`;

/** 列主序的 4×4 矩阵 */
type Mat4 = Float32Array;

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/** 两个列主序矩阵相乘：a × b */
function mul(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

/** 视图矩阵：x 轴向右，y 轴向上，视线朝 -z */
function viewMatrix(eye: Vec3, right: Vec3, up: Vec3, forward: Vec3): Mat4 {
  const m = new Float32Array(16);
  m[0] = right.x;
  m[4] = right.y;
  m[8] = right.z;
  m[12] = -dot(right, eye);
  m[1] = up.x;
  m[5] = up.y;
  m[9] = up.z;
  m[13] = -dot(up, eye);
  m[2] = -forward.x;
  m[6] = -forward.y;
  m[10] = -forward.z;
  m[14] = dot(forward, eye);
  m[15] = 1;
  return m;
}

/** 透视投影：fx、fy 是以半视口为单位的焦距 */
function perspective(fx: number, fy: number, near: number, far: number): Mat4 {
  const m = new Float32Array(16);
  m[0] = fx;
  m[5] = fy;
  m[10] = -(far + near) / (far - near);
  m[11] = -1;
  m[14] = (-2 * far * near) / (far - near);
  return m;
}

/** 正交投影：水平与竖直方向的范围都是 ±half */
function ortho(half: number, near: number, far: number): Mat4 {
  const m = new Float32Array(16);
  m[0] = 1 / half;
  m[5] = 1 / half;
  m[10] = -2 / (far - near);
  m[14] = -(far + near) / (far - near);
  m[15] = 1;
  return m;
}

/** '#rrggbb' 转成 0 到 1 的三个分量 */
function parseColor(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (shader === null) throw new Error('无法创建着色器');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`着色器编译失败：${gl.getShaderInfoLog(shader) ?? ''}`);
  }
  return shader;
}

function link(
  gl: WebGLRenderingContext,
  vertexSource: string,
  fragmentSource: string,
  attribs: readonly (readonly [string, number])[],
): WebGLProgram {
  const program = gl.createProgram();
  if (program === null) throw new Error('无法创建着色器程序');
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSource));
  for (const [name, index] of attribs) gl.bindAttribLocation(program, index, name);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`着色器程序链接失败：${gl.getProgramInfoLog(program) ?? ''}`);
  }
  return program;
}

/** 取出程序里用到的全部 uniform */
function uniformsOf(gl: WebGLRenderingContext, program: WebGLProgram, names: readonly string[]) {
  const result: Record<string, WebGLUniformLocation> = {};
  for (const name of names) {
    const location = gl.getUniformLocation(program, name);
    if (location === null) throw new Error(`着色器里没有 uniform ${name}`);
    result[name] = location;
  }
  return result;
}

/** 渲染一帧要用到的全部 WebGL 资源；上下文丢失后整组重建 */
interface Resources {
  readonly main: WebGLProgram;
  readonly shadow: WebGLProgram;
  readonly u: Record<string, WebGLUniformLocation>;
  readonly uShadow: Record<string, WebGLUniformLocation>;
  readonly buffer: WebGLBuffer;
  readonly shadowTexture: WebGLTexture;
  readonly shadowTarget: WebGLFramebuffer;
  /** 阴影贴图的帧缓冲是否完整；不完整时画面只是少一层投影 */
  readonly shadowReady: boolean;
}

/** 创建着色器程序、顶点缓冲和阴影贴图，失败时返回 null */
function setup(gl: WebGLRenderingContext): Resources | null {
  try {
    const main = link(gl, MAIN_VERT, MAIN_FRAG, [
      ['aPos', ATTR_POS],
      ['aNormal', ATTR_NORMAL],
      ['aUV', ATTR_UV],
      ['aEdge', ATTR_EDGE],
    ]);
    const shadow = link(gl, SHADOW_VERT, SHADOW_FRAG, [['aPos', ATTR_POS]]);
    const u = uniformsOf(gl, main, [
      'uViewProj',
      'uEye',
      'uLightDir',
      'uTint',
      'uAxis',
      'uCenter',
      'uSeed',
      'uAlpha',
      'uGlow',
      'uBlock',
      'uLightVP',
      'uShadow',
      'uShadowTexel',
      'uShadowOn',
    ]);
    const uShadow = uniformsOf(gl, shadow, ['uLightVP']);

    const buffer = gl.createBuffer();
    if (buffer === null) throw new Error('无法创建顶点缓冲');

    const shadowTexture = gl.createTexture();
    const shadowTarget = gl.createFramebuffer();
    const depth = gl.createRenderbuffer();
    if (shadowTexture === null || shadowTarget === null || depth === null) {
      throw new Error('无法创建阴影贴图');
    }
    gl.bindTexture(gl.TEXTURE_2D, shadowTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      SHADOW_SIZE,
      SHADOW_SIZE,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SHADOW_SIZE, SHADOW_SIZE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      shadowTexture,
      0,
    );
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    // 帧缓冲不完整时不做阴影，画面只是少一层投影
    const shadowReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { main, shadow, u, uShadow, buffer, shadowTexture, shadowTarget, shadowReady };
  } catch (error) {
    console.error('[sunmao] 无法初始化 WebGL 渲染器', error);
    return null;
  }
}

/** 取画布上的 WebGL 上下文，取不到时返回 null */
function acquireContext(
  canvas: HTMLCanvasElement,
  options: WebGLContextAttributes,
): WebGLRenderingContext | null {
  try {
    const context = canvas.getContext('webgl', options) as WebGLRenderingContext | null;
    if (context !== null) return context;
    return canvas.getContext('experimental-webgl', options) as WebGLRenderingContext | null;
  } catch {
    return null;
  }
}

/**
 * 在给定的离屏画布上创建渲染器。
 * 设备不支持 WebGL 或着色器编译失败时返回 null，由调用方决定怎么提示。
 */
export function createLockRenderer(canvas: HTMLCanvasElement): LockRenderer | null {
  if (typeof canvas.getContext !== 'function') return null;
  const options: WebGLContextAttributes = {
    alpha: true,
    antialias: true,
    depth: true,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  };
  const gl = acquireContext(canvas, options);
  if (gl === null) return null;

  let resources = setup(gl);
  if (resources === null) return null;
  // 手机切到后台再回来时上下文可能丢失：丢掉旧资源，等恢复后重建
  if (typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      resources = null;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      resources = setup(gl);
    });
  }
  const stride = FLOATS_PER_VERTEX * 4;

  return {
    canvas,

    render(view: LockView, camera: Camera, vp: Viewport, pxW: number, pxH: number): void {
      // 上下文丢失期间不画，恢复事件里会重建资源
      if (resources === null) return;
      const { main, shadow, u, uShadow, buffer, shadowTexture, shadowTarget, shadowReady } =
        resources;
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }
      const mesh = buildMesh(view);
      const total = mesh.data.length / FLOATS_PER_VERTEX;
      const size = view.size;
      const basis = viewBasis(camera, size);
      const center: Vec3 = { x: size / 2, y: size / 2, z: size / 2 };

      // 主光固定在相机左上方：无论转到哪一面，朝向玩家的面都是亮的
      const light = normalize({
        x: -0.5 * basis.right.x + 0.72 * basis.up.x - 0.48 * basis.forward.x,
        y: -0.5 * basis.right.y + 0.72 * basis.up.y - 0.48 * basis.forward.y,
        z: -0.5 * basis.right.z + 0.72 * basis.up.z - 0.48 * basis.forward.z,
      });
      // 与 project() 同一个焦距：中心深度处一个网格单位正好是 scale × zoom 个逻辑像素
      const focal = vp.scale * clampCamera(camera).zoom * basis.distance;
      const near = basis.distance - size * 2.4;
      const far = basis.distance + size * 2.4;
      const viewProj = mul(
        perspective(focal / (pxW / 2), focal / (pxH / 2), near, far),
        viewMatrix(basis.eye, basis.right, basis.up, basis.forward),
      );
      // 阴影贴图要罩住整把锁和滑出的木条
      const half = size * 1.7;
      const reach = size * 4;
      const lightForward: Vec3 = { x: -light.x, y: -light.y, z: -light.z };
      const lightRight = normalize(cross(lightForward, basis.up));
      const lightUp = cross(lightRight, lightForward);
      const lightVP = mul(
        ortho(half, reach - half * 1.5, reach + half * 1.5),
        viewMatrix(
          { x: center.x + light.x * reach, y: center.y + light.y * reach, z: center.z + light.z * reach },
          lightRight,
          lightUp,
          lightForward,
        ),
      );

      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.DYNAMIC_DRAW);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.colorMask(true, true, true, true);

      if (total > 0 && shadowReady) {
        // 阴影通道：只画背光面，深度最浅处就是投影边界
        gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
        gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
        gl.clearColor(1, 1, 1, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
        gl.useProgram(shadow);
        gl.uniformMatrix4fv(uShadow.uLightVP, false, lightVP);
        gl.disableVertexAttribArray(ATTR_NORMAL);
        gl.disableVertexAttribArray(ATTR_UV);
        gl.disableVertexAttribArray(ATTR_EDGE);
        gl.enableVertexAttribArray(ATTR_POS);
        gl.vertexAttribPointer(ATTR_POS, 3, gl.FLOAT, false, stride, 0);
        gl.drawArrays(gl.TRIANGLES, 0, total);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pxW, pxH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (total === 0) return;

      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(main);
      gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
      gl.uniformMatrix4fv(u.uLightVP, false, lightVP);
      gl.uniform3f(u.uEye, basis.eye.x, basis.eye.y, basis.eye.z);
      gl.uniform3f(u.uLightDir, light.x, light.y, light.z);
      gl.uniform1f(u.uShadowTexel, 1 / SHADOW_SIZE);
      gl.uniform1f(u.uShadowOn, shadowReady ? 1 : 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, shadowTexture);
      gl.uniform1i(u.uShadow, 0);
      gl.enableVertexAttribArray(ATTR_POS);
      gl.enableVertexAttribArray(ATTR_NORMAL);
      gl.enableVertexAttribArray(ATTR_UV);
      gl.enableVertexAttribArray(ATTR_EDGE);
      gl.vertexAttribPointer(ATTR_POS, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(ATTR_NORMAL, 3, gl.FLOAT, false, stride, 12);
      gl.vertexAttribPointer(ATTR_UV, 2, gl.FLOAT, false, stride, 24);
      gl.vertexAttribPointer(ATTR_EDGE, 4, gl.FLOAT, false, stride, 32);

      /** 设置一根木条自己的参数并画出它 */
      const drawRange = (pieceId: number, alpha: number, start: number, count: number): void => {
        const piece = view.pieces.find((p) => p.id === pieceId);
        if (piece === undefined) return;
        const axis = AXIS_VEC[piece.axis];
        const { min, max } = pieceBounds(piece);
        const tint = parseColor(PIECE_COLORS[piece.id % PIECE_COLORS.length]);
        gl.uniform3f(u.uTint, tint[0], tint[1], tint[2]);
        gl.uniform3f(u.uAxis, axis.x, axis.y, axis.z);
        gl.uniform3f(u.uCenter, (min.x + max.x + 1) / 2, (min.y + max.y + 1) / 2, (min.z + max.z + 1) / 2);
        gl.uniform1f(u.uSeed, piece.id * 7.31);
        gl.uniform1f(u.uAlpha, alpha);
        gl.uniform1f(u.uGlow, view.hintId === piece.id ? view.hintPulse : 0);
        gl.uniform1f(u.uBlock, view.blockIds.includes(piece.id) ? view.blockPulse : 0);
        gl.drawArrays(gl.TRIANGLES, start, count);
      };

      // 不透明的木条先画
      for (const range of mesh.ranges) {
        if (range.alpha >= 1) drawRange(range.pieceId, 1, range.start, range.count);
      }
      // 正在淡出的木条最后画：先只写深度，再按深度相等混合，这样每处只混合一次
      for (const range of mesh.ranges) {
        if (range.alpha >= 1) continue;
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.colorMask(false, false, false, false);
        drawRange(range.pieceId, range.alpha, range.start, range.count);
        gl.colorMask(true, true, true, true);
        gl.depthFunc(gl.LEQUAL);
        drawRange(range.pieceId, range.alpha, range.start, range.count);
        gl.depthFunc(gl.LESS);
        gl.disable(gl.BLEND);
      }
      gl.flush();
    },
  };
}

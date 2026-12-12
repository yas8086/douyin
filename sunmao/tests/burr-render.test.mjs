import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PITCH_MAX,
  PITCH_MIN,
  ZOOM_MAX,
  ZOOM_MIN,
  cameraDistance,
  cameraPosition,
  clampCamera,
  createCamera,
  flipCamera,
  project,
  resetCamera,
  rotateCamera,
  screenRay,
  viewBasis,
  zoomCamera,
} from '../build/luban/camera.js';
import { BURR_LEVELS } from '../build/luban/levels.js';
import {
  FLOATS_PER_VERTEX,
  VERTICES_PER_FACE,
  buildMesh,
  collectFaces,
} from '../build/luban/mesh.js';
import { pickPiece, pullDirection } from '../build/luban/pick.js';
import {
  PIECE_COLORS,
  drawHintArrow,
  pieceBounds,
  pieceColor,
} from '../build/luban/render.js';
import { AXIS_VEC } from '../build/luban/types.js';

/** 角度转弧度 */
const rad = (deg) => (deg * Math.PI) / 180;

/** 断言两个数在容差内相等 */
function near(actual, expected, eps = 1e-9, message = '') {
  assert.ok(Math.abs(actual - expected) <= eps, `${message} 期望 ${expected}，实际 ${actual}`);
}

/** 测试用的视口：边长 400 的正方形，中心在 (200, 200) */
const VP = { cx: 200, cy: 200, scale: 20 };

/** 按关卡数据拼出绘制一帧所需的状态 */
function viewOf(level, options = {}) {
  return {
    size: level.size,
    pieces: level.pieces,
    removed: options.removed ?? new Set(),
    poses: options.poses ?? new Map(),
    hintId: options.hintId ?? null,
    hintDir: options.hintDir ?? null,
    hintPulse: options.hintPulse ?? 0,
    blockIds: options.blockIds ?? [],
    blockPulse: options.blockPulse ?? 0,
  };
}

/** 手工关卡里的一根木条 */
function piece(id, axis, cells) {
  return { id, axis, cells: cells.map(([x, y, z]) => ({ x, y, z })) };
}

/** 沿 x 轴的一排体素，y、z 固定 */
function lineX(id, y, z, from = 0, to = 3) {
  const cells = [];
  for (let x = from; x <= to; x++) cells.push([x, y, z]);
  return piece(id, 'x', cells);
}

/** 两根并排贴在一起的 x 向木条 */
const TOUCHING = { index: 1, size: 4, pieces: [lineX(1, 0, 0), lineX(2, 1, 0)] };
/** 两根上下叠放的 x 向木条：1 在下，2 在上 */
const STACKED = { index: 1, size: 4, pieces: [lineX(1, 1, 0), lineX(2, 1, 1)] };
/** 两根互不接触的木条 */
const APART = {
  index: 1,
  size: 4,
  pieces: [lineX(1, 1, 1), piece(2, 'z', [[2, 3, 0], [2, 3, 1], [2, 3, 2], [2, 3, 3]])],
};

/** 读出网格里第 index 个三角形的三个顶点 */
function triangle(mesh, index) {
  const at = index * 3 * FLOATS_PER_VERTEX;
  const vertex = (i) => {
    const o = at + i * FLOATS_PER_VERTEX;
    return { x: mesh.data[o], y: mesh.data[o + 1], z: mesh.data[o + 2] };
  };
  return [vertex(0), vertex(1), vertex(2)];
}

/** 三角形按顶点顺序算出的法线（未归一化） */
function faceNormal([a, b, c]) {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const uz = b.z - a.z;
  const vx = c.x - a.x;
  const vy = c.y - a.y;
  const vz = c.z - a.z;
  return { x: uy * vz - uz * vy, y: uz * vx - ux * vz, z: ux * vy - uy * vx };
}

/** 面外侧紧邻的体素编号 */
function frontKey(face) {
  const n = AXIS_VEC[face.axis];
  return [face.cell.x + n.x * face.dir, face.cell.y + n.y * face.dir, face.cell.z + n.z * face.dir].join(',');
}

/**
 * 独立于拾取实现的参照：沿视线对每个体素求交，返回最近的命中。
 * 与 pickPiece 用的面列表无关，用来交叉验证。
 */
function voxelHit(v, camera, x, y) {
  const { origin, dir } = screenRay(camera, v.size, VP, x, y);
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  let best = Infinity;
  let result = null;
  for (const p of v.pieces) {
    if (v.removed.has(p.id)) continue;
    const pose = v.poses.get(p.id);
    if ((pose?.alpha ?? 1) < 0.05) continue;
    const offset = pose?.offset ?? 0;
    const a = AXIS_VEC[p.axis];
    for (const cell of p.cells) {
      const min = [cell.x + a.x * offset, cell.y + a.y * offset, cell.z + a.z * offset];
      let t0 = 0;
      let t1 = Infinity;
      let miss = false;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-12) {
          if (o[i] < min[i] || o[i] > min[i] + 1) miss = true;
          continue;
        }
        let ta = (min[i] - o[i]) / d[i];
        let tb = (min[i] + 1 - o[i]) / d[i];
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
      }
      if (miss || t0 > t1 || t0 >= best) continue;
      best = t0;
      result = { pieceId: p.id, cell, point: [o[0] + d[0] * t0, o[1] + d[1] * t0, o[2] + d[2] * t0] };
    }
  }
  return result;
}

test('相机：默认视角是 yaw 35°、pitch 30°、zoom 1，resetCamera 回到同一个视角', () => {
  const c = createCamera();
  near(c.yaw, rad(35), 1e-12);
  near(c.pitch, rad(30), 1e-12);
  assert.equal(c.zoom, 1);
  assert.deepEqual(resetCamera(), c);
  assert.deepEqual(createCamera(), c);
});

test('相机：钳制只动俯仰角和缩放，方位角不限制', () => {
  const clamped = clampCamera({ yaw: rad(400), pitch: rad(3), zoom: 0.2 });
  near(clamped.pitch, PITCH_MIN, 1e-12);
  near(clamped.yaw, rad(400), 1e-12);
  assert.equal(clamped.zoom, ZOOM_MIN);

  near(clampCamera({ yaw: 0, pitch: rad(120), zoom: 9 }).pitch, PITCH_MAX, 1e-12);
  assert.equal(clampCamera({ yaw: 0, pitch: rad(30), zoom: 9 }).zoom, ZOOM_MAX);
  near(clampCamera({ yaw: 0, pitch: rad(-5), zoom: 1 }).pitch, -PITCH_MIN, 1e-12);
  near(clampCamera({ yaw: 0, pitch: rad(-200), zoom: 1 }).pitch, -PITCH_MAX, 1e-12);
  near(clampCamera({ yaw: 0, pitch: rad(45), zoom: 1 }).pitch, rad(45), 1e-12);
});

test('相机：rotateCamera 按拖动量转动，俯仰角不越界', () => {
  const c = createCamera();
  const moved = rotateCamera(c, 100, 50);
  near(moved.yaw, c.yaw + 100 * 0.008, 1e-12);
  near(moved.pitch, c.pitch + 50 * 0.008, 1e-12);
  assert.equal(moved.zoom, c.zoom);

  const steep = rotateCamera(c, 0, 10_000);
  near(steep.pitch, PITCH_MAX, 1e-12);
  // 一直往上拖会越过水平位置落到另一侧的极限
  const low = rotateCamera(c, 0, -10_000);
  near(low.pitch, -PITCH_MAX, 1e-12);
});

test('相机：flipCamera 俯视与仰视互换，rotateCamera 不改变缩放', () => {
  const c = createCamera();
  const flipped = flipCamera(c);
  near(flipped.pitch, -c.pitch, 1e-12);
  near(flipped.yaw, c.yaw, 1e-12);
  near(flipCamera(flipped).pitch, c.pitch, 1e-12);

  const tiny = { yaw: 0, pitch: rad(2), zoom: 1 };
  near(flipCamera(tiny).pitch, -PITCH_MIN, 1e-12);
  assert.equal(rotateCamera(c, 10, 10).zoom, c.zoom);
});

test('相机：zoomCamera 按倍数缩放并钳制在 [ZOOM_MIN, ZOOM_MAX]', () => {
  const c = createCamera();
  near(zoomCamera(c, 1.25).zoom, 1.25, 1e-12);
  near(zoomCamera(c, 1.25).yaw, c.yaw, 1e-12);
  assert.equal(zoomCamera(c, 10).zoom, ZOOM_MAX);
  assert.equal(zoomCamera(c, 0.01).zoom, ZOOM_MIN);
});

test('相机：距离固定为边长的 4 倍，任意视角下相机都在同一距离', () => {
  assert.equal(cameraDistance(6), 24);
  const size = 6;
  const center = size / 2;
  for (const yaw of [0, rad(10), rad(35), rad(90), rad(200)]) {
    for (const pitch of [rad(12), rad(30), rad(78), rad(-45)]) {
      const c = { yaw, pitch, zoom: 1 };
      assert.equal(cameraDistance(size), 4 * size);
      const eye = cameraPosition(c, size);
      near(Math.hypot(eye.x - center, eye.y - center, eye.z - center), 4 * size, 1e-9);
      // 方位角决定水平方向，俯仰角决定高度；方位角按 2π 折回后比较
      const angle = Math.atan2(eye.x - center, eye.y - center) - yaw;
      near(Math.atan2(Math.sin(angle), Math.cos(angle)), 0, 1e-9);
      near(Math.asin((eye.z - center) / (4 * size)), pitch, 1e-9);
    }
  }
});

test('相机：三条方向互相垂直且都是单位向量，屏幕向右不含竖直分量', () => {
  const size = 6;
  for (const pitch of [rad(12), rad(30), rad(78), rad(-60)]) {
    const b = viewBasis({ yaw: rad(123), pitch, zoom: 1 }, size);
    const len = (v) => Math.hypot(v.x, v.y, v.z);
    const dot = (p, q) => p.x * q.x + p.y * q.y + p.z * q.z;
    near(len(b.right), 1, 1e-12);
    near(len(b.up), 1, 1e-12);
    near(len(b.forward), 1, 1e-12);
    near(dot(b.right, b.up), 0, 1e-12);
    near(dot(b.right, b.forward), 0, 1e-12);
    near(dot(b.up, b.forward), 0, 1e-12);
    assert.equal(b.right.z, 0);
    assert.equal(b.distance, 4 * size);
    // 视线从相机指向网格中心
    near(b.eye.x + b.forward.x * b.distance, size / 2, 1e-9);
    near(b.eye.y + b.forward.y * b.distance, size / 2, 1e-9);
    near(b.eye.z + b.forward.z * b.distance, size / 2, 1e-9);
  }
});

test('投影：网格中心落在视口中心，越靠近相机的点离中心越远，缩放成比例', () => {
  const size = 6;
  const c = createCamera();
  const center = project({ x: 3, y: 3, z: 3 }, c, size, VP);
  near(center.x, VP.cx, 1e-9);
  near(center.y, VP.cy, 1e-9);

  // 同样偏离中心 1 个单位，近处的点投影更远
  const b = viewBasis(c, size);
  const at = (delta) => ({
    x: 3 + b.forward.x * delta + b.right.x,
    y: 3 + b.forward.y * delta + b.right.y,
    z: 3 + b.forward.z * delta + b.right.z,
  });
  const far = project(at(2), c, size, VP);
  const close = project(at(-2), c, size, VP);
  assert.ok(close.x - VP.cx > far.x - VP.cx);
  near((close.x - VP.cx) / (far.x - VP.cx), (b.distance + 2) / (b.distance - 2), 1e-9);

  // 缩放 1.5 倍时，屏幕偏移是同一深度处的 1.5 倍
  const zoomed = project(at(0), { ...c, zoom: 1.5 }, size, VP);
  near((zoomed.x - VP.cx) / (far.x - VP.cx), (1.5 * (b.distance + 2)) / b.distance, 1e-9);
});

test('投影与视线：屏幕点的视线正好穿过投影到那里的三维点', () => {
  const size = 6;
  const point = { x: 1.5, y: 4.25, z: 2.75 };
  for (const camera of [
    createCamera(),
    { yaw: rad(200), pitch: rad(-40), zoom: 1.25 },
    { yaw: rad(95), pitch: rad(75), zoom: 0.8 },
  ]) {
    const p = project(point, camera, size, VP);
    const { origin, dir } = screenRay(camera, size, VP, p.x, p.y);
    // 沿视线走到离相机最近的位置，应当正好是那个点
    const t = (point.x - origin.x) * dir.x + (point.y - origin.y) * dir.y + (point.z - origin.z) * dir.z;
    near(origin.x + dir.x * t, point.x, 1e-9);
    near(origin.y + dir.y * t, point.y, 1e-9);
    near(origin.z + dir.z * t, point.z, 1e-9);
  }
});

test('网格：每个面拆成两个逆时针朝外的三角形，法线沿坐标轴', () => {
  const mesh = buildMesh(viewOf(APART));
  assert.equal(mesh.faces.length, 36);
  assert.equal(mesh.data.length, 36 * VERTICES_PER_FACE * FLOATS_PER_VERTEX);

  mesh.faces.forEach((face, index) => {
    const n = AXIS_VEC[face.axis];
    for (let t = 0; t < 2; t++) {
      const tri = triangle(mesh, index * 2 + t);
      const normal = faceNormal(tri);
      const len = Math.hypot(normal.x, normal.y, normal.z);
      near((normal.x * n.x + normal.y * n.y + normal.z * n.z) / len, face.dir, 1e-9);
      for (const v of tri) {
        assert.ok(Number.isInteger(v.x) && Number.isInteger(v.y) && Number.isInteger(v.z));
      }
    }
    // 面内坐标与四条棱的种类原样写进每个顶点
    const at = index * VERTICES_PER_FACE * FLOATS_PER_VERTEX;
    for (let i = 0; i < VERTICES_PER_FACE; i++) {
      const o = at + i * FLOATS_PER_VERTEX;
      assert.deepEqual(Array.from(mesh.data.subarray(o + 8, o + 12)), Array.from(face.edges));
    }
  });
});

test('网格：同根木条内部的面不画', () => {
  for (const face of collectFaces(viewOf(APART))) {
    const own = APART.pieces.find((p) => p.id === face.pieceId);
    const n = AXIS_VEC[face.axis];
    const front = { x: face.cell.x + n.x * face.dir, y: face.cell.y + n.y * face.dir, z: face.cell.z + n.z * face.dir };
    assert.ok(
      !own.cells.some((c) => c.x === front.x && c.y === front.y && c.z === front.z),
      '画出了木条内部的面',
    );
  }
});

test('网格：被静止木条盖住的面不画，贴在一起的木条之间是接缝', () => {
  const v = viewOf(TOUCHING);
  const faces = collectFaces(v);
  // 每根木条单独有 18 个面，贴在一起时各少 4 个接触面
  assert.equal(faces.length, 28);
  assert.ok(!faces.some((f) => f.pieceId === 1 && f.axis === 'y' && f.dir === 1));
  assert.ok(!faces.some((f) => f.pieceId === 2 && f.axis === 'y' && f.dir === -1));

  // 1 号木条的顶面：朝 +y 的那条棱贴着 2 号木条，是接缝；朝 -y 的那条棱是凸棱
  const top = faces.filter((f) => f.pieceId === 1 && f.axis === 'z' && f.dir === 1);
  assert.equal(top.length, 4);
  for (const face of top) {
    assert.deepEqual(Array.from(face.edges), [face.cell.x === 0 ? 1 : 0, face.cell.x === 3 ? 1 : 0, 1, 2]);
  }

  // 2 号木条的顶面与 1 号木条的顶面共面相邻：靠 1 号的那条棱是接缝，另一侧是凸棱
  const top2 = faces.filter((f) => f.pieceId === 2 && f.axis === 'z' && f.dir === 1);
  assert.equal(top2.length, 4);
  for (const face of top2) {
    assert.deepEqual(Array.from(face.edges), [face.cell.x === 0 ? 1 : 0, face.cell.x === 3 ? 1 : 0, 2, 1]);
  }
});

test('网格：木条移走后原先被盖住的面重新出现，棱也变回凸棱', () => {
  const faces = collectFaces(viewOf(TOUCHING, { removed: new Set([2]) }));
  assert.equal(faces.length, 18);
  assert.ok(faces.every((f) => f.pieceId === 1));
  assert.ok(faces.some((f) => f.axis === 'y' && f.dir === 1));
  for (const face of faces) assert.ok(!face.edges.includes(2), '移走相邻木条后还留着接缝');
});

test('网格：凹角被标成凹角，平接的棱不参与倒角', () => {
  // 三个体素排成 L 形，第四个体素压在拐角上方
  const level = {
    index: 1,
    size: 4,
    pieces: [piece(1, 'x', [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 1]])],
  };
  const faces = collectFaces(viewOf(level));
  // 体素 (1,0,0) 的顶面：朝 -x 的棱与自己的体素平接，朝 +y 的棱挨着上方的体素，是凹角
  const top = faces.find((f) => f.cell.x === 1 && f.cell.y === 0 && f.cell.z === 0 && f.axis === 'z' && f.dir === 1);
  assert.ok(top !== undefined);
  assert.deepEqual(Array.from(top.edges), [0, 1, 1, 2]);

  // 凹角由另一根木条形成时同样处理
  const mixed = {
    index: 1,
    size: 4,
    pieces: [lineX(1, 0, 0, 0, 1), piece(2, 'y', [[1, 1, 1]])],
  };
  const mixedTop = collectFaces(viewOf(mixed)).find(
    (f) => f.pieceId === 1 && f.cell.x === 1 && f.axis === 'z' && f.dir === 1,
  );
  assert.deepEqual(Array.from(mixedTop.edges), [0, 1, 1, 2]);
});

test('网格：位移中的木条带着位移走，整数位移时仍按接触面剔除', () => {
  // 1 号木条沿 x 滑出 2 格，仍有两个体素与 2 号木条贴在一起
  const aligned = collectFaces(viewOf(TOUCHING, { poses: new Map([[1, { offset: 2, alpha: 1 }]]) }));
  const moved = aligned.filter((f) => f.pieceId === 1);
  assert.equal(moved.length, 16);
  const xs = moved.flatMap((f) => f.corners.map((c) => c.x));
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [2, 6]);

  // 位移带小数时不再按体素对齐，所有外表面都画出来
  const sliding = collectFaces(viewOf(TOUCHING, { poses: new Map([[1, { offset: 0.5, alpha: 0.6 }]]) }));
  const slidingMoved = sliding.filter((f) => f.pieceId === 1);
  assert.equal(slidingMoved.length, 18);
  const slidingXs = slidingMoved.flatMap((f) => f.corners.map((c) => c.x));
  assert.deepEqual([Math.min(...slidingXs), Math.max(...slidingXs)], [0.5, 4.5]);
  // 滑出的木条不再压住 2 号木条，2 号木条朝 -y 的面重新出现
  assert.ok(sliding.some((f) => f.pieceId === 2 && f.axis === 'y' && f.dir === -1));
});

test('网格：按木条分段，起点连续，透明木条带上不透明度', () => {
  const mesh = buildMesh(
    viewOf(TOUCHING, {
      removed: new Set([2]),
      poses: new Map([[1, { offset: 1, alpha: 0.4 }]]),
    }),
  );
  assert.equal(mesh.ranges.length, 1);
  assert.equal(mesh.ranges[0].pieceId, 1);
  assert.equal(mesh.ranges[0].start, 0);
  assert.equal(mesh.ranges[0].count, 18 * VERTICES_PER_FACE);
  assert.equal(mesh.ranges[0].alpha, 0.4);
  assert.equal(mesh.data.length, mesh.ranges[0].count * FLOATS_PER_VERTEX);

  const both = buildMesh(viewOf(TOUCHING));
  assert.deepEqual(
    both.ranges.map((r) => [r.pieceId, r.start, r.count, r.alpha]),
    [
      [1, 0, 14 * VERTICES_PER_FACE, 1],
      [2, 14 * VERTICES_PER_FACE, 14 * VERTICES_PER_FACE, 1],
    ],
  );
});

test('网格：同样的状态生成完全相同的数据', () => {
  const v = viewOf(BURR_LEVELS[7], { poses: new Map([[1, { offset: 1.5, alpha: 0.5 }]]) });
  const a = buildMesh(v);
  const b = buildMesh(v);
  assert.deepEqual(Array.from(a.data), Array.from(b.data));
  assert.deepEqual(
    a.faces.map((f) => [f.pieceId, f.cell, f.axis, f.dir, f.corners, f.edges]),
    b.faces.map((f) => [f.pieceId, f.cell, f.axis, f.dir, f.corners, f.edges]),
  );
});

test('网格：真实关卡里没有木条内部的面，也没有被静止木条盖住的面', () => {
  const levels = [BURR_LEVELS[0], BURR_LEVELS[60], BURR_LEVELS[120], BURR_LEVELS[BURR_LEVELS.length - 1]];
  for (const level of levels) {
    const v = viewOf(level);
    const faces = collectFaces(v);
    assert.ok(faces.length > 0);
    const all = new Set();
    for (const p of level.pieces) for (const c of p.cells) all.add(`${c.x},${c.y},${c.z}`);
    for (const face of faces) {
      const own = level.pieces.find((p) => p.id === face.pieceId);
      const ownKeys = new Set(own.cells.map((c) => `${c.x},${c.y},${c.z}`));
      const front = frontKey(face);
      assert.ok(!ownKeys.has(front), '画出了木条内部的面');
      assert.ok(!all.has(front), '画出了被其他木条盖住的面');
    }
  }
});

test('拾取：点到哪根木条就是哪根，上方的木条挡住下面的', () => {
  const v = viewOf(STACKED);
  const above = createCamera();
  const top = project({ x: 1.5, y: 1.5, z: 2 }, above, v.size, VP);
  assert.deepEqual(pickPiece(v, above, v.size, VP, top.x, top.y), {
    pieceId: 2,
    cell: { x: 1, y: 1, z: 1 },
    dir: -1,
  });

  // 从下方看，点到的是下面那根木条的底面
  const below = { yaw: rad(35), pitch: rad(-30), zoom: 1 };
  const bottom = project({ x: 1.5, y: 1.5, z: 0 }, below, v.size, VP);
  assert.deepEqual(pickPiece(v, below, v.size, VP, bottom.x, bottom.y), {
    pieceId: 1,
    cell: { x: 1, y: 1, z: 0 },
    dir: -1,
  });
});

test('拾取：点到空白处返回 null', () => {
  const v = viewOf(BURR_LEVELS[0]);
  assert.equal(pickPiece(v, createCamera(), v.size, VP, 4, 4), null);
  assert.equal(pickPiece(v, createCamera(), v.size, VP, 396, 396), null);
  assert.equal(pickPiece(v, createCamera(), v.size, VP, VP.cx, 20), null);
  assert.equal(pickPiece(v, createCamera(), v.size, VP, VP.cx, 380), null);
});

test('拾取：几乎淡出的木条不参与拾取', () => {
  const v = viewOf(STACKED, { poses: new Map([[2, { offset: 0, alpha: 0.02 }]]) });
  const top = project({ x: 1.5, y: 1.5, z: 2 }, createCamera(), v.size, VP);
  // 视线穿过看不见的木条后没有别的木条可点
  assert.equal(pickPiece(v, createCamera(), v.size, VP, top.x, top.y), null);
  // 还看得见时仍然点得中
  const visible = viewOf(STACKED, { poses: new Map([[2, { offset: 0, alpha: 0.5 }]]) });
  assert.equal(pickPiece(visible, createCamera(), v.size, VP, top.x, top.y)?.pieceId, 2);
});

test('拾取：命中体素靠近哪一端就朝哪一端抽', () => {
  const level = BURR_LEVELS[0];
  const piece6 = level.pieces.find((p) => p.cells.length === 4 * level.size) ?? level.pieces[0];
  const along = piece6.cells.map((c) => c[piece6.axis]);
  const min = Math.min(...along);
  const max = Math.max(...along);
  const cell = (t) => piece6.cells.find((c) => c[piece6.axis] === t);
  assert.equal(pullDirection(piece6, cell(max)), 1);
  assert.equal(pullDirection(piece6, cell(min)), -1);
  const mid = (min + max) / 2;
  assert.equal(pullDirection(piece6, cell(Math.ceil(mid))), 1);
  assert.equal(pullDirection(piece6, cell(Math.floor(mid))), -1);

  const bar = lineX(1, 0, 0, 0, 3);
  assert.equal(pullDirection(bar, { x: 0, y: 0, z: 0 }), -1);
  assert.equal(pullDirection(bar, { x: 1, y: 0, z: 0 }), -1);
  assert.equal(pullDirection(bar, { x: 2, y: 0, z: 0 }), 1);
  assert.equal(pullDirection(bar, { x: 3, y: 0, z: 0 }), 1);
});

test('拾取：与逐体素求交的结果一致（真实关卡，多个视角，含已移除和滑出中的木条）', () => {
  const level = BURR_LEVELS[0];
  const scenarios = [
    viewOf(level),
    viewOf(level, { removed: new Set([level.pieces[0].id]) }),
    viewOf(level, {
      poses: new Map([[level.pieces[2].id, { offset: 1.5, alpha: 0.5 }]]),
      removed: new Set([level.pieces[1].id]),
    }),
  ];
  const cameras = [
    createCamera(),
    { yaw: rad(125), pitch: rad(-45), zoom: 1.25 },
    { yaw: rad(250), pitch: rad(70), zoom: 0.8 },
    { yaw: rad(10), pitch: rad(15), zoom: 1.5 },
  ];

  let hits = 0;
  let misses = 0;
  for (const v of scenarios) {
    for (const camera of cameras) {
      for (let gy = 70; gy <= 330; gy += 12.3) {
        for (let gx = 70; gx <= 330; gx += 12.3) {
          const x = gx + 0.0137;
          const y = gy + 0.0071;
          const picked = pickPiece(v, camera, v.size, VP, x, y);
          const expected = voxelHit(v, camera, x, y);
          if (expected === null) {
            assert.equal(picked, null, `(${x}, ${y}) 应为空白`);
            misses++;
            continue;
          }
          assert.ok(picked !== null, `(${x}, ${y}) 应点中 ${expected.pieceId} 号木条`);
          assert.equal(picked.pieceId, expected.pieceId, `(${x}, ${y}) 点中的木条不对`);
          assert.deepEqual(picked.cell, expected.cell, `(${x}, ${y}) 点中的体素不对`);
          const piece = v.pieces.find((p) => p.id === expected.pieceId);
          assert.equal(picked.dir, pullDirection(piece, expected.cell));
          hits++;
        }
      }
    }
  }
  assert.ok(hits > 1000, `命中样本太少：${hits}`);
  assert.ok(misses > 1000, `空白样本太少：${misses}`);
});

test('木色：至少 6 种互不相同的颜色，按木条编号取模', () => {
  assert.ok(PIECE_COLORS.length >= 6);
  for (const color of PIECE_COLORS) assert.match(color, /^#[0-9a-f]{6}$/);
  assert.equal(new Set(PIECE_COLORS).size, PIECE_COLORS.length);
  assert.equal(pieceColor(1), PIECE_COLORS[1 % PIECE_COLORS.length]);
  assert.equal(pieceColor(PIECE_COLORS.length), PIECE_COLORS[0]);
  assert.equal(pieceColor(PIECE_COLORS.length + 3), PIECE_COLORS[3]);
});

test('木条范围：返回体素的最小角与最大角', () => {
  const p = piece(1, 'x', [[1, 2, 0], [3, 2, 1], [2, 4, 0]]);
  assert.deepEqual(pieceBounds(p), { min: { x: 1, y: 2, z: 0 }, max: { x: 3, y: 4, z: 1 } });
});

/** 记录绘制调用的假画布 */
function fakeCtx() {
  const calls = [];
  return {
    calls,
    ctx: {
      globalAlpha: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      strokeStyle: '',
      fillStyle: '',
      save() {
        calls.push(['save']);
      },
      restore() {
        calls.push(['restore']);
      },
      beginPath() {
        calls.push(['beginPath']);
      },
      moveTo(x, y) {
        calls.push(['moveTo', x, y]);
      },
      lineTo(x, y) {
        calls.push(['lineTo', x, y]);
      },
      closePath() {
        calls.push(['closePath']);
      },
      stroke() {
        calls.push(['stroke']);
      },
      fill() {
        calls.push(['fill']);
      },
    },
  };
}

test('提示箭头：没有提示或木条已移除时不画', () => {
  const { ctx, calls } = fakeCtx();
  const v = viewOf(STACKED);
  drawHintArrow(ctx, v, createCamera(), VP);
  assert.equal(calls.length, 0);

  drawHintArrow(ctx, viewOf(STACKED, { hintId: 2, hintDir: 1, hintPulse: 1 }), createCamera(), VP);
  assert.ok(calls.length > 0);

  const { ctx: ctx2, calls: calls2 } = fakeCtx();
  drawHintArrow(
    ctx2,
    viewOf(STACKED, { hintId: 2, hintDir: 1, hintPulse: 1, removed: new Set([2]) }),
    createCamera(),
    VP,
  );
  assert.equal(calls2.length, 0);
});

test('提示箭头：展开视图里木条错开时，箭头跟着木条走', () => {
  const level = { index: 1, size: 4, pieces: [lineX(1, 1, 1)] };
  const camera = createCamera();
  const startOf = (offset) => project({ x: 4.12 + offset, y: 1.5, z: 1.5 }, camera, level.size, VP);

  const { ctx, calls } = fakeCtx();
  const moved = viewOf(level, {
    hintId: 1,
    hintDir: 1,
    hintPulse: 0.5,
    poses: new Map([[1, { offset: 1.5, alpha: 1 }]]),
  });
  drawHintArrow(ctx, moved, camera, VP);
  const a = startOf(1.5);
  const moves = calls.filter((c) => c[0] === 'moveTo');
  near(moves[0][1], a.x, 1e-9);
  near(moves[0][2], a.y, 1e-9);
});

test('提示箭头：从木条朝向抽出方向的一端出发，沿抽出方向伸出', () => {
  const level = { index: 1, size: 4, pieces: [lineX(1, 1, 1)] };
  for (const dir of [1, -1]) {
    const { ctx, calls } = fakeCtx();
    const camera = createCamera();
    const v = viewOf(level, { hintId: 1, hintDir: dir, hintPulse: 0.5 });
    drawHintArrow(ctx, v, camera, VP);

    const start = { x: dir > 0 ? 4.12 : -0.12, y: 1.5, z: 1.5 };
    const end = { x: start.x + dir * 1.25, y: 1.5, z: 1.5 };
    const a = project(start, camera, v.size, VP);
    const b = project(end, camera, v.size, VP);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const width = Math.max(2, VP.scale * 0.2 * camera.zoom);
    const head = width * 2.6;

    const moves = calls.filter((c) => c[0] === 'moveTo');
    const line = calls.find((c) => c[0] === 'lineTo');
    // 第一笔是箭杆：从起点出发，指向箭头
    near(moves[0][1], a.x, 1e-9);
    near(moves[0][2], a.y, 1e-9);
    near(line[1], b.x - ((b.x - a.x) / len) * head * 0.6, 1e-9);
    near(line[2], b.y - ((b.y - a.y) / len) * head * 0.6, 1e-9);
    // 第二笔的起点是箭头尖，落在伸出方向上、超出箭杆终点
    const tip = moves[1];
    const along = ((tip[1] - a.x) * (b.x - a.x) + (tip[2] - a.y) * (b.y - a.y)) / len;
    assert.ok(along > len, '箭头尖没有落在伸出方向上');
    near(along, len + 1.8, 1e-9);
    assert.ok(ctx.globalAlpha > 0.6 && ctx.globalAlpha <= 1);
  }
});

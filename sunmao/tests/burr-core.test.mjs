import test from 'node:test';
import assert from 'node:assert/strict';
import { AXIS_VEC, axisCoord, cellKey } from '../build/luban/types.js';
import { Board } from '../build/luban/board.js';
import { solve } from '../build/luban/solver.js';
import { canonicalKey, findDuplicateLevels, validateLevel } from '../build/luban/validate.js';

/** 构造一个体素 */
const v = (x, y, z) => ({ x, y, z });

/** 按顺序给木条编号，并组装成一关 */
function level(size, pieces, index = 1) {
  return { index, size, pieces: pieces.map((p, i) => ({ id: i + 1, axis: p.axis, cells: p.cells })) };
}

/**
 * 生成一根方木条：沿 axis 轴从 lo 到 hi，
 * c1、c2 是另外两个轴上的坐标（x 轴对应 y、z，y 轴对应 x、z，z 轴对应 x、y）
 */
function bar(axis, lo, hi, c1, c2) {
  const cells = [];
  for (let t = lo; t <= hi; t++) {
    for (const u of c1) {
      for (const w of c2) {
        if (axis === 'x') cells.push(v(t, u, w));
        else if (axis === 'y') cells.push(v(u, t, w));
        else cells.push(v(u, w, t));
      }
    }
  }
  return cells;
}

/**
 * 两根互相咬合的方木条：木条 1 沿 x 轴，木条 2 沿 y 轴并嵌在木条 1 的缺口里。
 * 木条 1 能直接抽出，木条 2 两端都被木条 1 挡住。
 */
function chainLevel() {
  const p1 = bar('x', 0, 3, [1, 2], [1, 2]);
  const p2 = [];
  for (let y = 0; y <= 3; y++) {
    for (const x of [1, 2]) {
      for (const z of [0, 1]) {
        // 木条 1 占据 y 为 1、2 且 z 为 1、2 的位置，木条 2 在那里挖掉缺口
        if ((y === 1 || y === 2) && z === 1) continue;
        p2.push(v(x, y, z));
      }
    }
  }
  return { index: 1, size: 4, pieces: [{ id: 1, axis: 'x', cells: p1 }, { id: 2, axis: 'y', cells: p2 }] };
}

/** 两根交叉的木条互相锁死：谁也抽不出去 */
function lockLevel() {
  const a = [v(0, 1, 1), v(0, 1, 2), v(1, 1, 1), v(2, 1, 1), v(2, 2, 1), v(3, 1, 1), v(3, 1, 2)];
  const b = [v(2, 0, 1), v(1, 0, 2), v(2, 0, 2), v(1, 1, 2), v(2, 1, 2), v(2, 2, 2), v(2, 3, 2), v(2, 3, 1)];
  return { index: 1, size: 4, pieces: [{ id: 1, axis: 'x', cells: a }, { id: 2, axis: 'y', cells: b }] };
}

/** 对关卡做一次立方体对称变换：perm 是轴的排列，sign 是各轴是否取反，之后整体平移到网格内 */
function transform(lv, perm, sign) {
  const AXES = ['x', 'y', 'z'];
  const moved = lv.pieces.map((p) => {
    const axis = AXES[perm.indexOf(AXES.indexOf(p.axis))];
    const cells = p.cells.map((c) => {
      const coords = [c.x, c.y, c.z];
      return v(sign[0] * coords[perm[0]], sign[1] * coords[perm[1]], sign[2] * coords[perm[2]]);
    });
    return { id: p.id, axis, cells };
  });
  const min = [Infinity, Infinity, Infinity];
  for (const p of moved) {
    for (const c of p.cells) {
      const coords = [c.x, c.y, c.z];
      for (let i = 0; i < 3; i++) min[i] = Math.min(min[i], coords[i]);
    }
  }
  const pieces = moved.map((p) => ({
    id: p.id,
    axis: p.axis,
    cells: p.cells.map((c) => v(c.x - min[0], c.y - min[1], c.z - min[2])),
  }));
  return { index: lv.index, size: lv.size, pieces };
}

test('types 的工具函数', () => {
  assert.deepEqual(AXIS_VEC, {
    x: { x: 1, y: 0, z: 0 },
    y: { x: 0, y: 1, z: 0 },
    z: { x: 0, y: 0, z: 1 },
  });
  assert.equal(axisCoord(v(1, 2, 3), 'x'), 1);
  assert.equal(axisCoord(v(1, 2, 3), 'y'), 2);
  assert.equal(axisCoord(v(1, 2, 3), 'z'), 3);
  assert.equal(cellKey(1, 2, 3), '1,2,3');
});

test('路径畅通的木条朝两端都能抽出，slide 等于整根木条完全离开网格所需的单位数', () => {
  const b = new Board(level(4, [
    { axis: 'x', cells: [v(1, 0, 0), v(2, 0, 0)] },
    { axis: 'z', cells: [v(3, 3, 0), v(3, 3, 1)] },
  ]));
  // 朝正端：size - 最小坐标；朝负端：最大坐标 + 1
  assert.deepEqual(b.pullResult(1, 1), { ok: true, slide: 3, blockedBy: [] });
  assert.deepEqual(b.pullResult(1, -1), { ok: true, slide: 3, blockedBy: [] });
  assert.deepEqual(b.pullResult(2, 1), { ok: true, slide: 4, blockedBy: [] });
  assert.deepEqual(b.pullResult(2, -1), { ok: true, slide: 2, blockedBy: [] });
  assert.equal(b.canPull(1, 1), true);
  assert.equal(b.isPullable(2), true);
});

test('被挡住时 slide 等于滑到阻挡物之前的单位数', () => {
  const b = new Board(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(1, 0, 0)] }, // 前端在 x=1
    { axis: 'z', cells: [v(3, 0, 0), v(3, 0, 1)] }, // 阻挡物在 x=3
  ]));
  assert.deepEqual(b.pullResult(1, 1), { ok: false, slide: 1, blockedBy: [2] }); // 前端停在 x=2
  assert.deepEqual(b.pullResult(1, -1), { ok: true, slide: 2, blockedBy: [] });
  assert.equal(b.canPull(1, 1), false);
  assert.equal(b.isPullable(1), true);
});

test('前端紧贴阻挡物时 slide 为 0', () => {
  const b = new Board(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(1, 0, 0)] },
    { axis: 'z', cells: [v(2, 0, 0), v(2, 0, 1)] },
  ]));
  assert.deepEqual(b.pullResult(1, 1), { ok: false, slide: 0, blockedBy: [2] });
});

test('被挡住时给出挡在路径上的全部木条', () => {
  const b = new Board(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(1, 0, 0), v(0, 1, 0), v(1, 1, 0)] },
    { axis: 'z', cells: [v(2, 0, 0), v(2, 0, 1)] },
    { axis: 'y', cells: [v(2, 1, 0), v(2, 2, 0)] },
  ]));
  // 2 号和 3 号同时挡在滑 1 格后的位置上
  assert.deepEqual(b.pullResult(1, 1), { ok: false, slide: 0, blockedBy: [2, 3] });
  // 移走 2 号之后，3 号仍然挡着
  assert.equal(b.remove(2, 1), true);
  assert.deepEqual(b.pullResult(1, 1), { ok: false, slide: 0, blockedBy: [3] });
});

test('木条自身的体素不构成阻挡', () => {
  const b = new Board(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(2, 0, 0)] }, // 中间挖掉一格
    { axis: 'y', cells: [v(1, 1, 0), v(1, 2, 0), v(1, 3, 0)] },
  ]));
  assert.deepEqual(b.pullResult(1, 1), { ok: true, slide: 4, blockedBy: [] });
  assert.deepEqual(b.pullResult(1, -1), { ok: true, slide: 3, blockedBy: [] });
  assert.deepEqual(b.pullResult(2, 1), { ok: true, slide: 3, blockedBy: [] });
  assert.deepEqual(b.pullResult(2, -1), { ok: true, slide: 4, blockedBy: [] });
});

test('网格之外不构成阻挡', () => {
  const b = new Board(level(4, [
    { axis: 'x', cells: [v(2, 0, 0), v(3, 0, 0)] }, // 贴着正端边缘
    { axis: 'x', cells: [v(0, 1, 0), v(1, 1, 0)] }, // 贴着负端边缘
  ]));
  assert.deepEqual(b.pullResult(1, 1), { ok: true, slide: 2, blockedBy: [] });
  assert.deepEqual(b.pullResult(1, -1), { ok: true, slide: 4, blockedBy: [] });
  assert.deepEqual(b.pullResult(2, -1), { ok: true, slide: 2, blockedBy: [] });
  assert.deepEqual(b.pullResult(2, 1), { ok: true, slide: 4, blockedBy: [] });
});

test('不在滑动路径上的木条不构成阻挡', () => {
  const b = new Board(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(1, 0, 0)] }, // 路径在 y=0、z=0
    { axis: 'y', cells: [v(3, 1, 0), v(3, 2, 0)] }, // 位于 y=1、2
  ]));
  assert.deepEqual(b.pullResult(1, 1), { ok: true, slide: 4, blockedBy: [] });
});

test('尾部体素在木条头部滑出网格之后才撞上其他木条时，仍然算被挡住', () => {
  const b = new Board(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(3, 0, 0)] }, // 头部在 x=3，滑 1 格就出网格
    { axis: 'z', cells: [v(2, 0, 0), v(2, 0, 1)] }, // 尾部滑 2 格后撞上它
  ]));
  assert.deepEqual(b.pullResult(1, 1), { ok: false, slide: 1, blockedBy: [2] });
});

test('移除阻挡物后木条解锁，被挡住的木条无法移除', () => {
  const b = new Board(chainLevel());
  assert.deepEqual(b.pullable(), [{ id: 1, dir: 1 }]);
  assert.equal(b.canPull(2, 1), false);
  assert.equal(b.canPull(2, -1), false);
  assert.equal(b.remove(2, 1), false);
  assert.equal(b.isRemoved(2), false);
  assert.equal(b.remove(1, 1), true);
  assert.equal(b.canPull(2, 1), true);
  assert.equal(b.canPull(2, -1), true);
  assert.deepEqual(b.pullable(), [{ id: 2, dir: 1 }]);
});

test('remove 只能移除朝指定方向能抽出的木条', () => {
  const b = new Board(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(1, 0, 0)] },
    { axis: 'z', cells: [v(2, 0, 0), v(2, 0, 1)] },
  ]));
  assert.equal(b.canPull(1, -1), true);
  assert.equal(b.canPull(1, 1), false);
  assert.equal(b.remove(1, 1), false);
  assert.equal(b.isRemoved(1), false);
  assert.equal(b.remove(1, -1), true);
  assert.equal(b.isRemoved(1), true);
});

test('撤销把最近一次移除的木条放回原位，并恢复它构成的阻挡', () => {
  const b = new Board(chainLevel());
  b.remove(1, 1);
  b.remove(2, 1);
  assert.equal(b.isClear(), true);
  assert.equal(b.undo(), 2);
  assert.equal(b.isRemoved(2), false);
  assert.equal(b.canPull(2, 1), true); // 木条 1 仍然处于移除状态
  assert.equal(b.undo(), 1);
  assert.equal(b.isRemoved(1), false);
  assert.equal(b.canPull(2, 1), false); // 木条 1 放回后重新构成阻挡
  assert.equal(b.undo(), null);
  assert.equal(b.isInitial(), true);
});

test('重置恢复初始布局', () => {
  const b = new Board(chainLevel());
  b.remove(1, 1);
  b.remove(2, 1);
  assert.equal(b.isClear(), true);
  b.reset();
  assert.equal(b.isClear(), false);
  assert.equal(b.isInitial(), true);
  assert.deepEqual([...b.removedIds], []);
  assert.deepEqual(b.pullable(), [{ id: 1, dir: 1 }]);
});

test('isClear 只有在全部木条被移除后才为 true', () => {
  const b = new Board(chainLevel());
  assert.equal(b.isClear(), false);
  b.remove(1, 1);
  assert.equal(b.isClear(), false);
  b.remove(2, 1);
  assert.equal(b.isClear(), true);
});

test('pieceAt 返回体素上的木条，木条被移除后返回 null', () => {
  const b = new Board(chainLevel());
  assert.equal(b.size, 4);
  assert.equal(b.pieces.length, 2);
  assert.equal(b.pieceAt(0, 1, 1).id, 1);
  assert.equal(b.pieceAt(1, 0, 1).id, 2);
  assert.equal(b.pieceAt(0, 0, 0), null);
  b.remove(1, 1);
  assert.equal(b.pieceAt(0, 1, 1), null);
  assert.deepEqual([...b.removedIds], [1]);
});

test('传入不存在的编号或操作已移除的木条时，不做任何处理', () => {
  const b = new Board(chainLevel());
  assert.deepEqual(b.pullResult(99, 1), { ok: false, slide: 0, blockedBy: [] });
  assert.equal(b.isPullable(99), false);
  assert.equal(b.remove(1, 1), true);
  assert.deepEqual(b.pullResult(1, 1), { ok: false, slide: 0, blockedBy: [] });
  assert.equal(b.canPull(1, -1), false);
  assert.equal(b.remove(1, 1), false);
});

test('求解器：有先后依赖的关卡有解，轮数等于依赖的层数', () => {
  assert.deepEqual(solve(chainLevel()), { solvable: true, initialPullable: 1, rounds: 2 });
});

test('求解器：互相锁死的两根木条无解', () => {
  const b = new Board(lockLevel());
  for (const id of [1, 2]) {
    assert.deepEqual(b.pullResult(id, 1), { ok: false, slide: 0, blockedBy: [id === 1 ? 2 : 1] });
    assert.deepEqual(b.pullResult(id, -1), { ok: false, slide: 0, blockedBy: [id === 1 ? 2 : 1] });
  }
  assert.deepEqual(solve(lockLevel()), { solvable: false, initialPullable: 0, rounds: 0 });
});

test('求解器：全部木条开局就能抽出时只需要 1 轮', () => {
  const r = solve(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(1, 0, 0)] },
    { axis: 'y', cells: [v(3, 1, 0), v(3, 2, 0)] },
  ]));
  assert.deepEqual(r, { solvable: true, initialPullable: 2, rounds: 1 });
});

test('validateLevel 对合法关卡返回空数组', () => {
  assert.deepEqual(validateLevel(chainLevel()), []);
});

test('validateLevel 发现越出网格', () => {
  const issues = validateLevel(level(4, [{ axis: 'x', cells: [v(3, 0, 0), v(4, 0, 0)] }]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /越出网格/);
});

test('validateLevel 发现重叠', () => {
  const issues = validateLevel(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(1, 0, 0), v(2, 0, 0)] },
    { axis: 'y', cells: [v(1, 0, 0), v(1, 1, 0)] },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /重叠/);
});

test('validateLevel 发现不连通', () => {
  const issues = validateLevel(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(1, 0, 0), v(3, 0, 0), v(3, 1, 0)] },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /不连通/);
});

test('validateLevel 发现截面不在同一个 2×2 区域内', () => {
  const issues = validateLevel(level(4, [
    { axis: 'x', cells: [v(0, 0, 0), v(0, 1, 0), v(0, 2, 0), v(1, 0, 0), v(1, 1, 0), v(1, 2, 0)] },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /截面/);
});

test('validateLevel 发现被完全封闭的空腔', () => {
  // 两根木条把 (1,1,1) 的 6 个邻格全部占住，中心成了封闭空腔
  const issues = validateLevel(level(3, [
    { axis: 'x', cells: [v(0, 1, 1), v(0, 1, 2), v(1, 1, 2), v(2, 1, 2), v(2, 1, 1)] },
    { axis: 'y', cells: [v(1, 0, 1), v(1, 0, 0), v(1, 1, 0), v(1, 2, 0), v(1, 2, 1)] },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /空腔/);
});

test('validateLevel 发现木条编号重复', () => {
  const issues = validateLevel({
    index: 1,
    size: 4,
    pieces: [
      { id: 1, axis: 'x', cells: [v(0, 0, 0), v(1, 0, 0)] },
      { id: 1, axis: 'x', cells: [v(0, 2, 0), v(1, 2, 0)] },
    ],
  });
  assert.equal(issues.length, 1);
  assert.match(issues[0], /编号 1 重复/);
});

test('validateLevel 发现网格边长不合法', () => {
  const issues = validateLevel(level(1, [{ axis: 'x', cells: [v(0, 0, 0)] }]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /网格边长/);
});

test('canonicalKey 在旋转与镜像下不变', () => {
  const base = chainLevel();
  const key = canonicalKey(base);
  assert.equal(canonicalKey(transform(base, [1, 0, 2], [1, 1, 1])), key); // 交换 x、y 轴
  assert.equal(canonicalKey(transform(base, [1, 2, 0], [1, 1, 1])), key); // 三个轴轮换
  assert.equal(canonicalKey(transform(base, [0, 1, 2], [-1, 1, 1])), key); // 镜像
  assert.equal(canonicalKey(transform(base, [2, 0, 1], [-1, 1, -1])), key); // 旋转加镜像
});

test('canonicalKey 不受整体平移与木条编号影响', () => {
  const base = chainLevel();
  const shifted = {
    index: 2,
    size: 6,
    pieces: base.pieces.map((p) => ({
      id: p.id,
      axis: p.axis,
      cells: p.cells.map((c) => v(c.x + 1, c.y + 1, c.z + 1)),
    })),
  };
  assert.equal(canonicalKey(shifted), canonicalKey(base));
  const renumbered = {
    index: 1,
    size: base.size,
    pieces: base.pieces.map((p) => ({ id: 100 - p.id, axis: p.axis, cells: p.cells })),
  };
  assert.equal(canonicalKey(renumbered), canonicalKey(base));
});

test('canonicalKey 能区分不同的锁', () => {
  assert.notEqual(canonicalKey(chainLevel()), canonicalKey(lockLevel()));
  // 同一块 2×2 薄板，长轴在板面内与垂直于板面是不同的锁
  const cells = [v(0, 0, 0), v(1, 0, 0), v(0, 1, 0), v(1, 1, 0)];
  assert.notEqual(
    canonicalKey({ index: 1, size: 4, pieces: [{ id: 1, axis: 'x', cells }] }),
    canonicalKey({ index: 1, size: 4, pieces: [{ id: 1, axis: 'z', cells }] }),
  );
});

test('findDuplicateLevels 按规范形式找出互相重复的关卡', () => {
  const base = chainLevel();
  const levels = [
    { ...base, index: 1 },
    { ...transform(base, [1, 0, 2], [1, 1, 1]), index: 2 },
    // 单独一根木条，与其他关卡都不重复
    { index: 3, size: 4, pieces: [{ id: 1, axis: 'x', cells: bar('x', 0, 3, [0, 1], [0, 1]) }] },
    { ...transform(base, [0, 1, 2], [-1, 1, 1]), index: 4 },
    { ...lockLevel(), index: 5 },
    { ...lockLevel(), index: 6 },
  ];
  assert.deepEqual(findDuplicateLevels(levels), [1, 2, 4, 5, 6]);
  assert.deepEqual(findDuplicateLevels([{ ...base, index: 1 }, { ...lockLevel(), index: 2 }]), []);
});

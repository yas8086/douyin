# 榫卯工坊浏览器原型 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做一个在浏览器里可以玩的单机益智解谜原型，玩家按正确顺序把台面上的木条全部抽出。

**Architecture:** 解谜规则放在 `src/core`，不依赖任何浏览器接口，编译后可以直接在 Node 中测试。绘制、动画和输入分别放在 `src/render` 和 `src/ui`，由 `src/main.ts` 串联。编译产物是浏览器原生的 ES 模块，由 `index.html` 直接加载。

**Tech Stack:** TypeScript 5.4、Canvas 2D、Node 自带的 `node:test`、npm、Python 的 `http.server`。

## Global Constraints

- 只有一个开发依赖：TypeScript 编译器，版本 `~5.4.5`。没有运行时依赖，不使用打包工具。
- `package.json` 把项目声明为 ES 模块（`"type": "module"`）。
- 测试只使用 Node 自带的 `node:test` 和 `node:assert/strict`，不引入测试框架。
- `src/core` 目录不导入任何浏览器接口，可以在 Node 中单独运行。
- 画布逻辑尺寸为 360 × 640，宽高比 9:16，竖屏；在电脑浏览器里按窗口等比缩放并居中显示。
- 木条长度为 1 到 4 格，抽出方向必须与木条长轴方向一致。
- 星级规则：失误 0 次为 3 星，1 到 2 次为 2 星，3 次及以上为 1 星。
- 原型包含 10 关，木条数量依次为 4、5、6、7、8、9、10、11、13、14。
- 不包含：抖音小游戏平台适配、广告、内购、软著和备案、楔子和卡榫等特殊机关、音效。
- 源码中相对导入的路径必须带 `.js` 扩展名，例如 `./types.js`，这样编译后的模块能被浏览器和 Node 以相同方式加载。
- 所有命令都在项目根目录 `/home/hex/Projects/douyin` 运行。
- 环境：Node 18.19.1、npm 9.2.0、Firefox。
- git 提交身份已在仓库本地配置为 `yas8086 <yas8086@qq.com>`，提交时不需要再设置。
- 用户界面中的文字使用中文。

---

### Task 1: 数据类型与项目脚手架

**Files:**
- Create: `tests/types.test.mjs`
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.gitignore`
- Create: `index.html`
- Create: `src/core/types.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `types.ts` 导出类型 `Dir`、`Point`、`Rect`、`PieceDef`、`LevelDef`
  - `types.ts` 导出常量 `DIR_VEC: Record<Dir, Point>`
  - `types.ts` 导出函数 `pieceCells(p: PieceDef): Point[]`
  - `npm run build` 编译到 `build/`
  - `npm test` 先编译，再运行 `tests/*.test.mjs` 中全部测试

- [ ] **Step 1: 写失败的测试**

创建 `tests/types.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { DIR_VEC, pieceCells } from '../build/core/types.js';

test('横向木条占据同一行的连续格子', () => {
  const cells = pieceCells({ id: 1, x: 2, y: 3, length: 3, horizontal: true, pull: 'right' });
  assert.deepEqual(cells, [{ x: 2, y: 3 }, { x: 3, y: 3 }, { x: 4, y: 3 }]);
});

test('纵向木条占据同一列的连续格子', () => {
  const cells = pieceCells({ id: 1, x: 2, y: 3, length: 3, horizontal: false, pull: 'up' });
  assert.deepEqual(cells, [{ x: 2, y: 3 }, { x: 2, y: 4 }, { x: 2, y: 5 }]);
});

test('四个抽出方向的格子增量', () => {
  assert.deepEqual(DIR_VEC.up, { x: 0, y: -1 });
  assert.deepEqual(DIR_VEC.down, { x: 0, y: 1 });
  assert.deepEqual(DIR_VEC.left, { x: -1, y: 0 });
  assert.deepEqual(DIR_VEC.right, { x: 1, y: 0 });
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `node --test tests/types.test.mjs`
Expected: FAIL，错误信息包含 `Cannot find module`，因为 `build/core/types.js` 还不存在。

- [ ] **Step 3: 创建项目配置和页面入口**

创建 `package.json`：

```json
{
  "name": "sunmao-workshop",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "tsc",
    "test": "tsc && node --test tests/*.test.mjs"
  },
  "devDependencies": {
    "typescript": "~5.4.5"
  }
}
```

创建 `tsconfig.json`：

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ES2020",
    "moduleResolution": "bundler",
    "rootDir": "src",
    "outDir": "build",
    "strict": true,
    "noEmitOnError": true,
    "sourceMap": true,
    "lib": ["ES2020", "DOM"]
  },
  "include": ["src"]
}
```

创建 `.gitignore`：

```
node_modules/
build/
```

创建 `index.html`：

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
  <title>榫卯工坊</title>
  <style>
    html,
    body {
      margin: 0;
      height: 100%;
      background: #2b2118;
    }
    body {
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    canvas {
      display: block;
      touch-action: none;
    }
  </style>
</head>
<body>
  <canvas id="game"></canvas>
  <script type="module" src="build/main.js"></script>
</body>
</html>
```

- [ ] **Step 4: 安装 TypeScript**

Run: `npm install`
Expected: 输出包含 `added`，没有 `error`。`package-lock.json` 和 `node_modules/` 被创建。

- [ ] **Step 5: 实现数据类型**

创建 `src/core/types.ts`：

```ts
/** 抽出方向 */
export type Dir = 'up' | 'down' | 'left' | 'right';

/** 坐标或偏移 */
export interface Point {
  x: number;
  y: number;
}

/** 矩形，x、y 为左上角的坐标 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 关卡数据中的一根木条 */
export interface PieceDef {
  /** 关卡内唯一的编号 */
  id: number;
  /** 起点格子的列坐标，从 0 开始 */
  x: number;
  /** 起点格子的行坐标，从 0 开始 */
  y: number;
  /** 长度，单位是格子数 */
  length: number;
  /** true 表示横向木条，false 表示纵向木条 */
  horizontal: boolean;
  /** 抽出方向 */
  pull: Dir;
}

/** 一关的数据 */
export interface LevelDef {
  /** 关卡序号，从 1 开始 */
  index: number;
  /** 网格边长 */
  size: number;
  /** 木条列表 */
  pieces: PieceDef[];
}

/** 各抽出方向上每走一步的格子增量 */
export const DIR_VEC: Record<Dir, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** 返回木条占据的全部格子 */
export function pieceCells(p: PieceDef): Point[] {
  const cells: Point[] = [];
  for (let i = 0; i < p.length; i++) {
    cells.push({ x: p.x + (p.horizontal ? i : 0), y: p.y + (p.horizontal ? 0 : i) });
  }
  return cells;
}
```

- [ ] **Step 6: 运行测试，确认通过**

此时 `src/main.ts` 还不存在，所以先创建一个空的 `src/main.ts`，让编译有输入文件。文件内容只有一行注释：

```ts
// 入口文件，在 Task 8 中实现
```

Run: `npm test`
Expected: 输出包含 `# tests 3`、`# pass 3`、`# fail 0`。

- [ ] **Step 7: 提交**

```bash
git add package.json package-lock.json tsconfig.json .gitignore index.html src/core/types.ts src/main.ts tests/types.test.mjs
git commit -m "搭建项目脚手架并定义关卡数据类型"
```

---

### Task 2: 台面状态与抽出判定

**Files:**
- Create: `tests/board.test.mjs`
- Create: `src/core/board.ts`

**Interfaces:**
- Consumes: Task 1 的 `Dir`、`DIR_VEC`、`LevelDef`、`PieceDef`、`Point`、`pieceCells`
- Produces:
  - `board.ts` 导出接口 `PullResult { ok: boolean; slide: number }`
  - `board.ts` 导出函数 `starsFor(mistakes: number): number`
  - `board.ts` 导出类 `Board`，构造参数为 `level: LevelDef`，成员如下：
    - `size: number`（只读属性）
    - `pieces: readonly PieceDef[]`（只读属性）
    - `removedIds: ReadonlySet<number>`（只读属性）
    - `pieceAt(x: number, y: number): PieceDef | null`
    - `isRemoved(id: number): boolean`
    - `pullResult(id: number): PullResult`
    - `canPull(id: number): boolean`
    - `remove(id: number): boolean`
    - `undo(): number | null`
    - `reset(): void`
    - `isInitial(): boolean`
    - `isClear(): boolean`
    - `pullableIds(): number[]`

- [ ] **Step 1: 写失败的测试**

创建 `tests/board.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { Board, starsFor } from '../build/core/board.js';

/** 按顺序给木条编号，并组装成一关 */
function level(size, pieces) {
  return { index: 1, size, pieces: pieces.map((p, i) => ({ ...p, id: i + 1 })) };
}

test('路径畅通的木条可以抽出，滑动格数等于完全离开网格所需的格数', () => {
  // 3 格长的横向木条从 x=0 向右抽，需要滑 6 格才能完全离开 6×6 网格
  const b = new Board(level(6, [{ x: 0, y: 0, length: 3, horizontal: true, pull: 'right' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 6 });
});

test('前端贴住网格边缘的木条只需滑动自身长度即可离开', () => {
  const b = new Board(level(6, [{ x: 3, y: 2, length: 3, horizontal: true, pull: 'right' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 3 });
});

test('木条自身占据的格子不构成阻挡', () => {
  const b = new Board(level(6, [{ x: 2, y: 1, length: 4, horizontal: false, pull: 'up' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 5 });
});

test('不在滑动路径上的木条不构成阻挡', () => {
  const b = new Board(level(6, [
    { x: 0, y: 2, length: 2, horizontal: true, pull: 'right' }, // 路径在第 2 行
    { x: 4, y: 3, length: 1, horizontal: false, pull: 'up' }, // 位于第 3 行
  ]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 6 });
});

test('路径上有木条时被挡住，滑到阻挡物的前一格', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' }, // 前端在 x=1
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' }, // 阻挡物在 x=4
  ]));
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 2 }); // 前端停在 x=3
});

test('前端紧贴阻挡物时滑动格数为 0', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' }, // 前端在 x=1
    { x: 2, y: 0, length: 1, horizontal: false, pull: 'up' }, // 阻挡物在 x=2
  ]));
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 0 });
});

test('移除阻挡物后木条可以抽出', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.equal(b.remove(2), true);
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 6 });
});

test('被挡住的木条无法移除', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 2, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.equal(b.remove(1), false);
  assert.equal(b.isRemoved(1), false);
});

test('撤销把最近一次移除的木条放回原位，并恢复它构成的阻挡', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  b.remove(2);
  b.remove(1);
  assert.equal(b.isClear(), true);
  assert.equal(b.undo(), 1);
  assert.equal(b.isRemoved(1), false);
  assert.equal(b.canPull(1), true); // 木条 2 仍然处于移除状态
  assert.equal(b.undo(), 2);
  assert.equal(b.canPull(1), false); // 木条 2 放回后重新构成阻挡
  assert.equal(b.undo(), null); // 已经恢复到初始布局
  assert.equal(b.isInitial(), true);
});

test('重开后恢复初始布局', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  b.remove(2);
  b.remove(1);
  assert.equal(b.isClear(), true);
  b.reset();
  assert.equal(b.isClear(), false);
  assert.equal(b.isInitial(), true);
  assert.deepEqual(b.pullableIds(), [2]);
});

test('pieceAt 返回格子上的木条，木条被移除后返回 null', () => {
  const b = new Board(level(6, [{ x: 0, y: 0, length: 2, horizontal: true, pull: 'right' }]));
  assert.equal(b.pieceAt(1, 0).id, 1);
  assert.equal(b.pieceAt(2, 0), null);
  b.remove(1);
  assert.equal(b.pieceAt(1, 0), null);
  assert.deepEqual([...b.removedIds], [1]);
});

test('星级按失误次数计算', () => {
  assert.equal(starsFor(0), 3);
  assert.equal(starsFor(1), 2);
  assert.equal(starsFor(2), 2);
  assert.equal(starsFor(3), 1);
  assert.equal(starsFor(9), 1);
});

test('向左抽出的木条路径畅通时可以抽出', () => {
  const b = new Board(level(6, [{ x: 1, y: 1, length: 3, horizontal: true, pull: 'left' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 4 });
});

test('向下抽出的木条路径畅通时可以抽出', () => {
  const b = new Board(level(6, [{ x: 1, y: 1, length: 3, horizontal: false, pull: 'down' }]));
  assert.deepEqual(b.pullResult(1), { ok: true, slide: 5 });
});

test('向左和向下抽出被挡住时，滑到阻挡物的前一格', () => {
  const b = new Board(level(6, [
    { x: 3, y: 2, length: 2, horizontal: true, pull: 'left' },
    { x: 1, y: 2, length: 1, horizontal: true, pull: 'left' },
    { x: 2, y: 0, length: 2, horizontal: false, pull: 'down' },
    { x: 2, y: 4, length: 1, horizontal: false, pull: 'down' },
  ]));
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 1 });
  assert.deepEqual(b.pullResult(3), { ok: false, slide: 2 });
});

test('阻挡物在网格边缘时木条被挡住', () => {
  const b = new Board(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 5, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 3 });
});

test('传入不存在的编号或操作已移除的木条时，不做任何处理', () => {
  const b = new Board(level(6, [{ x: 0, y: 0, length: 2, horizontal: true, pull: 'right' }]));
  assert.deepEqual(b.pullResult(99), { ok: false, slide: 0 });
  assert.equal(b.remove(1), true);
  assert.deepEqual(b.pullResult(1), { ok: false, slide: 0 });
  assert.equal(b.remove(1), false);
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `npm test`
Expected: FAIL，错误信息包含 `Cannot find module`，指向 `build/core/board.js`。

- [ ] **Step 3: 实现台面状态**

创建 `src/core/board.ts`：

```ts
import { DIR_VEC, pieceCells, type LevelDef, type PieceDef, type Point } from './types.js';

/** 抽出判定的结果 */
export interface PullResult {
  /** 为 true 表示路径畅通，木条可以完全滑出台面 */
  ok: boolean;
  /**
   * 木条沿抽出方向滑动的格数。
   * 路径畅通时是完全离开网格所需的格数；
   * 被挡住时是滑到阻挡物前一格所需的格数，可能为 0。
   */
  slide: number;
}

/** 按本关的失误次数计算星级 */
export function starsFor(mistakes: number): number {
  if (mistakes === 0) return 3;
  if (mistakes <= 2) return 2;
  return 1;
}

/**
 * 台面状态：木条的移除与放回，以及抽出判定。
 * 不依赖任何浏览器接口。
 */
export class Board {
  private readonly level: LevelDef;
  private readonly piecesById: Map<number, PieceDef> = new Map();
  /** 格子坐标到木条编号的映射，键为 "x,y" */
  private readonly owner: Map<string, number> = new Map();
  private readonly removed: Set<number> = new Set();
  /** 按移除先后顺序记录的木条编号，供撤销使用 */
  private readonly undoStack: number[] = [];

  constructor(level: LevelDef) {
    this.level = level;
    for (const p of level.pieces) {
      this.piecesById.set(p.id, p);
      for (const c of pieceCells(p)) {
        this.owner.set(`${c.x},${c.y}`, p.id);
      }
    }
  }

  /** 网格边长 */
  get size(): number {
    return this.level.size;
  }

  /** 本关的全部木条 */
  get pieces(): readonly PieceDef[] {
    return this.level.pieces;
  }

  /** 已移除木条的编号 */
  get removedIds(): ReadonlySet<number> {
    return this.removed;
  }

  /** 返回指定格子上的木条；格子为空或木条已被移除时返回 null */
  pieceAt(x: number, y: number): PieceDef | null {
    const id = this.owner.get(`${x},${y}`);
    if (id === undefined || this.removed.has(id)) return null;
    return this.piecesById.get(id) ?? null;
  }

  isRemoved(id: number): boolean {
    return this.removed.has(id);
  }

  /** 判断木条能否抽出，并给出滑动的格数 */
  pullResult(id: number): PullResult {
    const p = this.piecesById.get(id);
    if (p === undefined || this.removed.has(id)) return { ok: false, slide: 0 };

    const size = this.level.size;
    const { x: dx, y: dy } = DIR_VEC[p.pull];
    const back = p.length - 1;

    // 前端是木条沿抽出方向最靠前的一端
    // steps 是前端前方仍然位于网格内的格子数
    let front: Point;
    let steps: number;
    if (p.horizontal) {
      front = dx > 0 ? { x: p.x + back, y: p.y } : { x: p.x, y: p.y };
      steps = dx > 0 ? size - 1 - front.x : front.x;
    } else {
      front = dy > 0 ? { x: p.x, y: p.y + back } : { x: p.x, y: p.y };
      steps = dy > 0 ? size - 1 - front.y : front.y;
    }

    for (let k = 1; k <= steps; k++) {
      const blocker = this.owner.get(`${front.x + dx * k},${front.y + dy * k}`);
      if (blocker !== undefined && !this.removed.has(blocker)) {
        // 前端滑到阻挡物的前一格
        return { ok: false, slide: k - 1 };
      }
    }

    // 前端滑出网格需要 steps + 1 格，尾端还要再滑 back 格
    return { ok: true, slide: steps + p.length };
  }

  /** 木条能否抽出 */
  canPull(id: number): boolean {
    return this.pullResult(id).ok;
  }

  /** 移除一根能抽出的木条，并记入撤销记录。返回是否移除成功 */
  remove(id: number): boolean {
    if (!this.pullResult(id).ok) return false;
    this.removed.add(id);
    this.undoStack.push(id);
    return true;
  }

  /**
   * 把最近一次移除的木条放回原位，返回它的编号。
   * 没有可以撤销的木条时返回 null。
   */
  undo(): number | null {
    const id = this.undoStack.pop();
    if (id === undefined) return null;
    this.removed.delete(id);
    return id;
  }

  /** 恢复到本关的初始布局 */
  reset(): void {
    this.removed.clear();
    this.undoStack.length = 0;
  }

  /** 是否处于初始布局，也就是没有任何木条被移除 */
  isInitial(): boolean {
    return this.undoStack.length === 0;
  }

  /** 台面是否已清空 */
  isClear(): boolean {
    return this.removed.size === this.level.pieces.length;
  }

  /** 当前所有能直接抽出的木条编号 */
  pullableIds(): number[] {
    return this.level.pieces.filter((p) => this.pullResult(p.id).ok).map((p) => p.id);
  }
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `npm test`
Expected: 输出包含 `# tests 20`、`# pass 20`、`# fail 0`。

- [ ] **Step 5: 提交**

```bash
git add src/core/board.ts tests/board.test.mjs
git commit -m "实现台面状态、抽出判定与撤销"
```

---

### Task 3: 求解器与关卡校验

**Files:**
- Create: `tests/solver.test.mjs`
- Create: `src/core/solver.ts`

**Interfaces:**
- Consumes: Task 2 的 `Board`，Task 1 的 `LevelDef`
- Produces:
  - `solver.ts` 导出接口 `SolveReport { solvable: boolean; initialPullable: number; rounds: number }`
  - `solver.ts` 导出函数 `solve(level: LevelDef): SolveReport`
  - `solver.ts` 导出函数 `validateLevel(level: LevelDef): string[]`，空数组表示通过检查

- [ ] **Step 1: 写失败的测试**

创建 `tests/solver.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { solve, validateLevel } from '../build/core/solver.js';

function level(size, pieces) {
  return { index: 1, size, pieces: pieces.map((p, i) => ({ ...p, id: i + 1 })) };
}

test('全部能直接抽出的关卡有解，只需要 1 轮', () => {
  const r = solve(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 3, length: 2, horizontal: false, pull: 'down' },
  ]));
  assert.deepEqual(r, { solvable: true, initialPullable: 2, rounds: 1 });
});

test('互相挡住的两根木条无解', () => {
  const r = solve(level(6, [
    { x: 0, y: 2, length: 2, horizontal: true, pull: 'right' }, // 路径经过 x=2
    { x: 2, y: 2, length: 2, horizontal: true, pull: 'left' }, // 路径经过 x=1
  ]));
  assert.equal(r.solvable, false);
  assert.equal(r.initialPullable, 0);
});

test('有先后依赖的关卡有解，轮数等于依赖的层数', () => {
  const r = solve(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.deepEqual(r, { solvable: true, initialPullable: 1, rounds: 2 });
});

test('validateLevel 对合法关卡返回空数组', () => {
  assert.deepEqual(validateLevel(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 4, y: 0, length: 1, horizontal: false, pull: 'up' },
  ])), []);
});

test('validateLevel 发现越出网格', () => {
  const issues = validateLevel(level(6, [
    { x: 5, y: 0, length: 2, horizontal: true, pull: 'right' },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /越出网格/);
});

test('validateLevel 发现重叠', () => {
  const issues = validateLevel(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
    { x: 1, y: 0, length: 1, horizontal: false, pull: 'up' },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /重叠/);
});

test('validateLevel 发现抽出方向与长轴方向不一致', () => {
  const issues = validateLevel(level(6, [
    { x: 0, y: 0, length: 2, horizontal: true, pull: 'down' },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /抽出方向/);
});

test('validateLevel 发现长度超出范围', () => {
  const issues = validateLevel(level(6, [
    { x: 0, y: 0, length: 5, horizontal: true, pull: 'right' },
  ]));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /长度/);
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `npm test`
Expected: FAIL，错误信息包含 `Cannot find module`，指向 `build/core/solver.js`。

- [ ] **Step 3: 实现求解器与关卡校验**

创建 `src/core/solver.ts`：

```ts
import { Board } from './board.js';
import type { LevelDef } from './types.js';

/** 关卡是否有解，以及设计难度时的参考数值 */
export interface SolveReport {
  /** 是否有解 */
  solvable: boolean;
  /** 开局时能直接抽出的木条数 */
  initialPullable: number;
  /** 按每轮移除全部可抽出木条的方式清空台面所需的轮数 */
  rounds: number;
}

/**
 * 判断关卡是否有解。
 * 移除木条只会解除阻挡，不会产生新的阻挡，
 * 所以反复移除当前能直接抽出的木条，直到没有可抽出的木条为止。
 */
export function solve(level: LevelDef): SolveReport {
  const board = new Board(level);
  const initialPullable = board.pullableIds().length;
  let rounds = 0;
  for (;;) {
    const ids = board.pullableIds();
    if (ids.length === 0) break;
    rounds++;
    for (const id of ids) board.remove(id);
  }
  return { solvable: board.isClear(), initialPullable, rounds };
}

/** 检查关卡数据是否合法，返回全部问题的描述；空数组表示通过检查 */
export function validateLevel(level: LevelDef): string[] {
  const issues: string[] = [];
  if (!Number.isInteger(level.size) || level.size < 2) {
    issues.push(`关卡 ${level.index}：网格边长必须是不小于 2 的整数`);
  }
  const seenIds = new Set<number>();
  const occupied = new Map<string, number>();
  for (const p of level.pieces) {
    if (seenIds.has(p.id)) issues.push(`关卡 ${level.index}：木条编号 ${p.id} 重复`);
    seenIds.add(p.id);
    if (!Number.isInteger(p.length) || p.length < 1 || p.length > 4) {
      issues.push(`关卡 ${level.index}：木条 ${p.id} 的长度必须是 1 到 4`);
    }
    const pullIsHorizontal = p.pull === 'left' || p.pull === 'right';
    if (pullIsHorizontal !== p.horizontal) {
      issues.push(`关卡 ${level.index}：木条 ${p.id} 的抽出方向与长轴方向不一致`);
    }
    for (let i = 0; i < p.length; i++) {
      const x = p.x + (p.horizontal ? i : 0);
      const y = p.y + (p.horizontal ? 0 : i);
      if (x < 0 || x >= level.size || y < 0 || y >= level.size) {
        issues.push(`关卡 ${level.index}：木条 ${p.id} 越出网格`);
        break;
      }
      const key = `${x},${y}`;
      const other = occupied.get(key);
      if (other !== undefined) {
        issues.push(`关卡 ${level.index}：木条 ${p.id} 与木条 ${other} 重叠`);
        break;
      }
      occupied.set(key, p.id);
    }
  }
  return issues;
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `npm test`
Expected: 输出包含 `# tests 28`、`# pass 28`、`# fail 0`。

- [ ] **Step 5: 提交**

```bash
git add src/core/solver.ts tests/solver.test.mjs
git commit -m "实现关卡求解器与关卡数据校验"
```

---

### Task 4: 10 个关卡的数据

**Files:**
- Create: `tests/levels.test.mjs`
- Create: `src/core/levels.ts`

**Interfaces:**
- Consumes: Task 1 的 `LevelDef`，Task 3 的 `solve`、`validateLevel`
- Produces: `levels.ts` 导出常量 `LEVELS: LevelDef[]`，共 10 关，`index` 从 1 到 10

- [ ] **Step 1: 写失败的测试**

创建 `tests/levels.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../build/core/levels.js';
import { solve, validateLevel } from '../build/core/solver.js';

test('原型包含 10 个关卡，序号从 1 到 10', () => {
  assert.equal(LEVELS.length, 10);
  assert.deepEqual(LEVELS.map((l) => l.index), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('全部关卡数据合法，没有越界也没有重叠', () => {
  const issues = LEVELS.flatMap((level) => validateLevel(level));
  assert.deepEqual(issues, []);
});

test('全部关卡都有解', () => {
  const unsolvable = LEVELS.filter((level) => !solve(level).solvable).map((level) => level.index);
  assert.deepEqual(unsolvable, []);
});

test('木条数量从 4 根逐步增加到 14 根', () => {
  const counts = LEVELS.map((l) => l.pieces.length);
  assert.deepEqual(counts, [4, 5, 6, 7, 8, 9, 10, 11, 13, 14]);
});

test('除第 1 关外，每关开局只有一根木条能直接抽出', () => {
  const wrong = LEVELS
    .filter((level) => solve(level).initialPullable !== (level.index === 1 ? level.pieces.length : 1))
    .map((level) => `关卡 ${level.index} 开局可抽出 ${solve(level).initialPullable} 根`);
  assert.deepEqual(wrong, []);
});

test('清空台面所需的轮数随关卡序号不减少', () => {
  const rounds = LEVELS.map((level) => solve(level).rounds);
  for (let i = 1; i < rounds.length; i++) {
    assert.ok(rounds[i] >= rounds[i - 1], `关卡 ${i + 1} 需要 ${rounds[i]} 轮，少于关卡 ${i} 的 ${rounds[i - 1]} 轮`);
  }
});

test('输出各关卡的难度参考', () => {
  for (const level of LEVELS) {
    const r = solve(level);
    console.log(`关卡 ${level.index}：${level.pieces.length} 根木条，开局可抽出 ${r.initialPullable} 根，共 ${r.rounds} 轮`);
    assert.ok(r.rounds >= 1 && r.rounds <= level.pieces.length, `关卡 ${level.index} 需要 ${r.rounds} 轮，应在 1 到 ${level.pieces.length} 之间`);
  }
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `npm test`
Expected: FAIL，错误信息包含 `Cannot find module`，指向 `build/core/levels.js`。

- [ ] **Step 3: 写入关卡数据**

创建 `src/core/levels.ts`：

```ts
import type { LevelDef } from './types.js';

/**
 * 原型的 10 个关卡，木条数量和清空所需的轮数都随序号递增。
 * 坐标 x 为列，y 为行，都从 0 开始。
 * 除第 1 关外，每关开局只有一根木条能抽出。
 * 木条按抽出的先后编号，同一轮抽出的木条编号相邻。
 */
export const LEVELS: LevelDef[] = [
  // 第 1 关：4 根木条，全部能直接抽出，清空需要 1 轮
  {
    index: 1,
    size: 6,
    pieces: [
      { id: 1, x: 0, y: 0, length: 2, horizontal: true, pull: 'right' },
      { id: 2, x: 5, y: 1, length: 3, horizontal: false, pull: 'down' },
      { id: 3, x: 2, y: 4, length: 3, horizontal: true, pull: 'left' },
      { id: 4, x: 0, y: 5, length: 2, horizontal: true, pull: 'right' },
    ],
  },
  // 第 2 关：5 根木条，清空需要 3 轮
  {
    index: 2,
    size: 6,
    pieces: [
      { id: 1, x: 5, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 2, x: 1, y: 1, length: 3, horizontal: true, pull: 'right' },
      { id: 3, x: 2, y: 3, length: 3, horizontal: true, pull: 'right' },
      { id: 4, x: 1, y: 2, length: 2, horizontal: false, pull: 'up' },
      { id: 5, x: 3, y: 4, length: 2, horizontal: false, pull: 'up' },
    ],
  },
  // 第 3 关：6 根木条，清空需要 4 轮
  {
    index: 3,
    size: 6,
    pieces: [
      { id: 1, x: 1, y: 3, length: 4, horizontal: true, pull: 'left' },
      { id: 2, x: 3, y: 4, length: 2, horizontal: false, pull: 'up' },
      { id: 3, x: 1, y: 4, length: 2, horizontal: true, pull: 'right' },
      { id: 4, x: 1, y: 5, length: 2, horizontal: true, pull: 'right' },
      { id: 5, x: 1, y: 1, length: 2, horizontal: false, pull: 'down' },
      { id: 6, x: 2, y: 1, length: 2, horizontal: false, pull: 'down' },
    ],
  },
  // 第 4 关：7 根木条，清空需要 5 轮
  {
    index: 4,
    size: 7,
    pieces: [
      { id: 1, x: 5, y: 2, length: 4, horizontal: false, pull: 'up' },
      { id: 2, x: 1, y: 4, length: 4, horizontal: true, pull: 'right' },
      { id: 3, x: 1, y: 5, length: 4, horizontal: true, pull: 'right' },
      { id: 4, x: 4, y: 1, length: 3, horizontal: false, pull: 'down' },
      { id: 5, x: 3, y: 1, length: 3, horizontal: false, pull: 'down' },
      { id: 6, x: 1, y: 3, length: 2, horizontal: true, pull: 'right' },
      { id: 7, x: 2, y: 1, length: 2, horizontal: false, pull: 'down' },
    ],
  },
  // 第 5 关：8 根木条，清空需要 6 轮
  {
    index: 5,
    size: 7,
    pieces: [
      { id: 1, x: 1, y: 3, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 2, y: 4, length: 3, horizontal: false, pull: 'up' },
      { id: 3, x: 1, y: 4, length: 3, horizontal: false, pull: 'up' },
      { id: 4, x: 3, y: 4, length: 3, horizontal: true, pull: 'left' },
      { id: 5, x: 3, y: 5, length: 2, horizontal: false, pull: 'up' },
      { id: 6, x: 4, y: 5, length: 2, horizontal: true, pull: 'left' },
      { id: 7, x: 4, y: 6, length: 2, horizontal: true, pull: 'left' },
      { id: 8, x: 4, y: 0, length: 3, horizontal: false, pull: 'down' },
    ],
  },
  // 第 6 关：9 根木条，清空需要 7 轮
  {
    index: 6,
    size: 7,
    pieces: [
      { id: 1, x: 1, y: 3, length: 4, horizontal: false, pull: 'down' },
      { id: 2, x: 2, y: 6, length: 4, horizontal: true, pull: 'left' },
      { id: 3, x: 2, y: 5, length: 4, horizontal: true, pull: 'left' },
      { id: 4, x: 2, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 5, x: 3, y: 4, length: 3, horizontal: true, pull: 'left' },
      { id: 6, x: 3, y: 1, length: 3, horizontal: false, pull: 'down' },
      { id: 7, x: 4, y: 3, length: 2, horizontal: true, pull: 'left' },
      { id: 8, x: 4, y: 1, length: 2, horizontal: false, pull: 'down' },
      { id: 9, x: 5, y: 1, length: 2, horizontal: false, pull: 'down' },
    ],
  },
  // 第 7 关：10 根木条，清空需要 8 轮
  {
    index: 7,
    size: 7,
    pieces: [
      { id: 1, x: 2, y: 1, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 5, y: 2, length: 4, horizontal: false, pull: 'up' },
      { id: 3, x: 1, y: 2, length: 4, horizontal: true, pull: 'right' },
      { id: 4, x: 4, y: 3, length: 4, horizontal: false, pull: 'up' },
      { id: 5, x: 3, y: 3, length: 4, horizontal: false, pull: 'up' },
      { id: 6, x: 0, y: 3, length: 3, horizontal: true, pull: 'right' },
      { id: 7, x: 0, y: 4, length: 3, horizontal: true, pull: 'right' },
      { id: 8, x: 2, y: 5, length: 2, horizontal: false, pull: 'up' },
      { id: 9, x: 0, y: 5, length: 2, horizontal: true, pull: 'right' },
      { id: 10, x: 1, y: 0, length: 2, horizontal: false, pull: 'down' },
    ],
  },
  // 第 8 关：11 根木条，8×8 网格，清空需要 9 轮
  {
    index: 8,
    size: 8,
    pieces: [
      { id: 1, x: 3, y: 6, length: 4, horizontal: true, pull: 'right' },
      { id: 2, x: 3, y: 2, length: 4, horizontal: false, pull: 'down' },
      { id: 3, x: 4, y: 5, length: 4, horizontal: true, pull: 'left' },
      { id: 4, x: 4, y: 2, length: 3, horizontal: false, pull: 'down' },
      { id: 5, x: 5, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 6, x: 1, y: 1, length: 4, horizontal: true, pull: 'right' },
      { id: 7, x: 2, y: 2, length: 3, horizontal: false, pull: 'up' },
      { id: 8, x: 6, y: 4, length: 2, horizontal: true, pull: 'left' },
      { id: 9, x: 6, y: 2, length: 2, horizontal: false, pull: 'down' },
      { id: 10, x: 0, y: 2, length: 2, horizontal: true, pull: 'right' },
      { id: 11, x: 0, y: 3, length: 2, horizontal: true, pull: 'right' },
    ],
  },
  // 第 9 关：13 根木条，清空需要 10 轮
  {
    index: 9,
    size: 8,
    pieces: [
      { id: 1, x: 1, y: 0, length: 4, horizontal: false, pull: 'up' },
      { id: 2, x: 2, y: 1, length: 4, horizontal: true, pull: 'left' },
      { id: 3, x: 2, y: 0, length: 4, horizontal: true, pull: 'left' },
      { id: 4, x: 2, y: 2, length: 4, horizontal: false, pull: 'up' },
      { id: 5, x: 3, y: 2, length: 4, horizontal: true, pull: 'left' },
      { id: 6, x: 3, y: 3, length: 4, horizontal: true, pull: 'left' },
      { id: 7, x: 3, y: 4, length: 3, horizontal: false, pull: 'up' },
      { id: 8, x: 4, y: 4, length: 4, horizontal: true, pull: 'left' },
      { id: 9, x: 4, y: 5, length: 2, horizontal: false, pull: 'up' },
      { id: 10, x: 5, y: 5, length: 3, horizontal: true, pull: 'left' },
      { id: 11, x: 7, y: 0, length: 4, horizontal: false, pull: 'down' },
      { id: 12, x: 5, y: 6, length: 2, horizontal: false, pull: 'up' },
      { id: 13, x: 1, y: 6, length: 2, horizontal: true, pull: 'right' },
    ],
  },
  // 第 10 关：14 根木条，清空需要 11 轮
  {
    index: 10,
    size: 8,
    pieces: [
      { id: 1, x: 3, y: 5, length: 3, horizontal: false, pull: 'down' },
      { id: 2, x: 4, y: 6, length: 4, horizontal: true, pull: 'left' },
      { id: 3, x: 4, y: 5, length: 4, horizontal: true, pull: 'left' },
      { id: 4, x: 4, y: 7, length: 4, horizontal: true, pull: 'left' },
      { id: 5, x: 7, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 6, x: 6, y: 1, length: 4, horizontal: false, pull: 'down' },
      { id: 7, x: 3, y: 4, length: 3, horizontal: true, pull: 'right' },
      { id: 8, x: 5, y: 0, length: 4, horizontal: false, pull: 'down' },
      { id: 9, x: 1, y: 3, length: 4, horizontal: true, pull: 'right' },
      { id: 10, x: 4, y: 0, length: 3, horizontal: false, pull: 'down' },
      { id: 11, x: 0, y: 2, length: 4, horizontal: true, pull: 'right' },
      { id: 12, x: 3, y: 0, length: 2, horizontal: false, pull: 'down' },
      { id: 13, x: 0, y: 1, length: 3, horizontal: true, pull: 'right' },
      { id: 14, x: 0, y: 3, length: 2, horizontal: false, pull: 'up' },
    ],
  },
];
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `npm test`
Expected: 输出包含 `# tests 35`、`# pass 35`、`# fail 0`。测试会输出 10 行难度参考，例如 `关卡 10：14 根木条，开局可抽出 1 根，共 11 轮`。

- [ ] **Step 5: 提交**

```bash
git add src/core/levels.ts tests/levels.test.mjs
git commit -m "加入 10 个关卡的数据"
```

---

### Task 5: 进度存档

**Files:**
- Create: `tests/storage.test.mjs`
- Create: `src/storage.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `storage.ts` 导出常量 `STORAGE_KEY: string`
  - `storage.ts` 导出接口 `Progress { stars: Record<number, number> }`
  - `storage.ts` 导出接口 `KeyValueStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }`
  - `storage.ts` 导出函数 `loadProgress(storage: KeyValueStorage | null): Progress`
  - `storage.ts` 导出函数 `saveProgress(storage: KeyValueStorage | null, progress: Progress): void`
  - `storage.ts` 导出函数 `browserStorage(): KeyValueStorage | null`

- [ ] **Step 1: 写失败的测试**

创建 `tests/storage.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_KEY, loadProgress, saveProgress } from '../build/storage.js';

/** 行为与浏览器本地存储一致的内存替身 */
function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(String(key), String(value)),
  };
}

/** 调用时会抛出错误的存储替身 */
function brokenStorage() {
  return {
    getItem: () => { throw new Error('存储不可用'); },
    setItem: () => { throw new Error('存储不可用'); },
  };
}

test('没有存档时进度为空', () => {
  assert.deepEqual(loadProgress(memoryStorage()), { stars: {} });
});

test('存储不可用时进度为空', () => {
  assert.deepEqual(loadProgress(null), { stars: {} });
});

test('保存后可以读回每一关的最高星级', () => {
  const s = memoryStorage();
  saveProgress(s, { stars: { 1: 3, 2: 2 } });
  assert.deepEqual(loadProgress(s), { stars: { 1: 3, 2: 2 } });
});

test('存档内容损坏时按没有进度处理', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, '{not json');
  assert.deepEqual(loadProgress(s), { stars: {} });
  s.setItem(STORAGE_KEY, JSON.stringify([1, 2, 3]));
  assert.deepEqual(loadProgress(s), { stars: {} });
});

test('星级超出范围的条目会被丢弃', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: { 1: 5, 2: 'x', 3: 2 } }));
  assert.deepEqual(loadProgress(s), { stars: { 3: 2 } });
});

test('存储不可用时保存不会报错', () => {
  assert.doesNotThrow(() => saveProgress(null, { stars: { 1: 1 } }));
});

test('读取时存储抛出错误，按没有进度处理', () => {
  assert.deepEqual(loadProgress(brokenStorage()), { stars: {} });
});

test('保存时存储抛出错误，不会向外抛出', () => {
  assert.doesNotThrow(() => saveProgress(brokenStorage(), { stars: { 1: 1 } }));
});

test('关卡序号不是正整数的条目会被丢弃', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: { abc: 2, 0: 3, '1.5': 2, '-1': 1, '01': 3, 2: 2 } }));
  assert.deepEqual(loadProgress(s), { stars: { 2: 2 } });
});

test('星级不是 1 到 3 的整数时，条目会被丢弃', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: { 1: 1.5, 2: 0, 3: -1, 4: 3 } }));
  assert.deepEqual(loadProgress(s), { stars: { 4: 3 } });
});

test('stars 不是对象或者存档内容不是对象时，按没有进度处理', () => {
  const s = memoryStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: [3, 3, 3] }));
  assert.deepEqual(loadProgress(s), { stars: {} });
  s.setItem(STORAGE_KEY, JSON.stringify({ stars: null }));
  assert.deepEqual(loadProgress(s), { stars: {} });
  s.setItem(STORAGE_KEY, JSON.stringify(null));
  assert.deepEqual(loadProgress(s), { stars: {} });
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `npm test`
Expected: FAIL，错误信息包含 `Cannot find module`，指向 `build/storage.js`。

- [ ] **Step 3: 实现存档**

创建 `src/storage.ts`：

```ts
/** 存档在本地存储中的键 */
export const STORAGE_KEY = 'sunmao-workshop-progress-v1';

/** 每一关的最高星级，键是关卡序号 */
export interface Progress {
  stars: Record<number, number>;
}

/** 存储接口，与浏览器的 localStorage 保持一致，便于在测试中替换 */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 读取存档；存储不可用或内容损坏时，按没有任何进度处理 */
export function loadProgress(storage: KeyValueStorage | null): Progress {
  const empty: Progress = { stars: {} };
  if (storage === null) return empty;

  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return empty;
  }
  if (raw === null) return empty;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) || !('stars' in parsed)) {
      return empty;
    }
    const stars: unknown = (parsed as { stars: unknown }).stars;
    if (typeof stars !== 'object' || stars === null || Array.isArray(stars)) return empty;

    const result: Record<number, number> = {};
    for (const [key, value] of Object.entries(stars as Record<string, unknown>)) {
      // 只保留关卡序号是正整数、星级是 1 到 3 的整数的条目
      if (!/^[1-9]\d*$/.test(key)) continue;
      if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3) {
        result[Number(key)] = value;
      }
    }
    return { stars: result };
  } catch {
    return empty;
  }
}

/** 保存存档；写入失败时忽略，不影响游戏运行 */
export function saveProgress(storage: KeyValueStorage | null, progress: Progress): void {
  if (storage === null) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // 本地存储不可用时放弃保存
  }
}

/** 取得浏览器的本地存储；不可用时返回 null */
export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `npm test`
Expected: 输出包含 `# tests 46`、`# pass 46`、`# fail 0`。

- [ ] **Step 5: 提交**

```bash
git add src/storage.ts tests/storage.test.mjs
git commit -m "实现浏览器本地的进度存档"
```

---

### Task 6: 动画计算

**Files:**
- Create: `tests/animation.test.mjs`
- Create: `src/ui/animation.ts`

**Interfaces:**
- Consumes: Task 1 的 `Dir`、`Point`、`DIR_VEC`
- Produces:
  - `animation.ts` 导出类型 `MotionKind = 'slide-out' | 'bump'`
  - `animation.ts` 导出常量 `DURATION: { slideOut: number; bumpOut: number; bumpBack: number }`，单位是毫秒
  - `Animator.start` 必须在调用过 `update` 之后才能调用，动画从最近一次调用 `update` 时的时间开始播放
  - `animation.ts` 导出类 `Animator`，成员如下：
    - `busy: boolean`（只读属性）
    - `start(id: number, kind: MotionKind, dir: Dir, distance: number, onDone: () => void): void`
    - `update(now: number): void`
    - `slideOf(id: number): number`
    - `offsetOf(id: number): Point`
    - `activeIds(): number[]`

- [ ] **Step 1: 写失败的测试**

创建 `tests/animation.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { Animator, DURATION } from '../build/ui/animation.js';

test('没有动画时处于空闲状态，偏移为 0', () => {
  const a = new Animator();
  assert.equal(a.busy, false);
  assert.deepEqual(a.offsetOf(1), { x: 0, y: 0 });
  assert.deepEqual(a.activeIds(), []);
});

test('动画开始后处于忙碌状态，结束后恢复空闲并只触发一次回调', () => {
  const a = new Animator();
  let done = 0;
  a.update(0);
  a.start(1, 'slide-out', 'right', 120, () => { done++; });
  assert.equal(a.busy, true);
  assert.deepEqual(a.activeIds(), [1]);
  a.update(DURATION.slideOut - 1);
  assert.equal(done, 0);
  assert.equal(a.busy, true);
  a.update(DURATION.slideOut);
  assert.equal(done, 1);
  assert.equal(a.busy, false);
  a.update(DURATION.slideOut + 100);
  assert.equal(done, 1);
});

test('滑出动画从原位平滑移动到终点，方向决定偏移的轴向', () => {
  const a = new Animator();
  a.update(0);
  a.start(1, 'slide-out', 'left', 120, () => {});
  a.update(0);
  assert.deepEqual(a.offsetOf(1), { x: 0, y: 0 });
  a.update(DURATION.slideOut / 2);
  const mid = a.offsetOf(1);
  assert.ok(mid.x < -60 && mid.x > -120, `中点偏移 ${mid.x} 应在 -60 到 -120 之间`);
  assert.equal(mid.y, 0);
  a.update(DURATION.slideOut - 1);
  assert.ok(Math.abs(a.slideOf(1) - 120) < 0.01);
});

test('被挡住的木条先滑到阻挡处，再弹回原位，结束时只触发一次回调', () => {
  const a = new Animator();
  let done = 0;
  a.update(0);
  a.start(1, 'bump', 'down', 40, () => { done++; });
  a.update(DURATION.bumpOut);
  assert.ok(Math.abs(a.slideOf(1) - 40) < 0.001);
  a.update(DURATION.bumpOut + DURATION.bumpBack / 2);
  assert.ok(Math.abs(a.slideOf(1) - 10) < 0.001); // 弹回到一半，此时抖动项为 0
  a.update(DURATION.bumpOut + DURATION.bumpBack - 1);
  assert.ok(Math.abs(a.slideOf(1)) < 0.01);
  a.update(DURATION.bumpOut + DURATION.bumpBack);
  assert.equal(a.busy, false);
  assert.equal(done, 1);
});

test('前端紧贴阻挡物时，木条立即在原位抖动', () => {
  const a = new Animator();
  a.update(0);
  a.start(1, 'bump', 'up', 0, () => {});
  a.update(DURATION.bumpBack / 8);
  const shake = a.offsetOf(1).y;
  assert.ok(Math.abs(shake) > 3, `抖动偏移 ${shake} 应明显大于 0`);
  a.update(DURATION.bumpBack);
  assert.equal(a.busy, false);
});

test('传入的时间早于动画开始时间时，偏移保持为 0', () => {
  const a = new Animator();
  a.update(100);
  a.start(1, 'slide-out', 'right', 120, () => {});
  a.update(0);
  assert.deepEqual(a.offsetOf(1), { x: 0, y: 0 });
});

test('回调中对同一根木条开始新动画时，新动画不会被误删', () => {
  const a = new Animator();
  const calls = [];
  a.update(0);
  a.start(1, 'bump', 'up', 0, () => {
    calls.push('旧');
    a.start(1, 'slide-out', 'right', 120, () => { calls.push('新'); });
  });
  a.update(DURATION.bumpBack);
  assert.deepEqual(a.activeIds(), [1]);
  a.update(DURATION.bumpBack + DURATION.slideOut / 2);
  assert.ok(Math.abs(a.slideOf(1) - 90) < 0.001);
  a.update(DURATION.bumpBack + DURATION.slideOut);
  assert.deepEqual(calls, ['旧', '新']);
  assert.equal(a.busy, false);
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `npm test`
Expected: FAIL，错误信息包含 `Cannot find module`，指向 `build/ui/animation.js`。

- [ ] **Step 3: 实现动画计算**

创建 `src/ui/animation.ts`：

```ts
import { DIR_VEC, type Dir, type Point } from '../core/types.js';

/** 动画类型：滑出台面，或滑到阻挡处后弹回 */
export type MotionKind = 'slide-out' | 'bump';

/** 各段动画的时长，单位是毫秒 */
export const DURATION = {
  /** 木条滑出台面 */
  slideOut: 250,
  /** 木条滑到阻挡处 */
  bumpOut: 150,
  /** 木条从阻挡处弹回并抖动 */
  bumpBack: 200,
};

interface Motion {
  kind: MotionKind;
  /** 抽出方向 */
  dir: Dir;
  /** 滑动的像素距离 */
  distance: number;
  /** 滑动阶段的时长；木条紧贴阻挡物时没有滑动阶段，为 0 */
  out: number;
  /** 回弹阶段的时长；滑出动画没有回弹阶段，为 0 */
  back: number;
  /** 开始时间 */
  start: number;
  /** 动画结束时的回调 */
  onDone: () => void;
}

function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

/**
 * 计算木条在动画过程中每一帧的位置偏移。
 * 时间由调用方传入，不依赖浏览器接口。
 */
export class Animator {
  private readonly motions: Map<number, Motion> = new Map();
  private now: number = 0;

  /** 是否有动画正在播放 */
  get busy(): boolean {
    return this.motions.size > 0;
  }

  /** 正在播放动画的木条编号 */
  activeIds(): number[] {
    return [...this.motions.keys()];
  }

  /**
   * 开始一段动画。
   * 动画从最近一次调用 update 时的时间开始播放，所以调用 start 之前必须先调用过 update。
   */
  start(id: number, kind: MotionKind, dir: Dir, distance: number, onDone: () => void): void {
    const slideOut = kind === 'slide-out';
    this.motions.set(id, {
      kind,
      dir,
      distance,
      out: slideOut ? DURATION.slideOut : distance === 0 ? 0 : DURATION.bumpOut,
      back: slideOut ? 0 : DURATION.bumpBack,
      start: this.now,
      onDone,
    });
  }

  /** 更新当前时间，结束已经播完的动画并触发回调 */
  update(now: number): void {
    this.now = now;
    for (const [id, m] of [...this.motions]) {
      if (now - m.start < m.out + m.back) continue;
      // 回调里可能对同一根木条开始新的动画，所以只移除当前这段已经播完的动画
      if (this.motions.get(id) === m) this.motions.delete(id);
      m.onDone();
    }
  }

  /** 返回木条沿抽出方向偏移的像素数；木条不在动画中时返回 0 */
  slideOf(id: number): number {
    const m = this.motions.get(id);
    if (m === undefined) return 0;
    // 时间早于动画开始时间时，按开始时间计算
    const t = Math.max(this.now - m.start, 0);
    if (m.kind === 'slide-out') {
      return m.distance * easeOut(Math.min(t / m.out, 1));
    }
    if (t < m.out) {
      return m.distance * easeOut(t / m.out);
    }
    const u = Math.min((t - m.out) / m.back, 1);
    // 弹回原位，并在弹回过程中沿抽出方向来回抖动
    const shake = Math.sin(u * Math.PI * 4) * 4 * (1 - u);
    return m.distance * (1 - easeOut(u)) + shake;
  }

  /** 返回木条在画布上的位置偏移 */
  offsetOf(id: number): Point {
    const slide = this.slideOf(id);
    const dir = this.motions.get(id)?.dir ?? 'right';
    // 滑动量为 0 时不产生负零
    return { x: DIR_VEC[dir].x * slide || 0, y: DIR_VEC[dir].y * slide || 0 };
  }
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `npm test`
Expected: 输出包含 `# tests 53`、`# pass 53`、`# fail 0`。

- [ ] **Step 5: 提交**

```bash
git add src/ui/animation.ts tests/animation.test.mjs
git commit -m "实现木条滑出与弹回的动画计算"
```

---

### Task 7: 木纹绘制、界面绘制与静态画面

**Files:**
- Create: `src/render/wood.ts`
- Create: `src/render/renderer.ts`
- Modify: `src/main.ts`

这个任务绘制静态画面，下一个任务再加入点击交互。测试无法检查画面，所以用浏览器检查。

**Interfaces:**
- Consumes: Task 1 的 `Dir`、`PieceDef`、`Point`、`Rect`，Task 4 的 `LEVELS`
- Produces:
  - `wood.ts` 导出函数 `roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void`
  - `wood.ts` 导出函数 `createWoodPattern(ctx: CanvasRenderingContext2D, base: string, grain: string, seed: number): CanvasPattern | null`
  - `wood.ts` 导出函数 `drawPiece(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, pull: Dir, wood: CanvasPattern | null): void`
  - `renderer.ts` 导出常量 `LOGICAL_W = 360`、`LOGICAL_H = 640`
  - `renderer.ts` 导出常量 `LAYOUT`，包含 `undoBtn`、`restartBtn`、`board`、`levelBtn`、`nextBtn` 这几个 `Rect`，以及 `statusY`、`hintY` 两个数值和 `levelCell`、`levelGap`、`levelTop`
  - `renderer.ts` 导出类型 `Panel = 'none' | 'result' | 'levels'`
  - `renderer.ts` 导出接口 `ViewState`
  - `renderer.ts` 导出类 `Renderer`，构造参数为 `canvas: HTMLCanvasElement`，方法为 `resize(): void` 和 `draw(view: ViewState): void`
  - `renderer.ts` 导出函数 `pieceRect(p: PieceDef, size: number): Rect`
  - `renderer.ts` 导出函数 `levelButtonRect(index: number): Rect`，`index` 是关卡序号，从 1 开始
  - `renderer.ts` 导出函数 `hit(r: Rect, p: Point): boolean`

- [ ] **Step 1: 实现木纹与木条绘制**

创建 `src/render/wood.ts`：

```ts
import type { Dir } from '../core/types.js';

/** 生成圆角矩形的路径 */
export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** 可以重复生成同一串随机数的生成器，保证每次生成的木纹相同 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 生成横向纹理的木纹图案，不需要图片素材。
 * base 是底色，grain 是纹理的颜色，seed 决定纹理的样子。
 */
export function createWoodPattern(
  ctx: CanvasRenderingContext2D,
  base: string,
  grain: string,
  seed: number,
): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const t = tile.getContext('2d');
  if (t === null) return null;

  const rand = mulberry32(seed);
  t.fillStyle = base;
  t.fillRect(0, 0, 128, 128);
  t.strokeStyle = grain;
  t.lineCap = 'round';
  for (let i = 0; i < 48; i++) {
    const y = rand() * 128;
    t.globalAlpha = 0.06 + rand() * 0.2;
    t.lineWidth = 0.6 + rand() * 1.4;
    t.beginPath();
    t.moveTo(-4, y);
    t.bezierCurveTo(
      32,
      y + (rand() - 0.5) * 10,
      96,
      y + (rand() - 0.5) * 10,
      132,
      y + (rand() - 0.5) * 4,
    );
    t.stroke();
  }
  t.globalAlpha = 1;
  return ctx.createPattern(tile, 'repeat');
}

/**
 * 绘制一根木条。(x, y) 是木条左上角的位置，w、h 是宽和高。
 * 纹理沿木条的长轴方向，木条中间的箭头指向抽出方向。
 */
export function drawPiece(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pull: Dir,
  wood: CanvasPattern | null,
): void {
  const horizontal = pull === 'left' || pull === 'right';
  const long = horizontal ? w : h;
  const short = horizontal ? h : w;
  const radius = Math.min(8, short / 2);
  const sign = pull === 'right' || pull === 'down' ? 1 : -1;

  ctx.save();
  // 投影
  ctx.fillStyle = 'rgba(40, 24, 10, 0.35)';
  roundRectPath(ctx, x + 2, y + 4, w, h, radius);
  ctx.fill();

  ctx.translate(x, y);
  if (!horizontal) {
    // 纵向木条：旋转画布，让纹理沿木条的长轴方向
    ctx.rotate(Math.PI / 2);
    ctx.translate(0, -w);
  }

  // 木条本体
  ctx.fillStyle = wood ?? '#e0b273';
  roundRectPath(ctx, 0, 0, long, short, radius);
  ctx.fill();
  ctx.strokeStyle = 'rgba(92, 56, 24, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 两端的截面
  ctx.save();
  roundRectPath(ctx, 0, 0, long, short, radius);
  ctx.clip();
  ctx.fillStyle = 'rgba(120, 74, 34, 0.35)';
  ctx.fillRect(0, 0, 4, short);
  ctx.fillRect(long - 4, 0, 4, short);
  ctx.restore();

  // 一侧的高光：横向木条在上方，纵向木条因为画布旋转而落在右侧
  ctx.fillStyle = 'rgba(255, 245, 220, 0.22)';
  roundRectPath(ctx, 4, 3, long - 8, short * 0.3, radius);
  ctx.fill();

  // 指向抽出方向的箭头
  const cx = long / 2;
  const cy = short / 2;
  const arrow = 'rgba(78, 46, 16, 0.7)';
  ctx.strokeStyle = arrow;
  ctx.fillStyle = arrow;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - sign * 10, cy);
  ctx.lineTo(cx + sign * 4, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + sign * 12, cy);
  ctx.lineTo(cx + sign * 4, cy - 5);
  ctx.lineTo(cx + sign * 4, cy + 5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
```

- [ ] **Step 2: 实现界面绘制**

创建 `src/render/renderer.ts`：

```ts
import type { PieceDef, Point, Rect } from '../core/types.js';
import { createWoodPattern, drawPiece, roundRectPath } from './wood.js';

/** 画布的逻辑尺寸 */
export const LOGICAL_W = 360;
export const LOGICAL_H = 640;

/** 各界面区域在逻辑坐标中的位置 */
export const LAYOUT = {
  undoBtn: { x: 232, y: 16, w: 56, h: 32 },
  restartBtn: { x: 296, y: 16, w: 56, h: 32 },
  board: { x: 24, y: 88, w: 312, h: 312 },
  /** 状态栏文字的纵坐标 */
  statusY: 428,
  /** 提示文字的纵坐标 */
  hintY: 472,
  levelBtn: { x: 88, y: 496, w: 184, h: 48 },
  /** 结算面板中央的卡片 */
  resultCard: { x: 60, y: 144, w: 240, h: 200 },
  nextBtn: { x: 110, y: 292, w: 140, h: 44 },
  /** 关卡按钮的边长 */
  levelCell: 48,
  /** 关卡按钮之间的间距 */
  levelGap: 16,
  /** 第一行关卡按钮的纵坐标 */
  levelTop: 150,
} as const;

/** 当前面板：没有面板、结算面板、关卡列表面板 */
export type Panel = 'none' | 'result' | 'levels';

/** 绘制一帧画面所需的全部状态 */
export interface ViewState {
  /** 当前关卡的序号 */
  levelIndex: number;
  /** 网格边长 */
  size: number;
  /** 当前关卡的全部木条 */
  pieces: readonly PieceDef[];
  /** 已移除木条的编号 */
  removed: ReadonlySet<number>;
  /** 正在播放动画的木条的位置偏移，键是木条编号 */
  offsets: ReadonlyMap<number, Point>;
  /** 本关当前的失误次数 */
  mistakes: number;
  /** 按当前失误次数计算的星级 */
  stars: number;
  /** 撤销按钮是否可用 */
  undoEnabled: boolean;
  /** 当前的面板 */
  panel: Panel;
  /** 结算面板显示的星级 */
  resultStars: number;
  /** 每一关在存档中的最高星级，键是关卡序号 */
  bestStars: ReadonlyMap<number, number>;
  /** 可以进入的最大关卡序号 */
  unlocked: number;
  /** 实际可以游玩的关卡序号，按从小到大的顺序 */
  levels: readonly number[];
  /** 是否有动画正在播放 */
  busy: boolean;
}

const COLOR = {
  paper: '#f3e7d3',
  ink: '#4a3728',
  inkSoft: '#8a7663',
  boardLine: 'rgba(255, 235, 205, 0.2)',
  boardFill: '#9a6432',
  btnFill: '#fffaf0',
  btnFillDisabled: '#e6d9c6',
  btnBorder: '#c9b29c',
  btnTextDisabled: '#b3a290',
  panel: 'rgba(43, 33, 24, 0.55)',
  card: '#fffaf0',
  star: '#e5a33b',
  starEmpty: '#d8c9b4',
  primary: '#b5802f',
  primaryText: '#fffaf0',
  cell: '#fdf5e6',
  cellLocked: '#e6d9c6',
};

const FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

/** 返回木条在逻辑坐标中的位置和尺寸 */
export function pieceRect(p: PieceDef, size: number): Rect {
  const cell = LAYOUT.board.w / size;
  const gap = 4;
  return {
    x: LAYOUT.board.x + p.x * cell + gap,
    y: LAYOUT.board.y + p.y * cell + gap,
    w: (p.horizontal ? p.length : 1) * cell - gap * 2,
    h: (p.horizontal ? 1 : p.length) * cell - gap * 2,
  };
}

/** 返回第 index 关在关卡列表面板中的按钮位置，index 是关卡序号，从 1 开始 */
export function levelButtonRect(index: number): Rect {
  const step = LAYOUT.levelCell + LAYOUT.levelGap;
  const row = Math.floor((index - 1) / 5);
  const col = (index - 1) % 5;
  return {
    x: LOGICAL_W / 2 + (col - 2) * step - LAYOUT.levelCell / 2,
    y: LAYOUT.levelTop + row * step,
    w: LAYOUT.levelCell,
    h: LAYOUT.levelCell,
  };
}

/** 判断点 p 是否在矩形 r 内 */
export function hit(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly boardWood: CanvasPattern | null;
  private readonly pieceWood: CanvasPattern | null;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('浏览器不支持 Canvas 2D');
    this.canvas = canvas;
    this.ctx = ctx;
    this.boardWood = createWoodPattern(ctx, '#9a6432', '#5c3717', 7);
    this.pieceWood = createWoodPattern(ctx, '#e0b273', '#8a5a26', 11);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** 按窗口大小等比缩放画布，保持 9:16 并居中 */
  resize(): void {
    const maxW = window.innerWidth;
    const maxH = window.innerHeight;
    let cssW = (maxH * LOGICAL_W) / LOGICAL_H;
    let cssH = maxH;
    if (cssW > maxW) {
      cssW = maxW;
      cssH = (maxW * LOGICAL_H) / LOGICAL_W;
    }
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
  }

  /** 绘制一帧画面 */
  draw(view: ViewState): void {
    const ctx = this.ctx;
    const scaleX = this.canvas.width / LOGICAL_W;
    const scaleY = this.canvas.height / LOGICAL_H;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.fillStyle = COLOR.paper;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    this.drawTopBar(view);
    this.drawBoard(view);
    this.drawStatus(view);
    this.drawBottom(view);
    if (view.panel === 'result') this.drawResultPanel(view);
    if (view.panel === 'levels') this.drawLevelsPanel(view);
  }

  private drawTopBar(view: ViewState): void {
    this.drawText(`第 ${view.levelIndex} 关`, 24, 32, 20, COLOR.ink, 'left', 'bold');
    this.drawButton(LAYOUT.undoBtn, '撤销', view.undoEnabled);
    this.drawButton(LAYOUT.restartBtn, '重开', view.panel === 'none' && !view.busy);
  }

  private drawBoard(view: ViewState): void {
    const ctx = this.ctx;
    const b = LAYOUT.board;
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.fillStyle = this.boardWood ?? COLOR.boardFill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(60, 36, 14, 0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = COLOR.boardLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < view.size; i++) {
      const t = (i / view.size) * b.w;
      ctx.moveTo(b.x + t, b.y + 2);
      ctx.lineTo(b.x + t, b.y + b.h - 2);
      ctx.moveTo(b.x + 2, b.y + t);
      ctx.lineTo(b.x + b.w - 2, b.y + t);
    }
    ctx.stroke();

    // 木条只在台面范围内绘制，滑出台面的部分被台面边缘遮挡
    ctx.save();
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.clip();
    for (const p of view.pieces) {
      // 已移除、并且不在动画中的木条不再绘制
      if (view.removed.has(p.id) && !view.offsets.has(p.id)) continue;
      const r = pieceRect(p, view.size);
      const off = view.offsets.get(p.id) ?? { x: 0, y: 0 };
      drawPiece(this.ctx, r.x + off.x, r.y + off.y, r.w, r.h, p.pull, this.pieceWood);
    }
    ctx.restore();
  }

  private drawStatus(view: ViewState): void {
    this.drawText(`失误 ${view.mistakes} 次`, 24, LAYOUT.statusY, 16, COLOR.ink, 'left');
    this.drawStars(326, LAYOUT.statusY, view.stars, 22, 'right');
  }

  private drawBottom(view: ViewState): void {
    this.drawText('点击木条，按正确顺序拆开', LOGICAL_W / 2, LAYOUT.hintY, 14, COLOR.inkSoft);
    this.drawButton(LAYOUT.levelBtn, '选择关卡', true);
  }

  private drawResultPanel(view: ViewState): void {
    const ctx = this.ctx;
    const b = LAYOUT.board;
    ctx.fillStyle = COLOR.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    const c = LAYOUT.resultCard;
    roundRectPath(ctx, c.x, c.y, c.w, c.h, 12);
    ctx.fillStyle = COLOR.card;
    ctx.fill();
    this.drawText('拆解完成', LOGICAL_W / 2, c.y + 44, 20, COLOR.ink, 'center', 'bold');
    this.drawStars(LOGICAL_W / 2, c.y + 104, view.resultStars, 30, 'center');
    const last = view.levels.length > 0 ? view.levels[view.levels.length - 1] : view.levelIndex;
    const label = view.levelIndex >= last ? '返回关卡选择' : '下一关';
    this.drawPrimaryButton(LAYOUT.nextBtn, label);
  }

  private drawLevelsPanel(view: ViewState): void {
    const ctx = this.ctx;
    const b = LAYOUT.board;
    ctx.fillStyle = COLOR.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    this.drawText('选择关卡', LOGICAL_W / 2, LAYOUT.levelTop - 28, 18, COLOR.card, 'center', 'bold');
    for (const index of view.levels) {
      const r = levelButtonRect(index);
      const locked = index > view.unlocked;
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
      ctx.fillStyle = locked ? COLOR.cellLocked : COLOR.cell;
      ctx.fill();
      this.drawText(String(index), r.x + r.w / 2, r.y + r.h / 2 - 6, 16, locked ? COLOR.btnTextDisabled : COLOR.ink);
      this.drawStars(r.x + r.w / 2, r.y + r.h - 12, view.bestStars.get(index) ?? 0, 11, 'center', 4);
    }
  }

  private drawButton(r: Rect, text: string, enabled: boolean): void {
    const ctx = this.ctx;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fillStyle = enabled ? COLOR.btnFill : COLOR.btnFillDisabled;
    ctx.fill();
    ctx.strokeStyle = enabled ? COLOR.btnBorder : COLOR.btnFillDisabled;
    ctx.lineWidth = 1;
    ctx.stroke();
    this.drawText(text, r.x + r.w / 2, r.y + r.h / 2, 15, enabled ? COLOR.ink : COLOR.btnTextDisabled);
  }

  private drawPrimaryButton(r: Rect, text: string): void {
    const ctx = this.ctx;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fillStyle = COLOR.primary;
    ctx.fill();
    this.drawText(text, r.x + r.w / 2, r.y + r.h / 2, 16, COLOR.primaryText);
  }

  /** 绘制一行三颗星，filled 是点亮的数量，spacing 是相邻两颗星的间距 */
  private drawStars(cx: number, cy: number, filled: number, spacing: number, align: 'center' | 'right', radius = 10): void {
    for (let i = 0; i < 3; i++) {
      const offset = (i - 1) * spacing;
      const x = align === 'center' ? cx + offset : cx - (2 - i) * spacing;
      this.drawStar(x, cy, radius, i < filled);
    }
  }

  private drawStar(cx: number, cy: number, r: number, filled: boolean): void {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const radius = i % 2 === 0 ? r : r * 0.45;
      const px = cx + Math.cos(angle) * radius;
      const py = cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = filled ? COLOR.star : COLOR.starEmpty;
    ctx.fill();
  }

  private drawText(
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: CanvasTextAlign = 'center',
    weight: 'normal' | 'bold' = 'normal',
  ): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }
}
```

- [ ] **Step 3: 用入口文件显示第 1 关的静态画面**

把 `src/main.ts` 的内容替换为：

```ts
import { Board } from './core/board.js';
import { LEVELS } from './core/levels.js';
import { Renderer } from './render/renderer.js';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (canvas === null) throw new Error('找不到画布');

const board = new Board(LEVELS[0]);
const renderer = new Renderer(canvas);
renderer.draw({
  levelIndex: LEVELS[0].index,
  size: board.size,
  pieces: board.pieces,
  removed: new Set(),
  offsets: new Map(),
  mistakes: 0,
  stars: 3,
  undoEnabled: false,
  panel: 'none',
  resultStars: 0,
  bestStars: new Map(),
  unlocked: 1,
  levels: LEVELS.map((level) => level.index),
  busy: false,
});
```

- [ ] **Step 4: 编译**

Run: `npm run build`
Expected: 命令成功结束，没有输出错误信息。

- [ ] **Step 5: 启动本地服务**

Run: `python3 -m http.server 8000`
Expected: 终端显示 `Serving HTTP on 0.0.0.0 port 8000`。保持服务运行，进入下一步。

- [ ] **Step 6: 在浏览器中检查静态画面**

用 Firefox 打开 `http://localhost:8000`，逐项检查：

1. 画布是竖屏，按窗口高度等比缩放并居中，两侧留白，页面没有滚动条。
2. 顶部栏左侧显示“第 1 关”，右侧有“撤销”和“重开”两个按钮；“撤销”是灰色的不可用状态。
3. 台面是带有横向木纹的深棕色方形底板，上面有 6×6 的浅色网格线。
4. 台面上有 4 根浅色木纹的木条，每根木条中间有一个箭头。
5. 状态栏左侧显示“失误 0 次”，右侧有三颗金色的星，两者在同一水平线上。
6. 底部显示提示文字“点击木条，按正确顺序拆开”，下面是“选择关卡”按钮。
7. 浏览器的开发者控制台没有报错。

Expected: 以上 7 项全部符合。

- [ ] **Step 7: 停止本地服务并提交**

按 Ctrl+C 停止本地服务。

```bash
git add src/render/wood.ts src/render/renderer.ts src/main.ts
git commit -m "实现木纹、木条与界面绘制"
```

---

### Task 8: 点击交互与游戏流程

**Files:**
- Create: `src/ui/input.ts`
- Modify: `src/main.ts`

**Interfaces:**
- Consumes:
  - Task 1 的 `Point`
  - Task 2 的 `Board`、`starsFor`
  - Task 3 的 `solve`、`validateLevel`
  - Task 5 的 `browserStorage`、`loadProgress`、`saveProgress`、`Progress`
  - Task 6 的 `Animator`
  - Task 7 的 `LAYOUT`、`LOGICAL_W`、`Renderer`、`hit`、`levelButtonRect`、`Panel`、`ViewState`
- Produces:
  - `input.ts` 导出函数 `pointerToLogical(canvas: HTMLCanvasElement, clientX: number, clientY: number, logicalWidth: number): Point`
  - `input.ts` 导出函数 `bindPointer(canvas: HTMLCanvasElement, logicalWidth: number, onPointer: (p: Point) => void): void`

- [ ] **Step 1: 实现输入**

创建 `src/ui/input.ts`：

```ts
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
```

- [ ] **Step 2: 实现游戏流程**

把 `src/main.ts` 的内容替换为：

```ts
import { Board, starsFor } from './core/board.js';
import { LEVELS } from './core/levels.js';
import { solve, validateLevel } from './core/solver.js';
import { LAYOUT, LOGICAL_W, Renderer, hit, levelButtonRect, type Panel, type ViewState } from './render/renderer.js';
import { browserStorage, loadProgress, saveProgress, type Progress } from './storage.js';
import { Animator } from './ui/animation.js';
import { bindPointer } from './ui/input.js';
import type { Point } from './core/types.js';

/** 跳过数据有误的关卡，并说明原因 */
function loadableLevels() {
  return LEVELS.filter((level) => {
    const issues = validateLevel(level);
    if (issues.length === 0 && !solve(level).solvable) {
      issues.push(`关卡 ${level.index}：无解`);
    }
    if (issues.length > 0) {
      console.warn('已跳过这一关', issues);
      return false;
    }
    return true;
  });
}

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (canvas === null) throw new Error('找不到画布');

const storage = browserStorage();
const levels = loadableLevels();
if (levels.length === 0) throw new Error('没有可以游玩的关卡');

let current = 0;
let board = new Board(levels[0]);
let mistakes = 0;
let panel: Panel = 'none';
let resultStars = 0;
let progress: Progress = loadProgress(storage);

const animator = new Animator();
const renderer = new Renderer(canvas);

/** 实际可以游玩的关卡中最大的序号 */
function maxLevelIndex(): number {
  return levels.length === 0 ? 0 : levels[levels.length - 1].index;
}

/**
 * 可以进入的最大关卡序号：
 * 已通关的关卡之后第一个存在的关卡；全部通关时返回实际的最大序号。
 * 只统计 levels 中存在的关卡，存档中指向已跳过关卡的记录会被忽略。
 */
function unlockedIndex(): number {
  let lastCleared = 0;
  for (const level of levels) {
    if ((progress.stars[level.index] ?? 0) > 0) {
      lastCleared = Math.max(lastCleared, level.index);
    }
  }
  const next = levels.find((level) => level.index > lastCleared);
  return next === undefined ? maxLevelIndex() : next.index;
}

/** 进入指定序号的关卡，序号从 1 开始；该序号的关卡不存在时不做任何事 */
function enterLevel(index: number): void {
  const i = levels.findIndex((level) => level.index === index);
  if (i < 0) return;
  current = i;
  board = new Board(levels[current]);
  mistakes = 0;
  resultStars = 0;
  panel = 'none';
}

/** 木条滑出的动画结束后，检查本关是否完成 */
function afterPull(): void {
  if (!board.isClear()) return;
  resultStars = starsFor(mistakes);
  const index = levels[current].index;
  const best = Math.max(progress.stars[index] ?? 0, resultStars);
  progress = { stars: { ...progress.stars, [index]: best } };
  saveProgress(storage, progress);
  panel = 'result';
}

/** 汇总当前状态，供绘制使用 */
function buildView(): ViewState {
  const offsets = new Map<number, Point>();
  for (const id of animator.activeIds()) {
    offsets.set(id, animator.offsetOf(id));
  }
  const bestStars = new Map<number, number>();
  for (const [key, value] of Object.entries(progress.stars)) {
    bestStars.set(Number(key), value);
  }
  return {
    levelIndex: levels[current].index,
    size: board.size,
    pieces: board.pieces,
    removed: board.removedIds,
    offsets,
    mistakes,
    stars: starsFor(mistakes),
    undoEnabled: panel === 'none' && !animator.busy && !board.isInitial(),
    panel,
    resultStars,
    bestStars,
    unlocked: unlockedIndex(),
    levels: levels.map((level) => level.index),
    busy: animator.busy,
  };
}

/** 处理一次点击 */
function onPointer(p: Point): void {
  if (panel === 'result') {
    if (hit(LAYOUT.nextBtn, p)) {
      if (current + 1 < levels.length) {
        enterLevel(levels[current + 1].index);
      } else {
        panel = 'levels';
      }
    }
    return;
  }

  if (panel === 'levels') {
    if (hit(LAYOUT.levelBtn, p)) {
      // 从最后一关的结算进入关卡面板时，关闭面板后回到结算面板
      panel = board.isClear() ? 'result' : 'none';
      return;
    }
    for (const level of levels) {
      if (level.index <= unlockedIndex() && hit(levelButtonRect(level.index), p)) {
        enterLevel(level.index);
        return;
      }
    }
    return;
  }

  if (hit(LAYOUT.undoBtn, p)) {
    if (!animator.busy) board.undo();
    return;
  }

  if (hit(LAYOUT.restartBtn, p)) {
    if (!animator.busy) {
      board.reset();
      mistakes = 0;
    }
    return;
  }

  if (hit(LAYOUT.levelBtn, p)) {
    if (!animator.busy) panel = 'levels';
    return;
  }

  if (animator.busy) return;

  const cell = LAYOUT.board.w / board.size;
  const col = Math.floor((p.x - LAYOUT.board.x) / cell);
  const row = Math.floor((p.y - LAYOUT.board.y) / cell);
  if (col < 0 || col >= board.size || row < 0 || row >= board.size) return;
  const piece = board.pieceAt(col, row);
  if (piece === null) return;

  const result = board.pullResult(piece.id);
  const distance = result.slide * cell;
  if (result.ok) {
    board.remove(piece.id);
    animator.start(piece.id, 'slide-out', piece.pull, distance, afterPull);
  } else {
    mistakes++;
    animator.start(piece.id, 'bump', piece.pull, distance, () => {});
  }
}

function frame(now: number): void {
  animator.update(now);
  renderer.draw(buildView());
  requestAnimationFrame(frame);
}

bindPointer(canvas, LOGICAL_W, onPointer);
requestAnimationFrame(frame);
```

- [ ] **Step 3: 编译并运行测试**

Run: `npm test`
Expected: 输出包含 `# tests 53`、`# pass 53`、`# fail 0`。

- [ ] **Step 4: 启动本地服务**

Run: `python3 -m http.server 8000`
Expected: 终端显示 `Serving HTTP on 0.0.0.0 port 8000`。保持服务运行，进入下一步。

- [ ] **Step 5: 在浏览器中检查点击交互**

用 Firefox 打开 `http://localhost:8000`，逐项检查：

1. 第 1 关：依次点击 4 根木条，每根木条都沿箭头方向滑出台面并消失。
2. 台面清空后出现结算面板，面板显示“拆解完成”、三颗金色的星和“下一关”按钮。
3. 点击“下一关”进入第 2 关，台面上有 5 根木条，状态栏的失误次数为 0。
4. 第 2 关：点击上面那根横向的三格木条（从上往下数第 2 行，从左往右数第 2 列到第 4 列）。它向右滑动一格后弹回原位并抖动，失误次数变为 1，状态栏右侧变为两颗金色的星。
5. 动画播放期间连续点击其他木条，木条不会产生新的移动，失误次数不会增加。
6. 第 2 关：点击最右边一列的纵向四格木条（从上往下数第 2 行到第 5 行），它向下滑出台面，“撤销”按钮变为可用。
7. 点击“撤销”，刚才抽出的木条回到原位。
8. 点击“重开”，本关恢复到 5 根木条的初始布局，失误次数变为 0。
9. 点击“选择关卡”，台面区域显示关卡列表面板，列出 1 到 10 关；第 1 关显示三颗金星，第 2 关显示空星，第 3 关及之后的关卡是灰色的不可选状态。
10. 再次点击“选择关卡”，关卡列表面板关闭。
11. 刷新页面，第 1 关仍然显示三颗金星，并且可以直接进入第 2 关。
12. 浏览器的开发者控制台没有报错。

Expected: 以上 12 项全部符合。

- [ ] **Step 6: 停止本地服务并提交**

按 Ctrl+C 停止本地服务。

```bash
git add src/ui/input.ts src/main.ts
git commit -m "接入点击交互，串联完整的游戏流程"
```

---

### Task 9: 验收走查

**Files:**
- Modify: 无

**Interfaces:**
- Consumes: Task 1 到 Task 8 的全部成果
- Produces: 验收结论

- [ ] **Step 1: 运行全部测试**

Run: `npm test`
Expected: 输出包含 `# tests 53`、`# pass 53`、`# fail 0`。

- [ ] **Step 2: 启动本地服务**

Run: `python3 -m http.server 8000`
Expected: 终端显示 `Serving HTTP on 0.0.0.0 port 8000`。保持服务运行，进入下一步。

- [ ] **Step 3: 完整玩通 10 关**

用 Firefox 打开 `http://localhost:8000`，从第 1 关依次玩到第 10 关。每一关的木条数量如下，可以用来确认进入的是正确的关卡：

| 关卡 | 网格 | 木条数量 |
|---|---|---|
| 1 | 6×6 | 4 |
| 2 | 6×6 | 5 |
| 3 | 6×6 | 6 |
| 4 | 7×7 | 7 |
| 5 | 7×7 | 8 |
| 6 | 7×7 | 9 |
| 7 | 7×7 | 10 |
| 8 | 8×8 | 11 |
| 9 | 8×8 | 13 |
| 10 | 8×8 | 14 |

Expected: 10 关全部可以通关；第 10 关通关后，结算面板的按钮是“返回关卡选择”，点击后打开关卡列表面板，10 关都显示获得的星级。

- [ ] **Step 4: 检查失误与星级的对应关系**

选择第 2 关，先故意点击一根会被挡住的木条，例如从上往下数第 4 行中间的横向三格木条（从左往右数第 3 列到第 5 列），它只在原位抖动，使失误次数变为 1，然后抽出全部木条。
Expected: 状态栏先显示“失误 0 次”和三颗金星；点击被挡住的木条后显示“失误 1 次”和两颗金星；通关后结算面板显示两颗金星。

- [ ] **Step 5: 检查存档**

确认浏览器开发者控制台的应用程序存储中，本地存储的 `sunmao-workshop-progress-v1` 这一项记录了各关的最高星级。关闭页面后重新打开 `http://localhost:8000`。
Expected: 关卡列表面板中各关的星级与关闭前一致。

- [ ] **Step 6: 停止本地服务**

按 Ctrl+C 停止本地服务。

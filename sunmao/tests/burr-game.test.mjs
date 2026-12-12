import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createLubanGame, infoButtonRect, lockViewport, viewButtons } from '../build/games/luban.js';
import { computeLayout, levelButtonRect } from '../build/render/renderer.js';
import { BURR_LEVELS } from '../build/luban/levels.js';
import { Board } from '../build/luban/board.js';
import { ZOOM_MAX, ZOOM_MIN, createCamera, flipCamera, project, rotateCamera } from '../build/luban/camera.js';
import { collectFaces } from '../build/luban/mesh.js';
import { pickPiece, pullDirection } from '../build/luban/pick.js';
import { INFO_PAGES, infoLayout } from '../build/luban/info.js';
import { loadProgress, STORAGE_KEY } from '../build/storage.js';

/** 卷二进度在本地存储中的键 */
const BURR_KEY = 'sunmao-workshop-burr-progress-v1';
/** 「怎么玩」是否已经自动展示过的标记 */
const GUIDE_KEY = 'sunmao-workshop-burr-guide-v1';
/** 进入关卡后的输入锁时长，单位毫秒 */
const INPUT_LOCK = 250;
/** 提示高亮的持续时间，单位毫秒 */
const HINT_DURATION = 2500;
/** 挡路木条发红的持续时间，单位毫秒 */
const BLOCK_DURATION = 1500;
/** 展开视图里每根木条沿长轴错开的距离 */
const EXPLODE_GAP = 1.4;
/** 每页关卡数 */
const PAGE_SIZE = 15;

/**
 * 假时钟：模块内部统一读 Date.now()，测试里手动推进时间。
 * 这样动画结束、提示到期和输入锁都可以精确控制。
 */
let clock = 1_800_000_000_000;
const realNow = Date.now;
Date.now = () => clock;
after(() => {
  Date.now = realNow;
});

/** 时间前进 ms 毫秒 */
function advance(ms) {
  clock += ms;
}

/** 角度转弧度 */
const rad = (deg) => (deg * Math.PI) / 180;

/** 拖动 1 个逻辑像素转过的角度，由 rotateCamera 的行为反推 */
const ROTATE_SPEED = rotateCamera(createCamera(), 1, 0).yaw - createCamera().yaw;

/** 依次尝试的视角：四个方位角 × 四个俯仰角，第一个是默认视角 */
const VIEWS = [35, 125, 215, 305].flatMap((yaw) =>
  [30, -30, 60, -60].map((pitch) => ({ yaw: rad(yaw), pitch: rad(pitch) })),
);

/** 一个 Proxy 假画布：已知属性照常读写，未知属性返回空函数 */
function fakeCanvas(texts) {
  const state = {
    globalAlpha: 1,
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    measureText: (s) => ({ width: String(s).length * 12 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText: (text, x, y) => {
      texts.push({ text: String(text), x, y });
    },
  };
  return new Proxy(state, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
}

/**
 * 创建一个带假渲染器、内存存储和假宿主的玩法模块。
 * 默认已经看过「怎么玩」，这样进入关卡后停在游戏画面上。
 */
function createSession(seed = [], { guideSeen = true } = {}) {
  const layout = computeLayout(360, 640, 0, 0);
  const texts = [];
  const ctx = fakeCanvas(texts);
  const renderer = {
    layout,
    pixelScale: 1,
    drawWith(draw) {
      draw(ctx, layout);
    },
    toLogical(x, y) {
      return { x, y };
    },
  };
  const store = new Map(seed);
  if (guideSeen) store.set(GUIDE_KEY, '1');
  const storage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
  };
  const log = { home: 0, titles: [], sounds: [], vibrations: [] };
  const host = {
    renderer,
    storage,
    /** 假画布没有 getContext，模块会按「设备不支持 WebGL」处理 */
    createCanvas() {
      return {};
    },
    requestHome() {
      log.home++;
    },
    setShareTitle(title) {
      log.titles.push(title);
    },
    playSound(kind) {
      log.sounds.push(kind);
    },
    vibrate(kind) {
      log.vibrations.push(kind);
    },
  };
  const game = createLubanGame(host);
  return {
    game,
    host,
    layout,
    store,
    storage,
    log,
    texts,
    /** 测试里跟踪的相机，与模块里的相机保持一致 */
    cam: createCamera(),
    center(r) {
      return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    },
    /** 按下并抬起，视为一次点击 */
    tap(p) {
      game.onPointer(p, [p]);
      game.onPointerUp();
    },
    tapRect(r) {
      this.tap(this.center(r));
    },
    /** 画出的全部文字 */
    drawnTexts() {
      return texts.map((t) => t.text);
    },
  };
}

/** 推进时间并跑一帧，让正在播放的动画结束 */
function settle(s) {
  advance(1000);
  s.game.update();
}

/** 按测试里跟踪的相机拼出拾取用的锁体状态 */
function lockView(level, mirror, poses = new Map()) {
  return {
    size: level.size,
    pieces: level.pieces,
    removed: mirror.removedIds,
    poses,
    hintId: null,
    hintDir: null,
    hintPulse: 0,
    blockIds: [],
    blockPulse: 0,
  };
}

/**
 * 在给定相机下找一个能点中 pieceId 且抽出方向为 dir 的位置。
 * 只接受位于三维视图内、不压住视口按钮、并且拾取结果确实是这根木条这个方向的点。
 * extra 是展开视图里锁体多占的长度，与模块里的视口保持一致。
 */
function findClickPoint(s, view, camera, pieceId, dir, extra = 0) {
  const piece = view.pieces.find((p) => p.id === pieceId);
  assert.ok(piece !== undefined, `关卡里没有木条 ${pieceId}`);
  const board = s.layout.board;
  const vp = lockViewport(board, view.size, extra);
  const buttons = Object.values(viewButtons(s.layout));
  for (const face of collectFaces(view)) {
    if (face.pieceId !== pieceId) continue;
    if (pullDirection(piece, face.cell) !== dir) continue;
    const pts = face.corners.map((c) => project(c, camera, view.size, vp));
    const x = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
    const y = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;
    if (x < board.x || x > board.x + board.w || y < board.y || y > board.y + board.h) continue;
    if (buttons.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) continue;
    const hit = pickPiece(view, camera, view.size, vp, x, y);
    if (hit !== null && hit.pieceId === pieceId && hit.dir === dir) return { x, y };
  }
  return null;
}

/** 把相机拖到 target 视角；测试里跟踪的相机按同样的增量转动 */
function rotateTo(s, target) {
  const dx = (target.yaw - s.cam.yaw) / ROTATE_SPEED;
  const dy = (target.pitch - s.cam.pitch) / ROTATE_SPEED;
  if (Math.hypot(dx, dy) < 1) return;
  const p = s.center(s.layout.board);
  const q = { x: p.x + dx, y: p.y + dy };
  s.game.onPointer(p, [p]);
  s.game.onPointerMove(q, [q]);
  s.game.onPointerUp();
  s.cam = rotateCamera(s.cam, dx, dy);
}

/** 点击指定木条的指定一端；必要时转动视角，直到找到一个能点中的位置 */
function clickPiece(s, level, mirror, id, dir) {
  const view = lockView(level, mirror);
  // 先把视角复位，保证测试里跟踪的相机与模块一致
  s.tapRect(viewButtons(s.layout).reset);
  s.cam = createCamera();
  for (const target of VIEWS) {
    rotateTo(s, target);
    const p = findClickPoint(s, view, s.cam, id, dir);
    if (p !== null) {
      s.tap(p);
      return;
    }
  }
  assert.fail(`找不到能点中木条 ${id}（方向 ${dir}）的位置`);
}

/** 找一根当前被挡住的木条及其一端 */
function findBlocked(level, mirror) {
  for (const piece of level.pieces) {
    if (mirror.isRemoved(piece.id)) continue;
    for (const dir of [1, -1]) {
      if (!mirror.canPull(piece.id, dir)) return { id: piece.id, dir };
    }
  }
  assert.fail(`关卡 ${level.index} 里应该存在被挡住的木条`);
}

/** 找一根当前被挡住、并且在给定相机下点得到的木条，返回它的编号、方向和点击位置 */
function findBlockedClick(s, level, mirror, camera, { view, extra } = {}) {
  const target = view ?? lockView(level, mirror);
  for (const piece of level.pieces) {
    if (mirror.isRemoved(piece.id)) continue;
    for (const dir of [1, -1]) {
      if (mirror.canPull(piece.id, dir)) continue;
      const point = findClickPoint(s, target, camera, piece.id, dir, extra);
      if (point !== null) return { id: piece.id, dir, point };
    }
  }
  assert.fail(`关卡 ${level.index} 在当前视角下找不到点得到的被挡木条`);
}

/** 依次点掉所有可抽出的木条直到清空 */
function clearLevel(s, level) {
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);
  let clicks = 0;
  while (!mirror.isClear()) {
    const moves = mirror.pullable();
    assert.ok(moves.length > 0, `关卡 ${level.index} 应该可解`);
    clickPiece(s, level, mirror, moves[0].id, moves[0].dir);
    assert.equal(mirror.remove(moves[0].id, moves[0].dir), true);
    settle(s);
    clicks++;
  }
  return clicks;
}

test('进入第 1 关后依次点击可抽木条直到通关：结算面板、星级与存档', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  assert.equal(s.game.id, 'luban');
  s.game.enter();
  assert.deepEqual(s.game.debugState(), {
    panel: 'none',
    level: 1,
    remaining: level.pieces.length,
    mistakes: 0,
    totalStars: 0,
    hint: false,
    blocked: [],
    zoom: 1,
    exploded: false,
    moving: null,
    view: { removed: [], poses: [] },
  });
  assert.equal(s.log.titles.at(-1), '榫卯工坊 · 鲁班锁 第 1 关');

  assert.equal(clearLevel(s, level), level.pieces.length);

  const state = s.game.debugState();
  assert.equal(state.panel, 'result');
  assert.equal(state.remaining, 0);
  assert.equal(state.mistakes, 0);
  assert.equal(state.totalStars, 3);
  // 最高星级写进卷二自己的存档键
  assert.deepEqual(loadProgress(s.storage, BURR_KEY), { stars: { 1: 3 } });
  assert.equal(s.store.has(STORAGE_KEY), false);
  assert.equal(s.log.titles.at(-1), '我在榫卯工坊拆开了第 1 把鲁班锁，获得 3 星');
  // 每根木条一次抽出音效与轻震动，通关时播放通关音效
  assert.equal(s.log.sounds.filter((k) => k === 'pull').length, level.pieces.length);
  assert.equal(s.log.sounds.at(-1), 'clear');
  assert.equal(s.log.vibrations.filter((k) => k === 'light').length, level.pieces.length);
  assert.deepEqual(s.game.summary(), {
    total: BURR_LEVELS.length,
    cleared: 1,
    stars: 3,
    startLevel: 2,
  });

  // 结算面板画在三维视图上
  s.game.draw();
  const texts = s.drawnTexts();
  assert.ok(texts.includes('拆解完成'));
  assert.ok(texts.includes('失误 0 次'));
  assert.ok(texts.includes('重玩本关'));
  assert.ok(texts.includes('下一关'));
});

test('抽出动画：滑出的木条在动画期间仍然画出来，播完之后才消失', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);
  const move = mirror.pullable()[0];
  clickPiece(s, level, mirror, move.id, move.dir);
  assert.equal(mirror.remove(move.id, move.dir), true);

  // 动画刚开始：木条已经记入台面的移除列表，但视图里仍然画着它，并带着位移
  let state = s.game.debugState();
  assert.equal(state.moving, 'out');
  assert.equal(state.view.removed.includes(move.id), false);
  assert.deepEqual(state.view.poses.map(([id]) => id), [move.id]);
  // 动画期间持续重绘
  assert.equal(s.game.update(), true);
  advance(100);
  state = s.game.debugState();
  assert.equal(state.moving, 'out');
  assert.equal(state.view.poses[0][1] > 0, true, '滑出的木条应该已经离开原位');
  assert.equal(s.game.update(), true);

  // 播完之后木条才从视图里消失
  settle(s);
  state = s.game.debugState();
  assert.equal(state.moving, null);
  assert.equal(state.view.removed.includes(move.id), true);
  assert.deepEqual(state.view.poses, []);
});

test('点击被挡木条：失误加 1，播放被挡音效与重震动，木条留在原位', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);
  const blocked = findBlocked(level, mirror);

  clickPiece(s, level, mirror, blocked.id, blocked.dir);

  assert.equal(s.game.debugState().mistakes, 1);
  assert.equal(s.game.debugState().remaining, level.pieces.length);
  assert.equal(s.log.sounds.at(-1), 'bump');
  assert.equal(s.log.vibrations.at(-1), 'heavy');
  // 动画播放中需要重绘
  assert.equal(s.game.update(), true);

  settle(s);
  assert.equal(s.game.debugState().mistakes, 1);
  assert.equal(s.game.debugState().panel, 'none');
  assert.equal(s.game.debugState().remaining, level.pieces.length);
  assert.equal(mirror.isRemoved(blocked.id), false);
});

test('被挡时挡路的木条发红，1.5 秒后消失；底部提示说明先拆它', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);
  const blocked = findBlockedClick(s, level, mirror, createCamera());
  const expected = mirror.pullResult(blocked.id, blocked.dir).blockedBy;
  assert.ok(expected.length > 0, '被挡的木条应该给出挡路的木条');

  s.tap(blocked.point);
  assert.deepEqual(s.game.debugState().blocked, [...expected]);
  // 回弹动画已经播完，红光还在，继续重绘
  advance(1000);
  assert.equal(s.game.update(), true);
  s.game.draw();
  assert.ok(s.drawnTexts().includes('被发红的木条挡住了，先拆掉它'));

  // 红光到期后补画一帧，之后回到空闲
  advance(BLOCK_DURATION);
  assert.deepEqual(s.game.debugState().blocked, []);
  assert.equal(s.game.update(), true);
  s.game.draw();
  assert.equal(s.game.update(), false);
});

test('动画期间不接受操作', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);
  const moves = mirror.pullable();
  clickPiece(s, level, mirror, moves[0].id, moves[0].dir);
  assert.equal(mirror.remove(moves[0].id, moves[0].dir), true);

  // 滑出动画还没结束就点一根被挡的木条
  const blocked = findBlockedClick(s, level, mirror, s.cam);
  s.tap(blocked.point);

  assert.equal(s.game.debugState().mistakes, 0);
  assert.equal(s.game.debugState().remaining, level.pieces.length - 1);
  assert.deepEqual(s.log.sounds, ['pull']);
  assert.deepEqual(s.log.vibrations, ['light']);
});

test('提示：出现高亮，2.5 秒后消失；空闲时不再重绘', () => {
  const s = createSession();
  s.game.enter();
  advance(INPUT_LOCK + 50);

  s.tapRect(s.layout.hintBtn);
  assert.equal(s.game.debugState().hint, true);
  // 带提示的一帧要能画出来
  assert.equal(s.game.update(), true);
  s.game.draw();
  assert.ok(s.drawnTexts().includes('发光的木条能抽出：点它靠近箭头的一端'));

  advance(HINT_DURATION - 1);
  assert.equal(s.game.debugState().hint, true);
  advance(2);
  assert.equal(s.game.debugState().hint, false);
  // 到期后补画一帧让高亮和箭头消失
  assert.equal(s.game.update(), true);
  s.game.draw();
  assert.equal(s.game.update(), false);
});

test('撤销把最近移除的木条放回且不改失误数，重开清零', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);

  const blocked = findBlocked(level, mirror);
  clickPiece(s, level, mirror, blocked.id, blocked.dir);
  settle(s);
  assert.equal(s.game.debugState().mistakes, 1);

  const move = mirror.pullable()[0];
  clickPiece(s, level, mirror, move.id, move.dir);
  assert.equal(mirror.remove(move.id, move.dir), true);
  settle(s);
  assert.equal(s.game.debugState().remaining, level.pieces.length - 1);

  s.tapRect(s.layout.undoBtn);
  assert.equal(mirror.undo(), move.id);
  assert.equal(s.game.debugState().remaining, level.pieces.length);
  assert.equal(s.game.debugState().mistakes, 1);

  clickPiece(s, level, mirror, move.id, move.dir);
  assert.equal(mirror.remove(move.id, move.dir), true);
  settle(s);
  assert.equal(s.game.debugState().remaining, level.pieces.length - 1);

  s.tapRect(s.layout.restartBtn);
  mirror.reset();
  assert.equal(s.game.debugState().remaining, level.pieces.length);
  assert.equal(s.game.debugState().mistakes, 0);
});

test('关卡选择：翻页、锁定关卡不可进入、当前关可以重新进入', () => {
  const s = createSession();
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const pageCount = Math.ceil(BURR_LEVELS.length / PAGE_SIZE);

  s.tapRect(s.layout.levelBtn);
  assert.equal(s.game.debugState().panel, 'levels');
  s.game.draw();
  assert.ok(s.drawnTexts().includes('选择关卡'));
  assert.ok(s.drawnTexts().includes(`第 1 / ${pageCount} 页`));
  assert.ok(s.drawnTexts().includes(`已获得 0 / ${BURR_LEVELS.length * 3} 颗星`));

  s.tapRect(s.layout.pageNextBtn);
  s.game.draw();
  assert.ok(s.drawnTexts().includes(`第 2 / ${pageCount} 页`));

  // 第 2 页第一格是第 16 关，尚未解锁，点击无效
  s.tapRect(levelButtonRect(s.layout, 0));
  assert.equal(s.game.debugState().panel, 'levels');
  assert.equal(s.game.debugState().level, 1);

  // 回到第 1 页，第 2 关同样锁定
  s.tapRect(s.layout.pagePrevBtn);
  s.game.draw();
  assert.ok(s.drawnTexts().includes(`第 1 / ${pageCount} 页`));
  s.tapRect(levelButtonRect(s.layout, 1));
  assert.equal(s.game.debugState().panel, 'levels');
  assert.equal(s.game.debugState().level, 1);

  // 当前关可以重新进入
  s.tapRect(levelButtonRect(s.layout, 0));
  assert.equal(s.game.debugState().panel, 'none');
  assert.equal(s.game.debugState().level, 1);
});

test('通关后下一关解锁，可以从关卡列表进入', () => {
  const s = createSession([[BURR_KEY, JSON.stringify({ stars: { 1: 3 } })]]);
  s.game.enter();
  // 从首页进入时直接停在可以进入的最大关卡
  assert.equal(s.game.debugState().level, 2);
  advance(INPUT_LOCK + 50);

  s.tapRect(s.layout.levelBtn);
  s.tapRect(levelButtonRect(s.layout, 1));
  assert.equal(s.game.debugState().panel, 'none');
  assert.equal(s.game.debugState().level, 2);

  // 第 3 关仍然锁定
  advance(INPUT_LOCK + 50);
  s.tapRect(s.layout.levelBtn);
  s.tapRect(levelButtonRect(s.layout, 2));
  assert.equal(s.game.debugState().panel, 'levels');
  assert.equal(s.game.debugState().level, 2);
});

test('结算面板：重玩本关回到初始布局，下一关进入下一关', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  clearLevel(s, level);
  assert.equal(s.game.debugState().panel, 'result');

  s.tapRect(s.layout.replayBtn);
  assert.equal(s.game.debugState().panel, 'none');
  assert.equal(s.game.debugState().level, 1);
  assert.equal(s.game.debugState().remaining, level.pieces.length);
  assert.equal(s.game.debugState().mistakes, 0);

  clearLevel(s, level);
  assert.equal(s.game.debugState().panel, 'result');

  s.tapRect(s.layout.nextBtn);
  assert.equal(s.game.debugState().panel, 'none');
  assert.equal(s.game.debugState().level, 2);
  assert.equal(s.log.titles.at(-1), '榫卯工坊 · 鲁班锁 第 2 关');
});

test('最后一关通关后主按钮是「返回关卡选择」，点击后打开关卡列表', () => {
  const last = BURR_LEVELS[BURR_LEVELS.length - 1];
  const stars = {};
  for (const level of BURR_LEVELS) {
    if (level.index !== last.index) stars[level.index] = 3;
  }
  const s = createSession([[BURR_KEY, JSON.stringify({ stars })]]);
  s.game.enter();
  assert.equal(s.game.debugState().level, last.index);

  clearLevel(s, last);
  assert.equal(s.game.debugState().panel, 'result');
  s.game.draw();
  assert.ok(s.drawnTexts().includes('返回关卡选择'));

  s.tapRect(s.layout.nextBtn);
  assert.equal(s.game.debugState().panel, 'levels');
  // 关闭关卡列表后回到结算面板
  s.tapRect(s.layout.levelBtn);
  assert.equal(s.game.debugState().panel, 'result');
});

test('全部通关时首页入口回到第 1 关', () => {
  const stars = {};
  for (const level of BURR_LEVELS) stars[level.index] = 3;
  const s = createSession([[BURR_KEY, JSON.stringify({ stars })]]);
  assert.deepEqual(s.game.summary(), {
    total: BURR_LEVELS.length,
    cleared: BURR_LEVELS.length,
    stars: BURR_LEVELS.length * 3,
    startLevel: 1,
  });
  s.game.enter();
  assert.equal(s.game.debugState().level, 1);
});

test('第一次进入自动打开「怎么玩」，关闭后不再自动打开', () => {
  const s = createSession([], { guideSeen: false });
  s.game.enter();
  assert.equal(s.game.debugState().panel, 'info');
  assert.equal(s.store.get(GUIDE_KEY), '1');
  s.game.draw();
  assert.ok(s.drawnTexts().includes('怎么玩'));

  // 关闭后可以正常游玩
  advance(INPUT_LOCK + 50);
  s.tapRect(infoLayout(s.layout.infoPanel, 0).close);
  assert.equal(s.game.debugState().panel, 'none');

  // 再次进入不再自动打开
  s.game.leave();
  s.game.enter();
  assert.equal(s.game.debugState().panel, 'none');
});

test('说明面板：打开、翻页、关闭，不影响当前关卡', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const panel = s.layout.infoPanel;

  s.tapRect(infoButtonRect(s.layout, 1));
  assert.equal(s.game.debugState().panel, 'info');
  s.game.draw();
  assert.ok(s.drawnTexts().includes(INFO_PAGES[0].title));

  // 首页没有上一页
  const first = infoLayout(panel, 0);
  assert.equal(first.prev, null);
  s.tapRect(first.next);
  s.game.draw();
  assert.ok(s.drawnTexts().includes(INFO_PAGES[1].title));

  const second = infoLayout(panel, 1);
  s.tapRect(second.prev);
  s.game.draw();
  assert.ok(s.drawnTexts().includes(INFO_PAGES[0].title));

  // 一路翻到末页，末页没有下一页
  let page = 0;
  for (;;) {
    const buttons = infoLayout(panel, page);
    if (buttons.next === null) break;
    s.tapRect(buttons.next);
    page++;
  }
  assert.equal(page, INFO_PAGES.length - 1);
  s.game.draw();
  assert.ok(s.drawnTexts().includes(INFO_PAGES[INFO_PAGES.length - 1].title));

  s.tapRect(infoLayout(panel, page).close);
  assert.equal(s.game.debugState().panel, 'none');
  assert.equal(s.game.debugState().level, 1);
  assert.equal(s.game.debugState().remaining, level.pieces.length);
  assert.equal(s.game.debugState().mistakes, 0);
});

test('小识：带演示的一页持续重绘，其余页面空闲时不重绘', () => {
  const s = createSession();
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const panel = s.layout.infoPanel;

  s.tapRect(infoButtonRect(s.layout, 1));
  s.game.draw();
  assert.equal(s.game.update(), false);

  // 翻到带演示的一页：演示一直在播放，需要持续重绘
  const demoPage = INFO_PAGES.findIndex((page) => page.demo === true);
  for (let page = 0; page < demoPage; page++) s.tapRect(infoLayout(panel, page).next);
  assert.notEqual(infoLayout(panel, demoPage).demo, null);
  assert.equal(s.game.update(), true);
  s.game.draw();
  assert.ok(s.drawnTexts().includes(INFO_PAGES[demoPage].title));
});

test('卷二进度使用独立存档键，与卷一互不干扰', () => {
  const chaisun = JSON.stringify({ stars: { 1: 2, 2: 1 } });
  const s = createSession([[STORAGE_KEY, chaisun]]);
  s.game.enter();
  assert.equal(s.game.debugState().totalStars, 0);

  clearLevel(s, BURR_LEVELS[0]);
  assert.deepEqual(loadProgress(s.storage, BURR_KEY), { stars: { 1: 3 } });
  // 卷一存档原样保留
  assert.equal(s.store.get(STORAGE_KEY), chaisun);
  assert.deepEqual(loadProgress(s.storage), { stars: { 1: 2, 2: 1 } });

  // 重新进入玩法时读回卷二进度
  const again = createLubanGame(s.host);
  assert.deepEqual(again.summary(), {
    total: BURR_LEVELS.length,
    cleared: 1,
    stars: 3,
    startLevel: 2,
  });
});

test('拖动旋转视角：超过阈值的拖动不触发点击，小幅移动仍按点击处理', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);
  const blocked = findBlockedClick(s, level, mirror, createCamera());
  const p = blocked.point;

  // 拖动超过阈值：视角转动，不触发点击
  const dx = 40;
  const q = { x: p.x + dx, y: p.y };
  s.game.onPointer(p, [p]);
  s.game.onPointerMove(q, [q]);
  s.game.onPointerUp();
  assert.equal(s.game.debugState().mistakes, 0);
  assert.equal(s.game.debugState().remaining, level.pieces.length);

  // 视角确实转了：按转动后的相机找位置才点得中
  const r = findBlockedClick(s, level, mirror, rotateCamera(createCamera(), dx, 0)).point;
  s.tap(r);
  assert.equal(s.game.debugState().mistakes, 1);
  settle(s);

  // 复位后，小幅移动（不超过阈值）仍然按点击处理
  s.tapRect(viewButtons(s.layout).reset);
  const again = findBlockedClick(s, level, mirror, createCamera()).point;
  const wobble = { x: again.x + 6, y: again.y + 4 };
  s.game.onPointer(again, [again]);
  s.game.onPointerMove(wobble, [wobble]);
  s.game.onPointerUp();
  assert.equal(s.game.debugState().mistakes, 2);
});

test('捏合缩放：两指张开放大、收拢缩小，抬起不触发点击', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);
  const p = findBlockedClick(s, level, mirror, createCamera()).point;

  /** 两根手指分别位于 p 左右两侧 offset 处 */
  const fingers = (offset) => [
    { x: p.x - offset, y: p.y },
    { x: p.x + offset, y: p.y },
  ];

  // 第一根手指按下，随后第二根手指按下：间距 40
  s.game.onPointer(p, [p]);
  s.game.onPointerMove(p, fingers(20));
  s.game.onPointer(p, fingers(20));
  // 张开到间距 80：放大 2 倍
  s.game.onPointerMove(p, fingers(40));
  assert.equal(s.game.debugState().zoom, 2);
  // 收拢到间距 60：缩小到 1.5 倍
  s.game.onPointerMove(p, fingers(30));
  assert.equal(s.game.debugState().zoom, 1.5);
  // 一直收拢到下限，一直张开到上限
  s.game.onPointerMove(p, fingers(3));
  assert.equal(s.game.debugState().zoom, ZOOM_MIN);
  s.game.onPointerMove(p, fingers(300));
  assert.equal(s.game.debugState().zoom, ZOOM_MAX);

  // 抬起第一根手指，剩下的那根手指移动、再抬起：都不触发点击
  s.game.onPointerUp();
  const rest = { x: p.x + 300, y: p.y };
  s.game.onPointerMove(rest, [rest]);
  s.game.onPointerUp();
  assert.equal(s.game.debugState().mistakes, 0);
  assert.equal(s.game.debugState().remaining, level.pieces.length);
});

test('放大、缩小按钮：倍数按 1.25 递增并钳制在范围内，复位回到 1', () => {
  const s = createSession();
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const buttons = viewButtons(s.layout);

  /** 点一下按钮，等过渡播完，读出最终的倍数 */
  function zoomAfter(r) {
    s.tapRect(r);
    advance(1000);
    s.game.update();
    return s.game.debugState().zoom;
  }

  assert.equal(zoomAfter(buttons.zoomIn), 1.25);
  assert.equal(zoomAfter(buttons.zoomIn), 1.5625);
  // 一直放大到上限
  let zoom = 1.5625;
  while (zoom < ZOOM_MAX) zoom = zoomAfter(buttons.zoomIn);
  assert.equal(zoom, ZOOM_MAX);
  // 已经在上限时再点放大没有任何变化
  assert.equal(zoomAfter(buttons.zoomIn), ZOOM_MAX);

  // 复位回到默认倍数
  s.tapRect(buttons.reset);
  assert.equal(s.game.debugState().zoom, 1);

  // 一直缩小到下限
  zoom = 1;
  while (zoom > ZOOM_MIN) zoom = zoomAfter(buttons.zoomOut);
  assert.equal(zoom, ZOOM_MIN);
});

test('按钮上按下后小幅移动仍然触发按钮，拖走则不触发', () => {
  const s = createSession();
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const buttons = viewButtons(s.layout);
  const p = s.center(buttons.zoomIn);

  // 按下「放大」后手指晃动 20 像素：抬起时仍然算点击
  const wobble = { x: p.x + 20, y: p.y + 5 };
  s.game.onPointer(p, [p]);
  s.game.onPointerMove(wobble, [wobble]);
  s.game.onPointerUp();
  advance(1000);
  s.game.update();
  assert.equal(s.game.debugState().zoom, 1.25);

  // 拖走 40 像素：不算点击
  s.tapRect(buttons.reset);
  const away = { x: p.x + 40, y: p.y };
  s.game.onPointer(p, [p]);
  s.game.onPointerMove(away, [away]);
  s.game.onPointerUp();
  advance(1000);
  s.game.update();
  assert.equal(s.game.debugState().zoom, 1);
});

test('视口按钮按点击处理：翻转、展开、复位', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);
  const buttons = viewButtons(s.layout);
  let mistakes = 0;

  /** 在给定相机下点一根被挡的木条，失误次数应该加 1 */
  function tapBlocked(camera, options) {
    s.tap(findBlockedClick(s, level, mirror, camera, options).point);
    assert.equal(s.game.debugState().mistakes, ++mistakes);
    settle(s);
  }

  // 在按钮上按下再拖走：算拖走，不触发按钮
  const flip = s.center(buttons.flip);
  const away = { x: flip.x + 40, y: flip.y };
  s.game.onPointer(flip, [flip]);
  s.game.onPointerMove(away, [away]);
  s.game.onPointerUp();
  tapBlocked(createCamera());

  // 翻转后从下方观察
  s.tapRect(buttons.flip);
  tapBlocked(flipCamera(createCamera()));

  // 展开后木条沿长轴错开，按模块给出的位移找位置，仍然点得中
  s.tapRect(buttons.reset);
  s.tapRect(buttons.explode);
  assert.equal(s.game.debugState().exploded, true);
  settle(s);
  const poses = new Map(s.game.debugState().view.poses.map(([id, offset]) => [id, { offset, alpha: 1 }]));
  tapBlocked(createCamera(), { view: lockView(level, mirror, poses), extra: 2 * EXPLODE_GAP });

  // 收拢、翻转后复位，回到默认视角
  s.tapRect(buttons.explode);
  settle(s);
  assert.deepEqual(s.game.debugState().view.poses, []);
  s.tapRect(buttons.flip);
  s.tapRect(buttons.reset);
  tapBlocked(createCamera());
});

test('展开视图：同一方向的木条一正一负错开，收拢后回到原位', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const buttons = viewButtons(s.layout);
  const all = level.pieces.map((p) => p.id).sort((a, b) => a - b);

  s.tapRect(buttons.explode);
  assert.equal(s.game.debugState().exploded, true);
  // 过渡期间每一帧都重绘，全部木条都带着位移
  advance(100);
  assert.equal(s.game.update(), true);
  assert.deepEqual(s.game.debugState().view.poses.map(([id]) => id), all);
  settle(s);

  const offsets = Object.fromEntries(s.game.debugState().view.poses);
  for (const axis of ['x', 'y', 'z']) {
    const pair = level.pieces.filter((p) => p.axis === axis);
    assert.equal(pair.length, 2);
    assert.equal(Math.abs(offsets[pair[0].id]), EXPLODE_GAP);
    assert.equal(offsets[pair[0].id], -offsets[pair[1].id]);
  }

  s.tapRect(buttons.explode);
  assert.equal(s.game.debugState().exploded, false);
  settle(s);
  assert.deepEqual(s.game.debugState().view.poses, []);
});

test('任意界面都可以回到工坊首页', () => {
  const s = createSession();
  s.game.enter();
  advance(INPUT_LOCK + 50);
  s.tapRect(s.layout.homeBackBtn);
  assert.equal(s.log.home, 1);

  s.game.leave();
  s.game.enter();
  advance(INPUT_LOCK + 50);
  s.tapRect(s.layout.levelBtn);
  s.tapRect(s.layout.homeBackBtn);
  assert.equal(s.log.home, 2);
});

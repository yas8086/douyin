import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createLubanGame, infoButtonRect, lockViewport, viewButtons } from '../build/games/luban.js';
import { computeLayout, levelButtonRect } from '../build/render/renderer.js';
import { BURR_LEVELS } from '../build/luban/levels.js';
import { Board } from '../build/luban/board.js';
import { createCamera, flipCamera, project, rotateCamera } from '../build/luban/camera.js';
import { collectFaces } from '../build/luban/mesh.js';
import { pickPiece, pullDirection } from '../build/luban/pick.js';
import { INFO_PAGES, infoLayout } from '../build/luban/info.js';
import { loadProgress, STORAGE_KEY } from '../build/storage.js';

/** 卷二进度在本地存储中的键 */
const BURR_KEY = 'sunmao-workshop-burr-progress-v1';
/** 进入关卡后的输入锁时长，单位毫秒 */
const INPUT_LOCK = 250;
/** 提示高亮的持续时间，单位毫秒 */
const HINT_DURATION = 2500;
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

/** 创建一个带假渲染器、内存存储和假宿主的玩法模块 */
function createSession(seed = []) {
  const layout = computeLayout(360, 640, 0, 0);
  const texts = [];
  const ctx = fakeCanvas(texts);
  const renderer = {
    layout,
    drawWith(draw) {
      draw(ctx, layout);
    },
    toLogical(x, y) {
      return { x, y };
    },
  };
  const store = new Map(seed);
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
      game.onPointer(p);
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
function lockView(level, mirror) {
  return {
    size: level.size,
    pieces: level.pieces,
    removed: mirror.removedIds,
    poses: new Map(),
    hintId: null,
    hintDir: null,
    hintPulse: 0,
  };
}

/**
 * 在给定相机下找一个能点中 pieceId 且抽出方向为 dir 的位置。
 * 只接受位于三维视图内、不压住视口按钮、并且拾取结果确实是这根木条这个方向的点。
 */
function findClickPoint(s, view, camera, pieceId, dir) {
  const piece = view.pieces.find((p) => p.id === pieceId);
  assert.ok(piece !== undefined, `关卡里没有木条 ${pieceId}`);
  const board = s.layout.board;
  const vp = lockViewport(board, view.size);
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
  s.game.onPointer(p);
  s.game.onPointerMove({ x: p.x + dx, y: p.y + dy });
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
function findBlockedClick(s, level, mirror, camera) {
  const view = lockView(level, mirror);
  for (const piece of level.pieces) {
    if (mirror.isRemoved(piece.id)) continue;
    for (const dir of [1, -1]) {
      if (mirror.canPull(piece.id, dir)) continue;
      const point = findClickPoint(s, view, camera, piece.id, dir);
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

test('说明面板：打开、翻页、关闭，不影响当前关卡', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);

  s.tapRect(infoButtonRect(s.layout, 1));
  assert.equal(s.game.debugState().panel, 'info');
  s.game.draw();
  assert.ok(s.drawnTexts().includes(INFO_PAGES[0].title));

  // 首页没有上一页
  const first = infoLayout(s.layout.board, 0);
  assert.equal(first.prev, null);
  s.tapRect(first.next);
  s.game.draw();
  assert.ok(s.drawnTexts().includes(INFO_PAGES[1].title));

  const second = infoLayout(s.layout.board, 1);
  s.tapRect(second.prev);
  s.game.draw();
  assert.ok(s.drawnTexts().includes(INFO_PAGES[0].title));

  // 一路翻到末页，末页没有下一页
  let page = 0;
  for (;;) {
    const buttons = infoLayout(s.layout.board, page);
    if (buttons.next === null) break;
    s.tapRect(buttons.next);
    page++;
  }
  assert.equal(page, INFO_PAGES.length - 1);
  s.game.draw();
  assert.ok(s.drawnTexts().includes(INFO_PAGES[INFO_PAGES.length - 1].title));

  s.tapRect(infoLayout(s.layout.board, page).close);
  assert.equal(s.game.debugState().panel, 'none');
  assert.equal(s.game.debugState().level, 1);
  assert.equal(s.game.debugState().remaining, level.pieces.length);
  assert.equal(s.game.debugState().mistakes, 0);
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
  s.game.onPointer(p);
  s.game.onPointerMove({ x: p.x + dx, y: p.y });
  s.game.onPointerUp();
  assert.equal(s.game.debugState().mistakes, 0);
  assert.equal(s.game.debugState().remaining, level.pieces.length);

  // 视角确实转了：按转动后的相机找位置才点得中
  const q = findBlockedClick(s, level, mirror, rotateCamera(createCamera(), dx, 0)).point;
  s.tap(q);
  assert.equal(s.game.debugState().mistakes, 1);
  settle(s);

  // 复位后，小幅移动（不超过阈值）仍然按点击处理
  s.tapRect(viewButtons(s.layout).reset);
  const again = findBlockedClick(s, level, mirror, createCamera()).point;
  s.game.onPointer(again);
  s.game.onPointerMove({ x: again.x + 3, y: again.y + 2 });
  s.game.onPointerUp();
  assert.equal(s.game.debugState().mistakes, 2);
});

test('视口按钮按点击处理：翻转、缩放循环、复位', () => {
  const s = createSession();
  const level = BURR_LEVELS[0];
  s.game.enter();
  advance(INPUT_LOCK + 50);
  const mirror = new Board(level);
  const buttons = viewButtons(s.layout);
  let mistakes = 0;

  /** 在给定相机下点一根被挡的木条，失误次数应该加 1 */
  function tapBlocked(camera) {
    s.tap(findBlockedClick(s, level, mirror, camera).point);
    assert.equal(s.game.debugState().mistakes, ++mistakes);
    settle(s);
  }

  // 在按钮上按下再拖走：算拖动，不触发按钮
  const flip = s.center(buttons.flip);
  s.game.onPointer(flip);
  s.game.onPointerMove({ x: flip.x + 40, y: flip.y });
  s.game.onPointerUp();
  tapBlocked(createCamera());

  // 翻转后从下方观察
  s.tapRect(buttons.flip);
  tapBlocked(flipCamera(createCamera()));

  // 缩放按 1 → 1.25 → 1.5 → 0.8 → 1 循环
  s.tapRect(buttons.reset);
  for (const zoom of [1.25, 1.5, 0.8, 1]) {
    s.tapRect(buttons.zoom);
    tapBlocked({ ...createCamera(), zoom });
  }

  // 复位回到默认视角
  s.tapRect(buttons.flip);
  s.tapRect(buttons.reset);
  tapBlocked(createCamera());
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

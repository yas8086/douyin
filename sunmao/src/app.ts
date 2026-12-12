import type { Point } from './core/types.js';
import { createChaisunGame } from './games/chaisun.js';
import { createLubanGame } from './games/luban.js';
import type { GameHost, GameModule } from './games/types.js';
import type { Env, SoundKind } from './platform/env.js';
import { hit, Renderer, type HomeView } from './render/renderer.js';
import { loadSettings, saveSettings } from './settings.js';

/** 默认分享标题 */
const DEFAULT_SHARE_TITLE = '榫卯工坊：按正确顺序抽出木条，拆开榫卯结构';
/** 首页占位卡片提示的持续时间，单位毫秒 */
const HOME_TIP_DURATION = 2000;
/** 当前显示的界面：工坊首页或某个玩法 */
type Screen = 'home' | 'chaisun' | 'luban';

/**
 * 在指定环境中启动游戏，浏览器和抖音小游戏共用这一套流程。
 * 这里只做壳层：环境、渲染器、设置、分享、错误上报、帧循环、输入分发和工坊首页，
 * 具体玩法交给各自的模块。
 */
export function startGame(env: Env): void {
  const storage = env.storage();
  let settings = loadSettings(storage);
  const renderer = new Renderer(env);

  /** 当前正在游玩的玩法，null 表示停在工坊首页 */
  let game: GameModule | null = null;
  /** 首页占位卡片的提示文字 */
  let homeTip = '';
  let homeTipTimer: ReturnType<typeof setTimeout> | null = null;
  /** 首页有状态变化需要重绘 */
  let homeDirty = true;
  /** 尺寸变化或切换界面后必须重绘 */
  let forceRedraw = true;

  /** 播放音效；设置关闭或不支持时静默跳过 */
  function playSound(kind: SoundKind): void {
    if (!settings.sound) return;
    try {
      env.playSound(kind);
    } catch {
      // 音效失败不影响游戏
    }
  }

  /** 更新分享标题；平台不支持时忽略 */
  function setShareTitle(title: string): void {
    try {
      env.setShareTitle(title);
    } catch {
      // 分享能力不可用时忽略
    }
  }

  /** 清除首页提示和定时器 */
  function clearHomeTip(): void {
    if (homeTipTimer !== null) {
      clearTimeout(homeTipTimer);
      homeTipTimer = null;
    }
    homeTip = '';
  }

  /** 显示一条首页提示，并在 2 秒后自动消失 */
  function showHomeTip(text: string): void {
    homeTip = text;
    homeDirty = true;
    if (homeTipTimer !== null) clearTimeout(homeTipTimer);
    homeTipTimer = setTimeout(() => {
      homeTip = '';
      homeTipTimer = null;
      homeDirty = true;
    }, HOME_TIP_DURATION);
  }

  /** 回到工坊首页，并恢复默认分享标题 */
  function goHome(): void {
    if (game !== null) {
      game.leave();
      game = null;
    }
    setShareTitle(DEFAULT_SHARE_TITLE);
    homeDirty = true;
  }

  /** 切换到指定玩法 */
  function enterGame(next: GameModule): void {
    if (game !== null) game.leave();
    clearHomeTip();
    game = next;
    next.enter();
    forceRedraw = true;
  }

  const host: GameHost = {
    renderer,
    storage,
    createCanvas: () => env.createCanvas(),
    requestHome: goHome,
    setShareTitle,
    playSound,
    vibrate: (kind) => env.vibrate(kind),
  };

  const chaisun = createChaisunGame(host);
  const luban = createLubanGame(host);

  // 延后到启动完成后再接入分享，减少启动阶段的原生调用
  setTimeout(() => {
    try {
      env.enableShare(DEFAULT_SHARE_TITLE);
      env.setShareTitle(DEFAULT_SHARE_TITLE);
    } catch {
      // 分享能力不可用时忽略
    }
  }, 0);

  let reportedError = false;
  /** 上报运行错误；只提示第一次，避免连续弹窗 */
  function reportError(error: unknown): void {
    if (reportedError) return;
    reportedError = true;
    const message = error instanceof Error ? error.message : String(error);
    console.error('[sunmao] caught', error);
    try {
      env.reportError(message);
    } catch {
      // 上报失败时只保留控制台日志
    }
  }

  // 尺寸变化后重新绘制一帧
  env.onResize(() => {
    forceRedraw = true;
  });

  /** 汇总首页状态，供绘制使用 */
  function homeView(): HomeView {
    return {
      soundOn: settings.sound,
      chaisun: chaisun.summary(),
      luban: luban.summary(),
      tip: homeTip,
    };
  }

  /** 处理首页上的一次点击 */
  function onHomePointer(p: Point): void {
    homeDirty = true;
    const layout = renderer.layout;

    if (hit(layout.soundBtn, p)) {
      settings = { sound: !settings.sound };
      saveSettings(storage, settings);
      if (settings.sound) playSound('pull');
      return;
    }
    // 整张“卷一 · 拆榫”卡片和卡片里的按钮都可以进入游戏
    if (hit(layout.startBtn, p) || hit(layout.homeCard, p)) {
      enterGame(chaisun);
      return;
    }
    // “卷二 · 鲁班锁”同样可以进入，由玩法模块自己决定显示什么
    if (hit(layout.lubanBtn, p) || hit(layout.lubanCard, p)) {
      enterGame(luban);
      return;
    }
    // 卷三还是占位，点击后给一条短暂的提示
    if (hit(layout.homeFuture, p)) {
      showHomeTip('卷三 · 斗拱筹备中，敬请期待');
    }
  }

  // 暴露只读状态，供小游戏模拟器的自动化验证读取。
  // 部分真机引擎没有 globalThis，必须先判断，否则启动即报错。
  if (typeof globalThis !== 'undefined') {
    (globalThis as unknown as { __sunmaoDebug?: () => Record<string, unknown> }).__sunmaoDebug = () => ({
      screen: game === null ? 'home' : game.id,
      ...(game === null ? {} : game.debugState()),
    });
  }

  function frame(now: number): void {
    try {
      if (game === null) {
        if (forceRedraw || homeDirty) {
          renderer.drawHome(homeView());
          homeDirty = false;
          forceRedraw = false;
        }
      } else {
        // 每一帧都要推进动画，是否重绘由玩法模块自己判断
        const needRedraw = game.update(now);
        if (forceRedraw || needRedraw) {
          game.draw();
          forceRedraw = false;
        }
      }
    } catch (error) {
      reportError(error);
    }
    // 即使这一帧出错也继续调度，避免被平台判定为卡死
    requestAnimationFrame(frame);
  }

  env.onPointer((sample) => {
    try {
      const p = renderer.toLogical(sample.x, sample.y);
      const touches = sample.touches.map((t) => renderer.toLogical(t.x, t.y));
      if (game === null) {
        if (sample.phase === 'down') onHomePointer(p);
        return;
      }
      if (sample.phase === 'down') game.onPointer(p, touches);
      else if (sample.phase === 'move') game.onPointerMove(p, touches);
      else game.onPointerUp();
    } catch (error) {
      reportError(error);
    }
  });
  requestAnimationFrame(frame);
}

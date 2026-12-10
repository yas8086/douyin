import { startGame } from './app.js';
import { createMinigameEnv } from './platform/minigame.js';

interface TtErrorApi {
  showModal?(options: { title?: string; content?: string; showCancel?: boolean }): void;
}

declare const tt: TtErrorApi | undefined;

try {
  startGame(createMinigameEnv());
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[sunmao] startup failed', error);
  try {
    if (typeof tt !== 'undefined') {
      tt.showModal?.({ title: '启动失败', content: message, showCancel: false });
    }
  } catch {
    // 无法弹窗时只保留控制台日志
  }
}

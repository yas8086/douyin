import type { KeyValueStorage } from './storage.js';

/** 设置项在本地存储中的键 */
export const SETTINGS_KEY = 'sunmao-workshop-settings-v1';

/** 本地设置 */
export interface Settings {
  /** 是否播放音效 */
  sound: boolean;
}

/** 存储不可用或内容缺失时使用的默认设置 */
const DEFAULT_SETTINGS: Settings = { sound: true };

/** 读取设置；存储不可用或内容损坏时使用默认设置 */
export function loadSettings(storage: KeyValueStorage | null): Settings {
  if (storage === null) return { ...DEFAULT_SETTINGS };

  let raw: string | null;
  try {
    raw = storage.getItem(SETTINGS_KEY);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
  if (raw === null) return { ...DEFAULT_SETTINGS };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { ...DEFAULT_SETTINGS };
    }
    const sound = (parsed as { sound?: unknown }).sound;
    return { sound: typeof sound === 'boolean' ? sound : DEFAULT_SETTINGS.sound };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** 保存设置；写入失败时忽略，不影响游戏运行 */
export function saveSettings(storage: KeyValueStorage | null, settings: Settings): void {
  if (storage === null) return;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 本地存储不可用时放弃保存
  }
}

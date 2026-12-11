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

/** 读取存档；存储不可用或内容损坏时，按没有任何进度处理。key 区分不同玩法的存档 */
export function loadProgress(storage: KeyValueStorage | null, key = STORAGE_KEY): Progress {
  const empty: Progress = { stars: {} };
  if (storage === null) return empty;

  let raw: string | null;
  try {
    raw = storage.getItem(key);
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

/** 保存存档；写入失败时忽略，不影响游戏运行。key 区分不同玩法的存档 */
export function saveProgress(storage: KeyValueStorage | null, progress: Progress, key = STORAGE_KEY): void {
  if (storage === null) return;
  try {
    storage.setItem(key, JSON.stringify(progress));
  } catch {
    // 本地存储不可用时放弃保存
  }
}

/** 取得浏览器的本地存储；不可用时返回 null */
export function browserStorage(): KeyValueStorage | null {
  try {
    if (typeof globalThis === 'undefined' || typeof globalThis.localStorage === 'undefined') return null;
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

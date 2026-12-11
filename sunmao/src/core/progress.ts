/** 进度统计只关心关卡序号，卷一和卷二的关卡数据都满足这个形状 */
interface IndexedLevel {
  readonly index: number;
}

/**
 * 可以进入的最大关卡序号。
 * 已通关的关卡之后第一个存在的关卡可以进入；全部通关时返回最后一关。
 * 只统计 levels 中存在的关卡，存档中指向不存在关卡的记录会被忽略。
 */
export function unlockedIndex(levels: readonly IndexedLevel[], stars: Record<number, number>): number {
  let lastCleared = 0;
  for (const level of levels) {
    if ((stars[level.index] ?? 0) > 0) {
      lastCleared = Math.max(lastCleared, level.index);
    }
  }
  const next = levels.find((level) => level.index > lastCleared);
  if (next !== undefined) return next.index;
  return levels.length > 0 ? levels[levels.length - 1].index : 0;
}

/** 所有关卡在存档中的星星总数 */
export function totalStars(levels: readonly IndexedLevel[], stars: Record<number, number>): number {
  let total = 0;
  for (const level of levels) {
    total += stars[level.index] ?? 0;
  }
  return total;
}

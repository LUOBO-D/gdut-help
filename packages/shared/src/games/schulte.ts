import { createRandom, hashSeed } from './rng.js';

/**
 * 舒尔特方格：5×5 格子里是 1-25 的随机排列，按 1→25 的顺序尽快点完。
 *
 * 纯逻辑、确定性：同一个种子在任何设备上都得到同一个排列，
 * 以后排行榜由服务端用同一种子和点击记录重算成绩。
 */

/** 边长 */
export const SCHULTE_SIZE = 5;

/** 格子总数（也是最大的数字） */
export const SCHULTE_CELLS = SCHULTE_SIZE * SCHULTE_SIZE;

/** 点错一次罚时（毫秒） */
export const SCHULTE_PENALTY_MS = 1000;

/** 按种子生成排列：下标是格子位置，值是 1-25（Fisher-Yates 打乱）。 */
export function createSchulteLayout(seed: string): number[] {
  const random = createRandom(hashSeed(`schulte|${seed}`));
  const layout = Array.from({ length: SCHULTE_CELLS }, (_, i) => i + 1);
  for (let i = layout.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = layout[i]!;
    layout[i] = layout[j]!;
    layout[j] = tmp;
  }
  return layout;
}

/** 校验点对的格子顺序：长度必须是 25，第 i 次点的格子上必须是 i+1。 */
export function verifySchulte(seed: string, taps: number[]): boolean {
  if (taps.length !== SCHULTE_CELLS) return false;
  const layout = createSchulteLayout(seed);
  return taps.every((cell, i) => Number.isInteger(cell) && cell >= 0 && cell < SCHULTE_CELLS && layout[cell] === i + 1);
}

/** 含罚时的总用时 */
export function schulteTotalMs(elapsedMs: number, mistakes: number): number {
  return Math.max(0, Math.round(elapsedMs)) + mistakes * SCHULTE_PENALTY_MS;
}

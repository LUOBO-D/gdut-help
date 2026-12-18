/**
 * 小游戏共用的可复现随机数。
 *
 * 只用整数位运算，同一个种子在任何手机、浏览器和 Node 上都得到同一串数，
 * 这样「每日同一盘」和以后排行榜的服务端回放校验才能成立。
 */

/** 把任意字符串变成 32 位无符号整数种子（FNV-1a + murmur 末尾混淆）。 */
export function hashSeed(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** mulberry32 的一步：返回 [0, 1) 的随机数和新状态。状态就是普通数字，方便存进游戏状态里。 */
export function nextRandom(state: number): [value: number, state: number] {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

/** 闭包形式的随机数发生器，用于一次性生成（如扫雷布雷）。 */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    const [value, next] = nextRandom(state);
    state = next;
    return value;
  };
}

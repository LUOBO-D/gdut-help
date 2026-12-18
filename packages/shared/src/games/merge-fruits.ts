/** 「合个大瓜」的 11 级水果：半径是世界坐标（容器宽 100），points 是合成出这一级时加的分。 */
export interface FruitKind {
  name: string;
  emoji: string;
  radius: number;
  color: string;
  points: number;
}

export const FRUITS: readonly FruitKind[] = [
  { name: '樱桃', emoji: '🍒', radius: 3.6, color: '#e53950', points: 0 },
  { name: '草莓', emoji: '🍓', radius: 4.8, color: '#ff5a5f', points: 1 },
  { name: '葡萄', emoji: '🍇', radius: 6.2, color: '#8e5cd9', points: 3 },
  { name: '橘子', emoji: '🍊', radius: 7.2, color: '#ff9f1c', points: 6 },
  { name: '柠檬', emoji: '🍋', radius: 8.8, color: '#f2cf3a', points: 10 },
  { name: '苹果', emoji: '🍎', radius: 10.6, color: '#e84a3c', points: 15 },
  { name: '梨', emoji: '🍐', radius: 11.8, color: '#b8d65a', points: 21 },
  { name: '桃子', emoji: '🍑', radius: 13.8, color: '#ffad8f', points: 28 },
  { name: '菠萝', emoji: '🍍', radius: 15.8, color: '#f4c53d', points: 36 },
  { name: '哈密瓜', emoji: '🍈', radius: 18.4, color: '#9fd76b', points: 45 },
  { name: '西瓜', emoji: '🍉', radius: 21.5, color: '#3dab4f', points: 55 },
];

export const MAX_LEVEL = FRUITS.length - 1;

/** 两个大西瓜相碰：一起消失，额外加分 */
export const WATERMELON_PAIR_BONUS = 100;

/** 投放队列只出前 5 级，越小越常见 */
export const SPAWN_WEIGHTS: readonly number[] = [32, 26, 20, 13, 9];

/** 开局前几次投放只出前 3 级，避免一上来就卡死 */
export const EARLY_DROPS = 3;
export const EARLY_MAX_LEVEL = 2;

export function fruitAt(level: number): FruitKind {
  const kind = FRUITS[level];
  if (!kind) throw new Error(`unknown fruit level ${level}`);
  return kind;
}

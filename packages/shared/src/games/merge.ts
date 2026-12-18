import { hashSeed, nextRandom } from './rng.js';
import {
  EARLY_DROPS,
  EARLY_MAX_LEVEL,
  fruitAt,
  MAX_LEVEL,
  SPAWN_WEIGHTS,
  WATERMELON_PAIR_BONUS,
} from './merge-fruits.js';

/**
 * 「合个大瓜」物理引擎：固定步长、只用加减乘除和开方，
 * 同一个种子 + 同一串投放（第几帧、投在哪）一定得到同一个结果，便于以后服务端回放校验分数。
 *
 * 做法：速度 + 冲量。重叠只用位置修正推开（不产生速度），碰撞速度用带少量回弹的冲量处理，
 * 所以合成变大、被墙和大水果挤压时不会把小水果「弹飞」。
 *
 * 坐标：容器宽 WORLD_W、高 WORLD_H，y 轴向下，速度单位是「每秒」。
 */
export const WORLD_W = 100;
export const WORLD_H = 140;
/** 待投放水果的中心高度 */
export const SPAWN_Y = 9;
/** 警戒线：水果顶部持续高于这条线就判负 */
export const DANGER_Y = 22;
export const TICK_HZ = 60;

const SUBSTEPS = 4;
const ITERATIONS = 6;
const DT = 1 / (TICK_HZ * SUBSTEPS);
const GRAVITY = 360;
/** 空中每个子步的速度保留比例（每秒约留 91%） */
const AIR_DAMP = 0.9996;
/** 贴地时水平速度每个子步的保留比例，模拟滚动阻力 */
const FLOOR_ROLL = 0.99;
const RESTITUTION = 0.12;
/** 接近速度低于这个值时不回弹，静止堆叠就不会抖 */
const BOUNCE_THRESHOLD = 30;
const PAIR_FRICTION = 0.05;
/** 每轮迭代修正重叠的比例，以及允许的微小重叠 */
const POSITION_PERCENT = 0.8;
const POSITION_SLOP = 0.01;
const MAX_SPEED = 420;
/** 宽相位余量：一个子步里位置修正很小，留 1.5 足够；漏掉的接触下一个子步也会补上 */
const PAIR_MARGIN = 1.5;
/** 把一对下标编码成一个数（容器里的水果远少于 4096 个） */
const PAIR_KEY = 4096;
const MERGE_SLACK = 1.02;
/** 两次投放至少间隔的帧数 */
export const DROP_COOLDOWN = 36;
/** 投下后多少帧才参与越线判定 */
const SETTLE_AGE = 90;
/** 越线持续多少帧判负（2 秒） */
export const DANGER_LIMIT = 120;

export interface Fruit {
  id: number;
  level: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 出现后经过的帧数 */
  age: number;
}

export interface MergeGame {
  rng: number;
  tick: number;
  fruits: Fruit[];
  /** 手上待投的水果等级 */
  current: number;
  /** 下一个 */
  next: number;
  score: number;
  drops: number;
  cooldown: number;
  dangerTicks: number;
  over: boolean;
  nextId: number;
  /** 本局合出过的最高等级 */
  bestLevel: number;
}

export type MergeEvent =
  | { kind: 'merge'; level: number; x: number; y: number; points: number }
  | { kind: 'clear'; x: number; y: number; points: number };

export interface DropInput {
  tick: number;
  x: number;
}

export function createMergeGame(seed: string | number): MergeGame {
  const game: MergeGame = {
    rng: typeof seed === 'number' ? seed >>> 0 : hashSeed(seed),
    tick: 0,
    fruits: [],
    current: 0,
    next: 0,
    score: 0,
    drops: 0,
    cooldown: 0,
    dangerTicks: 0,
    over: false,
    nextId: 1,
    bestLevel: 0,
  };
  game.current = rollLevel(game);
  game.next = rollLevel(game);
  return game;
}

function rollLevel(game: MergeGame): number {
  const maxLevel = game.drops < EARLY_DROPS ? EARLY_MAX_LEVEL : SPAWN_WEIGHTS.length - 1;
  let total = 0;
  for (let i = 0; i <= maxLevel; i++) total += SPAWN_WEIGHTS[i] ?? 0;
  const [value, state] = nextRandom(game.rng);
  game.rng = state;
  let t = value * total;
  for (let i = 0; i <= maxLevel; i++) {
    t -= SPAWN_WEIGHTS[i] ?? 0;
    if (t < 0) return i;
  }
  return maxLevel;
}

export function canDrop(game: MergeGame): boolean {
  return !game.over && game.cooldown === 0;
}

/** 投放位置限制在容器内，并保留两位小数，回放时不受浮点输入误差影响。 */
export function clampDropX(level: number, x: number): number {
  const r = fruitAt(level).radius;
  const clamped = Math.min(WORLD_W - r, Math.max(r, x));
  return Math.round(clamped * 100) / 100;
}

/** 放进一个静止的水果（投放和测试都用它）。 */
export function addFruit(game: MergeGame, level: number, x: number, y: number): Fruit {
  const fruit: Fruit = { id: game.nextId++, level, x, y, vx: 0, vy: 0, age: 0 };
  game.fruits.push(fruit);
  return fruit;
}

/** 在 x 处投下手上的水果；冷却中或已结束时返回 false。 */
export function dropFruit(game: MergeGame, x: number): boolean {
  if (!canDrop(game)) return false;
  addFruit(game, game.current, clampDropX(game.current, x), SPAWN_Y);
  game.drops += 1;
  game.current = game.next;
  game.next = rollLevel(game);
  game.cooldown = DROP_COOLDOWN;
  return true;
}

function integrate(fruits: Fruit[]): void {
  for (const f of fruits) {
    f.vy += GRAVITY * DT;
    f.vx *= AIR_DAMP;
    f.vy *= AIR_DAMP;
    const speed = Math.sqrt(f.vx * f.vx + f.vy * f.vy);
    if (speed > MAX_SPEED) {
      f.vx *= MAX_SPEED / speed;
      f.vy *= MAX_SPEED / speed;
    }
    f.x += f.vx * DT;
    f.y += f.vy * DT;
  }
}

function solvePair(a: Fruit, b: Fruit): void {
  const ra = fruitAt(a.level).radius;
  const rb = fruitAt(b.level).radius;
  const min = ra + rb;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx > min || dx < -min || dy > min || dy < -min) return;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return;
  const d = Math.sqrt(d2);
  let nx = 1;
  let ny = 0;
  if (d > 1e-9) {
    nx = dx / d;
    ny = dy / d;
  }
  // 质量按面积算，大水果更「重」
  const invA = 1 / (ra * ra);
  const invB = 1 / (rb * rb);
  const invSum = invA + invB;

  const correction = (Math.max(min - d - POSITION_SLOP, 0) * POSITION_PERCENT) / invSum;
  a.x -= nx * correction * invA;
  a.y -= ny * correction * invA;
  b.x += nx * correction * invB;
  b.y += ny * correction * invB;

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return;
  const e = -vn > BOUNCE_THRESHOLD ? RESTITUTION : 0;
  const jn = (-(1 + e) * vn) / invSum;
  a.vx -= jn * invA * nx;
  a.vy -= jn * invA * ny;
  b.vx += jn * invB * nx;
  b.vy += jn * invB * ny;

  const tx = rvx - vn * nx;
  const ty = rvy - vn * ny;
  const tl = Math.sqrt(tx * tx + ty * ty);
  if (tl < 1e-9) return;
  const ux = tx / tl;
  const uy = ty / tl;
  const vt = rvx * ux + rvy * uy;
  let jt = -vt / invSum;
  const maxJt = PAIR_FRICTION * jn;
  if (jt > maxJt) jt = maxJt;
  else if (jt < -maxJt) jt = -maxJt;
  a.vx -= jt * invA * ux;
  a.vy -= jt * invA * uy;
  b.vx += jt * invB * ux;
  b.vy += jt * invB * uy;
}

function solveWalls(fruits: Fruit[]): void {
  for (const f of fruits) {
    const r = fruitAt(f.level).radius;
    if (f.x < r) {
      f.x = r;
      if (f.vx < 0) f.vx = -f.vx > BOUNCE_THRESHOLD ? -f.vx * RESTITUTION : 0;
    } else if (f.x > WORLD_W - r) {
      f.x = WORLD_W - r;
      if (f.vx > 0) f.vx = f.vx > BOUNCE_THRESHOLD ? -f.vx * RESTITUTION : 0;
    }
    if (f.y > WORLD_H - r) {
      f.y = WORLD_H - r;
      if (f.vy > 0) f.vy = f.vy > BOUNCE_THRESHOLD ? -f.vy * RESTITUTION : 0;
    }
  }
}

/**
 * 宽相位：按左边界排序后扫一遍，只留下可能接触的水果对（留一点余量），按下标排好序返回。
 * 以前每轮检查所有两两组合，服务端回放一局要好几秒；这样只检查附近的几对。
 * 排序比较全部带下标兜底，任何 JS 引擎上结果都一样，回放仍然确定。
 */
function candidatePairs(fruits: Fruit[]): number[] {
  const n = fruits.length;
  const order: number[] = [];
  const minX: number[] = [];
  const maxX: number[] = [];
  const radius: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = fruits[i]!;
    const r = fruitAt(f.level).radius;
    radius.push(r);
    minX.push(f.x - r - PAIR_MARGIN);
    maxX.push(f.x + r + PAIR_MARGIN);
    order.push(i);
  }
  order.sort((a, b) => minX[a]! - minX[b]! || a - b);
  const keys: number[] = [];
  for (let s = 0; s < n; s++) {
    const i = order[s]!;
    for (let t = s + 1; t < n; t++) {
      const j = order[t]!;
      if (minX[j]! > maxX[i]!) break;
      if (Math.abs(fruits[i]!.y - fruits[j]!.y) > radius[i]! + radius[j]! + 2 * PAIR_MARGIN) continue;
      keys.push(i < j ? i * PAIR_KEY + j : j * PAIR_KEY + i);
    }
  }
  return keys.sort((a, b) => a - b);
}

function solveContacts(fruits: Fruit[]): void {
  const pairs = candidatePairs(fruits);
  for (let it = 0; it < ITERATIONS; it++) {
    for (const key of pairs) {
      const i = Math.floor(key / PAIR_KEY);
      solvePair(fruits[i]!, fruits[key - i * PAIR_KEY]!);
    }
    solveWalls(fruits);
  }
  for (const f of fruits) {
    if (f.y >= WORLD_H - fruitAt(f.level).radius - 1e-6) f.vx *= FLOOR_ROLL;
  }
}

function resolveMerges(game: MergeGame, events: MergeEvent[]): void {
  const { fruits } = game;
  const removed = new Set<number>();
  const created: Fruit[] = [];
  for (let i = 0; i < fruits.length; i++) {
    if (removed.has(i)) continue;
    const a = fruits[i]!;
    const reach = 2 * fruitAt(a.level).radius * MERGE_SLACK;
    for (let j = i + 1; j < fruits.length; j++) {
      if (removed.has(j)) continue;
      const b = fruits[j]!;
      if (b.level !== a.level) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx * dx + dy * dy > reach * reach) continue;
      removed.add(i);
      removed.add(j);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      if (a.level === MAX_LEVEL) {
        game.score += WATERMELON_PAIR_BONUS;
        events.push({ kind: 'clear', x: mx, y: my, points: WATERMELON_PAIR_BONUS });
      } else {
        const level = a.level + 1;
        const r = fruitAt(level).radius;
        const x = Math.min(WORLD_W - r, Math.max(r, mx));
        const y = Math.min(WORLD_H - r, my);
        const points = fruitAt(level).points;
        created.push({
          id: game.nextId++,
          level,
          x,
          y,
          vx: (a.vx + b.vx) / 2,
          vy: (a.vy + b.vy) / 2,
          age: Math.min(a.age, b.age),
        });
        game.score += points;
        if (level > game.bestLevel) game.bestLevel = level;
        events.push({ kind: 'merge', level, x, y, points });
      }
      break;
    }
  }
  if (removed.size > 0) {
    game.fruits = fruits.filter((_, idx) => !removed.has(idx)).concat(created);
  }
}

function updateDanger(game: MergeGame): void {
  let danger = false;
  for (const f of game.fruits) {
    f.age += 1;
    if (f.age > SETTLE_AGE && f.y - fruitAt(f.level).radius < DANGER_Y) danger = true;
  }
  game.dangerTicks = danger ? game.dangerTicks + 1 : 0;
  if (game.dangerTicks >= DANGER_LIMIT) game.over = true;
}

/** 推进一帧（1/60 秒），返回这一帧里发生的合成，供画面做特效。 */
export function stepGame(game: MergeGame): MergeEvent[] {
  if (game.over) return [];
  const events: MergeEvent[] = [];
  game.tick += 1;
  if (game.cooldown > 0) game.cooldown -= 1;
  for (let s = 0; s < SUBSTEPS; s++) {
    integrate(game.fruits);
    solveContacts(game.fruits);
  }
  resolveMerges(game, events);
  updateDanger(game);
  return events;
}

/**
 * 回放一局：每帧先处理这一帧的投放，再推进一帧。
 * 以后提交排行榜时，服务端用同样的种子和投放记录重算分数。
 */
export function replayMergeGame(seed: string | number, inputs: readonly DropInput[], maxTicks: number): MergeGame {
  const game = createMergeGame(seed);
  let k = 0;
  while (!game.over && game.tick < maxTicks) {
    while (k < inputs.length && inputs[k]!.tick <= game.tick) {
      dropFruit(game, inputs[k]!.x);
      k += 1;
    }
    stepGame(game);
  }
  return game;
}

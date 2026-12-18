import { describe, expect, it } from 'vitest';
import {
  addFruit,
  canDrop,
  createMergeGame,
  DROP_COOLDOWN,
  dropFruit,
  replayMergeGame,
  stepGame,
  WORLD_H,
  WORLD_W,
  type DropInput,
} from './merge.js';
import { FRUITS, MAX_LEVEL, WATERMELON_PAIR_BONUS } from './merge-fruits.js';

function run(game: ReturnType<typeof createMergeGame>, ticks: number) {
  for (let i = 0; i < ticks; i++) stepGame(game);
}

/** 一直在固定几个位置轮流投放，直到结束或到时间上限，并记下每次成功投放 */
function autoplay(seed: string, maxTicks: number) {
  const game = createMergeGame(seed);
  const inputs: DropInput[] = [];
  const lanes = [50, 20, 80, 35, 65];
  while (!game.over && game.tick < maxTicks) {
    if (canDrop(game)) {
      const x = lanes[game.drops % lanes.length]!;
      const tick = game.tick;
      if (dropFruit(game, x)) inputs.push({ tick, x });
    }
    stepGame(game);
  }
  return { game, inputs };
}

describe('merge engine', () => {
  it('starts with small fruits only', () => {
    for (let s = 0; s < 50; s++) {
      const game = createMergeGame(`seed-${s}`);
      expect(game.current).toBeLessThanOrEqual(2);
      expect(game.next).toBeLessThanOrEqual(2);
    }
  });

  it('lets a dropped fruit fall and rest on the floor', () => {
    const game = createMergeGame('rest');
    const level = game.current;
    expect(dropFruit(game, 50)).toBe(true);
    run(game, 300);
    const [fruit] = game.fruits;
    const r = FRUITS[level]!.radius;
    expect(fruit).toBeDefined();
    expect(fruit!.y).toBeGreaterThan(WORLD_H - r - 0.5);
    expect(Math.abs(fruit!.vy)).toBeLessThan(2);
  });

  it('enforces the drop cooldown', () => {
    const game = createMergeGame('cooldown');
    expect(dropFruit(game, 40)).toBe(true);
    expect(dropFruit(game, 60)).toBe(false);
    run(game, DROP_COOLDOWN);
    expect(dropFruit(game, 60)).toBe(true);
  });

  it('merges two equal fruits into the next level and adds points', () => {
    const game = createMergeGame('merge');
    const r = FRUITS[3]!.radius;
    addFruit(game, 3, 40, WORLD_H - r);
    addFruit(game, 3, 40 + 2 * r, WORLD_H - r);
    stepGame(game);
    expect(game.fruits).toHaveLength(1);
    expect(game.fruits[0]!.level).toBe(4);
    expect(game.score).toBe(FRUITS[4]!.points);
    expect(game.bestLevel).toBe(4);
  });

  it('clears two watermelons with a bonus', () => {
    const game = createMergeGame('melon');
    const r = FRUITS[MAX_LEVEL]!.radius;
    addFruit(game, MAX_LEVEL, 30, WORLD_H - r);
    addFruit(game, MAX_LEVEL, 30 + 2 * r, WORLD_H - r);
    const events = stepGame(game);
    expect(game.fruits).toHaveLength(0);
    expect(game.score).toBe(WATERMELON_PAIR_BONUS);
    expect(events).toEqual([expect.objectContaining({ kind: 'clear', points: WATERMELON_PAIR_BONUS })]);
  });

  // 整局模拟较重，在慢机器上放宽超时
  it('keeps every fruit inside the box and ends once the pile passes the line', { timeout: 30_000 }, () => {
    const { game } = autoplay('pile', 60 * 60 * 15);
    expect(game.over).toBe(true);
    for (const f of game.fruits) {
      const r = FRUITS[f.level]!.radius;
      expect(f.x).toBeGreaterThanOrEqual(r - 1e-6);
      expect(f.x).toBeLessThanOrEqual(WORLD_W - r + 1e-6);
      expect(f.y).toBeLessThanOrEqual(WORLD_H - r + 1e-6);
    }
    expect(stepGame(game)).toEqual([]);
    expect(dropFruit(game, 50)).toBe(false);
  });

  it('replays the same seed and drops to exactly the same result', { timeout: 30_000 }, () => {
    const { game, inputs } = autoplay('replay', 60 * 60);
    const again = replayMergeGame('replay', inputs, game.tick);
    expect(again.score).toBe(game.score);
    expect(again.tick).toBe(game.tick);
    expect(JSON.stringify(again.fruits)).toBe(JSON.stringify(game.fruits));
  });

  it('gives different queues for different seeds', () => {
    const queue = (seed: string) => {
      const game = createMergeGame(seed);
      const levels: number[] = [];
      for (let i = 0; i < 12; i++) {
        levels.push(game.current);
        dropFruit(game, 50);
        run(game, DROP_COOLDOWN);
      }
      return levels.join(',');
    };
    expect(queue('a')).toBe(queue('a'));
    expect(queue('a')).not.toBe(queue('b'));
  });
});

import {
  canDrop,
  create2048,
  createMergeGame,
  createSchulteLayout,
  dropFruit,
  minesBoardFor,
  move2048,
  startPlay,
  stepGame,
  sudokuFor,
  type Dir,
} from '@gduthelp/shared/games';
import { describe, expect, it } from 'vitest';
import { verify2048, verifyFinish, verifyMerge, verifyMines, verifySchulteFinish, verifySudoku } from './games.verify.js';

/** 照着真人的节奏玩一局合个大瓜：每秒投一次，轮流投在几条线上 */
function playMerge(seed: string, maxTicks: number) {
  const game = createMergeGame(seed);
  const inputs: [number, number][] = [];
  const lanes = [50, 20, 80, 35, 65];
  let last = -999;
  while (!game.over && game.tick < maxTicks) {
    if (canDrop(game) && game.tick - last >= 60) {
      const x = lanes[inputs.length % lanes.length]!;
      const tick = game.tick;
      if (dropFruit(game, x)) {
        inputs.push([tick, x]);
        last = tick;
      }
    }
    stepGame(game);
  }
  return { game, inputs };
}

describe('verifyMerge', () => {
  it('replays the drops and takes the server-side score', async () => {
    const { game, inputs } = playMerge('s1', 60 * 60);
    const elapsedMs = (game.tick / 60) * 1000 + 300;
    const v = await verifyMerge({ inputs, ticks: game.tick }, { seed: 's1', elapsedMs });
    expect(v).toEqual({ ok: true, value: game.score });
  });

  it('rejects a game that ran faster than real time', async () => {
    const { game, inputs } = playMerge('s1', 60 * 30);
    const v = await verifyMerge({ inputs, ticks: game.tick }, { seed: 's1', elapsedMs: 5_000 });
    expect(v).toEqual({ ok: false, reason: 'clock_mismatch' });
  });

  it('rejects drops that could not have happened', async () => {
    const ctx = { seed: 's1', elapsedMs: 60_000 };
    // 同一帧投两次：第二次还在冷却
    expect(await verifyMerge({ inputs: [[0, 50], [0, 60]], ticks: 100 }, ctx)).toEqual({ ok: false, reason: 'invalid_drop' });
    expect(await verifyMerge({ inputs: [[90, 50], [10, 60]], ticks: 200 }, ctx)).toEqual({ ok: false, reason: 'inputs_unordered' });
    expect(await verifyMerge({ inputs: [[500, 50]], ticks: 100 }, ctx)).toEqual({ ok: false, reason: 'inputs_after_end' });
  });
});

describe('verifyMines', () => {
  const seed = '2f9c41d07ab3e655';
  const board = minesBoardFor(seed);
  const opened = startPlay(board).opened;
  const safe = board.mines.flatMap((m, i) => (!m && !opened[i] ? [i] : []));
  const moves = safe.map((i, n) => ({ k: 'r' as const, i, t: n * 400 }));
  const ms = moves[moves.length - 1]!.t + 200;
  const mine = board.mines.indexOf(true);

  it('accepts a real solve of that board', () => {
    expect(verifyMines({ moves, ms }, { seed, elapsedMs: ms + 2_000 })).toEqual({ ok: true, value: ms });
  });

  it('rejects impossible times and the wrong board', () => {
    expect(verifyMines({ moves, ms: 3_000 }, { seed, elapsedMs: 60_000 })).toMatchObject({ ok: false });
    expect(verifyMines({ moves, ms }, { seed, elapsedMs: ms - 10_000 })).toEqual({ ok: false, reason: 'clock_mismatch' });
    expect(verifyMines({ moves, ms }, { seed: '07ab3e6552f9c41d', elapsedMs: ms + 2_000 })).toEqual({ ok: false, reason: 'not_won' });
  });

  it('adds 10 seconds per mine in the daily challenge and loses the round in ranked play', () => {
    const withHit = [{ k: 'r' as const, i: mine, t: 0 }, ...moves.map((m) => ({ ...m, t: m.t + 300 }))];
    const ctx = { seed, elapsedMs: ms + 5_000 };
    expect(verifyFinish('mines-daily', { moves: withHit, ms: ms + 300 }, ctx)).toEqual({ ok: true, value: ms + 300 + 10_000 });
    expect(verifyFinish('mines', { moves: withHit, ms: ms + 300 }, ctx)).toEqual({ ok: false, reason: 'not_won' });
  });
});

describe('verify2048', () => {
  /** 只走有效方向，走到不能动为止 */
  function play(seed: string) {
    let state = create2048(seed);
    let moves = '';
    const dirs: Dir[] = ['L', 'D', 'R', 'U'];
    for (let n = 0; n < 4000 && !state.over; n++) {
      let moved = false;
      for (const d of dirs) {
        const r = move2048(state, dirs[(n + dirs.indexOf(d)) % 4]!);
        if (r.moved) {
          state = r.state;
          moves += dirs[(n + dirs.indexOf(d)) % 4]!;
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }
    return { state, moves };
  }

  it('replays the moves and takes the server-side score', () => {
    const { state, moves } = play('abc');
    expect(verify2048({ moves }, { seed: 'abc', elapsedMs: moves.length * 200 })).toEqual({ ok: true, value: state.score });
  });

  it('rejects invalid moves and superhuman speed', () => {
    const { moves } = play('abc');
    expect(verify2048({ moves }, { seed: 'other-seed', elapsedMs: moves.length * 200 })).toMatchObject({ ok: false });
    expect(verify2048({ moves }, { seed: 'abc', elapsedMs: 1_000 })).toEqual({ ok: false, reason: 'too_fast' });
  });
});

describe('verifySudoku', () => {
  const seed = '2f9c41d07ab3e655';
  const { solution } = sudokuFor(seed);

  it('accepts the solution of that puzzle', () => {
    expect(verifySudoku({ grid: solution, ms: 300_000 }, { seed, elapsedMs: 301_000 })).toEqual({ ok: true, value: 300_000 });
    expect(verifyFinish('sudoku-daily', { grid: solution, ms: 300_000 }, { seed, elapsedMs: 301_000 })).toEqual({ ok: true, value: 300_000 });
  });

  it('rejects a wrong grid, another puzzle and impossible times', () => {
    const wrong = (solution[0] === '1' ? '2' : '1') + solution.slice(1);
    expect(verifySudoku({ grid: wrong, ms: 300_000 }, { seed, elapsedMs: 301_000 })).toEqual({ ok: false, reason: 'not_solved' });
    expect(verifySudoku({ grid: solution, ms: 300_000 }, { seed: '07ab3e6552f9c41d', elapsedMs: 301_000 })).toEqual({ ok: false, reason: 'not_solved' });
    // 45 秒填不完 49 格，只可能是照着答案抄
    expect(verifySudoku({ grid: solution, ms: 40_000 }, { seed, elapsedMs: 301_000 })).toEqual({ ok: false, reason: 'too_fast' });
  });
});

describe('verifySchulteFinish', () => {
  const seed = 'f00d';
  const layout = createSchulteLayout(seed);
  const taps = Array.from({ length: 25 }, (_, n) => layout.indexOf(n + 1));

  it('accepts taps in order', () => {
    expect(verifySchulteFinish({ taps, mistakes: 1, ms: 12_000 }, { seed, elapsedMs: 20_000 })).toEqual({ ok: true, value: 12_000 });
  });

  it('rejects wrong order, missing penalty and impossible times', () => {
    const swapped = [taps[1]!, taps[0]!, ...taps.slice(2)];
    expect(verifySchulteFinish({ taps: swapped, mistakes: 0, ms: 12_000 }, { seed, elapsedMs: 20_000 })).toEqual({ ok: false, reason: 'wrong_order' });
    expect(verifySchulteFinish({ taps, mistakes: 20, ms: 12_000 }, { seed, elapsedMs: 20_000 })).toEqual({ ok: false, reason: 'penalty_mismatch' });
    expect(verifySchulteFinish({ taps, mistakes: 0, ms: 1_000 }, { seed, elapsedMs: 20_000 })).toEqual({ ok: false, reason: 'too_fast' });
  });
});

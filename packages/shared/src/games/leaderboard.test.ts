import { describe, expect, it } from 'vitest';
import { shanghaiTime } from '../time.js';
import {
  BOARD_GAME_IDS,
  GAME_DEFS,
  GAME_IDS,
  gamePeriodKey,
  GAME_FINISH_SCHEMAS,
  isBetterGameValue,
  isBoardGameId,
  replayMinesMoves,
  weekStart,
} from './leaderboard.js';
import { minesBoardFor, startPlay } from './mines.js';

describe('leaderboard periods', () => {
  it('uses Beijing days for daily games and Mondays for weekly games', () => {
    // 2026-12-20 是周日，2026-12-21 是周一
    expect(weekStart(shanghaiTime('2026-12-20', '23:59'))).toBe('2026-12-14');
    expect(weekStart(shanghaiTime('2026-12-21', '00:00'))).toBe('2026-12-21');
    expect(gamePeriodKey('merge', shanghaiTime('2026-12-18', '10:00'))).toBe('w:2026-12-14');
    expect(gamePeriodKey('mines', shanghaiTime('2026-12-18', '23:59'))).toBe('d:2026-12-18');
    expect(gamePeriodKey('mines', shanghaiTime('2026-12-19', '00:01'))).toBe('d:2026-12-19');
    // 数独排位赛一局要几分钟，比本周最快；每日挑战按天
    expect(gamePeriodKey('sudoku', shanghaiTime('2026-12-18', '10:00'))).toBe('w:2026-12-14');
    expect(gamePeriodKey('sudoku-daily', shanghaiTime('2026-12-18', '10:00'))).toBe('d:2026-12-18');
  });

  it('compares scores upward and times downward', () => {
    expect(isBetterGameValue('merge', 200, 100)).toBe(true);
    expect(isBetterGameValue('2048', 100, 200)).toBe(false);
    expect(isBetterGameValue('mines', 30_000, 45_000)).toBe(true);
    expect(isBetterGameValue('schulte', 9_000, 8_000)).toBe(false);
    expect(isBetterGameValue('mines-daily', 30_000, 45_000)).toBe(true);
  });
});

describe('game definitions', () => {
  it('lists the five named boards and the two daily challenges', () => {
    expect(BOARD_GAME_IDS).toEqual(['merge', 'mines', '2048', 'sudoku', 'schulte']);
    for (const id of GAME_IDS) {
      expect(GAME_DEFS[id].id).toBe(id);
      expect(GAME_DEFS[id].ranking === 'board').toBe(isBoardGameId(id));
      // 每日挑战全校同一盘；名次榜每局都是新的一盘
      expect(GAME_DEFS[id].seed).toBe(GAME_DEFS[id].ranking === 'challenge' ? 'daily' : 'session');
    }
    expect(isBoardGameId('mines-daily')).toBe(false);
  });
});

describe('finish payloads', () => {
  it('rejects malformed submissions', () => {
    expect(GAME_FINISH_SCHEMAS['2048'].safeParse({ moves: 'UDLRX' }).success).toBe(false);
    expect(GAME_FINISH_SCHEMAS.sudoku.safeParse({ grid: '1'.repeat(80), ms: 1 }).success).toBe(false);
    expect(GAME_FINISH_SCHEMAS['sudoku-daily'].safeParse({ grid: '1'.repeat(80), ms: 1 }).success).toBe(false);
    expect(GAME_FINISH_SCHEMAS.schulte.safeParse({ taps: [1, 2, 3], mistakes: 0, ms: 1 }).success).toBe(false);
    expect(GAME_FINISH_SCHEMAS.merge.safeParse({ inputs: [[0, 120]], ticks: 10 }).success).toBe(false);
    expect(GAME_FINISH_SCHEMAS.mines.safeParse({ moves: [], ms: 1 }).success).toBe(false);
    expect(GAME_FINISH_SCHEMAS['mines-daily'].safeParse({ moves: [], ms: 1 }).success).toBe(false);
  });
});

describe('replayMinesMoves', () => {
  const seed = '2f9c41d07ab3e655';
  const board = minesBoardFor(seed);
  const opened = startPlay(board).opened;
  const safe = board.mines.flatMap((m, i) => (!m && !opened[i] ? [i] : []));
  const moves = safe.map((i, n) => ({ k: 'r' as const, i, t: n * 100 }));
  const mine = board.mines.indexOf(true);

  it('wins when every safe cell is revealed and loses on a mine', () => {
    expect(replayMinesMoves(seed, moves).status).toBe('won');
    expect(replayMinesMoves(seed, [{ k: 'r', i: mine, t: 0 }]).status).toBe('lost');
    // 换一个种子的盘面，同样的操作就对不上
    expect(replayMinesMoves('07ab3e6552f9c41d', moves).status).not.toBe('won');
  });

  it('keeps going after a mine under the daily challenge rules and counts the hit', () => {
    const play = replayMinesMoves(seed, [{ k: 'r', i: mine, t: 0 }, ...moves.map((m) => ({ ...m, t: m.t + 500 }))], true);
    expect(play.status).toBe('won');
    expect(play.hits).toBe(1);
  });
});

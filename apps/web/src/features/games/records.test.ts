import { describe, expect, it } from 'vitest';
import { formatDuration, MINES_KEEP_DAYS, pruneMinesDays, withMinesTry, withMinesWin } from './records';

describe('game records', () => {
  it('counts tries and marks a first-try win', () => {
    let days = withMinesTry({}, '2026-12-18');
    const win = withMinesWin(days, '2026-12-18', 83_400);
    expect(win.newBest).toBe(true);
    expect(win.days['2026-12-18']).toEqual({ bestMs: 83_400, tries: 1, firstTryWin: true });

    days = withMinesTry(win.days, '2026-12-18');
    const slower = withMinesWin(days, '2026-12-18', 90_000);
    expect(slower.newBest).toBe(false);
    expect(slower.days['2026-12-18']).toEqual({ bestMs: 83_400, tries: 2, firstTryWin: true });

    const faster = withMinesWin(slower.days, '2026-12-18', 70_000);
    expect(faster.newBest).toBe(true);
    expect(faster.days['2026-12-18']?.bestMs).toBe(70_000);
  });

  it('does not call it a first-try win after a lost round', () => {
    let days = withMinesTry({}, '2026-12-18');
    days = withMinesTry(days, '2026-12-18');
    const win = withMinesWin(days, '2026-12-18', 60_000);
    expect(win.days['2026-12-18']?.firstTryWin).toBe(false);
  });

  it('keeps only the recent days', () => {
    const days = {
      '2026-10-01': { bestMs: 1, tries: 1, firstTryWin: true },
      '2026-11-19': { bestMs: 2, tries: 1, firstTryWin: true },
      '2026-11-20': { bestMs: 3, tries: 1, firstTryWin: true },
      '2026-12-18': { bestMs: 4, tries: 1, firstTryWin: true },
    };
    const kept = pruneMinesDays(days, '2026-12-18');
    expect(Object.keys(kept).sort()).toEqual(['2026-11-19', '2026-11-20', '2026-12-18']);
    expect(MINES_KEEP_DAYS).toBe(30);
  });

  it('formats durations as m:ss.d', () => {
    expect(formatDuration(0)).toBe('0:00.0');
    expect(formatDuration(65_340)).toBe('1:05.3');
    expect(formatDuration(600_000)).toBe('10:00.0');
  });
});

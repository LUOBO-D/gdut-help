import { describe, expect, it } from 'vitest';
import {
  bestSince,
  dailyStreak,
  DAILY_KEEP_DAYS,
  formatDuration,
  pruneDays,
  withDailyTry,
  withDailyWin,
  type DailyRecord,
} from './records';

const won = (ms: number): DailyRecord => ({ bestMs: ms, tries: 1, firstTryWin: true });

describe('game records', () => {
  it('counts tries and marks a first-try win', () => {
    let days = withDailyTry({}, '2026-12-18');
    const win = withDailyWin(days, '2026-12-18', 83_400);
    expect(win.newBest).toBe(true);
    expect(win.days['2026-12-18']).toEqual({ bestMs: 83_400, tries: 1, firstTryWin: true });

    days = withDailyTry(win.days, '2026-12-18');
    const slower = withDailyWin(days, '2026-12-18', 90_000);
    expect(slower.newBest).toBe(false);
    expect(slower.days['2026-12-18']).toEqual({ bestMs: 83_400, tries: 2, firstTryWin: true });

    const faster = withDailyWin(slower.days, '2026-12-18', 70_000);
    expect(faster.newBest).toBe(true);
    expect(faster.days['2026-12-18']?.bestMs).toBe(70_000);
  });

  it('does not call it a first-try win after a lost round', () => {
    let days = withDailyTry({}, '2026-12-18');
    days = withDailyTry(days, '2026-12-18');
    const win = withDailyWin(days, '2026-12-18', 60_000);
    expect(win.days['2026-12-18']?.firstTryWin).toBe(false);
  });

  it('keeps only the recent days', () => {
    const days = {
      '2026-10-01': won(1),
      '2026-11-19': won(2),
      '2026-11-20': won(3),
      '2026-12-18': won(4),
    };
    const kept = pruneDays(days, '2026-12-18');
    expect(Object.keys(kept).sort()).toEqual(['2026-11-19', '2026-11-20', '2026-12-18']);
    expect(DAILY_KEEP_DAYS).toBe(30);
  });

  it('counts the daily streak from today, or from yesterday when today is not cleared yet', () => {
    const days = { '2026-12-15': won(1), '2026-12-16': won(1), '2026-12-17': won(1) };
    expect(dailyStreak(days, '2026-12-17')).toBe(3);
    expect(dailyStreak(days, '2026-12-18')).toBe(3);
    expect(dailyStreak({ ...days, '2026-12-18': won(1) }, '2026-12-18')).toBe(4);
    expect(dailyStreak(days, '2026-12-19')).toBe(0);
    expect(dailyStreak({ '2026-12-18': { bestMs: null, tries: 2, firstTryWin: false } }, '2026-12-18')).toBe(0);
    expect(dailyStreak(undefined, '2026-12-18')).toBe(0);
  });

  it('finds the best time since a day, such as this week', () => {
    const days = {
      '2026-12-13': won(1_000),
      '2026-12-14': won(9_000),
      '2026-12-16': { bestMs: null, tries: 3, firstTryWin: false },
      '2026-12-17': won(7_000),
    };
    expect(bestSince(days, '2026-12-14')).toBe(7_000);
    expect(bestSince(days, '2026-12-18')).toBeNull();
    expect(bestSince(undefined, '2026-12-14')).toBeNull();
  });

  it('formats durations as m:ss.d', () => {
    expect(formatDuration(0)).toBe('0:00.0');
    expect(formatDuration(65_340)).toBe('1:05.3');
    expect(formatDuration(600_000)).toBe('10:00.0');
  });
});

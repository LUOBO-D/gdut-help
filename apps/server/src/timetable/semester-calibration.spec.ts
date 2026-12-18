import { describe, expect, it } from 'vitest';
import { isPlausibleWeekOneMonday } from './semester-calibration.js';

describe('isPlausibleWeekOneMonday', () => {
  const dec2026 = new Date('2026-12-18T10:00:00+08:00');

  it('accepts the calendar start of a known term and dates within a week of it', () => {
    // 校历：2026-2027 秋季学期 2026-08-31 开学
    expect(isPlausibleWeekOneMonday('2026-08-31', dec2026)).toBe(true);
    expect(isPlausibleWeekOneMonday('2026-09-07', dec2026)).toBe(true);
    // 下学期（校历：2027-03-01）也可以
    expect(isPlausibleWeekOneMonday('2027-03-01', dec2026)).toBe(true);
  });

  it('rejects dates far from every calendar term while the calendar covers the term', () => {
    expect(isPlausibleWeekOneMonday('2026-09-14', dec2026)).toBe(false);
    expect(isPlausibleWeekOneMonday('2026-10-19', dec2026)).toBe(false);
    expect(isPlausibleWeekOneMonday('2030-01-07', dec2026)).toBe(false);
  });

  it('falls back to the default start for terms the calendar does not know yet', () => {
    // 2028 年秋季学期还没进校历：默认开学日是 9 月 1 日附近的周一（2028-09-04）
    const sep2028 = new Date('2028-09-20T10:00:00+08:00');
    expect(isPlausibleWeekOneMonday('2028-09-04', sep2028)).toBe(true);
    expect(isPlausibleWeekOneMonday('2028-09-11', sep2028)).toBe(true);
    expect(isPlausibleWeekOneMonday('2028-11-06', sep2028)).toBe(false);
  });
});

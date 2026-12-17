import { addDays } from '@gduthelp/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * 小游戏的本机战绩（第一期只存在手机里；第二期接上全校排行榜后由服务端为准）。
 */
export interface MinesDayRecord {
  /** 当天最快通关用时（毫秒），没通关为 null */
  bestMs: number | null;
  /** 当天开了几局 */
  tries: number;
  /** 当天第一局就通关 */
  firstTryWin: boolean;
}

/** 每日扫雷只保留最近这么多天，避免本地存储越积越多 */
export const MINES_KEEP_DAYS = 30;

const EMPTY_DAY: MinesDayRecord = { bestMs: null, tries: 0, firstTryWin: false };

export function pruneMinesDays(days: Record<string, MinesDayRecord>, today: string): Record<string, MinesDayRecord> {
  const oldest = addDays(today, -(MINES_KEEP_DAYS - 1));
  const kept: Record<string, MinesDayRecord> = {};
  for (const [date, record] of Object.entries(days)) {
    if (date >= oldest && date <= today) kept[date] = record;
  }
  return kept;
}

export function withMinesTry(days: Record<string, MinesDayRecord>, date: string): Record<string, MinesDayRecord> {
  const prev = days[date] ?? EMPTY_DAY;
  return pruneMinesDays({ ...days, [date]: { ...prev, tries: prev.tries + 1 } }, date);
}

export function withMinesWin(
  days: Record<string, MinesDayRecord>,
  date: string,
  ms: number,
): { days: Record<string, MinesDayRecord>; newBest: boolean } {
  const prev = days[date] ?? { ...EMPTY_DAY, tries: 1 };
  const newBest = prev.bestMs === null || ms < prev.bestMs;
  const record: MinesDayRecord = {
    bestMs: newBest ? ms : prev.bestMs,
    tries: Math.max(prev.tries, 1),
    firstTryWin: prev.firstTryWin || (prev.bestMs === null && prev.tries <= 1),
  };
  return { days: pruneMinesDays({ ...days, [date]: record }, date), newBest };
}

/** 'm:ss.d'，例如 1:05.3 */
export function formatDuration(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor((tenths % 600) / 10);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths % 10}`;
}

interface GameRecordsState {
  mergeBest: number;
  mergePlays: number;
  minesDays: Record<string, MinesDayRecord>;
  /** 记一局「合个大瓜」，返回是否刷新了最高分 */
  recordMergeGame: (score: number) => boolean;
  startMinesTry: (date: string) => void;
  /** 记一次每日扫雷通关，返回是否刷新了当天最快 */
  recordMinesWin: (date: string, ms: number) => boolean;
}

export const useGameRecords = create<GameRecordsState>()(
  persist(
    (set, get) => ({
      mergeBest: 0,
      mergePlays: 0,
      minesDays: {},
      recordMergeGame: (score) => {
        const { mergeBest, mergePlays } = get();
        set({ mergeBest: Math.max(mergeBest, score), mergePlays: mergePlays + 1 });
        return score > mergeBest;
      },
      startMinesTry: (date) => set({ minesDays: withMinesTry(get().minesDays, date) }),
      recordMinesWin: (date, ms) => {
        const { days, newBest } = withMinesWin(get().minesDays, date, ms);
        set({ minesDays: days });
        return newBest;
      },
    }),
    { name: 'gduthelp-games', version: 1 },
  ),
);

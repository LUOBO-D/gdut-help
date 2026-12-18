import { addDays } from '@gduthelp/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * 小游戏的本机战绩。排行榜以服务端为准；这里只存本机最好成绩，离线时也能看。
 *
 * 两类游戏：
 * - 分数类（合个大瓜、2048）：scores[gameId] 记历史最高分和局数；
 * - 每日类（每日扫雷、每日数独、舒尔特方格）：daily[gameId][北京日期] 记当天最快用时，只保留最近 30 天。
 */
export interface DailyRecord {
  /** 当天最快通关用时（毫秒），没通关为 null */
  bestMs: number | null;
  /** 当天开了几局 */
  tries: number;
  /** 当天第一局就通关 */
  firstTryWin: boolean;
}

export interface ScoreRecord {
  best: number;
  plays: number;
}

/** 每日类游戏只保留最近这么多天，避免本地存储越积越多 */
export const DAILY_KEEP_DAYS = 30;

const EMPTY_DAY: DailyRecord = { bestMs: null, tries: 0, firstTryWin: false };

export function pruneDays(days: Record<string, DailyRecord>, today: string): Record<string, DailyRecord> {
  const oldest = addDays(today, -(DAILY_KEEP_DAYS - 1));
  const kept: Record<string, DailyRecord> = {};
  for (const [date, record] of Object.entries(days)) {
    if (date >= oldest && date <= today) kept[date] = record;
  }
  return kept;
}

export function withDailyTry(days: Record<string, DailyRecord>, date: string): Record<string, DailyRecord> {
  const prev = days[date] ?? EMPTY_DAY;
  return pruneDays({ ...days, [date]: { ...prev, tries: prev.tries + 1 } }, date);
}

export function withDailyWin(
  days: Record<string, DailyRecord>,
  date: string,
  ms: number,
): { days: Record<string, DailyRecord>; newBest: boolean } {
  const prev = days[date] ?? { ...EMPTY_DAY, tries: 1 };
  const newBest = prev.bestMs === null || ms < prev.bestMs;
  const record: DailyRecord = {
    bestMs: newBest ? ms : prev.bestMs,
    tries: Math.max(prev.tries, 1),
    firstTryWin: prev.firstTryWin || (prev.bestMs === null && prev.tries <= 1),
  };
  return { days: pruneDays({ ...days, [date]: record }, date), newBest };
}

/** 连续通关天数：从今天（今天还没通关就从昨天）往前数，每天都有通关记录才算连续 */
export function dailyStreak(days: Record<string, DailyRecord> | undefined, today: string): number {
  if (!days) return 0;
  let date = days[today]?.bestMs != null ? today : addDays(today, -1);
  let streak = 0;
  while (days[date]?.bestMs != null) {
    streak += 1;
    date = addDays(date, -1);
  }
  return streak;
}

/** 从 from 这天（含）到现在的最快用时，比如数独「本周最快」；没有通关记录返回 null */
export function bestSince(days: Record<string, DailyRecord> | undefined, from: string): number | null {
  let best: number | null = null;
  for (const [date, record] of Object.entries(days ?? {})) {
    if (date < from || record.bestMs === null) continue;
    if (best === null || record.bestMs < best) best = record.bestMs;
  }
  return best;
}

/** 'm:ss.d'，例如 1:05.3 */
export function formatDuration(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor((tenths % 600) / 10);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths % 10}`;
}

interface GameRecordsState {
  scores: Record<string, ScoreRecord>;
  daily: Record<string, Record<string, DailyRecord>>;
  /** 记一局分数类游戏，返回是否刷新了最高分 */
  recordScore: (game: string, score: number) => boolean;
  /** 每日类游戏开始一局（第一次操作时调用） */
  startDailyTry: (game: string, date: string) => void;
  /** 记一次每日类游戏通关，返回是否刷新了当天最快 */
  recordDailyWin: (game: string, date: string, ms: number) => boolean;
}

interface PersistedV1 {
  mergeBest?: number;
  mergePlays?: number;
  minesDays?: Record<string, DailyRecord>;
}

export const useGameRecords = create<GameRecordsState>()(
  persist(
    (set, get) => ({
      scores: {},
      daily: {},
      recordScore: (game, score) => {
        const prev = get().scores[game] ?? { best: 0, plays: 0 };
        set({ scores: { ...get().scores, [game]: { best: Math.max(prev.best, score), plays: prev.plays + 1 } } });
        return score > prev.best;
      },
      startDailyTry: (game, date) => {
        set({ daily: { ...get().daily, [game]: withDailyTry(get().daily[game] ?? {}, date) } });
      },
      recordDailyWin: (game, date, ms) => {
        const { days, newBest } = withDailyWin(get().daily[game] ?? {}, date, ms);
        set({ daily: { ...get().daily, [game]: days } });
        return newBest;
      },
    }),
    {
      name: 'gduthelp-games',
      version: 2,
      // 1.1.0 灰度版的旧格式：mergeBest / mergePlays / minesDays
      migrate: (persisted, version) => {
        if (version < 2) {
          const old = (persisted ?? {}) as PersistedV1;
          return {
            scores: { merge: { best: old.mergeBest ?? 0, plays: old.mergePlays ?? 0 } },
            daily: { mines: old.minesDays ?? {} },
          };
        }
        return persisted as GameRecordsState;
      },
    },
  ),
);

/** 选择器：某个分数类游戏的最高分 */
export const selectBestScore = (game: string) => (s: GameRecordsState) => s.scores[game]?.best ?? 0;

/** 选择器：某个每日类游戏某天的记录 */
export const selectDailyRecord = (game: string, date: string) => (s: GameRecordsState) => s.daily[game]?.[date];

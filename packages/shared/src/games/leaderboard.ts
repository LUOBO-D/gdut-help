import { z } from 'zod';
import { addDays, shanghaiDate, today } from '../time.js';
import { chordCell, minesBoardFor, revealCell, startPlay, toggleFlag, type MinesPlay } from './mines.js';

/**
 * 课间小游戏排行榜的共用定义：前端按这里提交，服务端按这里校验和排名。
 *
 * 名次榜（排行榜里的五个，每局一盘新的，每局都算，取最好成绩）：
 * - 分数榜（合个大瓜、2048）：每周一（北京时间）重开一季，比本周最高分；
 * - 用时榜：扫雷、舒尔特方格比今天最快，数独比本周最快。
 *
 * 每日挑战（每日扫雷、每日数独）：全校同一盘，每人每天只算第一次，不列名字，只告诉你超过了多少同学。
 * 盘面的种子由服务端用密钥算出来，开局时才发，断网时拿不到，没法先偷偷练熟。
 */
export const GAME_IDS = ['merge', 'mines', '2048', 'sudoku', 'schulte', 'mines-daily', 'sudoku-daily'] as const;
export type GameId = (typeof GAME_IDS)[number];

/** 有名次榜的游戏（排行榜里的五个） */
export const BOARD_GAME_IDS = ['merge', 'mines', '2048', 'sudoku', 'schulte'] as const;
export type BoardGameId = (typeof BOARD_GAME_IDS)[number];

export type GameKind = 'score' | 'time';
export type GamePeriodKind = 'weekly' | 'daily';
/** 种子从哪来：服务端每局随机发（session），或者每天全校同一个（daily） */
export type GameSeedKind = 'session' | 'daily';
/** board：每局都算，前 50 名列名字；challenge：每天只算第一次，只给名次和百分比 */
export type GameRanking = 'board' | 'challenge';

export interface GameDef {
  id: GameId;
  title: string;
  emoji: string;
  kind: GameKind;
  period: GamePeriodKind;
  seed: GameSeedKind;
  ranking: GameRanking;
}

export const GAME_DEFS: Record<GameId, GameDef> = {
  merge: { id: 'merge', title: '合个大瓜', emoji: '🍉', kind: 'score', period: 'weekly', seed: 'session', ranking: 'board' },
  mines: { id: 'mines', title: '扫雷', emoji: '💣', kind: 'time', period: 'daily', seed: 'session', ranking: 'board' },
  '2048': { id: '2048', title: '2048', emoji: '🔢', kind: 'score', period: 'weekly', seed: 'session', ranking: 'board' },
  sudoku: { id: 'sudoku', title: '数独', emoji: '🧩', kind: 'time', period: 'weekly', seed: 'session', ranking: 'board' },
  schulte: { id: 'schulte', title: '舒尔特方格', emoji: '🎯', kind: 'time', period: 'daily', seed: 'session', ranking: 'board' },
  'mines-daily': { id: 'mines-daily', title: '每日扫雷', emoji: '💣', kind: 'time', period: 'daily', seed: 'daily', ranking: 'challenge' },
  'sudoku-daily': { id: 'sudoku-daily', title: '每日数独', emoji: '🧩', kind: 'time', period: 'daily', seed: 'daily', ranking: 'challenge' },
};

export function isGameId(value: string): value is GameId {
  return (GAME_IDS as readonly string[]).includes(value);
}

export function isBoardGameId(value: string): value is BoardGameId {
  return (BOARD_GAME_IDS as readonly string[]).includes(value);
}

/** 本周一（北京时间）'YYYY-MM-DD' */
export function weekStart(now: Date = new Date()): string {
  return addDays(today(now), -(shanghaiDate(now).weekday - 1));
}

/** 榜单周期键：每日榜 'd:2026-12-18'，每周榜 'w:2026-12-14'（那一周的周一） */
export function gamePeriodKey(game: GameId, now: Date = new Date()): string {
  return GAME_DEFS[game].period === 'daily' ? `d:${today(now)}` : `w:${weekStart(now)}`;
}

/** a 是否比 b 好（分数榜越高越好，用时榜越少越好） */
export function isBetterGameValue(game: GameId, a: number, b: number): boolean {
  return GAME_DEFS[game].kind === 'score' ? a > b : a < b;
}

// —— 提交内容（finish 请求体）——

const int = z.number().int();

/** 合个大瓜：每次成功投放 [第几帧, x]，加上这局一共走了多少帧 */
export const mergeFinishSchema = z.object({
  inputs: z.array(z.tuple([int.min(0), z.number().min(0).max(100)])).max(6000),
  ticks: int.min(0).max(60 * 60 * 40),
});

/**
 * 扫雷（排位赛和每日挑战）：操作记录（r 翻开 / f 插旗 / c 快速翻开，第几格，距盘面出现的毫秒），
 * 以及客户端计时（不含罚时，罚时由服务端按回放算）
 */
export const minesFinishSchema = z.object({
  moves: z
    .array(z.object({ k: z.enum(['r', 'f', 'c']), i: int.min(0).max(10_000), t: int.min(0) }))
    .min(1)
    .max(3000),
  ms: int.min(0),
});

/** 2048：有效移动的 'UDLR' 串 */
export const g2048FinishSchema = z.object({
  moves: z.string().regex(/^[UDLR]*$/).max(50_000),
});

/** 数独（排位赛和每日挑战）：最终盘面（81 位）和用时 */
export const sudokuFinishSchema = z.object({
  grid: z.string().regex(/^[1-9]{81}$/),
  ms: int.min(0),
});

/** 舒尔特方格：按顺序点对的 25 个格子、点错次数和含罚时的总用时 */
export const schulteFinishSchema = z.object({
  taps: z.array(int.min(0).max(24)).length(25),
  mistakes: int.min(0).max(1000),
  ms: int.min(0),
});

export type MergeFinish = z.infer<typeof mergeFinishSchema>;
export type MinesFinish = z.infer<typeof minesFinishSchema>;
export type G2048Finish = z.infer<typeof g2048FinishSchema>;
export type SudokuFinish = z.infer<typeof sudokuFinishSchema>;
export type SchulteFinish = z.infer<typeof schulteFinishSchema>;

export const GAME_FINISH_SCHEMAS = {
  merge: mergeFinishSchema,
  mines: minesFinishSchema,
  '2048': g2048FinishSchema,
  sudoku: sudokuFinishSchema,
  schulte: schulteFinishSchema,
  'mines-daily': minesFinishSchema,
  'sudoku-daily': sudokuFinishSchema,
} as const satisfies Record<GameId, z.ZodType>;

/**
 * 按操作记录在这个种子的扫雷盘上重放，返回最终局面。
 * forgiving：每日挑战的规则，踩雷不结束、记一次罚时。
 */
export function replayMinesMoves(seed: string, moves: MinesFinish['moves'], forgiving = false): MinesPlay {
  const board = minesBoardFor(seed);
  let play = startPlay(board);
  for (const m of moves) {
    if (play.status !== 'playing') break;
    if (m.i >= board.mines.length) continue;
    if (m.k === 'r') play = revealCell(board, play, m.i, forgiving);
    else if (m.k === 'f') play = toggleFlag(play, m.i);
    else play = chordCell(board, play, m.i, forgiving);
  }
  return play;
}

// —— 接口返回 ——

export type LeaderboardScope = 'school' | 'campus';

export interface GameSessionStarted {
  /**
   * 局号，交卷时用。每日挑战每天只有第一局算数，之后再开是练习局，这里为 null，不用交卷。
   */
  sessionId: string | null;
  game: GameId;
  /** 种子：排位赛每局随机；每日挑战全校同一个，由服务端用密钥按日期算出来 */
  seed: string;
  /** 'd:2026-12-18' 或 'w:2026-12-14'。每日挑战按这里的日期算「今天」，不看手机日期 */
  period: string;
}

export interface GameFinishResult {
  /** 服务端认定的成绩（分数或毫秒） */
  value: number;
  /** 本期最好成绩 */
  best: number;
  isNewBest: boolean;
  /** 本期全校排名（从 1 开始） */
  rank: number;
  /** 本期上榜人数 */
  total: number;
}

export interface LeaderboardEntry {
  rank: number;
  /** 榜上显示的名字：没改过昵称（默认是邮箱前缀，常常就是学号）时显示「广工同学 #1234」 */
  nickname: string;
  campusId: string | null;
  value: number;
  isMe: boolean;
}

export interface LeaderboardResponse {
  game: BoardGameId;
  period: string;
  scope: LeaderboardScope;
  items: LeaderboardEntry[];
  me: { rank: number; value: number } | null;
  /** 我在榜上显示的名字（没改过昵称时是「广工同学 #1234」） */
  myName: string;
  total: number;
}

export interface MyGameStat {
  game: GameId;
  period: string;
  value: number;
  rank: number;
  total: number;
}

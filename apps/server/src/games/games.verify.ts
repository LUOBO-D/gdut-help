import {
  createMergeGame,
  dropFruit,
  isSudokuSolved,
  replay2048,
  replayMinesMoves,
  stepGame,
  sudokuFor,
  verifySchulte,
  MINES_HIT_PENALTY_MS,
  SCHULTE_PENALTY_MS,
  TICK_HZ,
  type G2048Finish,
  type GameId,
  type MergeFinish,
  type MinesFinish,
  type SchulteFinish,
  type SudokuFinish,
} from '@gduthelp/shared/games';

/**
 * 交卷校验：用和前端同一份确定性引擎，按服务端发的种子把这局重放一遍，成绩以服务端算出来的为准。
 * 客户端自报的用时只在「物理上说得通」时才采用：不能比服务端计时还长（扣掉宽限），也不能快过人手。
 */

/** 客户端计时可以比服务端多出的宽限（网络延迟、手机计时误差） */
export const CLOCK_SLACK_MS = 5_000;
/** 开局后多久内交卷才计入排行。数独可以分几节课做完、2048 可以隔几节课接着玩，所以放宽到一天 */
export const SESSION_TTL_MS = 24 * 3600_000;
/**
 * 各用时类游戏人类能达到的最短用时（毫秒）。
 * 数独要填 49 格，每格先点格子再点数字，45 秒内填完只可能是照着答案抄。
 */
export const MIN_MS: Record<'mines' | 'sudoku' | 'schulte', number> = {
  mines: 4_000,
  sudoku: 45_000,
  schulte: 3_000,
};
/** 扫雷两次操作之间的平均最短间隔（毫秒） */
const MINES_MIN_MOVE_INTERVAL_MS = 40;
/** 2048 每次滑动的平均最短间隔（毫秒） */
const G2048_MIN_MOVE_INTERVAL_MS = 60;
/** 合个大瓜回放时每跑这么多帧就让出一次事件循环，不卡住其他请求 */
const MERGE_YIELD_TICKS = 600;

export type Verdict = { ok: true; value: number } | { ok: false; reason: string };

export interface VerifyContext {
  seed: string;
  /** 从开局到交卷，服务端量到的毫秒数 */
  elapsedMs: number;
}

const yieldToLoop = () => new Promise<void>((resolve) => setImmediate(resolve));

const reject = (reason: string): Verdict => ({ ok: false, reason });

function checkClaimedTime(game: keyof typeof MIN_MS, ms: number, ctx: VerifyContext): Verdict | null {
  if (ms < MIN_MS[game]) return reject('too_fast');
  if (ms > ctx.elapsedMs + CLOCK_SLACK_MS) return reject('clock_mismatch');
  return null;
}

/** 合个大瓜：按投放记录逐帧重放，分数以重放结果为准 */
export async function verifyMerge(payload: MergeFinish, ctx: VerifyContext): Promise<Verdict> {
  const { inputs, ticks } = payload;
  // 不可能比真实时间跑得更快（客户端切到后台时暂停，只会更慢）
  if ((ticks / TICK_HZ) * 1000 > ctx.elapsedMs + CLOCK_SLACK_MS) return reject('clock_mismatch');
  for (let k = 1; k < inputs.length; k++) {
    if (inputs[k]![0] < inputs[k - 1]![0]) return reject('inputs_unordered');
  }
  if (inputs.length > 0 && inputs[inputs.length - 1]![0] > ticks) return reject('inputs_after_end');

  const game = createMergeGame(ctx.seed);
  let k = 0;
  while (!game.over && game.tick < ticks) {
    while (k < inputs.length && inputs[k]![0] <= game.tick) {
      // 记录里的每次投放都必须当时真的投得出去（冷却结束、还没结束）
      if (!dropFruit(game, inputs[k]![1])) return reject('invalid_drop');
      k += 1;
    }
    stepGame(game);
    if (game.tick % MERGE_YIELD_TICKS === 0) await yieldToLoop();
  }
  if (k < inputs.length) return reject('inputs_after_end');
  return { ok: true, value: game.score };
}

/**
 * 扫雷：在这局种子的盘面上重放操作，必须通关；用时取客户端计时，但要说得通。
 * forgiving（每日挑战）：踩雷不结束，成绩 = 用时 + 踩雷次数 × 罚时，踩了几次以服务端回放为准。
 */
export function verifyMines(payload: MinesFinish, ctx: VerifyContext, forgiving = false): Verdict {
  const { moves, ms } = payload;
  for (let k = 1; k < moves.length; k++) {
    if (moves[k]!.t < moves[k - 1]!.t) return reject('moves_unordered');
  }
  if (moves[moves.length - 1]!.t > ms + 1_000) return reject('clock_mismatch');
  if (ms < (moves.length - 1) * MINES_MIN_MOVE_INTERVAL_MS) return reject('too_fast');
  const time = checkClaimedTime('mines', ms, ctx);
  if (time) return time;
  const play = replayMinesMoves(ctx.seed, moves, forgiving);
  if (play.status !== 'won') return reject('not_won');
  return { ok: true, value: ms + play.hits * MINES_HIT_PENALTY_MS };
}

/** 2048：按移动串重放，分数以重放结果为准；每一步都必须是有效移动 */
export function verify2048(payload: G2048Finish, ctx: VerifyContext): Verdict {
  const { moves } = payload;
  if (moves.length * G2048_MIN_MOVE_INTERVAL_MS > ctx.elapsedMs + CLOCK_SLACK_MS) return reject('too_fast');
  const result = replay2048(ctx.seed, moves);
  if (result.validMoves !== moves.length) return reject('invalid_move');
  return { ok: true, value: result.score };
}

/** 数独：盘面必须是这局种子那道题的正确解 */
export function verifySudoku(payload: SudokuFinish, ctx: VerifyContext): Verdict {
  const time = checkClaimedTime('sudoku', payload.ms, ctx);
  if (time) return time;
  const { puzzle } = sudokuFor(ctx.seed);
  if (!isSudokuSolved(puzzle, payload.grid)) return reject('not_solved');
  return { ok: true, value: payload.ms };
}

/** 舒尔特方格：点对的顺序必须和这局的排列一致；用时含罚时 */
export function verifySchulteFinish(payload: SchulteFinish, ctx: VerifyContext): Verdict {
  const time = checkClaimedTime('schulte', payload.ms, ctx);
  if (time) return time;
  if (payload.ms < payload.mistakes * SCHULTE_PENALTY_MS) return reject('penalty_mismatch');
  if (!verifySchulte(ctx.seed, payload.taps)) return reject('wrong_order');
  return { ok: true, value: payload.ms };
}

/** 按游戏分发；payload 必须已经过 GAME_FINISH_SCHEMAS 校验 */
export function verifyFinish(game: GameId, payload: unknown, ctx: VerifyContext): Promise<Verdict> | Verdict {
  switch (game) {
    case 'merge':
      return verifyMerge(payload as MergeFinish, ctx);
    case 'mines':
      return verifyMines(payload as MinesFinish, ctx);
    case 'mines-daily':
      return verifyMines(payload as MinesFinish, ctx, true);
    case '2048':
      return verify2048(payload as G2048Finish, ctx);
    case 'sudoku':
    case 'sudoku-daily':
      return verifySudoku(payload as SudokuFinish, ctx);
    case 'schulte':
      return verifySchulteFinish(payload as SchulteFinish, ctx);
  }
}

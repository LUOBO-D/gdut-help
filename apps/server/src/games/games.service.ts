import { createHmac, randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode, today } from '@gduthelp/shared';
import {
  GAME_DEFS,
  GAME_FINISH_SCHEMAS,
  GAME_IDS,
  gamePeriodKey,
  isBetterGameValue,
  type BoardGameId,
  type GameFinishResult,
  type GameId,
  type GameSessionStarted,
  type LeaderboardResponse,
  type LeaderboardScope,
  type MyGameStat,
} from '@gduthelp/shared/games';
import { AppException } from '../common/app.exception.js';
import { ENV, type Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SESSION_TTL_MS, verifyFinish } from './games.verify.js';
import { publicNickname } from './public-name.js';

/** 每人每个游戏每天最多开多少局 */
const MAX_SESSIONS_PER_DAY = 300;
/** 自己的旧开局记录保留多少天 */
const SESSION_KEEP_DAYS = 14;
/** 榜单展示前多少名 */
const LEADERBOARD_SIZE = 50;

/** 合个大瓜回放比较耗 CPU，同一时间只回放一局，其余排队 */
class Gate {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.tail.then(task, task);
    this.tail = next.catch(() => undefined);
    return next;
  }
}

@Injectable()
export class GamesService {
  private readonly logger = new Logger(GamesService.name);
  private readonly replayGate = new Gate();
  /**
   * 每日挑战出题用的密钥，由 AUTH_CODE_SECRET 派生（加了用途标签，算不回原密钥）。
   * 种子只在开局时发给玩家，没开局（比如断网）就拿不到今天这盘，没法先练熟。
   */
  private readonly dailySeedKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) env: Env,
  ) {
    this.dailySeedKey = createHmac('sha256', env.AUTH_CODE_SECRET).update('gduthelp:game-daily-seed:v1').digest();
  }

  /** 某个每日挑战某天的种子：全校同一个，外人算不出来 */
  dailySeed(game: GameId, date: string): string {
    return createHmac('sha256', this.dailySeedKey).update(`${game}:${date}`).digest('hex').slice(0, 16);
  }

  /**
   * 开一局：发种子、记开始时间。
   * 名次榜的游戏每局一个随机种子，每局都算；每日挑战全校同一盘，每人每天只有第一局算数，
   * 之后返回 sessionId = null 的练习局：不然记住盘面再玩一遍就能刷成绩。
   */
  async start(userId: string, game: GameId, now = new Date()): Promise<GameSessionStarted> {
    const period = gamePeriodKey(game, now);
    const started = GAME_DEFS[game].seed === 'daily'
      ? await this.startDaily(userId, game, period, now)
      : await this.startRandom(userId, game, period, now);
    // 顺手清掉自己两周前的开局记录，表不会越长越大
    await this.prisma.gameSession.deleteMany({
      where: { userId, game, startedAt: { lt: new Date(now.getTime() - SESSION_KEEP_DAYS * 24 * 3600_000) } },
    });
    return started;
  }

  private async startRandom(userId: string, game: GameId, period: string, now: Date): Promise<GameSessionStarted> {
    const dayStart = new Date(`${today(now)}T00:00:00+08:00`);
    const startedToday = await this.prisma.gameSession.count({ where: { userId, game, startedAt: { gte: dayStart } } });
    if (startedToday >= MAX_SESSIONS_PER_DAY) {
      throw new AppException(ErrorCode.TOO_MANY_REQUESTS, '今天玩得太多啦，明天再来冲榜吧', HttpStatus.TOO_MANY_REQUESTS);
    }
    const seed = randomBytes(8).toString('hex');
    const row = await this.prisma.gameSession.create({ data: { userId, game, seed, period, startedAt: now } });
    return { sessionId: row.id, game, seed, period };
  }

  private startDaily(userId: string, game: GameId, period: string, now: Date): Promise<GameSessionStarted> {
    const seed = this.dailySeed(game, today(now));
    return this.prisma.$transaction(async (tx) => {
      // 同一个人同时开两局也只发一个排行局
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`game-daily:${userId}:${game}:${period}`}))`;
      const used = await tx.gameSession.count({ where: { userId, game, period } });
      if (used > 0) return { sessionId: null, game, seed, period };
      const row = await tx.gameSession.create({ data: { userId, game, seed, period, startedAt: now } });
      return { sessionId: row.id, game, seed, period };
    });
  }

  /** 交卷：校验通过才计成绩，并更新本期最好成绩 */
  async finish(userId: string, sessionId: string, body: unknown, now = new Date()): Promise<GameFinishResult> {
    const session = await this.prisma.gameSession.findFirst({ where: { id: sessionId, userId } });
    if (!session) throw new AppException(ErrorCode.NOT_FOUND, '这局不存在', HttpStatus.NOT_FOUND);
    if (session.status !== 'started') {
      throw new AppException(ErrorCode.VALIDATION_FAILED, '这局已经交过了', HttpStatus.CONFLICT);
    }
    const game = session.game as GameId;
    if (!(GAME_IDS as readonly string[]).includes(game)) {
      throw new AppException(ErrorCode.VALIDATION_FAILED, '未知的游戏');
    }
    const parsed = GAME_FINISH_SCHEMAS[game].safeParse(body);
    if (!parsed.success) {
      await this.markRejected(sessionId, 'bad_payload', now);
      throw new AppException(ErrorCode.VALIDATION_FAILED, '成绩格式不对，不计入排行');
    }
    const elapsedMs = now.getTime() - session.startedAt.getTime();
    if (elapsedMs > SESSION_TTL_MS) {
      await this.markRejected(sessionId, 'expired', now);
      throw new AppException(ErrorCode.VALIDATION_FAILED, '这局开太久了，不计入排行');
    }

    const ctx = { seed: session.seed, elapsedMs };
    const verdict = game === 'merge'
      ? await this.replayGate.run(async () => verifyFinish(game, parsed.data, ctx))
      : await verifyFinish(game, parsed.data, ctx);
    if (!verdict.ok) {
      await this.markRejected(sessionId, verdict.reason, now);
      this.logger.warn(`成绩校验未通过：game=${game} user=${userId} reason=${verdict.reason}`);
      throw new AppException(ErrorCode.VALIDATION_FAILED, '成绩校验没通过，不计入排行');
    }

    const { value } = verdict;
    const best = await this.prisma.$transaction(async (tx) => {
      // 条件更新当作「认领」：同一局并发交两次，只有一次生效
      const claimed = await tx.gameSession.updateMany({
        where: { id: sessionId, status: 'started' },
        data: { status: 'finished', value, finishedAt: now },
      });
      if (claimed.count === 0) {
        throw new AppException(ErrorCode.VALIDATION_FAILED, '这局已经交过了', HttpStatus.CONFLICT);
      }
      const key = { userId_game_period: { userId, game, period: session.period } };
      const prev = await tx.gameBest.findUnique({ where: key });
      if (!prev || isBetterGameValue(game, value, prev.value)) {
        const row = await tx.gameBest.upsert({
          where: key,
          create: { userId, game, period: session.period, value, sessionId, achievedAt: now },
          update: { value, sessionId, achievedAt: now },
        });
        return { row, isNewBest: true };
      }
      return { row: prev, isNewBest: false };
    });

    const { rank, total } = await this.rankOf(game, session.period, best.row.value, best.row.achievedAt, {});
    return { value, best: best.row.value, isNewBest: best.isNewBest, rank, total };
  }

  /** 本期榜单：全校或本校区前 50 名，加上我自己的名次。每日挑战不列名字，没有榜单 */
  async leaderboard(userId: string, game: BoardGameId, scope: LeaderboardScope, now = new Date()): Promise<LeaderboardResponse> {
    const period = gamePeriodKey(game, now);
    const me = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, campusId: true, nickname: true, email: true },
    });
    // 没设校区的同学只能看全校榜
    const effectiveScope: LeaderboardScope = scope === 'campus' && me?.campusId ? 'campus' : 'school';
    const userFilter: Prisma.UserWhereInput =
      effectiveScope === 'campus' ? { status: 'normal', campusId: me!.campusId } : { status: 'normal' };
    const where: Prisma.GameBestWhereInput = { game, period, user: userFilter };
    const order: Prisma.SortOrder = GAME_DEFS[game].kind === 'score' ? 'desc' : 'asc';

    const rows = await this.prisma.gameBest.findMany({
      where,
      orderBy: [{ value: order }, { achievedAt: 'asc' }],
      take: LEADERBOARD_SIZE,
      include: { user: { select: { id: true, nickname: true, email: true, campusId: true } } },
    });
    const total = await this.prisma.gameBest.count({ where });
    const mine = await this.prisma.gameBest.findFirst({ where: { ...where, userId } });
    const myRank = mine ? (await this.rankOf(game, period, mine.value, mine.achievedAt, userFilter)).rank : null;

    return {
      game,
      period,
      scope: effectiveScope,
      items: rows.map((r, idx) => ({
        rank: idx + 1,
        nickname: publicNickname(r.user),
        campusId: r.user.campusId,
        value: r.value,
        isMe: r.userId === userId,
      })),
      me: mine && myRank ? { rank: myRank, value: mine.value } : null,
      myName: me ? publicNickname(me) : '',
      total,
    };
  }

  /** 我在各个游戏本期的成绩和全校名次（入口列表用，每日挑战也在里面） */
  async myStats(userId: string, now = new Date()): Promise<MyGameStat[]> {
    const out: MyGameStat[] = [];
    for (const game of GAME_IDS) {
      const period = gamePeriodKey(game, now);
      const mine = await this.prisma.gameBest.findUnique({ where: { userId_game_period: { userId, game, period } } });
      if (!mine) continue;
      const { rank, total } = await this.rankOf(game, period, mine.value, mine.achievedAt, {});
      out.push({ game, period, value: mine.value, rank, total });
    }
    return out;
  }

  /** 名次 = 比我好的人数 + 1；成绩一样时先达到的排前面 */
  private async rankOf(
    game: GameId,
    period: string,
    value: number,
    achievedAt: Date,
    userFilter: Prisma.UserWhereInput,
  ): Promise<{ rank: number; total: number }> {
    const base: Prisma.GameBestWhereInput = { game, period, user: { status: 'normal', ...userFilter } };
    const better = GAME_DEFS[game].kind === 'score' ? { gt: value } : { lt: value };
    const ahead = await this.prisma.gameBest.count({
      where: { ...base, OR: [{ value: better }, { value, achievedAt: { lt: achievedAt } }] },
    });
    const total = await this.prisma.gameBest.count({ where: base });
    return { rank: ahead + 1, total };
  }

  private async markRejected(sessionId: string, reason: string, now: Date): Promise<void> {
    await this.prisma.gameSession.updateMany({
      where: { id: sessionId, status: 'started' },
      data: { status: 'rejected', reason: reason.slice(0, 40), finishedAt: now },
    });
  }
}

import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  BOARD_GAME_IDS,
  GAME_IDS,
  type BoardGameId,
  type GameFinishResult,
  type GameId,
  type GameSessionStarted,
  type LeaderboardResponse,
  type MyGameStat,
} from '@gduthelp/shared/games';
import { z } from 'zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators.js';
import { GamesService } from './games.service.js';

const gameParam = z.enum(GAME_IDS);
/** 只有名次榜的游戏有榜单；每日挑战不列名字 */
const boardParam = z.enum(BOARD_GAME_IDS);
const idParam = z.uuid();
const leaderboardQuery = z.object({ scope: z.enum(['school', 'campus']).optional().default('school') });

@Controller('games')
export class GamesController {
  constructor(private readonly games: GamesService) {}

  /** 我在各游戏本期的成绩与名次 */
  @Get('me')
  myStats(@CurrentUser() user: AuthUser): Promise<MyGameStat[]> {
    return this.games.myStats(user.id);
  }

  /** 开一局：拿种子和局号 */
  @Post(':game/sessions')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  start(@CurrentUser() user: AuthUser, @Param('game', { schema: gameParam }) game: GameId): Promise<GameSessionStarted> {
    return this.games.start(user.id, game);
  }

  /** 交卷：服务端回放校验后计入排行。请求体按游戏在服务里校验 */
  @Post('sessions/:id/finish')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  finish(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body() body: unknown,
  ): Promise<GameFinishResult> {
    return this.games.finish(user.id, id, body);
  }

  /** 本期榜单 */
  @Get(':game/leaderboard')
  leaderboard(
    @CurrentUser() user: AuthUser,
    @Param('game', { schema: boardParam }) game: BoardGameId,
    @Query({ schema: leaderboardQuery }) q: z.output<typeof leaderboardQuery>,
  ): Promise<LeaderboardResponse> {
    return this.games.leaderboard(user.id, game, q.scope);
  }
}

import { Module } from '@nestjs/common';
import { GamesController } from './games.controller.js';
import { GamesService } from './games.service.js';

/** 课间小游戏排行榜：开局发种子、交卷回放校验、按周期排名 */
@Module({
  controllers: [GamesController],
  providers: [GamesService],
})
export class GamesModule {}

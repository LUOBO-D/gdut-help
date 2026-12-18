-- 课间小游戏排行榜：每局一条 game_sessions（开局发种子、交卷回放校验），每人每期一条 game_bests（最好成绩）。
-- 只新建表，不改现有表；回退应用版本时这两张表闲置即可。

-- CreateEnum
CREATE TYPE "GameSessionStatus" AS ENUM ('started', 'finished', 'rejected');

-- CreateTable
CREATE TABLE "game_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "game" TEXT NOT NULL,
    "seed" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "status" "GameSessionStatus" NOT NULL DEFAULT 'started',
    "value" INTEGER,
    "reason" TEXT,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ,

    CONSTRAINT "game_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_bests" (
    "user_id" UUID NOT NULL,
    "game" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "session_id" UUID NOT NULL,
    "achieved_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "game_bests_pkey" PRIMARY KEY ("user_id","game","period")
);

-- CreateIndex
CREATE INDEX "game_sessions_user_id_game_started_at_idx" ON "game_sessions"("user_id", "game", "started_at");

-- CreateIndex
CREATE INDEX "game_sessions_started_at_idx" ON "game_sessions"("started_at");

-- CreateIndex
CREATE INDEX "game_bests_game_period_value_idx" ON "game_bests"("game", "period", "value");

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_bests" ADD CONSTRAINT "game_bests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

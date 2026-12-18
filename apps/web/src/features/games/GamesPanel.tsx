import { today } from '@gduthelp/shared';
import { gamePeriodKey, weekStart, type BoardGameId, type GameId, type MyGameStat } from '@gduthelp/shared/games';
import { useState } from 'react';
import { Link } from 'react-router';
import { GlassCard } from '../../components/GlassCard';
import { ChevronRightIcon, TrophyIcon } from '../../components/icons';
import { LeaderboardSheet } from './LeaderboardSheet';
import { bestSince, formatDuration, selectBestScore, selectDailyRecord, useGameRecords, type DailyRecord } from './records';
import { beatPercent, periodWord, useMyGameStats } from './session';

interface GameEntry {
  id: BoardGameId;
  emoji: string;
  title: string;
  desc: string;
  /** 本机战绩（没上榜或连不上服务器时显示） */
  local: string;
}

/** 本期还算数的名次（缓存里可能还是昨天、上周的） */
function currentStat(stats: MyGameStat[] | undefined, game: GameId): MyGameStat | undefined {
  return stats?.find((s) => s.game === game && s.period === gamePeriodKey(game));
}

/** 每日挑战入口上的一小行：超过了多少同学 / 已完成 / 去挑战 */
function challengeStatus(stat: MyGameStat | undefined, local: DailyRecord | undefined): { text: string; done: boolean } {
  if (stat) {
    const pct = beatPercent(stat.rank, stat.total);
    if (pct === null) return { text: '第一个完成', done: true };
    return { text: stat.rank === 1 ? '今天最快' : `超过 ${pct}%`, done: true };
  }
  if (local?.bestMs != null) return { text: `已完成 ${formatDuration(local.bestMs)}`, done: true };
  if ((local?.tries ?? 0) > 0) return { text: '今天已开始', done: true };
  return { text: '去挑战', done: false };
}

function ChallengeTile({ to, emoji, title, status }: { to: string; emoji: string; title: string; status: { text: string; done: boolean } }) {
  return (
    <Link to={to} className="surface-subtle surface-subtle-hover flex items-center gap-2 rounded-2xl px-3 py-2.5">
      <span className="text-xl leading-none" aria-hidden="true">
        {emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className={`block truncate text-[11px] ${status.done ? 'text-fg-muted' : 'font-semibold text-accent'}`}>{status.text}</span>
      </span>
      <ChevronRightIcon size={16} className="shrink-0 text-fg-muted" />
    </Link>
  );
}

/** 「校园 → 课间小游戏」入口列表 */
export function GamesPanel() {
  const date = today();
  const mergeBest = useGameRecords(selectBestScore('merge'));
  const g2048Best = useGameRecords(selectBestScore('2048'));
  const minesToday = useGameRecords(selectDailyRecord('mines', date));
  const schulteToday = useGameRecords(selectDailyRecord('schulte', date));
  const sudokuDays = useGameRecords((s) => s.daily.sudoku);
  const minesChallenge = useGameRecords(selectDailyRecord('mines-daily', date));
  const sudokuChallenge = useGameRecords(selectDailyRecord('sudoku-daily', date));
  const sudokuWeek = bestSince(sudokuDays, weekStart());
  const stats = useMyGameStats();
  const [boardOpen, setBoardOpen] = useState(false);

  const games: GameEntry[] = [
    {
      id: 'merge',
      emoji: '🍉',
      title: '合个大瓜',
      desc: '同款水果一碰就合成，冲出大西瓜',
      local: mergeBest > 0 ? `最高 ${mergeBest} 分` : '还没玩过',
    },
    {
      id: 'mines',
      emoji: '💣',
      title: '扫雷',
      desc: '每局新盘、不用猜，比谁扫得快',
      local: minesToday?.bestMs != null ? `今日最快 ${formatDuration(minesToday.bestMs)}` : '今天还没玩',
    },
    {
      id: '2048',
      emoji: '🔢',
      title: '2048',
      desc: '滑动合并相同数字，冲击 2048',
      local: g2048Best > 0 ? `最高 ${g2048Best} 分` : '还没玩过',
    },
    {
      id: 'schulte',
      emoji: '🎯',
      title: '舒尔特方格',
      desc: '1→25 按顺序点，拼手速和眼力',
      local: schulteToday?.bestMs != null ? `今日最快 ${formatDuration(schulteToday.bestMs)}` : '今天还没玩',
    },
    {
      id: 'sudoku',
      emoji: '🧩',
      title: '数独',
      desc: '每局新题、只用基础技巧，比谁解得快',
      local: sudokuWeek !== null ? `本周最快 ${formatDuration(sudokuWeek)}` : '本周还没玩',
    },
  ];

  const ranked = games.map((g) => currentStat(stats.data, g.id)).filter((s): s is MyGameStat => Boolean(s));
  const bestRank = ranked.length > 0 ? Math.min(...ranked.map((s) => s.rank)) : null;

  return (
    <div className="space-y-3">
      <button type="button" onClick={() => setBoardOpen(true)} className="block w-full rounded-[var(--radius-card)] text-left">
        <GlassCard interactive className="flex items-center gap-3.5 p-4">
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent" aria-hidden="true">
            <TrophyIcon size={26} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[16px] font-bold">排行榜</h3>
            <p className="mt-0.5 truncate text-xs text-fg-muted">
              {bestRank !== null ? `已上榜 ${ranked.length} 个游戏 · 最好全校第 ${bestRank} 名` : '全校同学一起比，看看谁最强'}
            </p>
          </div>
          <ChevronRightIcon size={18} className="shrink-0 text-fg-muted" />
        </GlassCard>
      </button>

      <GlassCard className="space-y-3 p-4">
        <div className="flex items-center gap-3.5">
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-[26px]" aria-hidden="true">
            📅
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[16px] font-bold">每日挑战</h3>
            <p className="mt-0.5 truncate text-xs text-fg-muted">全校同一盘 · 每天只算第一次</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <ChallengeTile
            to="/games/mines?mode=daily"
            emoji="💣"
            title="扫雷"
            status={challengeStatus(currentStat(stats.data, 'mines-daily'), minesChallenge)}
          />
          <ChallengeTile
            to="/games/sudoku?mode=daily"
            emoji="🧩"
            title="数独"
            status={challengeStatus(currentStat(stats.data, 'sudoku-daily'), sudokuChallenge)}
          />
        </div>
      </GlassCard>

      {games.map((game) => {
        const stat = currentStat(stats.data, game.id);
        return (
          <Link key={game.id} to={`/games/${game.id}`} className="block rounded-[var(--radius-card)]">
            <GlassCard interactive className="flex items-center gap-3.5 p-4">
              <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-[26px]" aria-hidden="true">
                {game.emoji}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="truncate text-[16px] font-bold">{game.title}</h3>
                  {stat ? (
                    <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-accent-fg">
                      {periodWord(game.id)}第 {stat.rank} 名
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent">{game.local}</span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs text-fg-muted">{game.desc}</p>
              </div>
              <ChevronRightIcon size={18} className="shrink-0 text-fg-muted" />
            </GlassCard>
          </Link>
        );
      })}
      <p className="px-1 text-xs text-fg-muted">没有声音 · 一局一两分钟 · 排位赛每局都算，取最好成绩</p>

      <LeaderboardSheet open={boardOpen} onClose={() => setBoardOpen(false)} initialGame="merge" />
    </div>
  );
}

import { today } from '@gduthelp/shared';
import { gamePeriodKey, weekStart, type BoardGameId, type GameId, type MyGameStat } from '@gduthelp/shared/games';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ROW_LIST, Section, SectionLink } from '../../components/ContentSheet';
import { ChevronRightIcon, TrophyIcon } from '../../components/icons';
import { GameIcon } from './GameIcons';
import { LeaderboardSheet } from './LeaderboardSheet';
import { bestSince, formatDuration, selectBestScore, selectDailyRecord, useGameRecords, type DailyRecord } from './records';
import { beatPercent, periodWord, useMyGameStats } from './session';

interface GameEntry {
  id: BoardGameId;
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

/** 两栏时每一行自己画底线，一栏时由 divide-y 画 */
const GRID_LIST = `${ROW_LIST} xl:grid xl:grid-cols-2 xl:gap-x-10 xl:divide-y-0`;
const GRID_ITEM = 'xl:border-b xl:border-hairline';

/** 一行游戏入口：图标、名字、一句玩法、右边是成绩 */
function GameRow({
  to,
  game,
  title,
  desc,
  right,
  className = '',
}: {
  to: string;
  game: GameId;
  title: string;
  desc: string;
  right: ReactNode;
  className?: string;
}) {
  return (
    <li className={className}>
      <Link to={to} className="group flex min-h-[68px] items-center gap-3.5 py-2.5 transition-opacity active:opacity-70">
        <GameIcon game={game} size={26} className="shrink-0 text-fg" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-headline">{title}</span>
          <span className="block truncate text-caption text-fg-muted">{desc}</span>
        </span>
        <span className="num shrink-0 text-right text-caption">{right}</span>
        <ChevronRightIcon size={16} className="-ml-1.5 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

/** 「校园 → 小游戏」入口列表 */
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
      title: '合个大瓜',
      desc: '同款水果一碰就合成，冲出大西瓜',
      local: mergeBest > 0 ? `最高 ${mergeBest} 分` : '还没玩过',
    },
    {
      id: 'mines',
      title: '扫雷',
      desc: '每局新盘、不用猜，比谁扫得快',
      local: minesToday?.bestMs != null ? `今日最快 ${formatDuration(minesToday.bestMs)}` : '今天还没玩',
    },
    {
      id: '2048',
      title: '2048',
      desc: '滑动合并相同数字，冲击 2048',
      local: g2048Best > 0 ? `最高 ${g2048Best} 分` : '还没玩过',
    },
    {
      id: 'schulte',
      title: '舒尔特方格',
      desc: '1→25 按顺序点，拼手速和眼力',
      local: schulteToday?.bestMs != null ? `今日最快 ${formatDuration(schulteToday.bestMs)}` : '今天还没玩',
    },
    {
      id: 'sudoku',
      title: '数独',
      desc: '每局新题、只用基础技巧，比谁解得快',
      local: sudokuWeek !== null ? `本周最快 ${formatDuration(sudokuWeek)}` : '本周还没玩',
    },
  ];

  const ranked = games.map((g) => currentStat(stats.data, g.id)).filter((s): s is MyGameStat => Boolean(s));
  const bestRank = ranked.length > 0 ? Math.min(...ranked.map((s) => s.rank)) : null;

  const challenges = [
    { to: '/games/mines?mode=daily', game: 'mines-daily', title: '扫雷', status: challengeStatus(currentStat(stats.data, 'mines-daily'), minesChallenge) },
    { to: '/games/sudoku?mode=daily', game: 'sudoku-daily', title: '数独', status: challengeStatus(currentStat(stats.data, 'sudoku-daily'), sudokuChallenge) },
  ] as const;

  return (
    <div className="space-y-7">
      <Section title="每日挑战" meta="全校同一盘 · 只算第一次">
        <ul className={GRID_LIST}>
          {challenges.map((c) => (
            <GameRow
              key={c.game}
              to={c.to}
              game={c.game}
              title={c.title}
              desc={c.game === 'mines-daily' ? '今天的这一盘，踩雷加 10 秒' : '今天的这一题，比谁解得快'}
              className={GRID_ITEM}
              right={
                c.status.done ? (
                  <span className="text-fg-muted">{c.status.text}</span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-accent">
                    <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                    {c.status.text}
                  </span>
                )
              }
            />
          ))}
        </ul>
      </Section>

      <Section title="小游戏" meta={games.length} action={<SectionLink onClick={() => setBoardOpen(true)}>排行榜</SectionLink>}>
        <ul className={GRID_LIST}>
          {games.map((game) => {
            const stat = currentStat(stats.data, game.id);
            return (
              <GameRow
                key={game.id}
                to={`/games/${game.id}`}
                game={game.id}
                title={game.title}
                desc={game.desc}
                className={GRID_ITEM}
                right={
                  stat ? (
                    <span className="font-semibold text-fg">
                      {periodWord(game.id)}第 {stat.rank} 名
                    </span>
                  ) : (
                    <span className="text-fg-muted">{game.local}</span>
                  )
                }
              />
            );
          })}
        </ul>
      </Section>

      <Section title="排行榜">
        <button
          type="button"
          onClick={() => setBoardOpen(true)}
          className="group flex min-h-14 w-full items-center gap-3.5 py-2 text-left transition-opacity active:opacity-70"
        >
          <TrophyIcon size={26} className="shrink-0 text-fg" />
          <span className="min-w-0 flex-1">
            <span className="block text-headline">全校排行榜</span>
            <span className="num block truncate text-caption text-fg-muted">
              {bestRank !== null ? `已上榜 ${ranked.length} 个游戏 · 最好全校第 ${bestRank} 名` : '全校同学一起比，看看谁最强'}
            </span>
          </span>
          <ChevronRightIcon size={16} className="shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
        </button>
        <p className="mt-3 text-caption text-fg-subtle">没有声音 · 一局一两分钟 · 排位赛每局都算，取最好成绩</p>
      </Section>

      <LeaderboardSheet open={boardOpen} onClose={() => setBoardOpen(false)} initialGame="merge" />
    </div>
  );
}

import { today } from '@gduthelp/shared';
import { Link } from 'react-router';
import { GlassCard } from '../../components/GlassCard';
import { ChevronRightIcon } from '../../components/icons';
import { formatDuration, useGameRecords } from './records';

interface GameEntry {
  to: string;
  emoji: string;
  title: string;
  desc: string;
  meta: string;
}

/** 「校园 → 课间小游戏」入口列表 */
export function GamesPanel() {
  const date = today();
  const mergeBest = useGameRecords((s) => s.mergeBest);
  const minesToday = useGameRecords((s) => s.minesDays[date]);

  const games: GameEntry[] = [
    {
      to: '/games/merge',
      emoji: '🍉',
      title: '合个大瓜',
      desc: '同款水果一碰就合成，冲出大西瓜',
      meta: mergeBest > 0 ? `最高 ${mergeBest} 分` : '还没玩过',
    },
    {
      to: '/games/mines',
      emoji: '💣',
      title: '每日扫雷',
      desc: '全校同一盘、不用猜，比谁扫得快',
      meta: minesToday?.bestMs != null ? `今日最快 ${formatDuration(minesToday.bestMs)}` : '今天还没通关',
    },
  ];

  return (
    <div className="space-y-3">
      {games.map((game) => (
        <Link key={game.to} to={game.to} className="block rounded-[var(--radius-card)]">
          <GlassCard interactive className="flex items-center gap-3.5 p-4">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-[26px]" aria-hidden="true">
              {game.emoji}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-[16px] font-bold">{game.title}</h3>
                <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent">
                  {game.meta}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-fg-muted">{game.desc}</p>
            </div>
            <ChevronRightIcon size={18} className="shrink-0 text-fg-muted" />
          </GlassCard>
        </Link>
      ))}
      <p className="px-1 text-xs text-fg-muted">没有声音 · 一局一两分钟 · 全校排行榜下个版本上线</p>
    </div>
  );
}

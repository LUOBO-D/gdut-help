import { GAME_DEFS, type BoardGameId, type GameId } from '@gduthelp/shared/games';
import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowLeftIcon, TrophyIcon } from '../../components/icons';
import { spring } from '../../motion/presets';
import { LeaderboardSheet } from './LeaderboardSheet';
import { challengeRankText, formatGameValue, periodWord, type SubmitState } from './session';

/** 游戏页右上角：排行榜 + 返回 */
export function GameHeaderActions({ game }: { game: BoardGameId }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="glass-thin grid size-10 place-items-center rounded-2xl text-accent"
        aria-label="排行榜"
        title="排行榜"
      >
        <TrophyIcon size={18} />
      </button>
      <Link to="/campus?tab=games" className="glass-thin inline-flex h-10 items-center gap-1 rounded-2xl px-3 text-sm">
        <ArrowLeftIcon size={16} />
        返回
      </Link>
      <LeaderboardSheet open={open} onClose={() => setOpen(false)} initialGame={game} />
    </div>
  );
}

export type PlayMode = 'ranked' | 'daily';

/** 扫雷、数独的两种玩法切换：排位赛（每局新盘）/ 每日挑战（全校同一盘） */
export function GameModeSwitch({ mode, onChange, id }: { mode: PlayMode; onChange: (mode: PlayMode) => void; id: string }) {
  const items: { id: PlayMode; label: string }[] = [
    { id: 'ranked', label: '排位赛' },
    { id: 'daily', label: '每日挑战' },
  ];
  return (
    <div className="glass-thin mx-auto mb-3 grid w-full max-w-[420px] grid-cols-2 rounded-full p-1 text-sm" role="tablist" aria-label="玩法">
      {items.map((item) => {
        const active = item.id === mode;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative h-9 rounded-full ${active ? 'font-semibold' : 'text-fg-muted'}`}
          >
            {active && <motion.span layoutId={`${id}-mode-pill`} className="absolute inset-0 rounded-full bg-accent/20" transition={spring.snappy} />}
            <span className="relative">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Spinner() {
  return <span className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />;
}

/** 结束卡片里的一行：交卷进度、全校名次，或者这局为什么不上榜 */
export function RankResult({ game, state, onRetry }: { game: GameId; state: SubmitState; onRetry: () => void }) {
  const [open, setOpen] = useState(false);
  if (state.status === 'idle') return null;
  const def = GAME_DEFS[game];
  // 每日挑战不列名字，没有榜单可看
  const boardGame = def.ranking === 'board' ? (game as BoardGameId) : null;

  let line: ReactNode;
  if (state.status === 'sending') {
    line = (
      <span className="inline-flex items-center gap-1.5">
        <Spinner />
        正在上传成绩…
      </span>
    );
  } else if (state.status === 'ranked' && !boardGame) {
    const { result } = state;
    line = (
      <>
        <span className="block text-fg">{challengeRankText(result.rank, result.total)}</span>
        <span className="block">
          今天第 {result.rank} 名 / {result.total} 人 · 只算第一次
        </span>
      </>
    );
  } else if (state.status === 'ranked') {
    const { result } = state;
    // 两行：名次一行、说明一行，窄卡片里也不会断在中间
    line = (
      <>
        <span className="block text-fg">
          全校第 <b className="font-num text-sm">{result.rank}</b> 名<span className="text-fg-muted"> / {result.total} 人</span>
        </span>
        <span className="block">
          {result.isNewBest ? `🎉 刷新${periodWord(game)}最好` : `${periodWord(game)}最好 ${formatGameValue(game, result.best)}`}
        </span>
      </>
    );
  } else if (state.status === 'local') {
    line = state.note;
  } else {
    line = (
      <>
        {state.note}
        {state.canRetry && (
          <button type="button" onClick={onRetry} className="ml-1.5 font-semibold text-accent underline-offset-2 hover:underline">
            重试
          </button>
        )}
      </>
    );
  }

  return (
    <div className="surface-subtle flex items-center gap-2 rounded-2xl px-3 py-2 text-left text-xs text-fg-muted" aria-live="polite">
      <TrophyIcon size={16} className="shrink-0 text-accent" />
      <p className="min-w-0 flex-1 leading-relaxed">{line}</p>
      {boardGame && (
        <>
          <button type="button" onClick={() => setOpen(true)} className="shrink-0 py-1 font-semibold text-accent">
            排行榜
          </button>
          <LeaderboardSheet open={open} onClose={() => setOpen(false)} initialGame={boardGame} />
        </>
      )}
    </div>
  );
}

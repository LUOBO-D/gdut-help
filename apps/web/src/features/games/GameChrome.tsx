import { GAME_DEFS, type BoardGameId, type GameId } from '@gduthelp/shared/games';
import { useState, type ReactNode } from 'react';
import { ContentSheet } from '../../components/ContentSheet';
import { ChevronRightIcon, TrophyIcon } from '../../components/icons';
import { HeaderButton, PageHeader } from '../../components/PageHeader';
import { Segmented } from '../../components/TextTabs';
import { LeaderboardSheet } from './LeaderboardSheet';
import { challengeRankText, formatGameValue, periodWord, type SubmitState } from './session';

/**
 * 游戏页页头：左上角返回「校园」，标题是游戏名，右上角排行榜。
 * 有两种玩法的游戏（扫雷、数独）把「排位赛 / 每日挑战」放在标题右边，省出一行，整块棋盘一屏放得下。
 */
export function GamePageHeader({
  game,
  title,
  subtitle,
  modeSwitch,
}: {
  game: BoardGameId;
  title: string;
  subtitle?: ReactNode;
  modeSwitch?: { mode: PlayMode; onChange: (mode: PlayMode) => void; id: string };
}) {
  return (
    <PageHeader
      back={{ to: '/campus?tab=games', label: '校园' }}
      title={title}
      subtitle={subtitle}
      action={<GameHeaderActions game={game} />}
      titleAside={
        modeSwitch && (
          <Segmented
            items={MODE_ITEMS}
            value={modeSwitch.mode}
            onChange={modeSwitch.onChange}
            layoutId={`${modeSwitch.id}-mode`}
            label="玩法"
            onSky
          />
        )
      }
    />
  );
}

/** 游戏页右上角：排行榜（返回已经在页头左上角） */
export function GameHeaderActions({ game }: { game: BoardGameId }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <HeaderButton label="排行榜" onClick={() => setOpen(true)}>
        <TrophyIcon size={21} />
      </HeaderButton>
      <LeaderboardSheet open={open} onClose={() => setOpen(false)} initialGame={game} />
    </>
  );
}

export type PlayMode = 'ranked' | 'daily';

const MODE_ITEMS = [
  { id: 'ranked', label: '排位赛' },
  { id: 'daily', label: '每日挑战' },
] as const;

/** 扫雷、数独的两种玩法切换：排位赛（每局新盘）/ 每日挑战（全校同一盘） */
export function GameModeSwitch({ mode, onChange, id }: { mode: PlayMode; onChange: (mode: PlayMode) => void; id: string }) {
  return (
    <Segmented
      items={MODE_ITEMS}
      value={mode}
      onChange={onChange}
      layoutId={`${id}-mode`}
      label="玩法"
      stretch
      className="mt-5 max-w-[420px]"
    />
  );
}

/**
 * 游戏页的内容页：手机上 成绩 → 棋盘 → 说明 一列排下来；
 * 电脑上棋盘居中靠左，成绩和说明放在右边一栏。
 */
export function GameStage({ stats, aside, children }: { stats?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <ContentSheet dense>
      <div className="mx-auto grid w-full max-w-[440px] grid-cols-1 content-start gap-3 xl:max-w-none xl:grid-cols-[minmax(0,440px)_minmax(0,240px)] xl:justify-center xl:gap-x-12 xl:gap-y-6">
        {stats && <div className="xl:col-start-2 xl:row-start-1">{stats}</div>}
        <div className="min-w-0 space-y-4 xl:col-start-1 xl:row-span-2 xl:row-start-1">{children}</div>
        {aside && <div className="xl:col-start-2 xl:row-start-2 xl:self-start">{aside}</div>}
      </div>
    </ContentSheet>
  );
}

/** 成绩一行：手机上横排，右边放一个次要操作（重开 / 换题）；电脑上竖排 */
export function StatRow({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-end gap-6 xl:flex-col xl:items-start xl:gap-5">
      {children}
      {action && <div className="ml-auto shrink-0 xl:ml-0">{action}</div>}
    </div>
  );
}

/** 一个成绩数字：小标题 + 细体大数字 + 一行备注 */
export function Stat({
  label,
  value,
  hint,
  icon,
  tone = 'default',
  className = '',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'default' | 'danger';
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="flex items-center gap-1 text-label text-fg-muted">
        {icon}
        {label}
      </p>
      <p
        className={`num mt-0.5 text-[30px] font-[300] leading-9 tracking-[-0.03em] xl:text-[40px] xl:leading-[44px] ${
          tone === 'danger' ? 'text-danger' : ''
        }`}
      >
        {value}
      </p>
      {hint && <p className="num truncate text-caption text-fg-muted">{hint}</p>}
    </div>
  );
}

/** 棋盘下方 / 右侧的一句玩法说明 */
export function GameNote({ children }: { children: ReactNode }) {
  return <p className="text-center text-caption text-fg-muted xl:text-left">{children}</p>;
}

/** 盖在棋盘上的一层（开始按钮、连接中、结算卡） */
export function BoardOverlay({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`absolute inset-0 grid place-items-center p-5 ${className}`}>{children}</div>;
}

/** 棋盘上的小提示（连接中…） */
export function OverlayPill({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-[var(--sheet-solid)] px-3 py-1.5 text-caption text-fg-muted shadow-[0_6px_18px_-8px_rgb(0_0_0/0.35)]">
      {children}
    </span>
  );
}

/** 棋盘上的卡片：实心底，盖在花花绿绿的棋盘上也读得清 */
export function OverlayCard({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-xs space-y-3 rounded-[22px] bg-[var(--sheet-solid)] p-5 text-center shadow-[0_18px_40px_-16px_rgb(0_0_0/0.45)] ring-1 ring-hairline">
      {children}
    </div>
  );
}

/**
 * 结算：一句标题、一个细体大数字、一行说明、全校名次，最后是操作（只有一个主按钮）。
 * inline：放在棋盘下面的安静分组里；overlay：盖在棋盘上（OverlayCard 里）。
 */
export function RoundResult({
  title,
  value,
  badge,
  meta,
  rank,
  actions,
  variant = 'inline',
}: {
  title: ReactNode;
  value: ReactNode;
  /** 新纪录 / 今日最快 之类的一个小标记 */
  badge?: ReactNode;
  meta?: ReactNode;
  rank?: ReactNode;
  actions: ReactNode;
  variant?: 'inline' | 'overlay';
}) {
  const body = (
    <>
      <div>
        <h2 className="text-headline">{title}</h2>
        {value != null && <div className="num mt-1 text-[44px] font-[250] leading-[48px] tracking-[-0.04em]">{value}</div>}
        {badge && (
          <p className="mt-1 inline-flex items-center gap-1.5 text-caption font-semibold text-fg">
            <span className="size-1.5 rounded-full bg-fg" aria-hidden="true" />
            {badge}
          </p>
        )}
        {meta && <p className="num mt-1 text-caption text-fg-muted">{meta}</p>}
      </div>
      {rank}
      <div className="flex gap-2">{actions}</div>
    </>
  );
  if (variant === 'overlay') return <OverlayCard>{body}</OverlayCard>;
  return <div className="space-y-3 rounded-[22px] bg-group p-4 text-center">{body}</div>;
}

/** 结算里按钮的尺寸（一行里平分） */
export const RESULT_BTN = 'h-11 flex-1 px-3';

function Spinner() {
  return <span className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />;
}

/** 结算里的一行：交卷进度、全校名次，或者这局为什么不上榜 */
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
        <span className="block font-medium text-fg">{challengeRankText(result.rank, result.total)}</span>
        <span className="num block">
          今天第 {result.rank} 名 / {result.total} 人 · 只算第一次
        </span>
      </>
    );
  } else if (state.status === 'ranked') {
    const { result } = state;
    // 两行：名次一行、说明一行，窄卡片里也不会断在中间
    line = (
      <>
        <span className="num block text-fg">
          全校第 <b className="font-semibold">{result.rank}</b> 名<span className="text-fg-muted"> / {result.total} 人</span>
        </span>
        <span className="num block">
          {result.isNewBest ? `刷新${periodWord(game)}最好` : `${periodWord(game)}最好 ${formatGameValue(game, result.best)}`}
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
    <div className="flex items-center gap-2.5 border-t border-hairline pt-3 text-left text-caption text-fg-muted" aria-live="polite">
      <TrophyIcon size={18} className="shrink-0 text-fg-subtle" />
      <p className="min-w-0 flex-1">{line}</p>
      {boardGame && (
        <>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex shrink-0 items-center gap-0.5 py-1 font-medium text-accent transition-opacity hover:opacity-80"
          >
            排行榜
            <ChevronRightIcon size={14} />
          </button>
          <LeaderboardSheet open={open} onClose={() => setOpen(false)} initialGame={boardGame} />
        </>
      )}
    </div>
  );
}

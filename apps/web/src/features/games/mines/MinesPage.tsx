import { parseDate, today } from '@gduthelp/shared';
import { gamePeriodKey } from '@gduthelp/shared/games';
import { motion } from 'motion/react';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '../../../components/Button';
import { CopyIcon, XIcon } from '../../../components/icons';
import { Segmented } from '../../../components/TextTabs';
import { toast } from '../../../lib/toast-store';
import {
  BoardOverlay,
  GameModeSwitch,
  GameNote,
  GamePageHeader,
  GameStage,
  OverlayCard,
  OverlayPill,
  RankResult,
  RESULT_BTN,
  RoundResult,
  Stat,
  StatRow,
  type PlayMode,
} from '../GameChrome';
import { BurstIcon, FlagIcon, MineIcon } from '../GameIcons';
import { dailyStreak, formatDuration, selectDailyRecord, useGameRecords } from '../records';
import {
  challengeRankText,
  startChallenge,
  startPlaySession,
  useMyGameStats,
  useRoundSubmit,
  type PlaySession,
  type SubmitState,
} from '../session';
import {
  chordCell,
  flagsLeft,
  MINES_COLS,
  MINES_COUNT,
  MINES_HIT_PENALTY_MS,
  MINES_ROWS,
  minesBoardFor,
  revealCell,
  startPlay,
  toggleFlag,
  type MinesBoard,
  type MinesFinish,
  type MinesPlay,
} from '@gduthelp/shared/games';

type Tool = 'dig' | 'flag';
type MoveKind = MinesFinish['moves'][number]['k'];

const LONG_PRESS_MS = 360;
const CELLS = MINES_COLS * MINES_ROWS;

/**
 * 数字颜色：扫雷靠颜色一眼分出 1、2、3，保留经典的几种中间色（白天、夜里都看得清），
 * 1 用墨色，其余各一种色相。
 */
const NUMBER_CLASS = [
  '',
  'text-fg',
  'text-emerald-500',
  'text-rose-500',
  'text-violet-500',
  'text-amber-600',
  'text-teal-500',
  'text-pink-500',
  'text-fg-muted',
];

/** 连不上排行榜时本机用的种子 */
function localSeed(): string {
  return `local:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;
}

function vibrate(ms: number) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // 部分 WebView 不支持震动
  }
}

function useTicker(active: boolean, intervalMs: number): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(performance.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [active, intervalMs]);
  return now;
}

/** 单独的计时显示（含罚时）：每 100ms 只重绘这一小块，不带着整盘格子一起刷新 */
function ElapsedTime({ startedAt, endedAt, penaltyMs }: { startedAt: number | null; endedAt: number | null; penaltyMs: number }) {
  const now = useTicker(startedAt !== null && endedAt === null, 100);
  const elapsed = startedAt === null ? 0 : Math.max(0, (endedAt ?? now) - startedAt);
  return <span className="num">{formatDuration(elapsed + penaltyMs)}</span>;
}

/** 没翻开的格子：一块墨色浅底（翻开后变透明），白天、夜里都分得清 */
const COVERED = 'bg-fg/[0.12] shadow-[inset_0_1px_0_rgb(255_255_255/0.28)] hover:bg-fg/[0.17]';

/** 每局一盘：哪个种子、算不算成绩 */
interface Round {
  board: MinesBoard;
  session: PlaySession;
  /** 这局的成绩算数：排位赛每局都算；每日挑战只有今天第一局算，之后是练习 */
  counts: boolean;
  /** 记成绩用的日期：每日挑战按服务器的日期，排位赛按本机 */
  date: string;
}

type Status = 'ready' | 'connecting' | 'unavailable' | 'playing';

interface CellProps {
  board: MinesBoard;
  play: MinesPlay;
  idx: number;
  onPrimary: (idx: number) => void;
  onFlag: (idx: number) => void;
}

function Cell({ board, play, idx, onPrimary, onFlag }: CellProps) {
  const timerRef = useRef<number | undefined>(undefined);
  const longPressedRef = useRef(false);
  const pointerTypeRef = useRef<string>('touch');

  const opened = play.opened[idx];
  const flagged = play.flagged[idx];
  const blasted = play.blasted[idx];
  const mine = board.mines[idx];
  const count = board.counts[idx] ?? 0;
  const ended = play.status !== 'playing';
  const showMine = ended && mine && !flagged;
  const wrongFlag = play.status === 'lost' && flagged && !mine;

  const clearTimer = () => {
    if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    pointerTypeRef.current = e.pointerType;
    longPressedRef.current = false;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      timerRef.current = undefined;
      vibrate(12);
      onFlag(idx);
    }, LONG_PRESS_MS);
  };

  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearTimer();
    if (!longPressedRef.current) onPrimary(idx);
  };

  let content: ReactNode = '';
  let look = COVERED;
  if (opened) {
    look = '';
    content = count > 0 ? count : '';
  } else if (blasted) {
    look = 'bg-danger/25 text-danger';
    content = <BurstIcon size={17} />;
  } else if (showMine) {
    look = idx === play.exploded ? 'bg-danger/25 text-danger' : 'bg-fg/[0.06] text-fg-muted';
    content = idx === play.exploded ? <BurstIcon size={17} /> : <MineIcon size={16} />;
  } else if (wrongFlag) {
    look = `${COVERED} text-danger`;
    content = <XIcon size={15} />;
  } else if (flagged) {
    look = `${COVERED} text-fg`;
    content = <FlagIcon size={15} strokeWidth={2} />;
  }

  const label = opened ? (count > 0 ? `${count}` : '空') : blasted ? '踩过的雷' : flagged ? '已插旗' : '未翻开';

  return (
    <button
      type="button"
      aria-label={label}
      disabled={(ended && !opened) || blasted}
      className={`num relative grid aspect-square select-none place-items-center rounded-[7px] text-[15px] font-bold leading-none touch-manipulation ${look} ${
        opened && count > 0 ? NUMBER_CLASS[count] : ''
      }`}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={clearTimer}
      onPointerCancel={clearTimer}
      onContextMenu={(e) => {
        e.preventDefault();
        if (pointerTypeRef.current === 'mouse') onFlag(idx);
      }}
    >
      {content}
      {blasted && !ended && (
        // 踩雷那一下飘一个「+10s」，红字不加底色，深色主题下也看得清
        <motion.span
          initial={{ opacity: 1, y: 0 }}
          animate={{ opacity: 0, y: -22 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
          className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 text-xs font-bold text-danger"
          aria-hidden="true"
        >
          +{MINES_HIT_PENALTY_MS / 1000}s
        </motion.span>
      )}
    </button>
  );
}

/** 还没开局时的盘面：全部盖着 */
function BlankBoard() {
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${MINES_COLS}, minmax(0, 1fr))` }} aria-hidden="true">
      {Array.from({ length: CELLS }, (_, idx) => (
        <div key={idx} className={`aspect-square rounded-[7px] ${COVERED}`} />
      ))}
    </div>
  );
}

function shareText(mode: PlayMode, date: string, totalMs: number, hits: number, submit: SubmitState, streak: number): string {
  const { month, day } = parseDate(date);
  if (mode === 'ranked') {
    const rank = submit.status === 'ranked' ? ` · 全校第 ${submit.result.rank} 名` : '';
    return [`YouHelp 扫雷排位赛 · ${month}月${day}日`, `⏱ ${formatDuration(totalMs)}${rank}`, '每局新盘、不用猜，来比比：https://youhelp.top'].join('\n');
  }
  const rank = submit.status === 'ranked' ? ` · ${challengeRankText(submit.result.rank, submit.result.total)}` : '';
  return [
    `YouHelp 每日扫雷 · ${month}月${day}日`,
    `⏱ ${formatDuration(totalMs)}${hits > 0 ? ` · 踩雷 ${hits} 次` : ' · 零失误'}${rank}${streak > 1 ? ` · 连续 ${streak} 天` : ''}`,
    '全校同一盘，来比比：https://youhelp.top',
  ].join('\n');
}

async function copyShare(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('成绩已复制，去群里晒一下吧');
  } catch {
    toast.error('复制失败，可以直接截图分享');
  }
}

function MinesRound({ mode, onSwitchMode }: { mode: PlayMode; onSwitchMode: (mode: PlayMode) => void }) {
  const localToday = today();
  const daily = mode === 'daily';
  const game = daily ? 'mines-daily' : 'mines';

  const [status, setStatus] = useState<Status>('ready');
  const [unavailableNote, setUnavailableNote] = useState('');
  const [round, setRound] = useState<Round | null>(null);
  const [play, setPlay] = useState<MinesPlay | null>(null);
  const [tool, setTool] = useState<Tool>('dig');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [endedAt, setEndedAt] = useState<number | null>(null);
  const [newBest, setNewBest] = useState(false);
  /** 这局的操作记录（第几格、做了什么、距盘面出现的毫秒），交卷时给服务端回放 */
  const movesRef = useRef<MinesFinish['moves']>([]);
  /** 每开一局加一，丢掉上一局迟到的开局结果 */
  const tokenRef = useRef(0);
  const { state: submitState, submit, retry, reset: resetSubmit } = useRoundSubmit();

  const record = useGameRecords(selectDailyRecord(game, round?.date ?? localToday));
  const days = useGameRecords((s) => s.daily[game]);
  const startDailyTry = useGameRecords((s) => s.startDailyTry);
  const recordDailyWin = useGameRecords((s) => s.recordDailyWin);
  const streak = dailyStreak(days, localToday);
  const stats = useMyGameStats();
  const todayStat = stats.data?.find((s) => s.game === 'mines-daily' && s.period === gamePeriodKey('mines-daily'));

  useEffect(
    () => () => {
      tokenRef.current += 1;
    },
    [],
  );

  const roundMs = startedAt !== null && endedAt !== null ? Math.round(endedAt - startedAt) : 0;
  const hits = play?.hits ?? 0;
  const totalMs = roundMs + hits * MINES_HIT_PENALTY_MS;

  /** 开一局：要种子 → 出盘 → 盘面一出现就开始计时（开局那片已经翻开，不能先看着想好再开表） */
  const begin = async () => {
    const token = ++tokenRef.current;
    setStatus('connecting');
    let next: Round;
    if (daily) {
      const started = await startChallenge('mines-daily');
      if (token !== tokenRef.current) return;
      if (started.kind === 'unavailable') {
        setUnavailableNote(started.note);
        setStatus('unavailable');
        return;
      }
      next = { board: minesBoardFor(started.session.seed), session: started.session, counts: started.kind === 'ranked', date: started.date };
    } else {
      const session = await startPlaySession('mines', localSeed());
      if (token !== tokenRef.current) return;
      next = { board: minesBoardFor(session.seed), session, counts: true, date: localToday };
    }
    if (next.counts) startDailyTry(game, next.date);
    movesRef.current = [];
    resetSubmit();
    setRound(next);
    setPlay(startPlay(next.board));
    setStartedAt(performance.now());
    setEndedAt(null);
    setNewBest(false);
    setStatus('playing');
  };

  const apply = (next: MinesPlay, k: MoveKind, idx: number) => {
    if (!round || !play || next === play || startedAt === null) return;
    const t = performance.now();
    movesRef.current.push({ k, i: idx, t: Math.round(t - startedAt) });
    if (next.hits > play.hits) vibrate(40);
    if (next.status !== 'playing') {
      setEndedAt(t);
      if (next.status === 'won') {
        const ms = Math.round(t - startedAt);
        const total = ms + next.hits * MINES_HIT_PENALTY_MS;
        if (round.counts) setNewBest(recordDailyWin(game, round.date, total));
        void submit(round.session, { moves: movesRef.current, ms });
      }
    }
    setPlay(next);
  };

  const onPrimary = (idx: number) => {
    if (!round || !play || play.status !== 'playing') return;
    if (play.opened[idx]) apply(chordCell(round.board, play, idx, daily), 'c', idx);
    else if (tool === 'flag') apply(toggleFlag(play, idx), 'f', idx);
    else apply(revealCell(round.board, play, idx, daily), 'r', idx);
  };

  const onFlag = (idx: number) => {
    if (!play || play.status !== 'playing' || play.opened[idx]) return;
    apply(toggleFlag(play, idx), 'f', idx);
  };

  const ended = play !== null && play.status !== 'playing';
  const playing = status === 'playing' && round !== null && play !== null;
  // 每日挑战今天已经开过（本机记着）：先显示今天的成绩，不急着再开一局
  const usedToday = daily && status === 'ready' && (record?.tries ?? 0) > 0;

  let overlay: ReactNode = null;
  if (status === 'connecting') {
    overlay = <OverlayPill>准备盘面…</OverlayPill>;
  } else if (status === 'unavailable') {
    overlay = (
      <OverlayCard>
        <p className="text-callout">{unavailableNote}</p>
        <div className="flex gap-2">
          <Button variant="ghost" className={RESULT_BTN} onClick={() => void begin()}>
            再试一次
          </Button>
          <Button className={RESULT_BTN} onClick={() => onSwitchMode('ranked')}>
            去排位赛
          </Button>
        </div>
      </OverlayCard>
    );
  } else if (usedToday) {
    const doneMs = record?.bestMs ?? null;
    overlay = (
      <RoundResult
        variant="overlay"
        title={doneMs !== null ? '今天的挑战完成了' : '今天的挑战已经开始过了'}
        value={doneMs !== null ? formatDuration(doneMs) : null}
        meta={
          <>
            {todayStat && <span className="block font-medium text-fg">{challengeRankText(todayStat.rank, todayStat.total)}</span>}
            每天只算第一次，明天再来{streak > 0 ? ` · 已连续 ${streak} 天` : ''}
          </>
        }
        actions={
          <>
            <Button variant="ghost" className={RESULT_BTN} onClick={() => void begin()}>
              再练一次
            </Button>
            <Button className={RESULT_BTN} onClick={() => onSwitchMode('ranked')}>
              去排位赛
            </Button>
          </>
        }
      />
    );
  } else if (status === 'ready') {
    overlay = (
      <div className="flex flex-col items-center gap-3 text-center">
        <Button className="h-12 px-8 text-base" onClick={() => void begin()}>
          {daily ? '开始挑战' : '开始'}
        </Button>
        <OverlayPill>{daily ? '全校同一盘 · 只算第一次 · 踩雷加 10 秒' : '盘面一出现就计时 · 每局都算'}</OverlayPill>
      </div>
    );
  }

  return (
    <GameStage
      stats={
        <StatRow
          action={
            <Segmented
              items={[
                { id: 'dig', label: '翻开' },
                { id: 'flag', label: '插旗' },
              ]}
              value={tool}
              onChange={setTool}
              layoutId={`mines-tool-${mode}`}
              label="点击时"
            />
          }
        >
          <Stat
            label="剩余"
            icon={<FlagIcon size={13} />}
            value={round && play ? flagsLeft(round.board, play) : MINES_COUNT}
            className="w-14"
          />
          <Stat
            label={daily ? '用时（含罚时）' : '用时'}
            value={<ElapsedTime startedAt={startedAt} endedAt={endedAt} penaltyMs={hits * MINES_HIT_PENALTY_MS} />}
            hint={
              daily ? (
                hits > 0 && <span className="font-semibold text-danger">踩雷 {hits} 次</span>
              ) : record?.bestMs != null ? (
                `今日最快 ${formatDuration(record.bestMs)}`
              ) : undefined
            }
          />
        </StatRow>
      }
      aside={
        !ended && (
          <GameNote>
            {playing && round.session.note ? `${round.session.note} · ` : ''}
            点格子翻开 · 长按插旗 · 点数字快速翻开周围
          </GameNote>
        )
      }
    >
      <div className="relative rounded-2xl bg-group p-2">
        {playing ? (
          <div
            className="grid gap-1"
            style={{ gridTemplateColumns: `repeat(${round.board.cols}, minmax(0, 1fr))` }}
            role="grid"
            aria-label="扫雷棋盘"
          >
            {round.board.mines.map((_, idx) => (
              <Cell key={idx} board={round.board} play={play} idx={idx} onPrimary={onPrimary} onFlag={onFlag} />
            ))}
          </div>
        ) : (
          <BlankBoard />
        )}
        {overlay && <BoardOverlay>{overlay}</BoardOverlay>}
      </div>

      {playing && play.status === 'won' && (
        <RoundResult
          title="通关 · 用时"
          value={formatDuration(totalMs)}
          badge={newBest && !daily ? '今日最快' : undefined}
          meta={
            <>
              {hits > 0 ? `踩雷 ${hits} 次 · 罚时 ${(hits * MINES_HIT_PENALTY_MS) / 1000} 秒` : daily ? '零失误' : ''}
              {!daily && record?.bestMs != null ? `今天第 ${record.tries} 局 · 今日最快 ${formatDuration(record.bestMs)}` : ''}
              {daily && streak > 0 && round.counts ? ` · 连续 ${streak} 天` : ''}
            </>
          }
          rank={<RankResult game={game} state={submitState} onRetry={retry} />}
          actions={
            <>
              {round.counts ? (
                <Button
                  variant="ghost"
                  className={`${RESULT_BTN} gap-1.5`}
                  onClick={() => void copyShare(shareText(mode, round.date, totalMs, hits, submitState, streak))}
                >
                  <CopyIcon size={16} />
                  晒成绩
                </Button>
              ) : (
                // 练习局不晒成绩：今天算数的那一局才是成绩
                <Button variant="ghost" className={RESULT_BTN} onClick={() => void begin()}>
                  再练一次
                </Button>
              )}
              {daily ? (
                <Button className={RESULT_BTN} onClick={() => onSwitchMode('ranked')}>
                  去排位赛
                </Button>
              ) : (
                <Button className={RESULT_BTN} onClick={() => void begin()}>
                  再来一局
                </Button>
              )}
            </>
          }
        />
      )}

      {playing && play.status === 'lost' && (
        <RoundResult
          title="踩到雷了"
          value={<BurstIcon size={44} className="mx-auto text-danger" />}
          meta="换一盘新的再来，每局都算"
          actions={
            <Button className={RESULT_BTN} onClick={() => void begin()}>
              再来一局
            </Button>
          }
        />
      )}
    </GameStage>
  );
}

export function MinesPage() {
  const [params, setParams] = useSearchParams();
  const mode: PlayMode = params.get('mode') === 'daily' ? 'daily' : 'ranked';
  const setMode = (next: PlayMode) => setParams(next === 'daily' ? { mode: 'daily' } : {}, { replace: true });
  const { month, day } = parseDate(today());

  return (
    <>
      <GamePageHeader
        game="mines"
        title="扫雷"
        subtitle={mode === 'daily' ? `${month}月${day}日 · 全校同一盘 · 只算第一次` : '每局新盘 · 不用猜 · 比今天最快'}
      />
      <GameModeSwitch id="mines" mode={mode} onChange={setMode} />
      <MinesRound key={mode} mode={mode} onSwitchMode={setMode} />
    </>
  );
}

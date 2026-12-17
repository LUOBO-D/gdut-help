import { parseDate, today } from '@gduthelp/shared';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '../../../components/Button';
import { GlassCard } from '../../../components/GlassCard';
import { ArrowLeftIcon, CopyIcon } from '../../../components/icons';
import { PageHeader } from '../../../components/PageHeader';
import { toast } from '../../../lib/toast-store';
import { spring } from '../../../motion/presets';
import { formatDuration, useGameRecords } from '../records';
import {
  chordCell,
  dailySeedKey,
  flagsLeft,
  generateBoard,
  revealCell,
  startPlay,
  toggleFlag,
  type MinesBoard,
  type MinesPlay,
} from './board';

type Mode = 'dig' | 'flag';

const LONG_PRESS_MS = 360;

/** 数字颜色：在浅色和深色玻璃上都看得清的中间色 */
const NUMBER_CLASS = [
  '',
  'text-sky-500',
  'text-emerald-500',
  'text-rose-500',
  'text-violet-500',
  'text-amber-600',
  'text-teal-500',
  'text-pink-500',
  'text-fg-muted',
];

function useTicker(active: boolean, intervalMs: number): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(performance.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [active, intervalMs]);
  return now;
}

/** 单独的计时显示：每 100ms 只重绘这一小块，不带着整盘格子一起刷新 */
function ElapsedTime({ startedAt, endedAt }: { startedAt: number | null; endedAt: number | null }) {
  const now = useTicker(startedAt !== null && endedAt === null, 100);
  const elapsed = startedAt === null ? 0 : Math.max(0, (endedAt ?? now) - startedAt);
  return <span className="font-num font-bold tabular-nums">{formatDuration(elapsed)}</span>;
}

function shareText(date: string, ms: number, firstTry: boolean): string {
  const { month, day } = parseDate(date);
  return [
    `YouHelp 每日扫雷 · ${month}月${day}日`,
    `⏱ ${formatDuration(ms)}${firstTry ? ' · 一次过' : ''}`,
    '全校同一盘，来比比：https://youhelp.top',
  ].join('\n');
}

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
      try {
        navigator.vibrate?.(12);
      } catch {
        // 部分 WebView 不支持震动
      }
      onFlag(idx);
    }, LONG_PRESS_MS);
  };

  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearTimer();
    if (!longPressedRef.current) onPrimary(idx);
  };

  let content: string | number = '';
  let look = 'surface-subtle surface-subtle-hover shadow-[inset_0_1px_0_var(--glass-highlight)]';
  if (opened) {
    look = '';
    content = count > 0 ? count : '';
  } else if (showMine) {
    look = idx === play.exploded ? 'bg-danger/35' : 'surface-subtle';
    content = idx === play.exploded ? '💥' : '💣';
  } else if (wrongFlag) {
    content = '❌';
  } else if (flagged) {
    content = '🚩';
  }

  const label = opened ? (count > 0 ? `${count}` : '空') : flagged ? '已插旗' : '未翻开';

  return (
    <button
      type="button"
      aria-label={label}
      disabled={ended && !opened}
      className={`grid aspect-square select-none place-items-center rounded-[7px] text-[15px] font-bold leading-none touch-manipulation ${look} ${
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
    </button>
  );
}

export function MinesPage() {
  const date = useMemo(() => today(), []);
  const board = useMemo(() => generateBoard(dailySeedKey(date)), [date]);
  const [play, setPlay] = useState<MinesPlay>(() => startPlay(board));
  const [mode, setMode] = useState<Mode>('dig');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [endedAt, setEndedAt] = useState<number | null>(null);
  const [newBest, setNewBest] = useState(false);

  const record = useGameRecords((s) => s.minesDays[date]);
  const startMinesTry = useGameRecords((s) => s.startMinesTry);
  const recordMinesWin = useGameRecords((s) => s.recordMinesWin);

  const roundMs = startedAt !== null && endedAt !== null ? Math.round(endedAt - startedAt) : 0;

  const apply = (next: MinesPlay) => {
    if (next === play) return;
    const t = performance.now();
    const begin = startedAt ?? t;
    if (startedAt === null) {
      setStartedAt(t);
      startMinesTry(date);
    }
    if (next.status !== 'playing') {
      setEndedAt(t);
      if (next.status === 'won') setNewBest(recordMinesWin(date, Math.round(t - begin)));
    }
    setPlay(next);
  };

  const onPrimary = (idx: number) => {
    if (play.status !== 'playing') return;
    if (play.opened[idx]) apply(chordCell(board, play, idx));
    else if (mode === 'flag') apply(toggleFlag(play, idx));
    else apply(revealCell(board, play, idx));
  };

  const onFlag = (idx: number) => {
    if (play.status !== 'playing' || play.opened[idx]) return;
    apply(toggleFlag(play, idx));
  };

  const restart = () => {
    setPlay(startPlay(board));
    setStartedAt(null);
    setEndedAt(null);
    setNewBest(false);
  };

  const share = async () => {
    const ms = record?.bestMs ?? roundMs;
    try {
      await navigator.clipboard.writeText(shareText(date, ms, record?.firstTryWin ?? false));
      toast.success('成绩已复制，去群里晒一下吧');
    } catch {
      toast.error('复制失败，可以直接截图分享');
    }
  };

  const { month, day } = parseDate(date);

  return (
    <>
      <PageHeader
        title="每日扫雷"
        subtitle={`${month}月${day}日 · 全校同一盘 · 不用猜`}
        action={
          <Link to="/campus?tab=games" className="glass-thin inline-flex h-10 items-center gap-1 rounded-2xl px-3 text-sm">
            <ArrowLeftIcon size={16} />
            返回
          </Link>
        }
      />

      <div className="mx-auto w-full max-w-[420px] space-y-3">
        <div className="flex items-center gap-2 text-sm">
          <div className="glass-thin flex shrink-0 items-center gap-1.5 rounded-2xl px-3 py-2" title="剩余雷数">
            <span aria-hidden="true">🚩</span>
            <span className="font-num font-bold tabular-nums">{flagsLeft(board, play)}</span>
          </div>
          <div className="glass-thin flex min-w-0 flex-1 items-center gap-1.5 rounded-2xl px-3 py-2" title="用时">
            <span aria-hidden="true">⏱</span>
            <ElapsedTime startedAt={startedAt} endedAt={endedAt} />
            {record?.bestMs != null && (
              <span className="ml-auto truncate text-xs text-fg-muted">今日最快 {formatDuration(record.bestMs)}</span>
            )}
          </div>
          <div className="glass-thin grid shrink-0 grid-cols-2 rounded-full p-1" role="radiogroup" aria-label="点击时">
            {(
              [
                { id: 'dig', label: '⛏', name: '翻开' },
                { id: 'flag', label: '🚩', name: '插旗' },
              ] as const
            ).map((item) => {
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={item.name}
                  onClick={() => setMode(item.id)}
                  className="relative size-8 rounded-full text-base"
                >
                  {active && (
                    <motion.span
                      layoutId="mines-mode-pill"
                      className="absolute inset-0 rounded-full bg-accent/25"
                      transition={spring.snappy}
                    />
                  )}
                  <span className="relative">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <GlassCard variant="thin" className="p-2">
          <div
            className="grid gap-1"
            style={{ gridTemplateColumns: `repeat(${board.cols}, minmax(0, 1fr))` }}
            role="grid"
            aria-label="扫雷棋盘"
          >
            {board.mines.map((_, idx) => (
              <Cell key={idx} board={board} play={play} idx={idx} onPrimary={onPrimary} onFlag={onFlag} />
            ))}
          </div>
        </GlassCard>

        {play.status === 'won' && (
          <GlassCard className="space-y-3 p-4 text-center">
            <h2 className="text-lg font-bold">
              通关！用时 <span className="font-num">{formatDuration(roundMs)}</span>
              {newBest && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 align-middle text-xs font-semibold text-accent-fg">今日最快</span>}
            </h2>
            {record && (
              <p className="text-xs text-fg-muted">
                今天第 {record.tries} 局{record.firstTryWin ? ' · 一次过' : ''}
                {record.bestMs != null ? ` · 今日最快 ${formatDuration(record.bestMs)}` : ''}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" className="h-11 gap-1.5 text-sm" onClick={() => void share()}>
                <CopyIcon size={16} />
                晒成绩
              </Button>
              <Button className="h-11 text-sm" onClick={restart}>
                再来一局
              </Button>
            </div>
          </GlassCard>
        )}

        {play.status === 'lost' && (
          <GlassCard className="space-y-3 p-4 text-center">
            <h2 className="text-lg font-bold">踩到雷了 💥</h2>
            <p className="text-xs text-fg-muted">还是今天这一盘，记住雷在哪，再来一次</p>
            <Button className="h-11 w-full text-sm" onClick={restart}>
              再来一局
            </Button>
          </GlassCard>
        )}

        {play.status === 'playing' && (
          <p className="text-center text-xs text-fg-muted">点格子翻开 · 长按插旗 · 点数字快速翻开周围</p>
        )}
      </div>
    </>
  );
}

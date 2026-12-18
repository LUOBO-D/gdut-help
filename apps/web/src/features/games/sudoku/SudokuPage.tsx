import { parseDate, today } from '@gduthelp/shared';
import { gamePeriodKey, weekStart } from '@gduthelp/shared/games';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '../../../components/Button';
import { GlassCard } from '../../../components/GlassCard';
import { CopyIcon } from '../../../components/icons';
import { PageHeader } from '../../../components/PageHeader';
import { toast } from '../../../lib/toast-store';
import { spring } from '../../../motion/presets';
import { GameHeaderActions, GameModeSwitch, RankResult, type PlayMode } from '../GameChrome';
import { bestSince, dailyStreak, formatDuration, selectDailyRecord, useGameRecords } from '../records';
import {
  challengeRankText,
  startChallenge,
  startPlaySession,
  useMyGameStats,
  useRoundSubmit,
  type PlaySession,
  type SubmitState,
} from '../session';
import { applyMove, conflictsAt, isSudokuSolved, peersOf, SUDOKU_CELLS, sudokuFor } from '@gduthelp/shared/games';

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const CONFIRM_MS = 3000;

/** 这一局：哪道题、算不算成绩 */
interface Round {
  seed: string;
  puzzle: string;
  session: PlaySession;
  /** 这局的成绩算数：排位赛每局都算；每日挑战只有今天第一局算，之后是练习 */
  counts: boolean;
  /** 记成绩用的日期：每日挑战按服务器的日期，排位赛按本机 */
  date: string;
}

/** 存在本机的进行中一局，可以分几节课做完 */
interface SavedGame {
  v: 3;
  seed: string;
  sessionId: string | null;
  note: string | null;
  counts: boolean;
  date: string;
  grid: string;
  /** 每格的笔记，9 位掩码（第 d-1 位表示候选 d） */
  notes: number[];
  elapsedMs: number;
}

/** 计时：累计时长 + 正在计时的起点（performance.now），停表时起点为 null */
interface Clock {
  baseMs: number;
  since: number | null;
}

type Status = 'ready' | 'connecting' | 'unavailable' | 'playing' | 'won';

function storageKey(mode: PlayMode): string {
  return mode === 'daily' ? 'gduthelp-sudoku-daily' : 'gduthelp-sudoku-ranked';
}

/** 连不上排行榜时本机用的种子 */
function localSeed(): string {
  return `local:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;
}

function emptyNotes(): number[] {
  return new Array<number>(SUDOKU_CELLS).fill(0);
}

/** 读进行中的一局；坏数据、做完了的、每日挑战不是今天的，都当没有 */
function loadGame(mode: PlayMode): { round: Round; grid: string; notes: number[]; elapsedMs: number } | null {
  try {
    const raw = localStorage.getItem(storageKey(mode));
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedGame>;
    if (saved.v !== 3 || typeof saved.seed !== 'string' || typeof saved.date !== 'string') return null;
    if (mode === 'daily' && saved.date !== today()) return null;
    const { puzzle } = sudokuFor(saved.seed);
    const { grid, notes } = saved;
    if (typeof grid !== 'string' || grid.length !== SUDOKU_CELLS || !/^[0-9]+$/.test(grid)) return null;
    for (let i = 0; i < SUDOKU_CELLS; i++) if (puzzle[i] !== '0' && grid[i] !== puzzle[i]) return null;
    if (isSudokuSolved(puzzle, grid)) return null;
    if (!Array.isArray(notes) || notes.length !== SUDOKU_CELLS || !notes.every((n) => Number.isInteger(n))) return null;
    const sessionId = typeof saved.sessionId === 'string' ? saved.sessionId : null;
    const note = typeof saved.note === 'string' ? saved.note : null;
    return {
      round: {
        seed: saved.seed,
        puzzle,
        session: { id: sessionId, seed: saved.seed, note, practice: saved.counts === false && mode === 'daily' },
        counts: saved.counts !== false,
        date: saved.date,
      },
      grid,
      notes,
      elapsedMs: typeof saved.elapsedMs === 'number' && saved.elapsedMs > 0 ? saved.elapsedMs : 0,
    };
  } catch {
    return null;
  }
}

function saveGame(mode: PlayMode, game: SavedGame) {
  try {
    localStorage.setItem(storageKey(mode), JSON.stringify(game));
  } catch {
    // 隐私模式或存储满了：只是下次不能接着做
  }
}

function clearGame(mode: PlayMode) {
  try {
    localStorage.removeItem(storageKey(mode));
  } catch {
    // 同上
  }
}

function elapsedOf(clock: Clock, now: number): number {
  return clock.baseMs + (clock.since === null ? 0 : Math.max(0, now - clock.since));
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

/** 单独的计时显示：每 100ms 只重绘这一小块 */
function ElapsedTime({ clock }: { clock: Clock }) {
  const now = useTicker(clock.since !== null, 100);
  return <span className="font-num font-bold tabular-nums">{formatDuration(elapsedOf(clock, now))}</span>;
}

function shareText(mode: PlayMode, date: string, ms: number, submit: SubmitState, streak: number): string {
  const { month, day } = parseDate(date);
  if (mode === 'ranked') {
    const rank = submit.status === 'ranked' ? ` · 本周全校第 ${submit.result.rank} 名` : '';
    return [`YouHelp 数独排位赛 · ${month}月${day}日`, `⏱ ${formatDuration(ms)}${rank}`, '每局新题，来比比：https://youhelp.top'].join('\n');
  }
  const rank = submit.status === 'ranked' ? ` · ${challengeRankText(submit.result.rank, submit.result.total)}` : '';
  return [
    `YouHelp 每日数独 · ${month}月${day}日`,
    `⏱ ${formatDuration(ms)}${rank}${streak > 1 ? ` · 连续 ${streak} 天` : ''}`,
    '全校同一题，来比比：https://youhelp.top',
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

/** 格子边框：每 3 格一条粗线分宫 */
function borderClass(idx: number): string {
  const r = Math.floor(idx / 9);
  const c = idx % 9;
  const right = c === 8 ? '' : c % 3 === 2 ? 'border-r-2 border-r-fg/45' : 'border-r border-r-fg/15';
  const bottom = r === 8 ? '' : r % 3 === 2 ? 'border-b-2 border-b-fg/45' : 'border-b border-b-fg/15';
  return `${right} ${bottom}`;
}

interface CellProps {
  idx: number;
  value: string;
  given: boolean;
  notes: number;
  selected: boolean;
  peer: boolean;
  sameDigit: boolean;
  conflict: boolean;
  disabled: boolean;
  onSelect: (idx: number) => void;
}

function Cell({ idx, value, given, notes, selected, peer, sameDigit, conflict, disabled, onSelect }: CellProps) {
  let bg = '';
  if (selected) bg = 'bg-accent/35';
  else if (conflict) bg = 'bg-danger/15';
  else if (sameDigit) bg = 'bg-accent/20';
  else if (peer) bg = 'bg-fg/[0.07]';

  const color = conflict ? 'text-danger' : given ? 'text-fg' : 'text-accent';
  const r = Math.floor(idx / 9) + 1;
  const c = (idx % 9) + 1;
  const label = `第${r}行第${c}列，${value === '0' ? '空' : value}${given ? '，提示数' : ''}${conflict ? '，冲突' : ''}`;

  return (
    <button
      type="button"
      role="gridcell"
      aria-label={label}
      aria-selected={selected}
      disabled={disabled}
      onClick={() => onSelect(idx)}
      className={`relative grid aspect-square select-none place-items-center leading-none touch-manipulation ${borderClass(idx)} ${bg}`}
    >
      {value !== '0' ? (
        <span className={`font-num text-[21px] ${given ? 'font-bold' : 'font-semibold'} ${color}`}>{value}</span>
      ) : notes !== 0 ? (
        <span className="grid size-full grid-cols-3 grid-rows-3 p-[2px] text-[9px] font-medium text-fg-muted" aria-hidden="true">
          {DIGITS.map((d) => (
            <span key={d} className="grid place-items-center">
              {notes & (1 << (d - 1)) ? d : ''}
            </span>
          ))}
        </span>
      ) : null}
    </button>
  );
}

/** 还没开局时的盘面：空格子，看不到题 */
function BlankGrid() {
  return (
    <div className="grid grid-cols-9 overflow-hidden rounded-lg border-2 border-fg/45" aria-hidden="true">
      {Array.from({ length: SUDOKU_CELLS }, (_, idx) => (
        <div key={idx} className={`aspect-square ${borderClass(idx)}`} />
      ))}
    </div>
  );
}

function firstEmpty(grid: string): number {
  return Math.max(0, grid.indexOf('0'));
}

function SudokuRound({ mode, onSwitchMode }: { mode: PlayMode; onSwitchMode: (mode: PlayMode) => void }) {
  const daily = mode === 'daily';
  const game = daily ? 'sudoku-daily' : 'sudoku';
  const localToday = today();
  const [restored] = useState(() => loadGame(mode));

  const [status, setStatus] = useState<Status>(restored ? 'playing' : 'ready');
  const [unavailableNote, setUnavailableNote] = useState('');
  const [round, setRound] = useState<Round | null>(restored?.round ?? null);
  const [grid, setGrid] = useState(() => restored?.grid ?? '0'.repeat(SUDOKU_CELLS));
  const [notes, setNotes] = useState<number[]>(() => restored?.notes ?? emptyNotes());
  const [selected, setSelected] = useState(() => firstEmpty(restored?.grid ?? ''));
  const [noteMode, setNoteMode] = useState(false);
  // 接着做存档时直接接着计时；新开一局在题目出现时开始计时
  const [clock, setClock] = useState<Clock>(() =>
    restored ? { baseMs: restored.elapsedMs, since: performance.now() } : { baseMs: 0, since: null },
  );
  const [finalMs, setFinalMs] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [confirmingSkip, setConfirmingSkip] = useState(false);
  const tokenRef = useRef(0);
  const { state: submitState, submit, retry, reset: resetSubmit } = useRoundSubmit();

  const record = useGameRecords(selectDailyRecord(game, round?.date ?? localToday));
  const days = useGameRecords((s) => s.daily[game]);
  const startDailyTry = useGameRecords((s) => s.startDailyTry);
  const recordDailyWin = useGameRecords((s) => s.recordDailyWin);
  const streak = dailyStreak(days, localToday);
  const weekBest = bestSince(days, weekStart());
  const stats = useMyGameStats();
  const todayStat = stats.data?.find((s) => s.game === 'sudoku-daily' && s.period === gamePeriodKey('sudoku-daily'));

  const puzzle = round?.puzzle ?? '0'.repeat(SUDOKU_CELLS);
  const playing = status === 'playing' && round !== null;
  const won = status === 'won';

  // 进行中的盘面随时存档；离开页面时把计时也存上
  const latestRef = useRef({ grid, notes, clock, round, status });
  useEffect(() => {
    latestRef.current = { grid, notes, clock, round, status };
  }, [grid, notes, clock, round, status]);

  const persistRef = useRef(() => {});
  useEffect(() => {
    persistRef.current = () => {
      const s = latestRef.current;
      if (s.status !== 'playing' || !s.round || isSudokuSolved(s.round.puzzle, s.grid)) return;
      saveGame(mode, {
        v: 3,
        seed: s.round.seed,
        sessionId: s.round.session.id,
        note: s.round.session.note,
        counts: s.round.counts,
        date: s.round.date,
        grid: s.grid,
        notes: s.notes,
        elapsedMs: Math.round(elapsedOf(s.clock, performance.now())),
      });
    };
  }, [mode]);

  // 盘面或笔记一变就存
  useEffect(() => {
    persistRef.current();
  }, [grid, notes, round]);

  // 切到后台、关页面、离开路由时把计时也存上；顺手清掉旧版本按日期存的进度
  useEffect(() => {
    try {
      for (let k = localStorage.length - 1; k >= 0; k--) {
        const key = localStorage.key(k);
        if (key && /^gduthelp-sudoku-\d{4}-\d{2}-\d{2}$/.test(key)) localStorage.removeItem(key);
      }
    } catch {
      // 读不了存储就算了
    }
    const persist = () => persistRef.current();
    window.addEventListener('pagehide', persist);
    return () => {
      window.removeEventListener('pagehide', persist);
      persist();
      tokenRef.current += 1;
    };
  }, []);

  // 看不到盘面时（切到后台、锁屏）停表，回来接着计
  useEffect(() => {
    const onVisibility = () => {
      const now = performance.now();
      if (document.visibilityState === 'hidden') persistRef.current();
      setClock((c) => {
        if (document.visibilityState === 'hidden') return c.since === null ? c : { baseMs: elapsedOf(c, now), since: null };
        if (c.since !== null || latestRef.current.status !== 'playing') return c;
        return { baseMs: c.baseMs, since: now };
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // 「再点一次换题」过几秒自动收回
  useEffect(() => {
    if (!confirmingSkip) return;
    const id = window.setTimeout(() => setConfirmingSkip(false), CONFIRM_MS);
    return () => window.clearTimeout(id);
  }, [confirmingSkip]);

  const conflicts = useMemo(() => {
    const out: boolean[] = [];
    for (let i = 0; i < SUDOKU_CELLS; i++) out.push(conflictsAt(grid, i));
    return out;
  }, [grid]);

  const digitCounts = useMemo(() => {
    const counts = new Array<number>(10).fill(0);
    for (const ch of grid) counts[Number(ch)] = (counts[Number(ch)] ?? 0) + 1;
    return counts;
  }, [grid]);

  const peerSet = useMemo(() => new Set(peersOf(selected)), [selected]);
  const selectedValue = grid[selected] ?? '0';

  /** 开一局：要种子 → 出题 → 题目一出现就开始计时（不能先看着题想好再开表） */
  const begin = async () => {
    const token = ++tokenRef.current;
    clearGame(mode);
    setStatus('connecting');
    setConfirmingSkip(false);
    let next: Round;
    if (daily) {
      const started = await startChallenge('sudoku-daily');
      if (token !== tokenRef.current) return;
      if (started.kind === 'unavailable') {
        setUnavailableNote(started.note);
        setStatus('unavailable');
        return;
      }
      const { seed } = started.session;
      next = { seed, puzzle: sudokuFor(seed).puzzle, session: started.session, counts: started.kind === 'ranked', date: started.date };
    } else {
      const session = await startPlaySession('sudoku', localSeed());
      if (token !== tokenRef.current) return;
      next = { seed: session.seed, puzzle: sudokuFor(session.seed).puzzle, session, counts: true, date: localToday };
    }
    if (next.counts) startDailyTry(game, next.date);
    resetSubmit();
    setRound(next);
    setGrid(next.puzzle);
    setNotes(emptyNotes());
    setSelected(firstEmpty(next.puzzle));
    setClock({ baseMs: 0, since: performance.now() });
    setFinalMs(0);
    setNewBest(false);
    setStatus('playing');
  };

  /** 填数或擦除（d = 0）选中的格子 */
  const place = (d: number) => {
    if (!playing || !round || puzzle[selected] !== '0') return;
    const next = applyMove(puzzle, grid, { i: selected, d });
    if (next === grid) {
      // 擦除空格时顺手清掉笔记
      if (d === 0 && notes[selected] !== 0) setNotes(notes.map((n, i) => (i === selected ? 0 : n)));
      return;
    }
    // 填数后清掉这格的笔记，并从同行/同列/同宫的笔记里划掉这个数
    if (d !== 0) {
      const bit = 1 << (d - 1);
      setNotes(notes.map((n, i) => (i === selected ? 0 : peerSet.has(i) ? n & ~bit : n)));
    }
    setGrid(next);
    setConfirmingSkip(false);

    if (isSudokuSolved(puzzle, next)) {
      const ms = Math.round(elapsedOf(clock, performance.now()));
      const previousWeekBest = weekBest;
      setClock({ baseMs: ms, since: null });
      setFinalMs(ms);
      setStatus('won');
      clearGame(mode);
      if (round.counts) {
        recordDailyWin(game, round.date, ms);
        setNewBest(!daily && (previousWeekBest === null || ms < previousWeekBest));
      }
      void submit(round.session, { grid: next, ms });
    }
  };

  const toggleNote = (d: number) => {
    if (!playing || puzzle[selected] !== '0' || grid[selected] !== '0') return;
    const bit = 1 << (d - 1);
    setNotes(notes.map((n, i) => (i === selected ? n ^ bit : n)));
  };

  const pressDigit = (d: number) => {
    if (noteMode) toggleNote(d);
    else place(d);
  };

  const onSkip = () => {
    // 排位赛做到一半可以换题；点两次才换，免得误触丢了整盘
    if (!confirmingSkip) {
      setConfirmingSkip(true);
      return;
    }
    void begin();
  };

  // 键盘：数字填数、退格擦除、方向键移动、N 切换笔记
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (!playing) return;
      const r = Math.floor(selected / 9);
      const c = selected % 9;
      if (e.key >= '1' && e.key <= '9') {
        pressDigit(Number(e.key));
      } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        place(0);
      } else if (e.key === 'ArrowUp') {
        setSelected(((r + 8) % 9) * 9 + c);
      } else if (e.key === 'ArrowDown') {
        setSelected(((r + 1) % 9) * 9 + c);
      } else if (e.key === 'ArrowLeft') {
        setSelected(r * 9 + ((c + 8) % 9));
      } else if (e.key === 'ArrowRight') {
        setSelected(r * 9 + ((c + 1) % 9));
      } else if (e.key === 'n' || e.key === 'N') {
        setNoteMode((m) => !m);
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // 每日挑战今天已经开过（本机记着）：先显示今天的成绩，不急着再开一局
  const usedToday = daily && status === 'ready' && (record?.tries ?? 0) > 0;

  let overlay: ReactNode = null;
  if (status === 'connecting') {
    overlay = <span className="glass-thin rounded-full px-3 py-1.5 text-xs text-fg-muted">准备题目…</span>;
  } else if (status === 'unavailable') {
    overlay = (
      <GlassCard variant="thick" className="w-full max-w-xs space-y-3 p-5 text-center">
        <p className="text-sm">{unavailableNote}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="ghost" className="h-11 text-sm" onClick={() => void begin()}>
            再试一次
          </Button>
          <Button className="h-11 text-sm" onClick={() => onSwitchMode('ranked')}>
            去排位赛
          </Button>
        </div>
      </GlassCard>
    );
  } else if (usedToday) {
    const doneMs = record?.bestMs ?? null;
    overlay = (
      <GlassCard variant="thick" className="w-full max-w-xs space-y-3 p-5 text-center">
        <h2 className="text-lg font-bold">{doneMs !== null ? '今天的挑战完成了' : '今天的挑战已经开始过了'}</h2>
        {doneMs !== null && (
          <p className="text-sm text-fg-muted">
            用时 <span className="font-num text-base font-bold text-fg">{formatDuration(doneMs)}</span>
            {todayStat && <span className="block text-xs">{challengeRankText(todayStat.rank, todayStat.total)}</span>}
          </p>
        )}
        <p className="text-xs text-fg-muted">每天只算第一次，明天再来{streak > 0 ? ` · 已连续 ${streak} 天` : ''}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="ghost" className="h-11 text-sm" onClick={() => void begin()}>
            再练一次
          </Button>
          <Button className="h-11 text-sm" onClick={() => onSwitchMode('ranked')}>
            去排位赛
          </Button>
        </div>
      </GlassCard>
    );
  } else if (status === 'ready') {
    overlay = (
      <div className="space-y-3 text-center">
        <Button className="h-12 px-8 text-base" onClick={() => void begin()}>
          {daily ? '开始挑战' : '开始'}
        </Button>
        <p className="glass-thin rounded-full px-3 py-1.5 text-xs text-fg-muted">
          {daily ? '全校同一题 · 只算第一次' : '题目一出现就计时 · 每局都算'}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[420px] space-y-3">
      <div className="flex items-center gap-2 text-sm">
        <div className="glass-thin flex min-w-0 flex-1 items-center gap-1.5 rounded-2xl px-3 py-2" title="用时">
          <span aria-hidden="true">⏱</span>
          <ElapsedTime clock={clock} />
          {!daily && weekBest !== null && (
            <span className="ml-auto truncate text-xs text-fg-muted">本周最快 {formatDuration(weekBest)}</span>
          )}
        </div>
        {daily && streak > 0 && (
          <div className="glass-thin flex shrink-0 items-center gap-1 rounded-2xl px-3 py-2" title="连续完成天数">
            <span aria-hidden="true">🔥</span>
            <span className="font-num font-bold tabular-nums">{streak}</span>
          </div>
        )}
        {!daily && playing && (
          <Button
            variant="ghost"
            className={`h-10 shrink-0 px-3 text-sm ${confirmingSkip ? 'text-danger' : ''}`}
            onClick={onSkip}
          >
            {confirmingSkip ? '再点一次' : '换一题'}
          </Button>
        )}
      </div>

      <GlassCard variant="thin" className="relative p-1.5">
        {playing || won ? (
          <div className="grid grid-cols-9 overflow-hidden rounded-lg border-2 border-fg/45" role="grid" aria-label="数独盘面">
            {Array.from({ length: SUDOKU_CELLS }, (_, idx) => {
              const value = grid[idx] ?? '0';
              return (
                <Cell
                  key={idx}
                  idx={idx}
                  value={value}
                  given={puzzle[idx] !== '0'}
                  notes={notes[idx] ?? 0}
                  selected={playing && idx === selected}
                  peer={playing && peerSet.has(idx)}
                  sameDigit={playing && selectedValue !== '0' && value === selectedValue}
                  conflict={conflicts[idx] ?? false}
                  disabled={!playing}
                  onSelect={setSelected}
                />
              );
            })}
          </div>
        ) : (
          <BlankGrid />
        )}
        {overlay && <div className="absolute inset-0 grid place-items-center p-6">{overlay}</div>}
      </GlassCard>

      {won && round ? (
        <GlassCard className="space-y-3 p-4 text-center">
          <h2 className="text-lg font-bold">
            完成！用时 <span className="font-num">{formatDuration(finalMs)}</span>
            {newBest && (
              <span className="ml-2 rounded-full bg-accent px-2 py-0.5 align-middle text-xs font-semibold text-accent-fg">本周最快</span>
            )}
          </h2>
          <p className="text-xs text-fg-muted">
            {daily
              ? `${round.counts ? '今天的挑战' : '练习局'}${streak > 0 && round.counts ? ` · 连续 ${streak} 天` : ''}`
              : weekBest !== null
                ? `本周最快 ${formatDuration(weekBest)}`
                : ''}
          </p>
          <RankResult game={game} state={submitState} onRetry={retry} />
          <div className="grid grid-cols-2 gap-2">
            {round.counts ? (
              <Button variant="ghost" className="h-11 gap-1.5 text-sm" onClick={() => void copyShare(shareText(mode, round.date, finalMs, submitState, streak))}>
                <CopyIcon size={16} />
                晒成绩
              </Button>
            ) : (
              <Button variant="ghost" className="h-11 text-sm" onClick={() => void begin()}>
                再练一次
              </Button>
            )}
            {daily ? (
              <Button className="h-11 text-sm" onClick={() => onSwitchMode('ranked')}>
                去排位赛
              </Button>
            ) : (
              <Button className="h-11 text-sm" onClick={() => void begin()}>
                再来一题
              </Button>
            )}
          </div>
        </GlassCard>
      ) : playing ? (
        <div className="space-y-2">
          <div className="grid grid-cols-9 gap-1">
            {DIGITS.map((d) => {
              const full = (digitCounts[d] ?? 0) >= 9;
              return (
                <button
                  key={d}
                  type="button"
                  aria-label={noteMode ? `笔记 ${d}` : `填 ${d}`}
                  onClick={() => pressDigit(d)}
                  className={`surface-subtle surface-subtle-hover h-12 rounded-xl font-num font-bold touch-manipulation ${
                    noteMode ? 'text-base text-fg-muted' : 'text-xl text-fg'
                  } ${full ? 'opacity-35' : ''}`}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={noteMode}
              onClick={() => setNoteMode((m) => !m)}
              className="glass-thin relative h-11 rounded-2xl text-sm touch-manipulation"
            >
              {noteMode && (
                <motion.span layoutId={`sudoku-note-pill-${mode}`} className="absolute inset-0 rounded-2xl bg-accent/25" transition={spring.snappy} />
              )}
              <span className="relative">✏️ 笔记 {noteMode ? '开' : '关'}</span>
            </button>
            <Button variant="ghost" className="h-11 text-sm" onClick={() => place(0)}>
              ⌫ 擦除
            </Button>
          </div>
          <p className="text-center text-xs text-fg-muted">
            {round?.session.note ? `${round.session.note} · ` : ''}
            点格子选中，再点数字填入 · 切走时停表
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function SudokuPage() {
  const [params, setParams] = useSearchParams();
  const mode: PlayMode = params.get('mode') === 'daily' ? 'daily' : 'ranked';
  const setMode = (next: PlayMode) => setParams(next === 'daily' ? { mode: 'daily' } : {}, { replace: true });
  const { month, day } = parseDate(today());

  return (
    <>
      <PageHeader
        title="数独"
        subtitle={mode === 'daily' ? `${month}月${day}日 · 全校同一题 · 只算第一次` : '每局新题 · 唯一解 · 比本周最快'}
        action={<GameHeaderActions game="sudoku" />}
      />
      <GameModeSwitch id="sudoku" mode={mode} onChange={setMode} />
      <SudokuRound key={mode} mode={mode} onSwitchMode={setMode} />
    </>
  );
}

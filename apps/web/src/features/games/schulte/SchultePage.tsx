import { parseDate, today } from '@gduthelp/shared';
import { AnimatePresence, motion, useAnimate } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button } from '../../../components/Button';
import { CheckIcon, CopyIcon } from '../../../components/icons';
import { toast } from '../../../lib/toast-store';
import { spring } from '../../../motion/presets';
import {
  BoardOverlay,
  GameNote,
  GamePageHeader,
  GameStage,
  OverlayPill,
  RankResult,
  RESULT_BTN,
  RoundResult,
  Stat,
  StatRow,
} from '../GameChrome';
import { dailyStreak, formatDuration, selectDailyRecord, useGameRecords } from '../records';
import { startPlaySession, useRoundSubmit, type PlaySession, type SubmitState } from '../session';
import { createSchulteLayout, SCHULTE_CELLS, SCHULTE_PENALTY_MS, SCHULTE_SIZE, schulteTotalMs } from '@gduthelp/shared/games';

const GAME_ID = 'schulte';
const COUNTDOWN_FROM = 3;

type Phase = 'ready' | 'countdown' | 'playing' | 'done';

/** 一次点击：格子下标、是否点对、距开始的毫秒数 */
interface SchulteTap {
  cell: number;
  ok: boolean;
  t: number;
}

/** 连不上排行榜时本机用的种子；每局换一个排列防背题 */
function newSeed(date: string): string {
  return `schulte:${date}:${Math.random().toString(36).slice(2, 10)}`;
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

/** 单独的计时显示（含罚时）：每 100ms 只重绘这一小块 */
function ElapsedTime({ startedAt, endedAt, penaltyMs }: { startedAt: number | null; endedAt: number | null; penaltyMs: number }) {
  const now = useTicker(startedAt !== null && endedAt === null, 100);
  const elapsed = startedAt === null ? 0 : Math.max(0, (endedAt ?? now) - startedAt);
  return <span className="num">{formatDuration(elapsed + penaltyMs)}</span>;
}

/** 晒今天的最好成绩；上了榜就带上全校名次 */
function shareText(date: string, bestMs: number, streak: number, submit: SubmitState): string {
  const { month, day } = parseDate(date);
  const rank = submit.status === 'ranked' ? ` · 全校第 ${submit.result.rank} 名` : '';
  return [
    `YouHelp 舒尔特方格 · ${month}月${day}日`,
    `⏱ 今日最快 ${formatDuration(bestMs)}${rank}${streak > 1 ? ` · 连续 ${streak} 天` : ''}`,
    '1→25 按顺序点完，来比比：https://youhelp.top',
  ].join('\n');
}

interface CellProps {
  idx: number;
  value: number;
  done: boolean;
  /** 点错计数，变化时抖一下 */
  shake: number;
  disabled: boolean;
  onTap: (idx: number) => void;
}

function Cell({ idx, value, done, shake, disabled, onTap }: CellProps) {
  const [scope, animate] = useAnimate<HTMLButtonElement>();

  useEffect(() => {
    if (shake > 0 && scope.current) void animate(scope.current, { x: [0, -7, 7, -5, 5, 0] }, { duration: 0.32 });
  }, [shake, animate, scope]);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    onTap(idx);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onTap(idx);
  };

  return (
    <motion.button
      ref={scope}
      type="button"
      aria-label={done ? `${value}，已点` : `${value}`}
      disabled={disabled}
      whileTap={done || disabled ? undefined : { scale: 0.93 }}
      transition={spring.bouncy}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className={`num relative grid aspect-square select-none place-items-center rounded-xl text-[26px] font-semibold leading-none touch-manipulation transition-[opacity,background-color] duration-150 ${
        done ? 'bg-fg/[0.03] text-fg-subtle' : 'bg-[var(--seg-active)] text-fg shadow-[0_1px_2px_rgb(0_0_0/0.08)] hover:bg-fg/[0.1]'
      }`}
    >
      {value}
      {done && (
        <motion.span
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={spring.bouncy}
          className="absolute right-1 top-1 text-fg-muted"
          aria-hidden="true"
        >
          <CheckIcon size={14} />
        </motion.span>
      )}
      {shake > 0 && (
        // 红字不加底色：深色主题下浅红底配白字看不清
        <motion.span
          key={shake}
          initial={{ opacity: 1, y: 0 }}
          animate={{ opacity: 0, y: -22 }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
          className="pointer-events-none absolute left-1/2 top-0.5 -translate-x-1/2 text-sm font-bold text-danger"
          aria-hidden="true"
        >
          +1s
        </motion.span>
      )}
    </motion.button>
  );
}

export function SchultePage() {
  const date = useMemo(() => today(), []);
  /** 这局的种子：服务端发的（上榜）或本机生成的（离线）。倒计时期间拿到 */
  const [seed, setSeed] = useState<string | null>(null);
  const layout = useMemo(() => createSchulteLayout(seed ?? 'waiting'), [seed]);

  const [phase, setPhase] = useState<Phase>('ready');
  const [count, setCount] = useState(COUNTDOWN_FROM);
  const [next, setNext] = useState(1);
  const [mistakes, setMistakes] = useState(0);
  /** 每个格子的点错次数，用来触发抖动 */
  const [shakes, setShakes] = useState<number[]>(() => new Array<number>(SCHULTE_CELLS).fill(0));
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [endedAt, setEndedAt] = useState<number | null>(null);
  const [result, setResult] = useState<{ totalMs: number; newBest: boolean } | null>(null);
  const [roundNote, setRoundNote] = useState<string | null>(null);
  /** 完整点击记录（含点错）；交卷时只交点对的格子顺序 */
  const tapsRef = useRef<SchulteTap[]>([]);
  const sessionRef = useRef<PlaySession | null>(null);
  const roundTokenRef = useRef(0);
  /** 倒计时已经数完，还在等开局请求 */
  const waitingRef = useRef(false);
  const { state: submitState, submit, retry, reset: resetSubmit } = useRoundSubmit();

  const record = useGameRecords(selectDailyRecord(GAME_ID, date));
  const days = useGameRecords((s) => s.daily[GAME_ID]);
  const startDailyTry = useGameRecords((s) => s.startDailyTry);
  const recordDailyWin = useGameRecords((s) => s.recordDailyWin);
  const streak = dailyStreak(days, date);

  useEffect(
    () => () => {
      roundTokenRef.current += 1;
    },
    [],
  );

  const beginPlaying = useCallback(() => {
    setStartedAt(performance.now());
    setPhase('playing');
  }, []);

  // 3-2-1 倒计时；数完时开局请求还没回来就等它（最多几秒，超时会本机玩）
  useEffect(() => {
    if (phase !== 'countdown' || count === 0) return;
    const id = window.setTimeout(() => {
      if (count > 1) {
        setCount(count - 1);
      } else if (sessionRef.current) {
        beginPlaying();
      } else {
        waitingRef.current = true;
        setCount(0);
      }
    }, 1000);
    return () => window.clearTimeout(id);
  }, [phase, count, beginPlaying]);

  const start = () => {
    if (phase !== 'ready') return;
    const token = ++roundTokenRef.current;
    sessionRef.current = null;
    waitingRef.current = false;
    startDailyTry(GAME_ID, date);
    setCount(COUNTDOWN_FROM);
    setPhase('countdown');
    void startPlaySession(GAME_ID, newSeed(date)).then((session) => {
      if (token !== roundTokenRef.current) return;
      sessionRef.current = session;
      setSeed(session.seed);
      setRoundNote(session.note);
      if (waitingRef.current) {
        waitingRef.current = false;
        beginPlaying();
      }
    });
  };

  const onTap = (idx: number) => {
    if (phase !== 'playing' || startedAt === null) return;
    const value = layout[idx];
    if (value === undefined || value < next) return; // 已点过的格子不算错
    const t = performance.now();
    const ok = value === next;
    tapsRef.current.push({ cell: idx, ok, t: Math.round(t - startedAt) });
    if (!ok) {
      vibrate(30);
      setMistakes((m) => m + 1);
      setShakes((prev) => prev.map((n, i) => (i === idx ? n + 1 : n)));
      return;
    }
    vibrate(8);
    if (next < SCHULTE_CELLS) {
      setNext(next + 1);
      return;
    }
    setNext(SCHULTE_CELLS + 1);
    setEndedAt(t);
    setPhase('done');
    const totalMs = schulteTotalMs(t - startedAt, mistakes);
    setResult({ totalMs, newBest: recordDailyWin(GAME_ID, date, totalMs) });
    const session = sessionRef.current;
    if (session) {
      const taps = tapsRef.current.filter((tap) => tap.ok).map((tap) => tap.cell);
      void submit(session, { taps, mistakes, ms: totalMs });
    }
  };

  const restart = () => {
    roundTokenRef.current += 1;
    sessionRef.current = null;
    waitingRef.current = false;
    setSeed(null);
    setRoundNote(null);
    setPhase('ready');
    setCount(COUNTDOWN_FROM);
    setNext(1);
    setMistakes(0);
    setShakes(new Array<number>(SCHULTE_CELLS).fill(0));
    setStartedAt(null);
    setEndedAt(null);
    setResult(null);
    resetSubmit();
    tapsRef.current = [];
  };

  const share = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(shareText(date, record?.bestMs ?? result.totalMs, streak, submitState));
      toast.success('成绩已复制，去群里晒一下吧');
    } catch {
      toast.error('复制失败，可以直接截图分享');
    }
  };

  const { month, day } = parseDate(date);
  const showNumbers = phase === 'playing' || phase === 'done';

  return (
    <>
      <GamePageHeader game="schulte" title="舒尔特方格" subtitle={`${month}月${day}日 · 1→25 按顺序点 · 比今日最快`} />

      <GameStage
        stats={
          <StatRow>
            <Stat
              label="下一个"
              value={<span className={next > SCHULTE_CELLS ? '' : 'font-medium text-accent'}>{next > SCHULTE_CELLS ? '✓' : next}</span>}
              className="w-14"
            />
            <Stat
              label="用时"
              value={<ElapsedTime startedAt={startedAt} endedAt={endedAt} penaltyMs={mistakes * SCHULTE_PENALTY_MS} />}
              hint={record?.bestMs != null ? `今日最快 ${formatDuration(record.bestMs)}` : undefined}
              className="flex-1"
            />
            <Stat label="点错" value={mistakes} tone={mistakes > 0 ? 'danger' : 'default'} className="text-right xl:text-left" />
          </StatRow>
        }
        aside={phase !== 'done' && <GameNote>{roundNote ?? '每局换一个排列 · 点错罚时 1 秒 · 取今天最快一局'}</GameNote>}
      >
        <div className="relative rounded-2xl bg-group p-2">
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${SCHULTE_SIZE}, minmax(0, 1fr))` }}
            role="grid"
            aria-label="舒尔特方格"
          >
            {layout.map((value, idx) =>
              showNumbers ? (
                <Cell
                  key={`${seed}-${idx}`}
                  idx={idx}
                  value={value}
                  done={value < next}
                  shake={shakes[idx] ?? 0}
                  disabled={phase !== 'playing'}
                  onTap={onTap}
                />
              ) : (
                <div key={idx} className="aspect-square rounded-xl bg-fg/[0.06]" aria-hidden="true" />
              ),
            )}
          </div>

          {phase === 'ready' && (
            <BoardOverlay>
              <Button className="h-12 px-8 text-base" onClick={start}>
                开始
              </Button>
            </BoardOverlay>
          )}

          {phase === 'countdown' && (
            <BoardOverlay>
              <div aria-live="assertive">
                {count === 0 ? (
                  <OverlayPill>连接排行榜…</OverlayPill>
                ) : (
                  <AnimatePresence mode="popLayout">
                    <motion.span
                      key={count}
                      initial={{ scale: 1.8, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.5, opacity: 0 }}
                      transition={spring.bouncy}
                      className="num block text-[96px] font-[250] leading-none tracking-[-0.05em] text-fg"
                    >
                      {count}
                    </motion.span>
                  </AnimatePresence>
                )}
              </div>
            </BoardOverlay>
          )}
        </div>

        {phase === 'done' && result && (
          <RoundResult
            title="完成 · 用时"
            value={formatDuration(result.totalMs)}
            badge={result.newBest ? '今日最快' : undefined}
            meta={
              <>
                {mistakes === 0 ? '零失误' : `点错 ${mistakes} 次 · 罚时 ${mistakes} 秒`}
                {record?.bestMs != null ? ` · 今日最快 ${formatDuration(record.bestMs)}` : ''}
                {streak > 0 ? ` · 连续 ${streak} 天` : ''}
              </>
            }
            rank={<RankResult game={GAME_ID} state={submitState} onRetry={retry} />}
            actions={
              <>
                <Button variant="ghost" className={`${RESULT_BTN} gap-1.5`} onClick={() => void share()}>
                  <CopyIcon size={16} />
                  晒成绩
                </Button>
                <Button className={RESULT_BTN} onClick={restart}>
                  再来一局
                </Button>
              </>
            }
          />
        )}
      </GameStage>
    </>
  );
}

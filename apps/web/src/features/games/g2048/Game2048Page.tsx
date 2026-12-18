import { motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '../../../components/Button';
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
import { selectBestScore, useGameRecords } from '../records';
import { finishPlaySession, startPlaySession, useRoundSubmit, type PlaySession } from '../session';
import { create2048, isG2048State, move2048, SIZE, type AbsorbedTile, type Dir, type G2048State } from '@gduthelp/shared/games';

const STORAGE_KEY = 'gduthelp-2048-current';
const MAX_BOARD = 420;
const GAP = 8;
const SWIPE_MIN_PX = 24;
const SLIDE = { type: 'tween', duration: 0.11, ease: 'easeOut' } as const;
const CONFIRM_MS = 3000;

const KEY_DIR: Record<string, Dir> = {
  ArrowUp: 'U',
  ArrowDown: 'D',
  ArrowLeft: 'L',
  ArrowRight: 'R',
  w: 'U',
  s: 'D',
  a: 'L',
  d: 'R',
  W: 'U',
  S: 'D',
  A: 'L',
  D: 'R',
};

/**
 * 砖块颜色：墨色由浅到深（把 --fg 按比例混进内容页底色），数字越大越深；2048 用强调色，再往上是纯墨色。
 * 跟着天气和昼夜一起换，夜里是由深到浅，同样分得清。
 */
const INK_PERCENT: Record<number, number> = {
  2: 14,
  4: 22,
  8: 30,
  16: 38,
  32: 46,
  64: 54,
  128: 62,
  256: 70,
  512: 77,
  1024: 84,
};

function tileColors(value: number): [bg: string, fg: string] {
  if (value === 2048) return ['var(--accent)', 'var(--accent-fg)'];
  const pct = INK_PERCENT[value];
  if (pct === undefined) return ['var(--fg)', 'var(--fg-inverse)'];
  return [`color-mix(in srgb, var(--fg) ${pct}%, var(--sheet-solid))`, pct < 45 ? 'var(--fg)' : 'var(--fg-inverse)'];
}

/** 连不上排行榜时本机用的种子 */
function newSeed(): string {
  return `2048:${Date.now()}:${Math.floor(Math.random() * 1e9)}`;
}

/** 存在本机的进行中一局，带上局号，下次打开接着玩、玩完照样能交卷 */
interface SavedGame {
  v: 1;
  state: G2048State;
  sessionId: string | null;
  note: string | null;
}

function loadSaved(): SavedGame | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedGame> | null;
    if (saved?.v !== 1 || !isG2048State(saved.state) || saved.state.over) return null;
    return {
      v: 1,
      state: saved.state,
      sessionId: typeof saved.sessionId === 'string' ? saved.sessionId : null,
      note: typeof saved.note === 'string' ? saved.note : null,
    };
  } catch {
    // 隐私模式或数据损坏，直接开新局
    return null;
  }
}

function saveGame(state: G2048State, session: PlaySession) {
  try {
    if (state.over) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, state, sessionId: session.id, note: session.note } satisfies SavedGame));
  } catch {
    // 存不下也不影响这一局
  }
}

function clearSaved() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 同上
  }
}

/** 数字位数越多字越小 */
function fontSizeFor(value: number, cell: number): number {
  const digits = String(value).length;
  const ratio = digits <= 2 ? 0.46 : digits === 3 ? 0.38 : digits === 4 ? 0.3 : 0.24;
  return Math.round(cell * ratio);
}

function posOf(idx: number, cell: number) {
  return { x: (idx % SIZE) * (cell + GAP), y: Math.floor(idx / SIZE) * (cell + GAP) };
}

interface TileViewProps {
  value: number;
  idx: number;
  cell: number;
  pop: boolean;
}

function TileView({ value, idx, cell, pop }: TileViewProps) {
  const { x, y } = posOf(idx, cell);
  const [bg, fg] = tileColors(value);
  return (
    <motion.div
      className="absolute top-0 left-0"
      style={{ width: cell, height: cell }}
      initial={{ x, y, scale: 0 }}
      animate={{ x, y, scale: 1 }}
      transition={{ x: SLIDE, y: SLIDE, scale: { ...spring.bouncy, delay: 0.08 } }}
    >
      {/* 数值变了就换 key 重新挂载，合并时弹一下 */}
      <motion.div
        key={value}
        className="num grid size-full place-items-center rounded-lg font-semibold select-none"
        style={{
          background: bg,
          color: fg,
          fontSize: fontSizeFor(value, cell),
        }}
        initial={pop ? { scale: 1 } : false}
        animate={pop ? { scale: [1, 1.16, 1] } : { scale: 1 }}
        transition={{ duration: 0.18, delay: 0.08 }}
      >
        {value}
      </motion.div>
    </motion.div>
  );
}

export function Game2048Page() {
  const best = useGameRecords(selectBestScore('2048'));
  const recordScore = useGameRecords((s) => s.recordScore);
  const { state: submitState, submit, retry, reset: resetSubmit } = useRoundSubmit();

  const [restored] = useState(loadSaved);
  const [game, setGame] = useState<G2048State>(() => restored?.state ?? create2048(newSeed()));
  const gameRef = useRef(game);
  /** 这局的局号和种子。开局请求回来之前是 null，这时还不能动 */
  const sessionRef = useRef<PlaySession | null>(
    restored ? { id: restored.sessionId, seed: String(restored.state.seed), note: restored.note, practice: false } : null,
  );
  const roundTokenRef = useRef(0);
  const [connecting, setConnecting] = useState(!restored);
  const [roundNote, setRoundNote] = useState<string | null>(restored?.note ?? null);
  const [merged, setMerged] = useState<number[]>([]);
  const [ghosts, setGhosts] = useState<AbsorbedTile[]>([]);
  const [gain, setGain] = useState<{ n: number; key: number } | null>(null);
  const [newBest, setNewBest] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [boardPx, setBoardPx] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const ghostTimerRef = useRef<number | undefined>(undefined);

  const cell = boardPx > 0 ? (boardPx - GAP * (SIZE + 1)) / SIZE : 0;

  /** 向服务端要这局的种子，回来后才摆出两块初始砖 */
  const requestSession = useCallback(() => {
    const token = ++roundTokenRef.current;
    sessionRef.current = null;
    void startPlaySession('2048', newSeed()).then((session) => {
      if (token !== roundTokenRef.current) return;
      const next = create2048(session.seed);
      sessionRef.current = session;
      gameRef.current = next;
      saveGame(next, session);
      setGame(next);
      setRoundNote(session.note);
      setConnecting(false);
    });
  }, []);

  // 没有存档就开新局（初始状态就是「连接中」）
  useEffect(() => {
    if (!restored) requestSession();
    return () => {
      roundTokenRef.current += 1;
    };
  }, [restored, requestSession]);

  // 棋盘边长：撑满宽度，最大 420px
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => setBoardPx(Math.floor(Math.min(wrap.clientWidth, MAX_BOARD)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => window.clearTimeout(ghostTimerRef.current), []);

  // 「再点一次重开」过几秒自动收回
  useEffect(() => {
    if (!confirming) return;
    const id = window.setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => window.clearTimeout(id);
  }, [confirming]);

  const move = (dir: Dir) => {
    const session = sessionRef.current;
    if (!session) return;
    const prev = gameRef.current;
    const result = move2048(prev, dir);
    if (!result.moved) return;
    const next = result.state;
    gameRef.current = next;
    saveGame(next, session);
    setGame(next);
    setMerged(result.merged);
    setGhosts(result.absorbed);
    setConfirming(false);
    window.clearTimeout(ghostTimerRef.current);
    ghostTimerRef.current = window.setTimeout(() => setGhosts([]), 140);
    if (result.gained > 0) setGain({ n: result.gained, key: next.moves.length });
    if (next.won && !prev.won) toast.success('合出 2048！');
    if (next.over) {
      setNewBest(recordScore('2048', next.score));
      void submit(session, { moves: next.moves });
    }
  };
  const moveRef = useRef(move);
  useEffect(() => {
    moveRef.current = move;
  });

  // 键盘：方向键 / WASD，整页都能用，不用先聚焦棋盘
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const dir = KEY_DIR[e.key];
      if (!dir) return;
      e.preventDefault();
      moveRef.current(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** 没走完就重开：已经有分数的话先交卷，分数照样计入本周排行 */
  const submitUnfinished = () => {
    const prev = gameRef.current;
    const session = sessionRef.current;
    if (!session || prev.over || prev.score === 0) return;
    recordScore('2048', prev.score);
    if (!session.id) return;
    void finishPlaySession(session.id, { moves: prev.moves }).then((out) => {
      if (out.status === 'ranked' && out.result.isNewBest) {
        toast.success(`上一局 ${out.result.value} 分刷新本周最好，全校第 ${out.result.rank} 名`);
      }
    });
  };

  const restart = () => {
    submitUnfinished();
    clearSaved();
    // 先放一盘空的占位（连接中不显示砖块），开局请求回来再换成真正的一局
    const placeholder = create2048(newSeed());
    gameRef.current = placeholder;
    setGame(placeholder);
    setMerged([]);
    setGhosts([]);
    setGain(null);
    setNewBest(false);
    setConfirming(false);
    resetSubmit();
    setConnecting(true);
    setRoundNote(null);
    requestSession();
  };

  const onRestartClick = () => {
    // 正在玩的一局点两次才重开，免得误触丢了整盘
    if (!game.over && game.moves.length > 0 && !confirming) {
      setConfirming(true);
      return;
    }
    restart();
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 指针已经抬起等情况下会抛错，不影响识别
    }
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    startRef.current = null;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN_PX) return;
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'R' : 'L');
    else move(dy > 0 ? 'D' : 'U');
  };

  const shownBest = Math.max(best, game.score);

  return (
    <>
      <GamePageHeader game="2048" title="2048" subtitle="滑动合并相同数字 · 比本周最高分" />

      <GameStage
        stats={
          <StatRow
            action={
              <Button
                variant="ghost"
                className={`h-10 px-3.5 text-callout ${confirming ? 'text-danger' : ''}`}
                onClick={onRestartClick}
                disabled={connecting}
              >
                {confirming ? '再点一次重开' : '新开一局'}
              </Button>
            }
          >
            <div className="relative">
              <Stat label="得分" value={game.score} />
              {gain && (
                <motion.span
                  key={gain.key}
                  className="num pointer-events-none absolute -right-1 top-3 translate-x-full text-caption font-semibold text-fg-muted"
                  initial={{ opacity: 1, y: 0 }}
                  animate={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.6 }}
                >
                  +{gain.n}
                </motion.span>
              )}
            </div>
            <Stat label="最高" value={shownBest} className="text-fg-muted" />
          </StatRow>
        }
        aside={<GameNote>{roundNote ?? '滑动或按方向键 · 相同数字相撞会合并 · 中途重开也计分'}</GameNote>}
      >
        <div ref={wrapRef} className="w-full">
          <div className="relative mx-auto" style={{ width: boardPx || undefined, height: boardPx || undefined }}>
            <div
              className="absolute inset-0 touch-none overflow-hidden rounded-2xl bg-group select-none"
              role="application"
              aria-label={`2048 棋盘，当前 ${game.score} 分。方向键或 WASD 移动，手机上滑动`}
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onPointerCancel={() => {
                startRef.current = null;
              }}
            >
              {cell > 0 && (
                // 每局砖块 id 都从 1 开始，按种子换 key，新局不会接着旧局的动画
                <div key={String(game.seed)} className="absolute" style={{ inset: GAP }}>
                  {Array.from({ length: SIZE * SIZE }, (_, i) => {
                    const { x, y } = posOf(i, cell);
                    return (
                      <div
                        key={i}
                        className="absolute top-0 left-0 rounded-lg bg-fg/[0.05]"
                        style={{ width: cell, height: cell, transform: `translate(${x}px, ${y}px)` }}
                      />
                    );
                  })}
                  {/* 砖块放在同一个列表里，按 id 复用元素才能滑动；被合并掉的砖块先滑到目标格，再消失 */}
                  {!connecting &&
                    [
                      ...ghosts.map((g) => ({ id: g.id, value: g.value, idx: g.to, pop: false })),
                      ...game.board.flatMap((t, i) => (t ? [{ id: t.id, value: t.value, idx: i, pop: merged.includes(t.id) }] : [])),
                    ].map((t) => <TileView key={t.id} value={t.value} idx={t.idx} cell={cell} pop={t.pop} />)}
                </div>
              )}
            </div>

            {connecting && (
              // 网络快时一闪而过，晚一点再显示，免得闪一下
              <motion.div
                className="pointer-events-none absolute inset-0 grid place-items-center"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.4 }}
              >
                <OverlayPill>连接排行榜…</OverlayPill>
              </motion.div>
            )}

            {game.over && (
              <BoardOverlay>
                <RoundResult
                  variant="overlay"
                  title="走不动啦"
                  value={
                    <>
                      {game.score}
                      <span className="ml-1 text-headline font-medium text-fg-muted">分</span>
                    </>
                  }
                  badge={newBest ? '新纪录' : undefined}
                  meta={`最大 ${game.maxTile} · 本机最高 ${shownBest} 分`}
                  rank={<RankResult game="2048" state={submitState} onRetry={retry} />}
                  actions={
                    <Button className={RESULT_BTN} onClick={restart}>
                      再来一局
                    </Button>
                  }
                />
              </BoardOverlay>
            )}
          </div>
        </div>
      </GameStage>
    </>
  );
}

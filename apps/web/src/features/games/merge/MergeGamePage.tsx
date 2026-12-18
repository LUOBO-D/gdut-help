import { motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button } from '../../../components/Button';
import { GlassCard } from '../../../components/GlassCard';
import { PageHeader } from '../../../components/PageHeader';
import { toast } from '../../../lib/toast-store';
import { GameHeaderActions, RankResult } from '../GameChrome';
import { selectBestScore, useGameRecords } from '../records';
import { finishPlaySession, startPlaySession, useRoundSubmit, type PlaySession } from '../session';
import {
  canDrop,
  clampDropX,
  createMergeGame,
  DANGER_Y,
  dropFruit,
  SPAWN_Y,
  stepGame,
  TICK_HZ,
  WORLD_H,
  WORLD_W,
  type DropInput,
  type MergeEvent,
  type MergeGame,
} from '@gduthelp/shared/games';
import { FRUITS, fruitAt } from '@gduthelp/shared/games';

const STEP_MS = 1000 / TICK_HZ;
const MAX_STEPS_PER_FRAME = 5;
const EFFECT_MS = 650;
const MAX_CANVAS_WIDTH = 460;

interface Hud {
  score: number;
  current: number;
  next: number;
  over: boolean;
}

interface Effect {
  x: number;
  y: number;
  radius: number;
  points: number;
  at: number;
}

interface Palette {
  fg: string;
  danger: string;
}

/** 连不上排行榜时本机用的种子 */
function newSeed(): string {
  return `merge:${Date.now()}:${Math.floor(Math.random() * 1e9)}`;
}

/** 交卷内容：每次投放 [第几帧, x] 和这局走到第几帧 */
function finishPayload(game: MergeGame, inputs: DropInput[]) {
  return { inputs: inputs.map((i) => [i.tick, i.x] as const), ticks: game.tick };
}

function hudOf(game: MergeGame): Hud {
  return { score: game.score, current: game.current, next: game.next, over: game.over };
}

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  return {
    fg: css.getPropertyValue('--fg').trim() || '#2b1b12',
    danger: css.getPropertyValue('--danger').trim() || '#c62828',
  };
}

/** 预先把每一级水果画成小图，逐帧只做 drawImage，低端安卓机也能稳 60 帧。 */
function buildSprites(pxPerUnit: number): HTMLCanvasElement[] {
  return FRUITS.map((kind) => {
    const r = kind.radius * pxPerUnit;
    const size = Math.ceil(r * 2 + 4);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    if (!g) return canvas;
    const c = size / 2;
    g.fillStyle = kind.color;
    g.beginPath();
    g.arc(c, c, r, 0, Math.PI * 2);
    g.fill();
    const shine = g.createRadialGradient(c - r * 0.4, c - r * 0.45, r * 0.05, c, c, r);
    shine.addColorStop(0, 'rgba(255,255,255,0.55)');
    shine.addColorStop(0.55, 'rgba(255,255,255,0.08)');
    shine.addColorStop(1, 'rgba(0,0,0,0.12)');
    g.fillStyle = shine;
    g.beginPath();
    g.arc(c, c, r, 0, Math.PI * 2);
    g.fill();
    g.font = `${Math.round(r * 1.15)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(kind.emoji, c, c + r * 0.06);
    return canvas;
  });
}

function drawDashedLine(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, dash: number) {
  ctx.setLineDash([dash, dash]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  game: MergeGame,
  sprites: HTMLCanvasElement[],
  palette: Palette,
  pxPerUnit: number,
  dpr: number,
  aimX: number,
  effects: Effect[],
  now: number,
) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.clearRect(0, 0, width, height);

  // 警戒线：有水果越线时闪红
  const warn = game.dangerTicks > 0;
  ctx.save();
  ctx.lineWidth = 1.5 * dpr;
  ctx.strokeStyle = warn ? palette.danger : palette.fg;
  ctx.globalAlpha = warn ? (Math.floor(now / 180) % 2 === 0 ? 0.95 : 0.35) : 0.28;
  drawDashedLine(ctx, 0, DANGER_Y * pxPerUnit, width, DANGER_Y * pxPerUnit, 6 * dpr);
  ctx.restore();

  if (!game.over) {
    const ready = canDrop(game);
    const x = clampDropX(game.current, aimX) * pxPerUnit;
    if (ready) {
      ctx.save();
      ctx.lineWidth = 1 * dpr;
      ctx.strokeStyle = palette.fg;
      ctx.globalAlpha = 0.22;
      drawDashedLine(ctx, x, SPAWN_Y * pxPerUnit, x, height, 4 * dpr);
      ctx.restore();
    }
    const held = sprites[game.current];
    if (held) {
      ctx.globalAlpha = ready ? 1 : 0.35;
      ctx.drawImage(held, x - held.width / 2, SPAWN_Y * pxPerUnit - held.height / 2);
      ctx.globalAlpha = 1;
    }
  }

  for (const f of game.fruits) {
    const sprite = sprites[f.level];
    if (!sprite) continue;
    ctx.drawImage(sprite, f.x * pxPerUnit - sprite.width / 2, f.y * pxPerUnit - sprite.height / 2);
  }

  // 合成特效：一圈扩散的光环 + 飘起的加分
  for (const e of effects) {
    const t = (now - e.at) / EFFECT_MS;
    if (t < 0 || t > 1) continue;
    const cx = e.x * pxPerUnit;
    const cy = e.y * pxPerUnit;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3 * dpr * (1 - t) + 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, e.radius * pxPerUnit * (1 + t * 0.5), 0, Math.PI * 2);
    ctx.stroke();
    if (e.points > 0) {
      ctx.fillStyle = palette.fg;
      ctx.font = `bold ${Math.round(14 * dpr)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`+${e.points}`, cx, cy - e.radius * pxPerUnit - t * 24 * dpr);
    }
    ctx.restore();
  }
}

export function MergeGamePage() {
  const best = useGameRecords(selectBestScore('merge'));
  const recordScore = useGameRecords((s) => s.recordScore);
  const { state: submitState, submit, retry, reset: resetSubmit } = useRoundSubmit();

  const [firstGame] = useState(() => createMergeGame(newSeed()));
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<MergeGame>(firstGame);
  /** 本局成功投放的记录（第几帧、投在哪），交卷时给服务端回放校验 */
  const inputsRef = useRef<DropInput[]>([]);
  const aimRef = useRef(WORLD_W / 2);
  const pendingDropRef = useRef(false);
  const effectsRef = useRef<Effect[]>([]);
  /** 这局的局号和种子。开局请求回来之前是 null，这时按下的投放先排着 */
  const sessionRef = useRef<PlaySession | null>(null);
  /** 每开一局加一，丢掉上一局迟到的开局结果 */
  const roundTokenRef = useRef(0);
  /** 这局已经交过卷（结束、重开或离开页面时交一次） */
  const submittedRef = useRef(false);

  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hud, setHud] = useState<Hud>(() => hudOf(firstGame));
  const [newBest, setNewBest] = useState(false);
  const [round, setRound] = useState(0);
  const [connecting, setConnecting] = useState(true);
  /** 这局不上榜的原因（离线等），上榜局为 null */
  const [roundNote, setRoundNote] = useState<string | null>(null);

  /** 向服务端要这局的种子，回来后换成用这个种子的新局（这时还没投过） */
  const requestSession = useCallback(() => {
    const token = ++roundTokenRef.current;
    sessionRef.current = null;
    submittedRef.current = false;
    void startPlaySession('merge', newSeed()).then((session) => {
      if (token !== roundTokenRef.current) return;
      gameRef.current = createMergeGame(session.seed);
      inputsRef.current = [];
      sessionRef.current = session;
      setHud(hudOf(gameRef.current));
      setRoundNote(session.note);
      setConnecting(false);
    });
  }, []);

  /** 没玩完就重开或离开：已经有分数的话也交卷，分数照样计入本周排行 */
  const submitUnfinished = useCallback(() => {
    const game = gameRef.current;
    const session = sessionRef.current;
    if (submittedRef.current || !session || game.over || game.score === 0) return;
    submittedRef.current = true;
    recordScore('merge', game.score);
    if (!session.id) return;
    void finishPlaySession(session.id, finishPayload(game, inputsRef.current)).then((out) => {
      if (out.status === 'ranked' && out.result.isNewBest) {
        toast.success(`上一局 ${out.result.value} 分刷新本周最好，全校第 ${out.result.rank} 名`);
      }
    });
  }, [recordScore]);

  // 进页面开第一局（初始状态就是「连接中」）；离开页面时没玩完的一局也交卷
  useEffect(() => {
    requestSession();
    return () => {
      roundTokenRef.current += 1;
      submitUnfinished();
    };
  }, [requestSession, submitUnfinished]);

  // 画布尺寸：撑满宽度，但整块要放得进一屏（留出标题、底部导航）
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => {
      const top = wrap.getBoundingClientRect().top;
      const bottomReserve = window.innerWidth >= 1280 ? 56 : 128;
      const maxHeight = Math.max(260, window.innerHeight - top - bottomReserve);
      const width = Math.floor(Math.min(wrap.clientWidth, MAX_CANVAS_WIDTH, (maxHeight * WORLD_W) / WORLD_H));
      setSize((prev) =>
        prev.width === width ? prev : { width, height: Math.floor((width * WORLD_H) / WORLD_W) },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // 固定 60Hz 推进物理，画面按屏幕刷新率重绘
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    const pxPerUnit = (size.width * dpr) / WORLD_W;
    const sprites = buildSprites(pxPerUnit);
    let palette = readPalette();
    let paletteAt = performance.now();
    let last = performance.now();
    let acc = 0;
    let raf = 0;
    let shown = hudOf(gameRef.current);

    const addEffects = (events: MergeEvent[], now: number) => {
      for (const e of events) {
        const radius = e.kind === 'merge' ? fruitAt(e.level).radius : fruitAt(FRUITS.length - 1).radius;
        effectsRef.current.push({ x: e.x, y: e.y, radius, points: e.points, at: now });
      }
      effectsRef.current = effectsRef.current.filter((fx) => now - fx.at < EFFECT_MS);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const game = gameRef.current;
      acc += Math.min(now - last, 250);
      last = now;
      let steps = 0;
      while (acc >= STEP_MS && steps < MAX_STEPS_PER_FRAME) {
        if (pendingDropRef.current && sessionRef.current) {
          pendingDropRef.current = false;
          const tick = game.tick;
          const x = clampDropX(game.current, aimRef.current);
          if (dropFruit(game, x)) inputsRef.current.push({ tick, x });
        }
        const events = stepGame(game);
        if (events.length > 0) addEffects(events, now);
        acc -= STEP_MS;
        steps += 1;
      }
      if (steps === MAX_STEPS_PER_FRAME) acc = 0;
      if (now - paletteAt > 1500) {
        palette = readPalette();
        paletteAt = now;
      }
      drawFrame(ctx, game, sprites, palette, pxPerUnit, dpr, aimRef.current, effectsRef.current, now);

      const next = hudOf(game);
      if (
        next.score !== shown.score ||
        next.current !== shown.current ||
        next.next !== shown.next ||
        next.over !== shown.over
      ) {
        if (next.over && !shown.over && !submittedRef.current) {
          submittedRef.current = true;
          setNewBest(recordScore('merge', game.score));
          if (sessionRef.current) void submit(sessionRef.current, finishPayload(game, inputsRef.current));
        }
        shown = next;
        setHud(next);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size, round, recordScore, submit]);

  const aimFromEvent = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0) aimRef.current = ((e.clientX - rect.left) / rect.width) * WORLD_W;
  };

  const requestDrop = () => {
    if (canDrop(gameRef.current)) pendingDropRef.current = true;
  };

  const restart = () => {
    submitUnfinished();
    gameRef.current = createMergeGame(newSeed());
    inputsRef.current = [];
    effectsRef.current = [];
    pendingDropRef.current = false;
    setHud(hudOf(gameRef.current));
    setNewBest(false);
    resetSubmit();
    setConnecting(true);
    setRoundNote(null);
    setRound((r) => r + 1);
    requestSession();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const delta = e.key === 'ArrowLeft' ? -3 : 3;
      aimRef.current = Math.min(WORLD_W, Math.max(0, aimRef.current + delta));
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      requestDrop();
    }
  };

  const current = fruitAt(hud.current);
  const next = fruitAt(hud.next);

  return (
    <>
      <PageHeader
        title="合个大瓜"
        subtitle="同款水果一碰就合成 · 比本周最高分"
        action={<GameHeaderActions game="merge" />}
      />

      <div className="mx-auto w-full" style={{ maxWidth: size.width || MAX_CANVAS_WIDTH }}>
        <div className="mb-3 flex items-center gap-2 text-sm">
          <div className="glass-thin flex min-w-0 flex-1 items-baseline gap-1.5 rounded-2xl px-3 py-2">
            <span className="text-xs text-fg-muted">得分</span>
            <span className="font-num text-lg font-bold tabular-nums">{hud.score}</span>
            <span className="ml-auto truncate text-xs text-fg-muted">最高 {Math.max(best, hud.score)}</span>
          </div>
          <div className="glass-thin flex shrink-0 items-center gap-1.5 rounded-2xl px-3 py-2" title={`下一个：${next.name}`}>
            <span className="text-xs text-fg-muted">下一个</span>
            <span className="text-lg leading-none" aria-label={next.name}>
              {next.emoji}
            </span>
          </div>
          <Button variant="ghost" className="h-10 shrink-0 px-3 text-sm" onClick={restart}>
            重开
          </Button>
        </div>
      </div>

      <div ref={wrapRef} className="w-full">
        <div
          className="relative mx-auto outline-none"
          style={{ width: size.width || undefined, height: size.height || undefined }}
          tabIndex={0}
          role="application"
          aria-label={`合个大瓜游戏区。当前手上是${current.name}，左右方向键移动，空格投下`}
          onKeyDown={onKeyDown}
        >
          {/* 圆角收小，避免角落里的水果被裁掉 */}
          <GlassCard variant="thin" className="absolute inset-0 overflow-hidden rounded-xl">
            <canvas
              ref={canvasRef}
              className="block size-full touch-none select-none"
              onPointerDown={(e) => {
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // 指针已经抬起等情况下会抛错，不影响瞄准
                }
                aimFromEvent(e);
              }}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' || e.buttons > 0) aimFromEvent(e);
              }}
              onPointerUp={(e) => {
                aimFromEvent(e);
                requestDrop();
              }}
            />
          </GlassCard>

          {connecting && !hud.over && (
            // 网络快时一闪而过，晚一点再显示，免得闪一下
            <motion.div
              className="pointer-events-none absolute inset-x-0 top-1/3 grid place-items-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
            >
              <span className="glass-thin rounded-full px-3 py-1.5 text-xs text-fg-muted">连接排行榜…</span>
            </motion.div>
          )}

          {hud.over && (
            <div className="absolute inset-0 grid place-items-center p-6">
              <GlassCard variant="thick" className="w-full max-w-xs space-y-3 p-5 text-center">
                <div className="text-3xl" aria-hidden="true">
                  🍉
                </div>
                <h2 className="text-xl font-bold">装不下啦</h2>
                <p className="text-sm text-fg-muted">
                  本局 <span className="font-num text-lg font-bold text-fg">{hud.score}</span> 分
                  {newBest && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-fg">新纪录</span>}
                </p>
                <p className="text-xs text-fg-muted">本机最高 {Math.max(best, hud.score)} 分</p>
                <RankResult game="merge" state={submitState} onRetry={retry} />
                <Button className="h-11 w-full" onClick={restart}>
                  再来一局
                </Button>
              </GlassCard>
            </div>
          )}
        </div>
      </div>

      <p className="mt-3 text-center text-xs text-fg-muted">
        {roundNote ?? '按住左右拖动瞄准，松手投下 · 两个一样的水果相碰会合成更大的'}
      </p>
    </>
  );
}

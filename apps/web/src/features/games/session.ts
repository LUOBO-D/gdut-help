import { today } from '@gduthelp/shared';
import {
  GAME_DEFS,
  type BoardGameId,
  type GameFinishResult,
  type GameId,
  type GameSessionStarted,
  type LeaderboardResponse,
  type LeaderboardScope,
  type MyGameStat,
} from '@gduthelp/shared/games';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { api, ApiError, NETWORK_ERROR } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { queryClient } from '../../lib/query-client';
import { formatDuration } from './records';

/**
 * 排行榜的前端接入：开局向服务端要种子和局号，结束时交卷（服务端回放校验后排名）。
 * 排位赛连不上服务器时照样能玩，只是这局成绩只存本机；每日挑战的盘面由服务器发，要联网才能开始。
 */

/** 开局请求最多等这么久，超时就先本机玩（不上榜） */
const START_TIMEOUT_MS = 4000;
/** 每日挑战的种子存在本机，同一天断网时还能接着练 */
const CHALLENGE_SEEDS_KEY = 'gduthelp-challenge-seeds';

export type ChallengeId = 'mines-daily' | 'sudoku-daily';

export const gameKeys = {
  all: ['games'] as const,
  me: ['games', 'me'] as const,
  leaderboard: (game: BoardGameId, scope: LeaderboardScope) => ['games', 'leaderboard', game, scope] as const,
};

/** 一局的身份 */
export interface PlaySession {
  /** 服务端局号；null 表示这局不上榜 */
  id: string | null;
  /** 这局用的种子：上榜局是服务端发的，不上榜时是本机生成的 */
  seed: string;
  /** 不上榜的原因，给玩家看 */
  note: string | null;
  /** 今天的挑战已经用过，这局是练习 */
  practice: boolean;
}

export const PRACTICE_NOTE = '今天的挑战已经玩过，这局是练习';

function noteFor(err: unknown): string {
  if (err instanceof DOMException && err.name === 'AbortError') return '网络有点慢，这局先不上榜';
  if (err instanceof ApiError) {
    if (err.code === NETWORK_ERROR) return '没连上网，这局成绩只存本机';
    // 后端还没上线排行榜接口时是 404
    if (err.status === 404) return '排行榜还没开放，这局成绩只存本机';
    if (err.status === 429) return err.message || '玩得太快啦，这局先不上榜';
  }
  return '排行榜暂时连不上，这局成绩只存本机';
}

/** 向服务端开一局，最多等 START_TIMEOUT_MS；网络不通时直接抛 NETWORK_ERROR */
async function requestSession(game: GameId): Promise<GameSessionStarted> {
  if (useAuth.getState().offline || !navigator.onLine) throw new ApiError(NETWORK_ERROR, 'offline', 0);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), START_TIMEOUT_MS);
  try {
    return await api<GameSessionStarted>(`/games/${game}/sessions`, { method: 'POST', signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** 排位赛开一局。失败或超时也会返回，只是不上榜，种子用 fallbackSeed */
export async function startPlaySession(game: BoardGameId, fallbackSeed: string): Promise<PlaySession> {
  try {
    const started = await requestSession(game);
    if (started.sessionId) return { id: started.sessionId, seed: started.seed, note: null, practice: false };
    return { id: null, seed: started.seed, note: PRACTICE_NOTE, practice: true };
  } catch (err) {
    return { id: null, seed: fallbackSeed, note: noteFor(err), practice: false };
  }
}

/** 每日挑战开局的结果 */
export type ChallengeStart =
  /** 今天第一次：这局算数 */
  | { kind: 'ranked'; session: PlaySession; date: string }
  /** 今天已经开过（或者断网但本机记着今天的盘）：同一盘接着练，不算成绩 */
  | { kind: 'practice'; session: PlaySession; date: string }
  /** 拿不到今天的盘：没联网又没练过 */
  | { kind: 'unavailable'; note: string };

type SeedCache = Partial<Record<ChallengeId, { date: string; seed: string }>>;

function readSeedCache(): SeedCache {
  try {
    const raw = localStorage.getItem(CHALLENGE_SEEDS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === 'object' ? (parsed as SeedCache) : {};
  } catch {
    return {};
  }
}

function rememberSeed(game: ChallengeId, date: string, seed: string): void {
  try {
    localStorage.setItem(CHALLENGE_SEEDS_KEY, JSON.stringify({ ...readSeedCache(), [game]: { date, seed } }));
  } catch {
    // 存不下只是断网时不能接着练
  }
}

/** 周期键 'd:2026-12-18' 里的日期 */
export function periodDate(period: string): string {
  return period.slice(2);
}

/** 每日挑战开一局：今天第一次算数，之后是练习。盘面只能从服务器拿 */
export async function startChallenge(game: ChallengeId): Promise<ChallengeStart> {
  try {
    const started = await requestSession(game);
    const date = periodDate(started.period);
    rememberSeed(game, date, started.seed);
    if (started.sessionId) {
      return { kind: 'ranked', session: { id: started.sessionId, seed: started.seed, note: null, practice: false }, date };
    }
    return { kind: 'practice', session: { id: null, seed: started.seed, note: PRACTICE_NOTE, practice: true }, date };
  } catch (err) {
    const cached = readSeedCache()[game];
    const date = today();
    if (cached && cached.date === date) {
      return { kind: 'practice', session: { id: null, seed: cached.seed, note: '没连上网，这局是练习', practice: true }, date };
    }
    if (err instanceof ApiError && err.status === 404) return { kind: 'unavailable', note: '每日挑战还没开放，先去排位赛玩玩' };
    if (err instanceof ApiError && err.code === NETWORK_ERROR) return { kind: 'unavailable', note: '每日挑战的盘面要联网才能拿到' };
    return { kind: 'unavailable', note: '每日挑战暂时连不上，等会儿再来' };
  }
}

/** 交卷后的状态，结束卡片按它显示名次或不上榜的原因 */
export type SubmitState =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'ranked'; result: GameFinishResult }
  | { status: 'local'; note: string }
  | { status: 'failed'; note: string; canRetry: boolean };

/** 交卷：服务端回放校验，通过才计入排行 */
export async function finishPlaySession(sessionId: string, payload: unknown): Promise<SubmitState> {
  try {
    const result = await api<GameFinishResult>(`/games/sessions/${sessionId}/finish`, { method: 'POST', body: payload });
    void queryClient.invalidateQueries({ queryKey: gameKeys.all });
    return { status: 'ranked', result };
  } catch (err) {
    if (!(err instanceof ApiError)) return { status: 'failed', note: '成绩没传上去', canRetry: true };
    if (err.code === NETWORK_ERROR) return { status: 'failed', note: '网络断了，成绩没传上去', canRetry: true };
    if (err.status === 409) return { status: 'failed', note: '这局已经交过了，去排行榜看看吧', canRetry: false };
    if (err.status === 429 || err.status >= 500) return { status: 'failed', note: '服务器忙，成绩没传上去', canRetry: true };
    return { status: 'failed', note: err.message || '成绩没通过校验，不计入排行', canRetry: false };
  }
}

/** 一局的交卷状态。reset 之后，上一局迟到的结果会被丢掉 */
export function useRoundSubmit() {
  const [state, setState] = useState<SubmitState>({ status: 'idle' });
  const tokenRef = useRef(0);
  const lastRef = useRef<{ id: string; payload: unknown } | null>(null);

  const send = useCallback(async (token: number, id: string, payload: unknown) => {
    lastRef.current = { id, payload };
    setState({ status: 'sending' });
    const out = await finishPlaySession(id, payload);
    if (token === tokenRef.current) setState(out);
    return out;
  }, []);

  const submit = useCallback(
    async (session: PlaySession, payload: unknown): Promise<SubmitState> => {
      const token = ++tokenRef.current;
      if (!session.id) {
        const out: SubmitState = { status: 'local', note: session.note ?? '这局不上榜' };
        setState(out);
        return out;
      }
      return send(token, session.id, payload);
    },
    [send],
  );

  const retry = useCallback(() => {
    const last = lastRef.current;
    if (last) void send(++tokenRef.current, last.id, last.payload);
  }, [send]);

  const reset = useCallback(() => {
    tokenRef.current += 1;
    lastRef.current = null;
    setState({ status: 'idle' });
  }, []);

  return { state, submit, retry, reset };
}

/** 每日挑战：超过了百分之几的同学。只有自己一个人时没有可比的，返回 null */
export function beatPercent(rank: number, total: number): number | null {
  if (total <= 1) return null;
  return Math.floor(((total - rank) / (total - 1)) * 100);
}

/** 每日挑战的名次怎么说：「超过了 73% 的同学」 */
export function challengeRankText(rank: number, total: number): string {
  const pct = beatPercent(rank, total);
  if (pct === null) return '今天第一个完成';
  if (rank === 1) return `今天最快 · 共 ${total} 人`;
  return `超过了 ${pct}% 的同学`;
}

/** 分数类显示「1234 分」，用时类显示「1:05.3」 */
export function formatGameValue(game: GameId, value: number): string {
  return GAME_DEFS[game].kind === 'score' ? `${value} 分` : formatDuration(value);
}

/** 榜单周期的叫法 */
export function periodWord(game: GameId): '今日' | '本周' {
  return GAME_DEFS[game].period === 'daily' ? '今日' : '本周';
}

const useLoggedIn = () => useAuth((s) => s.status === 'authenticated' && !s.offline);

/** 本期榜单（打开榜单时才拉） */
export function useLeaderboard(game: BoardGameId, scope: LeaderboardScope, enabled: boolean) {
  const loggedIn = useLoggedIn();
  return useQuery({
    queryKey: gameKeys.leaderboard(game, scope),
    queryFn: () => api<LeaderboardResponse>(`/games/${game}/leaderboard?scope=${scope}`),
    enabled: enabled && loggedIn,
    staleTime: 30_000,
  });
}

/** 我在各游戏本期的名次（入口列表用） */
export function useMyGameStats() {
  return useQuery({
    queryKey: gameKeys.me,
    queryFn: () => api<MyGameStat[]>('/games/me'),
    enabled: useLoggedIn(),
    staleTime: 60_000,
  });
}

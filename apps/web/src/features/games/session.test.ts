import { today } from '@gduthelp/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { apiMock, invalidateMock, authState } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  invalidateMock: vi.fn(),
  authState: { offline: false },
}));

vi.mock('../../lib/api', () => {
  class ApiError extends Error {
    readonly code: string;
    readonly status: number;
    constructor(code: string, message: string, status: number) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  return { api: apiMock, ApiError, NETWORK_ERROR: 'NETWORK_ERROR' };
});
vi.mock('../../lib/query-client', () => ({ queryClient: { invalidateQueries: invalidateMock } }));
vi.mock('../../lib/auth-store', () => ({ useAuth: Object.assign(() => null, { getState: () => authState }) }));

const { ApiError } = await import('../../lib/api');
const { beatPercent, challengeRankText, finishPlaySession, formatGameValue, PRACTICE_NOTE, startChallenge, startPlaySession } =
  await import('./session');

/** 最简单的 localStorage 替身 */
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

beforeEach(() => {
  apiMock.mockReset();
  invalidateMock.mockReset();
  authState.offline = false;
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('localStorage', memoryStorage());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('startPlaySession', () => {
  it('uses the server seed and session id for a ranked round', async () => {
    apiMock.mockResolvedValue({ sessionId: 's1', game: 'merge', seed: 'abc', period: 'w:2026-12-14' });
    await expect(startPlaySession('merge', 'local')).resolves.toEqual({ id: 's1', seed: 'abc', note: null, practice: false });
    expect(apiMock).toHaveBeenCalledWith('/games/merge/sessions', expect.objectContaining({ method: 'POST' }));
  });

  it('falls back to a local round when the leaderboard is not deployed yet or the network is down', async () => {
    apiMock.mockRejectedValueOnce(new ApiError('NOT_FOUND', 'Cannot POST', 404));
    const notDeployed = await startPlaySession('2048', 'local-seed');
    expect(notDeployed).toMatchObject({ id: null, seed: 'local-seed', practice: false });
    expect(notDeployed.note).toContain('还没开放');

    apiMock.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 'offline', 0));
    expect((await startPlaySession('2048', 'local-seed')).note).toContain('没连上网');
  });

  it('does not call the server when offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const s = await startPlaySession('schulte', 'local-seed');
    expect(s).toMatchObject({ id: null, seed: 'local-seed' });
    expect(apiMock).not.toHaveBeenCalled();
  });

  it('gives up after a few seconds so the player is not kept waiting', async () => {
    vi.useFakeTimers();
    apiMock.mockImplementation(
      (_path: string, opts: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          opts.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const pending = startPlaySession('merge', 'local-seed');
    await vi.advanceTimersByTimeAsync(4000);
    await expect(pending).resolves.toMatchObject({ id: null, seed: 'local-seed', note: expect.stringContaining('网络有点慢') });
  });
});

describe('startChallenge', () => {
  it('counts the first round of the day and uses the server date', async () => {
    apiMock.mockResolvedValue({ sessionId: 's1', game: 'mines-daily', seed: 'a1b2c3d4e5f60718', period: 'd:2026-12-18' });
    await expect(startChallenge('mines-daily')).resolves.toEqual({
      kind: 'ranked',
      session: { id: 's1', seed: 'a1b2c3d4e5f60718', note: null, practice: false },
      date: '2026-12-18',
    });
  });

  it('turns later rounds into practice on the same board', async () => {
    apiMock.mockResolvedValue({ sessionId: null, game: 'sudoku-daily', seed: 'ffff0000ffff0000', period: 'd:2026-12-18' });
    await expect(startChallenge('sudoku-daily')).resolves.toMatchObject({
      kind: 'practice',
      session: { id: null, seed: 'ffff0000ffff0000', note: PRACTICE_NOTE, practice: true },
    });
  });

  it('cannot hand out today’s board offline unless this phone already got it today', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    await expect(startChallenge('mines-daily')).resolves.toMatchObject({ kind: 'unavailable', note: expect.stringContaining('联网') });
    expect(apiMock).not.toHaveBeenCalled();

    // 联网时拿过今天的盘：断网后可以接着练这一盘
    vi.stubGlobal('navigator', { onLine: true });
    apiMock.mockResolvedValue({ sessionId: 's1', game: 'mines-daily', seed: 'a1b2c3d4e5f60718', period: `d:${today()}` });
    await startChallenge('mines-daily');
    vi.stubGlobal('navigator', { onLine: false });
    await expect(startChallenge('mines-daily')).resolves.toMatchObject({
      kind: 'practice',
      session: { id: null, seed: 'a1b2c3d4e5f60718', practice: true },
    });
    // 换一个挑战就没有
    await expect(startChallenge('sudoku-daily')).resolves.toMatchObject({ kind: 'unavailable' });
  });

  it('says so when the daily challenge is not deployed yet', async () => {
    apiMock.mockRejectedValueOnce(new ApiError('NOT_FOUND', 'Cannot POST', 404));
    await expect(startChallenge('mines-daily')).resolves.toMatchObject({ kind: 'unavailable', note: expect.stringContaining('还没开放') });
  });
});

describe('finishPlaySession', () => {
  it('returns the rank and refreshes the leaderboards', async () => {
    const result = { value: 1200, best: 1500, isNewBest: false, rank: 3, total: 40 };
    apiMock.mockResolvedValue(result);
    await expect(finishPlaySession('s1', { moves: 'UDLR' })).resolves.toEqual({ status: 'ranked', result });
    expect(apiMock).toHaveBeenCalledWith('/games/sessions/s1/finish', { method: 'POST', body: { moves: 'UDLR' } });
    expect(invalidateMock).toHaveBeenCalledWith({ queryKey: ['games'] });
  });

  it('lets the player retry a network failure but not a rejected or duplicate result', async () => {
    apiMock.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 'offline', 0));
    await expect(finishPlaySession('s1', {})).resolves.toMatchObject({ status: 'failed', canRetry: true });

    apiMock.mockRejectedValueOnce(new ApiError('VALIDATION_FAILED', '成绩校验没通过，不计入排行', 400));
    await expect(finishPlaySession('s1', {})).resolves.toEqual({
      status: 'failed',
      note: '成绩校验没通过，不计入排行',
      canRetry: false,
    });

    apiMock.mockRejectedValueOnce(new ApiError('VALIDATION_FAILED', '这局已经交过了', 409));
    await expect(finishPlaySession('s1', {})).resolves.toMatchObject({ status: 'failed', canRetry: false });
  });
});

describe('helpers', () => {
  it('tells how many classmates a daily challenge beat', () => {
    expect(beatPercent(1, 1)).toBeNull();
    expect(beatPercent(1, 101)).toBe(100);
    expect(beatPercent(26, 101)).toBe(75);
    expect(beatPercent(101, 101)).toBe(0);
    expect(challengeRankText(1, 1)).toBe('今天第一个完成');
    expect(challengeRankText(1, 40)).toBe('今天最快 · 共 40 人');
    expect(challengeRankText(26, 101)).toBe('超过了 75% 的同学');
  });

  it('formats scores and times', () => {
    expect(formatGameValue('merge', 1234)).toBe('1234 分');
    expect(formatGameValue('mines', 65_300)).toBe('1:05.3');
  });
});

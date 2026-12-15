import type { TimetableData } from '@gduthelp/shared';
import { describe, expect, it } from 'vitest';
import {
  clearTimetableSnapshot,
  readTimetableSnapshot,
  TIMETABLE_SNAPSHOT_KEY,
  TIMETABLE_SNAPSHOT_TTL_MS,
  writeTimetableSnapshot,
  type SnapshotStorage,
} from './timetable-snapshot';

function createMemoryStorage(): SnapshotStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const SAMPLE_TIMETABLE: TimetableData = {
  semester: null,
  courses: [],
};

describe('timetable-snapshot', () => {
  it('能正常写入并按同一 userId 同步读出', () => {
    const storage = createMemoryStorage();
    const t0 = 1_700_000_000_000;

    writeTimetableSnapshot('user-a', SAMPLE_TIMETABLE, { now: t0, storage });
    const snap = readTimetableSnapshot('user-a', { now: t0 + 5_000, storage });

    expect(snap).toEqual({ data: SAMPLE_TIMETABLE, updatedAt: t0 });
  });

  it('严格隔离不同账号，userId 不匹配时返回 null 并清理残留快照', () => {
    const storage = createMemoryStorage();
    const t0 = 1_700_000_000_000;

    writeTimetableSnapshot('user-a', SAMPLE_TIMETABLE, { now: t0, storage });
    expect(readTimetableSnapshot('user-b', { now: t0 + 1000, storage })).toBeNull();
    expect(storage.map.has(TIMETABLE_SNAPSHOT_KEY)).toBe(false);
  });

  it('超过 7 天 TTL 后自动失效并清理缓存', () => {
    const storage = createMemoryStorage();
    const t0 = 1_700_000_000_000;

    writeTimetableSnapshot('user-a', SAMPLE_TIMETABLE, { now: t0, storage });
    const fresh = readTimetableSnapshot('user-a', { now: t0 + TIMETABLE_SNAPSHOT_TTL_MS, storage });
    expect(fresh).not.toBeNull();

    const expired = readTimetableSnapshot('user-a', { now: t0 + TIMETABLE_SNAPSHOT_TTL_MS + 1, storage });
    expect(expired).toBeNull();
    expect(storage.map.has(TIMETABLE_SNAPSHOT_KEY)).toBe(false);
  });

  it('遇到损坏的 JSON 时安全降级为 null 并清理存储', () => {
    const storage = createMemoryStorage();
    storage.setItem(TIMETABLE_SNAPSHOT_KEY, '{broken-json');

    expect(readTimetableSnapshot('user-a', { storage })).toBeNull();
    expect(storage.map.has(TIMETABLE_SNAPSHOT_KEY)).toBe(false);
  });

  it('clearTimetableSnapshot 能立即清空快照', () => {
    const storage = createMemoryStorage();
    writeTimetableSnapshot('user-a', SAMPLE_TIMETABLE, { storage });
    expect(storage.map.has(TIMETABLE_SNAPSHOT_KEY)).toBe(true);

    clearTimetableSnapshot(storage);
    expect(storage.map.has(TIMETABLE_SNAPSHOT_KEY)).toBe(false);
  });
});

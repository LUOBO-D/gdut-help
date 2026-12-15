import type { TimetableData } from '@gduthelp/shared';

export const TIMETABLE_SNAPSHOT_KEY = 'gduthelp-timetable-snap-v1';
export const TIMETABLE_SNAPSHOT_TTL_MS = 7 * 24 * 3600_000;

interface StoredTimetableSnapshot {
  userId: string;
  updatedAt: number;
  data: TimetableData;
}

export type SnapshotStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): SnapshotStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * 同步读取当前用户的课表快照（用于 App 冷启动首帧秒开，立即展示下节课教室）。
 * 严格校验 userId 归属与 7 天 TTL，跨账号或异常数据自动清理并返回 null。
 */
export function readTimetableSnapshot(
  userId: string | null | undefined,
  opts?: { now?: number; storage?: SnapshotStorage | null },
): { data: TimetableData; updatedAt: number } | null {
  if (!userId) return null;
  const storage = opts?.storage !== undefined ? opts.storage : defaultStorage();
  if (!storage) return null;

  const now = opts?.now ?? Date.now();
  try {
    const raw = storage.getItem(TIMETABLE_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTimetableSnapshot> | null;
    if (
      !parsed ||
      typeof parsed.userId !== 'string' ||
      parsed.userId !== userId ||
      typeof parsed.updatedAt !== 'number' ||
      !Number.isFinite(parsed.updatedAt) ||
      now - parsed.updatedAt < 0 ||
      now - parsed.updatedAt > TIMETABLE_SNAPSHOT_TTL_MS ||
      !parsed.data ||
      !Array.isArray(parsed.data.courses)
    ) {
      if (parsed?.userId !== userId || typeof parsed?.updatedAt !== 'number' || now - parsed.updatedAt > TIMETABLE_SNAPSHOT_TTL_MS) {
        storage.removeItem(TIMETABLE_SNAPSHOT_KEY);
      }
      return null;
    }
    return { data: parsed.data, updatedAt: parsed.updatedAt };
  } catch {
    try {
      storage.removeItem(TIMETABLE_SNAPSHOT_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}

/** 写入用户绑定的同步课表快照，供下次冷启动首帧直接读取 */
export function writeTimetableSnapshot(
  userId: string | null | undefined,
  data: TimetableData,
  opts?: { now?: number; storage?: SnapshotStorage | null },
): void {
  if (!userId) return;
  const storage = opts?.storage !== undefined ? opts.storage : defaultStorage();
  if (!storage) return;

  const payload: StoredTimetableSnapshot = {
    userId,
    updatedAt: opts?.now ?? Date.now(),
    data,
  };
  try {
    storage.setItem(TIMETABLE_SNAPSHOT_KEY, JSON.stringify(payload));
  } catch {
    // 忽略配额或隐私模式异常，不影响主流程
  }
}

/** 退出登录或服务端吊销会话时立即清除本地课表快照，防止隐私残留 */
export function clearTimetableSnapshot(storage: SnapshotStorage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(TIMETABLE_SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}

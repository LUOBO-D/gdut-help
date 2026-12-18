import { addDays, formatDuration, formatHm, sessionsOn, today, type ClassSession } from '@gduthelp/shared';
import { useMemo } from 'react';
import { useAuth } from '../../lib/auth-store';
import { useTimetable } from '../../lib/queries';

export interface Spotlight {
  session: ClassSession;
  /** 正在上 */
  ongoing: boolean;
  /** 今天的课都上完了，聚焦的是明天第一节 */
  isTomorrow: boolean;
  /** 「正在上课」「下一节」「明天第一节」 */
  kicker: string;
  /** 「还剩 1 小时 5 分」「35 分钟后」「08:30」 */
  detail: string;
}

export type ScheduleEmpty = 'loading' | 'init' | 'import' | 'free' | null;

export function sameSession(a: ClassSession | undefined | null, b: ClassSession | undefined | null): boolean {
  return Boolean(a && b && a.courseId === b.courseId && a.start === b.start);
}

export function findSpotlight(today: ClassSession[], tomorrow: ClassSession[], now: Date): Spotlight | null {
  for (const s of today) {
    const start = new Date(s.start);
    const end = new Date(s.end);
    if (end <= now) continue;
    if (start <= now) {
      return {
        session: s,
        ongoing: true,
        isTomorrow: false,
        kicker: '正在上课',
        detail: `还剩 ${formatDuration((end.getTime() - now.getTime()) / 60_000)}`,
      };
    }
    return {
      session: s,
      ongoing: false,
      isTomorrow: false,
      kicker: '下一节',
      detail: `${formatDuration((start.getTime() - now.getTime()) / 60_000)}后`,
    };
  }
  const first = tomorrow[0];
  return first
    ? { session: first, ongoing: false, isTomorrow: true, kicker: '明天第一节', detail: formatHm(first.start) }
    : null;
}

/** 首页「现在」与「接下来」共用的课表推导：今天、明天的课，聚焦哪一节，以及空状态 */
export function useTodaySchedule(now: Date) {
  const { data: timetable, isPending } = useTimetable();
  const campusId = useAuth((s) => s.user?.campusId);
  const todayStr = today(now);

  const sessionsToday = useMemo(
    () => (timetable ? sessionsOn(timetable, todayStr, campusId) : []),
    [timetable, todayStr, campusId],
  );
  const sessionsTomorrow = useMemo(
    () => (timetable ? sessionsOn(timetable, addDays(todayStr, 1), campusId) : []),
    [timetable, todayStr, campusId],
  );
  const spotlight = useMemo(
    () => findSpotlight(sessionsToday, sessionsTomorrow, now),
    [sessionsToday, sessionsTomorrow, now],
  );

  let empty: ScheduleEmpty = null;
  if (isPending && !timetable) empty = 'loading';
  else if (!timetable?.semester) empty = 'init';
  else if (!spotlight && timetable.courses.length === 0) empty = 'import';
  else if (!spotlight) empty = 'free';

  return { sessionsToday, sessionsTomorrow, spotlight, empty };
}

export type TodaySchedule = ReturnType<typeof useTodaySchedule>;

import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import type { NotifyClaim, NotifyService } from '../notify/notify.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { TimetableService } from './timetable.service.js';
import { ClassReminderScheduler } from './class-reminder.scheduler.js';

const semester = { id: 's1', name: '2026秋', startDate: '2026-09-07', totalWeeks: 18 };
const course = {
  id: 'c1',
  name: '高等数学',
  teacher: '张老师',
  location: '教3-305',
  color: '#64b5f6',
  source: 'manual' as const,
  importKey: null,
  slots: [{ id: 'sl1', weekday: 1, periodStart: 1, periodEnd: 2, weeks: [1, 2], location: null }],
};
const user = (id: string) => ({ id, campusId: 'hemc', classRemindMinutes: 15 });

/** 模拟 notifyOnce：在假事务里执行认领，用一个集合模拟去重日志的唯一约束 */
function makeNotify() {
  const keys = new Set<string>();
  const tx = {
    classNotifyLog: {
      createMany: vi.fn(async ({ data }: { data: { userId: string; date: string; courseId: string; periodStart: number }[] }) => {
        let count = 0;
        for (const d of data) {
          const k = `${d.userId}:${d.date}:${d.courseId}:${d.periodStart}`;
          if (!keys.has(k)) {
            keys.add(k);
            count++;
          }
        }
        return { count };
      }),
    },
  };
  const notifyOnce = vi.fn(async (_userId: string, _input: unknown, claim: NotifyClaim) =>
    (await claim(tx as never)) ? { push: { sent: 0, failed: 0, removed: 0 }, email: 'skipped' } : null,
  );
  return { notify: { notifyOnce } as unknown as NotifyService, notifyOnce };
}

function makeTimetable(dataForSemester = vi.fn().mockResolvedValue({ semester, courses: [course] })) {
  return {
    timetable: { currentSemester: vi.fn().mockResolvedValue(semester), dataForSemester } as unknown as TimetableService,
    dataForSemester,
  };
}

describe('ClassReminderScheduler', () => {
  it('在课前提醒窗口内发送一次提醒并保证幂等不重复', async () => {
    // 2026-09-07（周一）第 1 节大学城 08:30 开始；08:15 刚好在提前 15 分钟窗口内
    const prisma = { user: { findMany: vi.fn().mockResolvedValue([user('u1')]) } } as unknown as PrismaService;
    const { timetable } = makeTimetable();
    const { notify, notifyOnce } = makeNotify();
    const scheduler = new ClassReminderScheduler(prisma, timetable, notify, { NODE_ENV: 'test' } as Env);

    expect(await scheduler.tick(new Date('2026-09-07T08:15:00+08:00'))).toBe(1);
    expect(await scheduler.tick(new Date('2026-09-07T08:18:00+08:00'))).toBe(0);
    expect(notifyOnce).toHaveBeenCalledTimes(2);
    expect(notifyOnce).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ title: '15 分钟后上课：高等数学', link: '/timetable' }),
      expect.any(Function),
    );
  });

  it('未到课前窗口或已开课后不发送提醒', async () => {
    const prisma = { user: { findMany: vi.fn().mockResolvedValue([user('u1')]) } } as unknown as PrismaService;
    const { timetable } = makeTimetable();
    const { notify, notifyOnce } = makeNotify();
    const scheduler = new ClassReminderScheduler(prisma, timetable, notify, { NODE_ENV: 'test' } as Env);

    // 08:00 距离 08:30 还有 30 分钟，未到 15 分钟窗口
    expect(await scheduler.tick(new Date('2026-09-07T08:00:00+08:00'))).toBe(0);
    // 08:31 已经开课
    expect(await scheduler.tick(new Date('2026-09-07T08:31:00+08:00'))).toBe(0);
    expect(notifyOnce).not.toHaveBeenCalled();
  });

  it('按页遍历全部用户，单个人出错不影响其他人', async () => {
    const firstPage = Array.from({ length: 200 }, (_, i) => user(`u${String(i).padStart(3, '0')}`));
    const findMany = vi.fn().mockResolvedValueOnce(firstPage).mockResolvedValueOnce([user('u999')]);
    const prisma = { user: { findMany } } as unknown as PrismaService;
    const dataForSemester = vi.fn(async (userId: string) => {
      if (userId === 'u005') throw new Error('broken timetable');
      return { semester, courses: [course] };
    });
    const { timetable } = makeTimetable(dataForSemester);
    const { notify } = makeNotify();
    const scheduler = new ClassReminderScheduler(prisma, timetable, notify, { NODE_ENV: 'test' } as Env);

    expect(await scheduler.tick(new Date('2026-09-07T08:15:00+08:00'))).toBe(200);
    expect(findMany).toHaveBeenCalledTimes(2);
    expect(findMany.mock.calls[1]![0].where.id).toEqual({ gt: 'u199' });
  });
});

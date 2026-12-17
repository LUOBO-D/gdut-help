import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import type { NotifyClaim, NotifyService } from '../notify/notify.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ReminderScheduler } from './reminder.scheduler.js';

const now = new Date('2026-11-21T06:00:00.000Z');
const due = [
  { id: 'r1', userId: 'u1', todoId: 't1', fireAt: now, todo: { title: '第一条', dueAt: null } },
  { id: 'r2', userId: 'u1', todoId: 't2', fireAt: now, todo: { title: '第二条', dueAt: null } },
];

function makeScheduler(notifyOnce: ReturnType<typeof vi.fn>, claimCount = 1) {
  const txUpdateMany = vi.fn().mockResolvedValue({ count: claimCount });
  const prisma = {
    reminder: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      findMany: vi.fn().mockResolvedValue(due),
      update: vi.fn(),
    },
  };
  const notify = { notifyOnce } as unknown as NotifyService;
  const scheduler = new ReminderScheduler(prisma as unknown as PrismaService, notify, {
    NODE_ENV: 'test',
    REMINDER_POLL_SECONDS: 15,
  } as Env);
  return { scheduler, prisma, tx: { reminder: { updateMany: txUpdateMany } } };
}

describe('ReminderScheduler', () => {
  it('单条提醒投递失败时不影响同批次后续提醒，也不手工回滚（事务里什么都没写，下一轮自动重试）', async () => {
    const notifyOnce = vi.fn();
    const { scheduler, prisma, tx } = makeScheduler(notifyOnce);
    notifyOnce
      .mockRejectedValueOnce(new Error('db down'))
      .mockImplementationOnce(async (_u: string, _i: unknown, claim: NotifyClaim) => {
        expect(await claim(tx as never)).toBe(true);
        return { push: { sent: 0, failed: 0, removed: 0 }, email: 'skipped' };
      });

    const sent = await scheduler.tick(now);
    expect(sent).toBe(1);
    expect(notifyOnce).toHaveBeenCalledTimes(2);
    expect(prisma.reminder.update).not.toHaveBeenCalled();
    expect(tx.reminder.updateMany).toHaveBeenCalledWith({
      where: { id: 'r2', status: 'pending' },
      data: { status: 'sent', sentAt: now },
    });
  });

  it('已被其他实例抢占的提醒不计入发送数', async () => {
    const notifyOnce = vi.fn(async (_u: string, _i: unknown, claim: NotifyClaim) => ((await claim(tx as never)) ? {} : null));
    const { scheduler, tx } = makeScheduler(notifyOnce, 0);
    expect(await scheduler.tick(now)).toBe(0);
    expect(notifyOnce).toHaveBeenCalledTimes(2);
  });
});

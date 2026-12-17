import { shanghaiTime } from '@gduthelp/shared';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import type { NotifyClaim, NotifyService } from '../notify/notify.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { activeMealWindow, MealNotifyScheduler } from './meal-notify.scheduler.js';
import type { RecommendService } from './recommend.service.js';

const recommendation = {
  items: [
    {
      merchant: { id: 'm1', name: '二饭煲仔饭', locationText: '二饭三楼', priceAvg: 16 },
      reason: '下雨天来口热乎的',
    },
  ],
};

function makeNotify() {
  const createMany = vi.fn().mockResolvedValue({ count: 1 });
  const notifyOnce = vi.fn(async (_u: string, _i: unknown, claim: NotifyClaim) =>
    (await claim({ mealNotifyLog: { createMany } } as never)) ? { push: { sent: 0, failed: 0, removed: 0 }, email: 'skipped' } : null,
  );
  return { notify: { notifyOnce } as unknown as NotifyService, notifyOnce, createMany };
}

describe('MealNotifyScheduler', () => {
  it('只在午饭（11:25–11:55）和晚饭（17:15–17:45）窗口触发', () => {
    expect(activeMealWindow(shanghaiTime('2026-11-21', '11:30'))).toBe('lunch');
    expect(activeMealWindow(shanghaiTime('2026-11-21', '14:00'))).toBeNull();
    expect(activeMealWindow(shanghaiTime('2026-11-21', '17:20'))).toBe('dinner');
  });

  it('为开启开关且当天未推送的用户发一条推荐通知，并在同一事务里写幂等日志', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 'u1' }]);
    const prisma = { user: { findMany } };
    const recommend = { recommendMeals: vi.fn().mockResolvedValue(recommendation) };
    const { notify, notifyOnce, createMany } = makeNotify();

    const scheduler = new MealNotifyScheduler(
      prisma as unknown as PrismaService,
      recommend as unknown as RecommendService,
      notify,
      { NODE_ENV: 'test' } as Env,
    );

    const sent = await scheduler.tick(shanghaiTime('2026-11-21', '11:30'));
    expect(sent).toBe(1);
    expect(findMany.mock.calls[0]![0].where.mealNotifyLogs).toEqual({ none: { date: '2026-11-21', meal: 'lunch' } });
    expect(createMany).toHaveBeenCalledWith({
      data: [{ userId: 'u1', date: '2026-11-21', meal: 'lunch', merchantId: 'm1' }],
      skipDuplicates: true,
    });
    expect(notifyOnce).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ title: '午饭推荐：二饭煲仔饭', link: '/food' }),
      expect.any(Function),
    );
  });

  it('翻页遍历超过一页的用户，单个人推荐失败不影响其他人', async () => {
    const firstPage = Array.from({ length: 200 }, (_, i) => ({ id: `u${String(i).padStart(3, '0')}` }));
    const findMany = vi.fn().mockResolvedValueOnce(firstPage).mockResolvedValueOnce([{ id: 'u999' }]);
    const recommend = {
      recommendMeals: vi.fn(async (userId: string) => {
        if (userId === 'u010') throw new Error('llm timeout');
        return recommendation;
      }),
    };
    const { notify } = makeNotify();
    const scheduler = new MealNotifyScheduler(
      { user: { findMany } } as unknown as PrismaService,
      recommend as unknown as RecommendService,
      notify,
      { NODE_ENV: 'test' } as Env,
    );

    expect(await scheduler.tick(shanghaiTime('2026-11-21', '11:30'))).toBe(200);
    expect(findMany).toHaveBeenCalledTimes(2);
    expect(findMany.mock.calls[1]![0].where.id).toEqual({ gt: 'u199' });
  });
});

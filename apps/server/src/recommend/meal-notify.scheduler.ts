import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { MEAL_LABELS, today, type MealType } from '@gduthelp/shared';
import { ENV, type Env } from '../config/env.js';
import { NotifyService } from '../notify/notify.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RecommendService } from './recommend.service.js';

const POLL_MS = 5 * 60 * 1000;
/** 每页读取的用户数 */
const PAGE_SIZE = 200;
/** 每轮最多处理这么久，留出余量不和下一轮重叠 */
const MAX_ROUND_MS = 4 * 60 * 1000;

/** 北京时间饭点推送窗口：午饭 11:25–11:55，晚饭 17:15–17:45 */
export function activeMealWindow(now: Date): MealType | null {
  const bj = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const mins = bj.getUTCHours() * 60 + bj.getUTCMinutes();
  if (mins >= 11 * 60 + 25 && mins <= 11 * 60 + 55) return 'lunch';
  if (mins >= 17 * 60 + 15 && mins <= 17 * 60 + 45) return 'dinner';
  return null;
}

/**
 * 饭点推荐推送调度：为开启「饭点推荐推送」的用户，在午饭/晚饭前推送一条个性化推荐。
 * 通过 meal_notify_logs(user_id, date, meal) 联合唯一约束保证严格幂等，不重复打扰。
 */
@Injectable()
export class MealNotifyScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MealNotifyScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly recommend: RecommendService,
    private readonly notify: NotifyService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now = new Date()): Promise<number> {
    const meal = activeMealWindow(now);
    if (!meal || this.running) return 0;
    this.running = true;
    const date = today(now);
    const startedAt = Date.now();
    let sent = 0;

    try {
      // 只取今天这一餐还没推送过的人，按 id 游标翻页，人数再多也能遍历完
      let lastId: string | undefined;
      pages: for (;;) {
        const users = await this.prisma.user.findMany({
          where: {
            remindMeal: true,
            status: 'normal',
            mealNotifyLogs: { none: { date, meal } },
            ...(lastId ? { id: { gt: lastId } } : {}),
          },
          select: { id: true },
          orderBy: { id: 'asc' },
          take: PAGE_SIZE,
        });
        for (const u of users) {
          if (Date.now() - startedAt > MAX_ROUND_MS) {
            // 本轮时间用完，剩下的人还没有推送日志，下一轮（仍在饭点窗口内）会继续
            this.logger.warn('饭点推送本轮处理时间用完，剩余用户下一轮继续');
            break pages;
          }
          try {
            if (await this.notifyUser(u.id, date, meal, now)) sent++;
          } catch (err) {
            // 单个人推荐或写入失败只跳过这个人
            this.logger.warn(`用户 ${u.id} 饭点推送失败：${err instanceof Error ? err.message : String(err)}`);
          }
        }
        if (users.length < PAGE_SIZE) break;
        lastId = users[users.length - 1]!.id;
      }
      if (sent) this.logger.log(`已发出 ${sent} 条${MEAL_LABELS[meal]}推荐推送`);
    } catch (err) {
      this.logger.warn(`饭点推送扫描出错：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.running = false;
    }

    return sent;
  }

  private async notifyUser(userId: string, date: string, meal: MealType, now: Date): Promise<boolean> {
    const rec = await this.recommend.recommendMeals(userId, { meal, now });
    const top = rec.items[0];
    if (!top) return false;
    // 唯一去重日志和站内信在同一事务里写入：并发或重启时重复的直接跳过，失败时都不写、下一轮补发
    const result = await this.notify.notifyOnce(
      userId,
      {
        title: `${MEAL_LABELS[meal]}推荐：${top.merchant.name}`,
        body: `${top.reason}（${top.merchant.locationText} · 人均 ¥${top.merchant.priceAvg}）`,
        link: '/food',
        tag: `meal-${date}-${meal}`,
      },
      async (tx) => {
        const { count } = await tx.mealNotifyLog.createMany({
          data: [{ userId, date, meal, merchantId: top.merchant.id }],
          skipDuplicates: true,
        });
        return count > 0;
      },
    );
    return result !== null;
  }
}

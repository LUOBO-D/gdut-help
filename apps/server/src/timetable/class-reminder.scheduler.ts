import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { formatHm, sessionsOn, today, type Semester } from '@gduthelp/shared';
import { ENV, type Env } from '../config/env.js';
import { NotifyService } from '../notify/notify.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TimetableService } from './timetable.service.js';

const POLL_MS = 60_000;
const SHUTDOWN_GRACE_MS = 3000;
/** 每页读取的用户数 */
const PAGE_SIZE = 200;

/**
 * 课前自动提醒调度（Web / 邮件 / 站内通知通道）：
 * 每分钟检查一次开启了「课前提醒」的用户，在课程开始前 classRemindMinutes 分钟内发出提醒。
 * 通过 class_notify_logs(user_id, date, course_id, period_start) 联合唯一约束保证严格幂等。
 */
@Injectable()
export class ClassReminderScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ClassReminderScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<number> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly timetable: TimetableService,
    private readonly notify: NotifyService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    this.timer.unref();
  }

  async onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.inFlight) {
      await Promise.race([
        this.inFlight.catch(() => 0),
        new Promise((resolve) => setTimeout(resolve, SHUTDOWN_GRACE_MS)),
      ]);
    }
  }

  tick(now = new Date()): Promise<number> {
    if (this.inFlight) return Promise.resolve(0);
    const run = this.runTick(now).finally(() => {
      if (this.inFlight === run) this.inFlight = null;
    });
    this.inFlight = run;
    return run;
  }

  private async runTick(now: Date): Promise<number> {
    let sent = 0;
    const date = today(now);
    const nowMs = now.getTime();

    try {
      // 学期每轮只读一次（只读查询，不会顺带创建学期）；没有当前学期就没有课
      const semester = await this.timetable.currentSemester();
      if (!semester) return 0;

      // 按 id 游标翻页，开启课前提醒的人再多也能每轮全部遍历
      let lastId: string | undefined;
      for (;;) {
        const users = await this.prisma.user.findMany({
          where: { classRemindMinutes: { gt: 0 }, status: 'normal', ...(lastId ? { id: { gt: lastId } } : {}) },
          select: { id: true, campusId: true, classRemindMinutes: true },
          orderBy: { id: 'asc' },
          take: PAGE_SIZE,
        });
        for (const u of users) {
          try {
            sent += await this.remindUser(u, semester, date, nowMs);
          } catch (err) {
            // 单个人出错只跳过这个人，本轮其他人照常处理
            this.logger.warn(`用户 ${u.id} 课前提醒处理失败：${err instanceof Error ? err.message : String(err)}`);
          }
        }
        if (users.length < PAGE_SIZE) break;
        lastId = users[users.length - 1]!.id;
      }

      if (sent) this.logger.log(`已发出 ${sent} 条课前提醒`);
    } catch (err) {
      this.logger.warn(`课前提醒扫描出错：${err instanceof Error ? err.message : String(err)}`);
    }

    return sent;
  }

  private async remindUser(
    u: { id: string; campusId: string | null; classRemindMinutes: number },
    semester: Semester,
    date: string,
    nowMs: number,
  ): Promise<number> {
    const tt = await this.timetable.dataForSemester(u.id, semester);
    if (!tt.courses.length) return 0;
    let sent = 0;
    for (const s of sessionsOn(tt, date, u.campusId)) {
      const start = new Date(s.start);
      const end = new Date(s.end);
      const remindAtMs = start.getTime() - u.classRemindMinutes * 60_000;
      if (nowMs < remindAtMs || nowMs >= start.getTime()) continue;

      const minsLeft = Math.max(1, Math.round((start.getTime() - nowMs) / 60_000));
      const loc = s.location ? ` · ${s.location}` : '';
      // 唯一去重日志和站内信在同一事务里写入：重复的直接跳过；失败时都不写，窗口内下一轮会补发
      const result = await this.notify.notifyOnce(
        u.id,
        {
          title: `${minsLeft} 分钟后上课：${s.name}`,
          body: `${formatHm(start)}–${formatHm(end)}${loc}`,
          link: '/timetable',
          tag: `class-${date}-${s.courseId}-${s.periodStart}`,
        },
        async (tx) => {
          const { count } = await tx.classNotifyLog.createMany({
            data: [{ userId: u.id, date, courseId: s.courseId, periodStart: s.periodStart }],
            skipDuplicates: true,
          });
          return count > 0;
        },
      );
      if (result) sent++;
    }
    return sent;
  }
}

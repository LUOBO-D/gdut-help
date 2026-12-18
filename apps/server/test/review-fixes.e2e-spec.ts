import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import type { AuthUser } from '../src/auth/auth.decorators.js';
import { CourseSelectionService } from '../src/course-selection/course-selection.service.js';
import { MailService } from '../src/mail/mail.service.js';
import { MerchantService } from '../src/merchant/merchant.service.js';
import { PushService } from '../src/notify/push.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ReviewService } from '../src/review/review.service.js';
import { SecurityAuditService } from '../src/security/security-audit.service.js';
import { ClassReminderScheduler } from '../src/timetable/class-reminder.scheduler.js';
import { TimetableService } from '../src/timetable/timetable.service.js';
import { ReminderScheduler } from '../src/todo/reminder.scheduler.js';
import { TodoService } from '../src/todo/todo.service.js';
import { UsersService } from '../src/users/users.service.js';

/**
 * 针对 2026-12 架构评审提出的问题的真实数据库回归测试。
 * 每个用例自建数据（邮箱带 RUN_ID），结束后按邮箱清理，不依赖其他测试的数据。
 */
const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAMPUS = `e2e-campus-${RUN_ID}`;
const emails: string[] = [];

function emailOf(tag: string): string {
  const email = `rf-${tag}-${RUN_ID}@gduthelp.test`;
  emails.push(email);
  return email;
}

const stars = { scoreOverall: 4, scoreTaste: 4, scoreValue: 4, scoreEnv: 4, scoreSpeed: 4 };

describe('Review fixes (real DB)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let users: UsersService;
  let reviews: ReviewService;
  let merchants: MerchantService;
  let timetable: TimetableService;
  let selection: CourseSelectionService;
  let reminderScheduler: ReminderScheduler;
  let classScheduler: ClassReminderScheduler;
  let todos: TodoService;
  const push = { sendToUser: vi.fn().mockResolvedValue({ sent: 0, failed: 0, removed: 0 }) };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ sendLoginCode: async () => {}, sendReminder: async () => true })
      .overrideProvider(PushService)
      .useValue(push)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    await app.init();
    prisma = app.get(PrismaService);
    users = app.get(UsersService);
    reviews = app.get(ReviewService);
    merchants = app.get(MerchantService);
    timetable = app.get(TimetableService);
    selection = app.get(CourseSelectionService);
    reminderScheduler = app.get(ReminderScheduler);
    classScheduler = app.get(ClassReminderScheduler);
    todos = app.get(TodoService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.merchant.deleteMany({ where: { campusId: CAMPUS } });
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
    }
    if (app) await app.close();
  });

  async function makeUser(tag: string) {
    const email = emailOf(tag);
    const row = await prisma.user.create({ data: { email, nickname: tag } });
    const auth: AuthUser = { id: row.id, email, role: 'user' } as AuthUser;
    return { ...row, auth };
  }

  async function makeMerchant(submittedBy: string, name: string, status: 'approved' | 'pending' = 'approved') {
    return prisma.merchant.create({
      data: { name, category: 'restaurant', campusId: CAMPUS, locationText: '测试楼', priceAvg: 15, submittedBy, status },
    });
  }

  describe('01 注销账号时保护他人的贡献', () => {
    it('keeps public merchants, other users’ reviews and dishes, and fixes counts', async () => {
      const a = await makeUser('a01');
      const b = await makeUser('b01');
      const merchantA = await makeMerchant(a.id, `A 的店 ${RUN_ID}`);
      const merchantB = await makeMerchant(b.id, `B 的店 ${RUN_ID}`);
      const pendingA = await makeMerchant(a.id, `A 待审核 ${RUN_ID}`, 'pending');

      await reviews.upsertReview(b.id, merchantA.id, { ...stars, content: 'B 评 A 的店' });
      const reviewByA = await reviews.upsertReview(a.id, merchantB.id, { ...stars, scoreOverall: 2, content: 'A 评 B 的店' });
      const reviewByB2 = await prisma.review.findUniqueOrThrow({ where: { userId_merchantId: { userId: b.id, merchantId: merchantA.id } } });
      await reviews.toggleLike(a.id, reviewByB2.id);
      const dishByB = await prisma.dish.create({ data: { merchantId: merchantA.id, name: 'B 补的菜', submittedBy: b.id } });
      const dishByA = await prisma.dish.create({ data: { merchantId: merchantB.id, name: 'A 补的菜', submittedBy: a.id } });
      expect(reviewByA.id).toBeTruthy();

      await users.deleteAccount(a.id, a.email);

      // A 提交的已上架商家保留，提交人置空；B 的评价和菜品都还在
      const keptA = await prisma.merchant.findUnique({ where: { id: merchantA.id } });
      expect(keptA).not.toBeNull();
      expect(keptA!.submittedBy).toBeNull();
      expect(await prisma.review.count({ where: { merchantId: merchantA.id, userId: b.id } })).toBe(1);
      expect(await prisma.dish.count({ where: { id: dishByB.id } })).toBe(1);

      // A 在 B 的店补的菜作为公共内容保留
      const keptDish = await prisma.dish.findUnique({ where: { id: dishByA.id } });
      expect(keptDish?.submittedBy).toBeNull();

      // A 的待审核草稿随账号删除
      expect(await prisma.merchant.count({ where: { id: pendingA.id } })).toBe(0);

      // A 对 B 的店的评价删除后，B 的店的计数与明细一致
      const mb = await prisma.merchant.findUniqueOrThrow({ where: { id: merchantB.id } });
      const visible = await prisma.review.count({ where: { merchantId: merchantB.id, status: 'visible' } });
      expect(mb.ratingCount).toBe(visible);
      expect(mb.ratingCount).toBe(0);
      expect(mb.ratingAvg).toBe(0);

      // A 点过的赞撤掉后，点赞数与明细一致
      const liked = await prisma.review.findUniqueOrThrow({ where: { id: reviewByB2.id } });
      expect(liked.likeCount).toBe(await prisma.reviewLike.count({ where: { reviewId: reviewByB2.id } }));
      expect(liked.likeCount).toBe(0);
    });

    it('does not let a submitter delete a merchant that others have contributed to', async () => {
      const a = await makeUser('a01b');
      const b = await makeUser('b01b');
      const merchant = await makeMerchant(a.id, `A 的店2 ${RUN_ID}`);
      await reviews.upsertReview(b.id, merchant.id, { ...stars, content: 'B 的评价' });

      await expect(merchants.remove(a.auth, merchant.id)).rejects.toMatchObject({ status: 403 });
      expect(await prisma.review.count({ where: { merchantId: merchant.id } })).toBe(1);

      // 没有他人贡献的商家，提交人仍可自己删除
      const lonely = await makeMerchant(a.id, `A 的空店 ${RUN_ID}`);
      await merchants.remove(a.auth, lonely.id);
      expect(await prisma.merchant.count({ where: { id: lonely.id } })).toBe(0);
    });
  });

  describe('02 个人导入与全校学期、选课同步', () => {
    const SEM_NAME = `E2E-02-${RUN_ID}`;
    let previousCurrent: string[] = [];

    beforeAll(async () => {
      previousCurrent = (await prisma.semester.findMany({ where: { isCurrent: true }, select: { id: true } })).map((s) => s.id);
    });

    afterAll(async () => {
      await prisma.semester.deleteMany({ where: { name: { startsWith: SEM_NAME } } });
      if (previousCurrent.length) {
        await prisma.semester.updateMany({ where: { id: { in: previousCurrent } }, data: { isCurrent: true } });
      }
    });

    const course = (importKey: string, name = '高等数学') => ({
      importKey,
      name,
      teacher: '张老师',
      location: '教1-101',
      slots: [{ weekday: 1, periodStart: 1, periodEnd: 2, weeks: [1, 2, 3], location: null }],
    });

    it('a failed personal import leaves the school semester unchanged', async () => {
      const u = await makeUser('u02');
      const before = await timetable.setCurrentSemester({ name: SEM_NAME, startDate: '2026-09-07', totalWeeks: 20 });
      const auditLog = vi.spyOn(app.get(SecurityAuditService), 'log');

      await expect(
        timetable.importCourses(u.id, {
          courses: [course('k1'), course('k1')],
          removeMissing: false,
          weekOneMonday: '2026-08-31',
          semesterName: SEM_NAME,
        }),
      ).rejects.toMatchObject({ status: 400 });
      const after = await timetable.currentSemester();
      expect(after?.id).toBe(before.id);
      expect(after?.startDate).toBe('2026-09-07');
      expect(await prisma.course.count({ where: { semesterId: before.id } })).toBe(0);

      // 合法的首次导入仍按教务开学日校准（保持原有体验），并留下审计记录
      const ok = await timetable.importCourses(u.id, {
        courses: [course('k1')],
        removeMissing: false,
        weekOneMonday: '2026-08-31',
        semesterName: SEM_NAME,
      });
      expect(ok.added).toBe(1);
      expect((await timetable.currentSemester())?.startDate).toBe('2026-08-31');
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'semester_auto_calibrated',
          detail: expect.objectContaining({ userId: u.id, fromStartDate: '2026-09-07', toStartDate: '2026-08-31' }),
        }),
      );
      auditLog.mockRestore();
    });

    it('ignores a start date that does not match the school calendar, but still imports', async () => {
      const u = await makeUser('u02f');
      const before = await timetable.setCurrentSemester({ name: `${SEM_NAME}-f`, startDate: '2026-08-31', totalWeeks: 20 });
      const ok = await timetable.importCourses(u.id, {
        courses: [course('kf')],
        removeMissing: false,
        weekOneMonday: '2026-10-19',
        semesterName: `${SEM_NAME}-f`,
      });
      expect(ok.added).toBe(1);
      const after = await timetable.currentSemester();
      expect(after?.id).toBe(before.id);
      expect(after?.startDate).toBe('2026-08-31');
    });

    it('keeps exactly one current semester under concurrent changes', async () => {
      for (let round = 0; round < 5; round++) {
        await Promise.all(
          Array.from({ length: 8 }, (_, i) =>
            timetable.setCurrentSemester({ name: `${SEM_NAME}-c${round}-${i}`, startDate: '2026-09-07', totalWeeks: 20 }),
          ),
        );
        expect(await prisma.semester.count({ where: { isCurrent: true } })).toBe(1);
      }
    });

    it('course selection sync is all-or-nothing at the 30 limit and does not duplicate on retry', async () => {
      const u = await makeUser('u02b');
      await prisma.courseSelectionReminder.createMany({
        data: Array.from({ length: 29 }, (_, i) => ({
          userId: u.id,
          title: `轮次${i}`,
          startAt: new Date(Date.UTC(2027, 0, 1, 0, i)),
        })),
      });
      const item = (title: string, minute: number) => ({
        title,
        kind: 'elective' as const,
        startAt: new Date(Date.UTC(2027, 1, 1, 0, minute)).toISOString(),
        endAt: null,
        enabled: true,
        leadMinutes: [30],
        note: null,
        source: 'jw' as const,
      });

      await expect(selection.sync(u.id, { items: [item('新1', 1), item('新2', 2)] })).rejects.toMatchObject({ status: 400 });
      expect(await prisma.courseSelectionReminder.count({ where: { userId: u.id } })).toBe(29);

      expect(await selection.sync(u.id, { items: [item('新1', 1)] })).toEqual({ added: 1, total: 30 });
      expect(await selection.sync(u.id, { items: [item('新1', 1)] })).toEqual({ added: 0, total: 30 });
    });
  });

  describe('03 / 05 提醒可恢复、去重，批处理遍历完整', () => {
    const SEM_NAME = `E2E-03-${RUN_ID}`;
    let previousCurrent: string[] = [];

    beforeAll(async () => {
      previousCurrent = (await prisma.semester.findMany({ where: { isCurrent: true }, select: { id: true } })).map((s) => s.id);
    });

    afterAll(async () => {
      await prisma.semester.deleteMany({ where: { name: SEM_NAME } });
      if (previousCurrent.length) {
        await prisma.semester.updateMany({ where: { id: { in: previousCurrent } }, data: { isCurrent: true } });
      }
    });

    it('a failing push channel does not cause a second in-app notification for the same todo reminder', async () => {
      const u = await makeUser('u03');
      const now = new Date();
      const todo = await prisma.todo.create({ data: { userId: u.id, title: `交作业 ${RUN_ID}` } });
      const reminder = await prisma.reminder.create({
        data: { todoId: todo.id, userId: u.id, fireAt: new Date(now.getTime() - 60_000) },
      });

      push.sendToUser.mockRejectedValueOnce(new Error('subscription query failed'));
      await reminderScheduler.tick(now);
      await reminderScheduler.tick(new Date(now.getTime() + 15_000));

      expect(await prisma.notification.count({ where: { userId: u.id } })).toBe(1);
      expect((await prisma.reminder.findUniqueOrThrow({ where: { id: reminder.id } })).status).toBe('sent');
    });

    it('reaches every user with class reminders, past the old 200-user cap, exactly once', async () => {
      const semester = await timetable.setCurrentSemester({ name: SEM_NAME, startDate: '2026-09-07', totalWeeks: 20 });
      const count = 205;
      const ids = Array.from({ length: count }, () => randomUUID());
      await prisma.user.createMany({
        data: ids.map((id, i) => ({ id, email: emailOf(`cls${i}`), nickname: `cls${i}`, campusId: 'hemc', classRemindMinutes: 15 })),
      });
      const courseIds = ids.map(() => randomUUID());
      await prisma.course.createMany({
        data: ids.map((userId, i) => ({ id: courseIds[i]!, userId, semesterId: semester.id, name: '高等数学', color: '#64b5f6' })),
      });
      await prisma.courseSlot.createMany({
        data: courseIds.map((courseId) => ({ courseId, weekday: 1, periodStart: 1, periodEnd: 2, weeks: [1] })),
      });

      // 2026-09-07 周一第 1 节 08:30 上课，08:15 在提前 15 分钟的窗口内
      await classScheduler.tick(new Date('2026-09-07T08:15:00+08:00'));
      await classScheduler.tick(new Date('2026-09-07T08:18:00+08:00'));

      expect(await prisma.notification.count({ where: { userId: { in: ids } } })).toBe(count);
      expect(await prisma.classNotifyLog.count({ where: { userId: { in: ids } } })).toBe(count);
    });
  });

  describe('04 待办后继与列表', () => {
    const weekly = (title: string) => ({
      title,
      note: null,
      dueAt: new Date(Date.now() + 2 * 24 * 3600_000).toISOString(),
      priority: 3,
      repeat: 'weekly' as const,
      reminders: [{ offsetMinutes: 30 }],
    });

    it('complete → reopen → complete keeps a single successor', async () => {
      const u = await makeUser('u04a');
      const todo = await todos.create(u.id, weekly('每周组会'));
      const first = await todos.setCompleted(u.id, todo.id, true);
      expect(first.nextTodo).not.toBeNull();
      await todos.setCompleted(u.id, todo.id, false);
      const second = await todos.setCompleted(u.id, todo.id, true);
      expect(second.nextTodo?.id).toBe(first.nextTodo?.id);
      expect(await prisma.todo.count({ where: { userId: u.id } })).toBe(2);
    });

    it('two concurrent completions create only one successor', async () => {
      const u = await makeUser('u04b');
      const todo = await todos.create(u.id, weekly('每周健身'));
      const results = await Promise.allSettled([
        todos.setCompleted(u.id, todo.id, true),
        todos.setCompleted(u.id, todo.id, true),
        todos.setCompleted(u.id, todo.id, true),
      ]);
      expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
      expect(await prisma.todo.count({ where: { userId: u.id, previousId: todo.id } })).toBe(1);
      expect(await prisma.todo.count({ where: { userId: u.id } })).toBe(2);
    });

    it('lists all active todos even past 300', async () => {
      const u = await makeUser('u04c');
      await prisma.todo.createMany({ data: Array.from({ length: 301 }, (_, i) => ({ userId: u.id, title: `待办 ${i}` })) });
      expect(await todos.list(u.id)).toHaveLength(301);
    });

    it('exports every todo and the personal data that used to be missing', async () => {
      const u = await makeUser('u04d');
      const doneAt = new Date();
      await prisma.todo.createMany({
        data: [
          ...Array.from({ length: 301 }, (_, i) => ({ userId: u.id, title: `未完成 ${i}` })),
          ...Array.from({ length: 200 }, (_, i) => ({ userId: u.id, title: `已完成 ${i}`, completedAt: doneAt })),
        ],
      });
      await prisma.courseSelectionReminder.create({ data: { userId: u.id, title: '公选正选', startAt: new Date() } });
      await prisma.cetRecord.create({ data: { userId: u.id, level: 'cet4', examSession: '2026-06', totalScore: 520 } });

      const data = await users.exportData(u.id);
      expect(data.formatVersion).toBe(2);
      expect(data.todos).toHaveLength(501);
      expect(data.counts?.todos).toBe(501);
      expect(data.truncated).toEqual([]);
      expect(data.courseSelectionReminders).toHaveLength(1);
      expect(data.cetRecords?.[0]).toMatchObject({ level: 'cet4', totalScore: 520 });
      expect(data.excluded?.length).toBeGreaterThan(0);
    });
  });

  describe('05 榜单在全部商家中排名', () => {
    const RANK_CAMPUS = `e2e-rank-${RUN_ID}`;

    afterAll(async () => {
      await prisma.merchant.deleteMany({ where: { campusId: RANK_CAMPUS } });
    });

    it('takes the true top 50 out of 121 merchants, and weekly heat counts every merchant', async () => {
      const owner = await makeUser('u05');
      // 分数打乱后写入，数据库返回顺序与分数无关
      const scores = Array.from({ length: 121 }, (_, i) => i + 1).sort((a, b) => ((a * 7919) % 121) - ((b * 7919) % 121));
      await prisma.merchant.createMany({
        data: scores.map((s, i) => ({
          name: `榜单店 ${i}`,
          category: 'restaurant' as const,
          campusId: RANK_CAMPUS,
          locationText: '测试楼',
          priceAvg: 15,
          submittedBy: owner.id,
          bayesScore: s / 10,
          ratingCount: 1,
        })),
      });
      const all = await prisma.merchant.findMany({ where: { campusId: RANK_CAMPUS }, select: { id: true, bayesScore: true, createdAt: true } });
      const expected = [...all].sort((a, b) => b.bayesScore - a.bayesScore).slice(0, 50).map((m) => m.id);

      const overall = await reviews.getRankings({ type: 'overall', campusId: RANK_CAMPUS });
      expect(overall.items.map((x) => x.merchant.id)).toEqual(expected);

      // 分数最低的那家这周最热：周榜第一必须是它
      const coldest = [...all].sort((a, b) => a.bayesScore - b.bayesScore)[0]!;
      for (const tag of ['r1', 'r2', 'r3']) {
        const fan = await makeUser(`u05-${tag}`);
        await prisma.review.create({
          data: { userId: fan.id, merchantId: coldest.id, scoreTaste: 5, scoreValue: 5, scoreEnv: 5, scoreSpeed: 5, scoreOverall: 5 },
        });
      }
      const weekly = await reviews.getRankings({ type: 'weekly', campusId: RANK_CAMPUS });
      expect(weekly.items).toHaveLength(50);
      expect(weekly.items[0]!.merchant.id).toBe(coldest.id);
    });
  });
});

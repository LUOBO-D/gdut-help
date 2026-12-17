import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import {
  ErrorCode,
  USER_DATA_EXPORT_VERSION,
  type UpdateProfileRequest,
  type UserDataExport,
  type UserProfile,
} from '@gduthelp/shared';
import { UserGuardCacheService } from '../auth/user-guard-cache.service.js';
import { AppException } from '../common/app.exception.js';
import { recalculateCourseStats } from '../course-review/course-review.service.js';
import { Prisma, type User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { recalculateMerchantScore } from '../review/review.service.js';
import { SecurityAuditService } from '../security/security-audit.service.js';

/** 导出时每一类数据的安全上限（远高于正常使用量，只防异常数据把内存打满） */
const EXPORT_LIMIT = 10_000;

export function toUserProfile(user: User): UserProfile {
  return {
    id: user.id,
    email: user.email,
    nickname: user.nickname,
    avatarUrl: user.avatarUrl,
    role: user.role,
    campusId: user.campusId,
    remindByEmail: user.remindByEmail,
    remindMeal: user.remindMeal,
    classRemindMinutes: user.classRemindMinutes,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt.toISOString(),
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly guardCache?: UserGuardCacheService,
    @Optional() private readonly audit?: SecurityAuditService,
  ) {}

  async getProfile(userId: string): Promise<UserProfile> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppException(ErrorCode.UNAUTHORIZED, '账号不存在', 401);
    return toUserProfile(user);
  }

  async updateProfile(userId: string, data: UpdateProfileRequest): Promise<UserProfile> {
    return toUserProfile(await this.prisma.user.update({ where: { id: userId }, data }));
  }

  /**
   * 导出当前账号的完整个人数据（JSON 备份）。
   * 在一个可重复读事务里读取，各类数据来自同一时刻的快照；每类最多 EXPORT_LIMIT 条（正常远远用不到），
   * 达到上限的类别写进 truncated，各类条数写进 counts，方便核对。
   */
  async exportData(userId: string): Promise<UserDataExport> {
    return this.prisma.$transaction((tx) => this.collectExport(tx, userId), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      timeout: 30_000,
    });
  }

  private async collectExport(tx: Prisma.TransactionClient, userId: string): Promise<UserDataExport> {
    const take = EXPORT_LIMIT;
    // 事务里的查询共用一个连接，逐条执行（pg 不再支持同一连接上并发查询）
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppException(ErrorCode.UNAUTHORIZED, '账号不存在', HttpStatus.UNAUTHORIZED);
    const pref = await tx.userPreference.findUnique({ where: { userId } });
    const courses = await tx.course.findMany({
      where: { userId },
      include: { slots: true, semester: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
      take,
    });
    const exams = await tx.exam.findMany({
      where: { userId },
      include: { semester: { select: { name: true } } },
      orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }],
      take,
    });
    const fitnessRecords = await tx.fitnessRecord.findMany({
      where: { userId },
      orderBy: [{ academicYear: 'desc' }, { gradeYear: 'desc' }],
      take,
    });
    const courseGrades = await tx.courseGrade.findMany({
      where: { userId },
      orderBy: [{ semesterCode: 'desc' }, { credits: 'desc' }],
      take,
    });
    const todos = await tx.todo.findMany({ where: { userId }, include: { reminders: true }, orderBy: { createdAt: 'asc' }, take });
    const moodLogs = await tx.moodLog.findMany({ where: { userId }, orderBy: { date: 'desc' }, take });
    const reviews = await tx.review.findMany({
      where: { userId },
      include: { merchant: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take,
    });
    const selections = await tx.courseSelectionReminder.findMany({ where: { userId }, orderBy: { startAt: 'asc' }, take });
    const cetRecords = await tx.cetRecord.findMany({ where: { userId }, orderBy: [{ level: 'asc' }, { examSession: 'asc' }], take });
    const secondClassRecords = await tx.secondClassRecord.findMany({ where: { userId }, orderBy: [{ activityDate: 'asc' }], take });
    const creditPlan = await tx.userCreditPlan.findUnique({ where: { userId } });
    const courseReviews = await tx.courseReview.findMany({
      where: { userId },
      include: { course: { select: { courseName: true, teacherName: true } } },
      orderBy: { createdAt: 'desc' },
      take,
    });
    const mealFeedbacks = await tx.mealFeedback.findMany({
      where: { userId },
      include: { merchant: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take,
    });

    const sections: Record<string, unknown[]> = {
      courses,
      exams,
      fitnessRecords,
      grades: courseGrades,
      todos,
      moodLogs,
      reviews,
      courseSelectionReminders: selections,
      cetRecords,
      secondClassRecords,
      courseReviews,
      mealFeedbacks,
    };

    return {
      formatVersion: USER_DATA_EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      counts: Object.fromEntries(Object.entries(sections).map(([key, rows]) => [key, rows.length])),
      truncated: Object.entries(sections)
        .filter(([, rows]) => rows.length >= take)
        .map(([key]) => key),
      excluded: ['登录密码与验证码', '登录会话与刷新令牌', '推送订阅', '安全审计日志', '提醒去重日志', '站内通知'],
      profile: toUserProfile(user),
      preference: pref
        ? {
            tastes: pref.tastes,
            dislikes: pref.dislikes,
            budgetMin: pref.budgetMin,
            budgetMax: pref.budgetMax,
          }
        : null,
      courses: courses.map((c) => ({
        name: c.name,
        semester: c.semester.name,
        teacher: c.teacher,
        location: c.location,
        source: c.source,
        slots: c.slots.map((s) => ({
          weekday: s.weekday,
          periodStart: s.periodStart,
          periodEnd: s.periodEnd,
          weeks: s.weeks,
          location: s.location,
        })),
      })),
      exams: exams.map((e) => ({
        courseName: e.courseName,
        semester: e.semester.name,
        examDate: e.examDate,
        startTime: e.startTime,
        endTime: e.endTime,
        location: e.location,
        seatNo: e.seatNo,
        examType: e.examType,
        campus: e.campus,
        note: e.note,
        source: e.source,
      })),
      fitnessRecords: fitnessRecords.map((f) => ({
        academicYear: f.academicYear,
        gradeYear: f.gradeYear,
        gender: f.gender,
        heightCm: f.heightCm,
        weightKg: f.weightKg,
        lungCapacityMl: f.lungCapacityMl,
        sprint50mSec: f.sprint50mSec,
        sitAndReachCm: f.sitAndReachCm,
        standingLongJumpCm: f.standingLongJumpCm,
        strengthCount: f.strengthCount,
        enduranceSec: f.enduranceSec,
        exempt: f.exempt,
        officialTotal: f.officialTotal,
        testedAt: f.testedAt,
        note: f.note,
        source: f.source,
      })),
      grades: courseGrades.map((g) => ({
        semesterCode: g.semesterCode,
        semesterName: g.semesterName,
        courseCode: g.courseCode,
        courseName: g.courseName,
        credits: g.credits,
        scoreText: g.scoreText,
        gradePoint: g.gradePoint,
        courseType: g.courseType,
        examType: g.examType,
        source: g.source,
      })),
      todos: todos.map((t) => ({
        title: t.title,
        note: t.note,
        dueAt: t.dueAt?.toISOString() ?? null,
        priority: t.priority,
        repeat: t.repeat,
        completedAt: t.completedAt?.toISOString() ?? null,
        createdAt: t.createdAt.toISOString(),
        reminders: t.reminders.map((r) => ({
          offsetMinutes: r.offsetMinutes,
          fireAt: r.fireAt.toISOString(),
          status: r.status,
        })),
      })),
      moodLogs: moodLogs.map((m) => ({
        date: m.date,
        mood: m.mood,
        note: m.note,
      })),
      reviews: reviews.map((r) => ({
        merchantName: r.merchant.name,
        scoreTaste: r.scoreTaste,
        scoreValue: r.scoreValue,
        scoreEnv: r.scoreEnv,
        scoreSpeed: r.scoreSpeed,
        scoreOverall: r.scoreOverall,
        content: r.content,
        createdAt: r.createdAt.toISOString(),
      })),
      courseSelectionReminders: selections.map((s) => ({
        title: s.title,
        kind: s.kind,
        startAt: s.startAt.toISOString(),
        endAt: s.endAt?.toISOString() ?? null,
        enabled: s.enabled,
        leadMinutes: s.leadMinutes,
        note: s.note,
        source: s.source,
      })),
      cetRecords: cetRecords.map((c) => ({
        level: c.level,
        examSession: c.examSession,
        totalScore: c.totalScore,
        listening: c.listening,
        reading: c.reading,
        writing: c.writing,
        oralGrade: c.oralGrade,
        ticketNo: c.ticketNo,
        note: c.note,
        source: c.source,
      })),
      secondClassRecords: secondClassRecords.map((s) => ({
        academicYear: s.academicYear,
        semesterCode: s.semesterCode,
        title: s.title,
        category: s.category,
        hours: s.hours,
        credits: s.credits,
        activityDate: s.activityDate,
        organizer: s.organizer,
        status: s.status,
        note: s.note,
        source: s.source,
      })),
      creditPlan: creditPlan
        ? {
            totalTarget: creditPlan.totalTarget,
            generalRequiredTarget: creditPlan.generalRequiredTarget,
            majorRequiredTarget: creditPlan.majorRequiredTarget,
            majorElectiveTarget: creditPlan.majorElectiveTarget,
            generalElectiveTarget: creditPlan.generalElectiveTarget,
            practiceTarget: creditPlan.practiceTarget,
            majorName: creditPlan.majorName,
            secondClassSemesterTarget: creditPlan.secondClassSemesterTarget,
            secondClassYearTarget: creditPlan.secondClassYearTarget,
          }
        : null,
      courseReviews: courseReviews.map((r) => ({
        courseName: r.course.courseName,
        teacherName: r.course.teacherName,
        scoreOverall: r.scoreOverall,
        scoreGrading: r.scoreGrading,
        scoreWorkload: r.scoreWorkload,
        scoreQuality: r.scoreQuality,
        attendance: r.attendance,
        examFormat: r.examFormat,
        semesterTaken: r.semesterTaken,
        tags: r.tags,
        content: r.content,
        anonymous: r.anonymous,
        createdAt: r.createdAt.toISOString(),
      })),
      mealFeedbacks: mealFeedbacks.map((f) => ({
        merchantName: f.merchant.name,
        meal: f.meal,
        action: f.action,
        date: f.date,
      })),
    };
  }

  /**
   * 注销当前账号：核对确认邮箱后删除个人数据，并立即吊销所有有效会话。
   *
   * 在一个事务里完成，任何一步失败都整体回滚：
   * - 本人的私有数据、本人的评价和点赞随账号级联删除；
   * - 本人提交的待审核/已驳回商家（还不是公共内容）一并删除；
   * - 已上架的商家和公共菜品保留，只把提交人置空（外键 SET NULL），他人的评价、菜品不受影响；
   * - 被删评价、点赞涉及的商家评分、课程评分和点赞数当场重算，计数与明细保持一致。
   */
  async deleteAccount(userId: string, confirmEmail: string, ip?: string, userAgent?: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true } });
    if (!user) throw new AppException(ErrorCode.UNAUTHORIZED, '账号不存在', HttpStatus.UNAUTHORIZED);
    if (user.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) {
      throw new AppException(ErrorCode.VALIDATION_FAILED, '确认邮箱与当前账号不一致', HttpStatus.BAD_REQUEST);
    }
    await this.prisma.$transaction(
      async (tx) => {
        const myReviews = await tx.review.findMany({ where: { userId }, select: { merchantId: true } });
        const myLikes = await tx.reviewLike.findMany({ where: { userId }, select: { reviewId: true } });
        const myCourseReviews = await tx.courseReview.findMany({ where: { userId }, select: { courseId: true } });
        const myCourseLikes = await tx.courseReviewLike.findMany({ where: { userId }, select: { reviewId: true } });

        await tx.merchant.deleteMany({ where: { submittedBy: userId, status: { in: ['pending', 'rejected'] } } });
        await tx.user.delete({ where: { id: userId } });

        const merchantIds = [...new Set(myReviews.map((r) => r.merchantId))];
        const liveMerchants = await tx.merchant.findMany({ where: { id: { in: merchantIds } }, select: { id: true } });
        for (const m of liveMerchants) await recalculateMerchantScore(tx, m.id);

        const courseIds = [...new Set(myCourseReviews.map((r) => r.courseId))];
        const liveCourses = await tx.sharedCourse.findMany({ where: { id: { in: courseIds } }, select: { id: true } });
        for (const c of liveCourses) await recalculateCourseStats(tx, c.id);

        const likedReviewIds = [...new Set(myLikes.map((l) => l.reviewId))];
        const likedReviews = await tx.review.findMany({ where: { id: { in: likedReviewIds } }, select: { id: true } });
        for (const r of likedReviews) {
          const likeCount = await tx.reviewLike.count({ where: { reviewId: r.id } });
          await tx.review.update({ where: { id: r.id }, data: { likeCount } });
        }

        const likedCourseReviewIds = [...new Set(myCourseLikes.map((l) => l.reviewId))];
        const likedCourseReviews = await tx.courseReview.findMany({
          where: { id: { in: likedCourseReviewIds } },
          select: { id: true },
        });
        for (const r of likedCourseReviews) {
          const likeCount = await tx.courseReviewLike.count({ where: { reviewId: r.id } });
          await tx.courseReview.update({ where: { id: r.id }, data: { likeCount } });
        }
      },
      { timeout: 30_000 },
    );
    this.guardCache?.markRevokedNow(userId);
    this.audit?.log({
      event: 'account_deleted',
      severity: 'warn',
      ip,
      userAgent,
      path: '/api/v1/me',
      detail: { deletedUserId: userId },
    });
  }
}

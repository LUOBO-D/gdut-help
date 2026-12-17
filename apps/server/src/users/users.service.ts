import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import {
  ErrorCode,
  type UpdateProfileRequest,
  type UserDataExport,
  type UserProfile,
} from '@gduthelp/shared';
import { UserGuardCacheService } from '../auth/user-guard-cache.service.js';
import { AppException } from '../common/app.exception.js';
import { recalculateCourseStats } from '../course-review/course-review.service.js';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { recalculateMerchantScore } from '../review/review.service.js';
import { SecurityAuditService } from '../security/security-audit.service.js';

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

  /** 导出当前账号的完整个人数据（JSON 备份） */
  async exportData(userId: string): Promise<UserDataExport> {
    const [user, pref, courses, exams, fitnessRecords, courseGrades, todos, moodLogs, reviews] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.userPreference.findUnique({ where: { userId } }),
      this.prisma.course.findMany({
        where: { userId },
        include: { slots: true, semester: { select: { name: true } } },
        orderBy: { createdAt: 'asc' },
        take: 200,
      }),
      this.prisma.exam.findMany({
        where: { userId },
        include: { semester: { select: { name: true } } },
        orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }],
        take: 200,
      }),
      this.prisma.fitnessRecord.findMany({
        where: { userId },
        orderBy: [{ academicYear: 'desc' }, { gradeYear: 'desc' }],
        take: 50,
      }),
      this.prisma.courseGrade.findMany({
        where: { userId },
        orderBy: [{ semesterCode: 'desc' }, { credits: 'desc' }],
        take: 500,
      }),
      this.prisma.todo.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        take: 500,
      }),
      this.prisma.moodLog.findMany({
        where: { userId },
        orderBy: { date: 'desc' },
        take: 500,
      }),
      this.prisma.review.findMany({
        where: { userId },
        include: { merchant: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);

    if (!user) throw new AppException(ErrorCode.UNAUTHORIZED, '账号不存在', HttpStatus.UNAUTHORIZED);

    return {
      exportedAt: new Date().toISOString(),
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
        const [myReviews, myLikes, myCourseReviews, myCourseLikes] = await Promise.all([
          tx.review.findMany({ where: { userId }, select: { merchantId: true } }),
          tx.reviewLike.findMany({ where: { userId }, select: { reviewId: true } }),
          tx.courseReview.findMany({ where: { userId }, select: { courseId: true } }),
          tx.courseReviewLike.findMany({ where: { userId }, select: { reviewId: true } }),
        ]);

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

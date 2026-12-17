import { Injectable } from '@nestjs/common';
import {
  ErrorCode,
  SELECTION_KINDS,
  type CourseSelectionInput,
  type CourseSelectionReminder,
  type CourseSelectionSyncRequest,
  type SelectionKind,
} from '@gduthelp/shared';
import { AppException } from '../common/app.exception.js';
import type { Prisma, CourseSelectionReminder as ReminderRow } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const toKind = (raw: string): SelectionKind =>
  (SELECTION_KINDS as readonly string[]).includes(raw) ? (raw as SelectionKind) : 'other';

const toReminder = (row: ReminderRow): CourseSelectionReminder => ({
  id: row.id,
  title: row.title,
  kind: toKind(row.kind),
  startAt: row.startAt.toISOString(),
  endAt: row.endAt ? row.endAt.toISOString() : null,
  enabled: row.enabled,
  leadMinutes: [...row.leadMinutes].sort((a, b) => b - a),
  note: row.note,
  source: row.source === 'jw' ? 'jw' : 'manual',
  createdAt: row.createdAt.toISOString(),
});

/** 每人最多保存的选课时间提醒条数 */
const MAX_REMINDERS_PER_USER = 30;

type Tx = Prisma.TransactionClient;

/** 同一个人的新增 / 同步排队执行，额度校验和写入不会被并发请求穿透 */
async function lockUser(tx: Tx, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`course-selection:${userId}`}))`;
}

const toCreateData = (userId: string, input: CourseSelectionInput) => ({
  userId,
  title: input.title,
  kind: input.kind,
  startAt: new Date(input.startAt),
  endAt: input.endAt ? new Date(input.endAt) : null,
  enabled: input.enabled,
  leadMinutes: [...new Set(input.leadMinutes)].sort((a, b) => b - a),
  note: input.note,
  source: input.source,
});

@Injectable()
export class CourseSelectionService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<CourseSelectionReminder[]> {
    const rows = await this.prisma.courseSelectionReminder.findMany({
      where: { userId },
      orderBy: [{ startAt: 'asc' }, { createdAt: 'desc' }],
    });
    return rows.map(toReminder);
  }

  async create(userId: string, input: CourseSelectionInput): Promise<CourseSelectionReminder> {
    return this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const count = await tx.courseSelectionReminder.count({ where: { userId } });
      if (count >= MAX_REMINDERS_PER_USER) {
        throw new AppException(ErrorCode.VALIDATION_FAILED, `最多保存 ${MAX_REMINDERS_PER_USER} 条选课时间提醒`);
      }
      const row = await tx.courseSelectionReminder.create({ data: toCreateData(userId, input) });
      return toReminder(row);
    });
  }

  async update(userId: string, id: string, input: CourseSelectionInput): Promise<CourseSelectionReminder> {
    const existing = await this.prisma.courseSelectionReminder.findFirst({ where: { id, userId }, select: { id: true } });
    if (!existing) throw new AppException(ErrorCode.NOT_FOUND, '选课提醒不存在', 404);
    const row = await this.prisma.courseSelectionReminder.update({
      where: { id },
      data: {
        title: input.title,
        kind: input.kind,
        startAt: new Date(input.startAt),
        endAt: input.endAt ? new Date(input.endAt) : null,
        enabled: input.enabled,
        leadMinutes: [...new Set(input.leadMinutes)].sort((a, b) => b - a),
        note: input.note,
      },
    });
    return toReminder(row);
  }

  /**
   * 从教务同步选课时间：按「标题 + 开始时间」去重后整批写入。
   * 超过额度时整批失败、一条都不写；同一批重试不会重复。
   */
  async sync(userId: string, body: CourseSelectionSyncRequest): Promise<{ added: number; total: number }> {
    return this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const existing = await tx.courseSelectionReminder.findMany({
        where: { userId },
        select: { title: true, startAt: true },
      });
      const keys = new Set(existing.map((e) => `${e.title}|${e.startAt.toISOString()}`));
      const fresh: CourseSelectionInput[] = [];
      for (const item of body.items) {
        const key = `${item.title}|${new Date(item.startAt).toISOString()}`;
        if (keys.has(key)) continue;
        keys.add(key);
        fresh.push({ ...item, source: 'jw' });
      }
      const total = existing.length + fresh.length;
      if (fresh.length > 0 && total > MAX_REMINDERS_PER_USER) {
        throw new AppException(
          ErrorCode.VALIDATION_FAILED,
          `最多保存 ${MAX_REMINDERS_PER_USER} 条选课时间提醒，本次还要新增 ${fresh.length} 条，请先删掉一些旧的`,
        );
      }
      if (fresh.length > 0) {
        await tx.courseSelectionReminder.createMany({ data: fresh.map((item) => toCreateData(userId, item)) });
      }
      return { added: fresh.length, total };
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.courseSelectionReminder.findFirst({ where: { id, userId }, select: { id: true } });
    if (!existing) throw new AppException(ErrorCode.NOT_FOUND, '选课提醒不存在', 404);
    await this.prisma.courseSelectionReminder.delete({ where: { id } });
  }
}

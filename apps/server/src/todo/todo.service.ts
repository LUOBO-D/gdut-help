import { Injectable } from '@nestjs/common';
import {
  ErrorCode,
  nextRepeatDueAt,
  reminderFireAt,
  todoInputSchema,
  type ReminderInput,
  type Todo,
  type TodoCompleteResult,
} from '@gduthelp/shared';
import type { z } from 'zod';
import { AppException } from '../common/app.exception.js';
import type { Prisma, Reminder, Todo as TodoRow } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

type TodoData = z.output<typeof todoInputSchema>;
type Tx = Prisma.TransactionClient;

/** 提醒时间已经过去超过这么久就不再创建 */
const PAST_GRACE_MS = 60_000;
/** 已完成的待办在列表里保留几天 */
const DONE_KEEP_DAYS = 7;
const MAX_ACTIVE_TODOS_PER_USER = 500;
/** 列表里最多带多少条最近 7 天完成的待办 */
const MAX_RECENT_DONE = 200;

/** 列表顺序：截止时间早的在前，没有截止时间的排最后；同样时按创建时间 */
function compareTodoRows(a: TodoRow, b: TodoRow): number {
  const ad = a.dueAt?.getTime();
  const bd = b.dueAt?.getTime();
  if (ad !== bd) {
    if (ad === undefined) return 1;
    if (bd === undefined) return -1;
    return ad - bd;
  }
  return a.createdAt.getTime() - b.createdAt.getTime();
}

const toTodo = (t: TodoRow & { reminders: Reminder[] }): Todo => ({
  id: t.id,
  title: t.title,
  note: t.note,
  dueAt: t.dueAt?.toISOString() ?? null,
  priority: t.priority,
  repeat: t.repeat,
  completedAt: t.completedAt?.toISOString() ?? null,
  createdAt: t.createdAt.toISOString(),
  reminders: t.reminders
    .map((r) => ({ id: r.id, offsetMinutes: r.offsetMinutes, fireAt: r.fireAt.toISOString(), status: r.status }))
    .sort((a, b) => a.fireAt.localeCompare(b.fireAt)),
});

@Injectable()
export class TodoService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 未完成的全部 + 最近 7 天完成的（最多 MAX_RECENT_DONE 条）。
   * 未完成的数量已由新建时的上限约束，这里不再截断，避免超过 300 条时列表里少几条。
   */
  async list(userId: string): Promise<Todo[]> {
    const since = new Date(Date.now() - DONE_KEEP_DAYS * 24 * 3600_000);
    const [active, recentDone] = await Promise.all([
      this.prisma.todo.findMany({ where: { userId, completedAt: null }, include: { reminders: true } }),
      this.prisma.todo.findMany({
        where: { userId, completedAt: { gte: since } },
        include: { reminders: true },
        orderBy: { completedAt: 'desc' },
        take: MAX_RECENT_DONE,
      }),
    ]);
    return [...active, ...recentDone].sort(compareTodoRows).map(toTodo);
  }

  async create(userId: string, data: TodoData): Promise<Todo> {
    const activeCount = await this.prisma.todo.count({ where: { userId, completedAt: null } });
    if (activeCount >= MAX_ACTIVE_TODOS_PER_USER) {
      throw new AppException(ErrorCode.VALIDATION_FAILED, `未完成待办最多保留 ${MAX_ACTIVE_TODOS_PER_USER} 条，请先清理已完成或过期项`);
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const todo = await tx.todo.create({ data: { userId, ...this.fields(data) } });
      await this.rebuildReminders(tx, todo, data.reminders);
      return tx.todo.findUniqueOrThrow({ where: { id: todo.id }, include: { reminders: true } });
    });
    return toTodo(row);
  }

  async update(userId: string, id: string, data: TodoData): Promise<Todo> {
    await this.owned(userId, id);
    const row = await this.prisma.$transaction(async (tx) => {
      const todo = await tx.todo.update({ where: { id }, data: this.fields(data) });
      await this.rebuildReminders(tx, todo, data.reminders);
      return tx.todo.findUniqueOrThrow({ where: { id }, include: { reminders: true } });
    });
    return toTodo(row);
  }

  async setCompleted(userId: string, id: string, completed: boolean): Promise<TodoCompleteResult> {
    await this.owned(userId, id);
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      // 条件更新：只有真正把它从「未完成」改成「完成」的那个请求才继续生成后继，两端同时点完成也只会生成一个
      const transition = await tx.todo.updateMany({
        where: { id, userId, completedAt: completed ? null : { not: null } },
        data: { completedAt: completed ? now : null },
      });
      if (completed) {
        await tx.reminder.updateMany({ where: { todoId: id, status: 'pending' }, data: { status: 'cancelled' } });
      } else {
        // 重新打开时，恢复还没到时间的提醒
        await tx.reminder.updateMany({
          where: { todoId: id, status: 'cancelled', fireAt: { gt: now } },
          data: { status: 'pending' },
        });
      }

      // 重复待办从未完成→完成时，滚动生成下一次实例并继承提醒设置。
      // 同一期最多一个后继（previous_id 唯一）：完成→重开→再完成时复用已有后继，保留用户对它做过的修改
      let nextTodo: Todo | null = null;
      const prev = await tx.todo.findUniqueOrThrow({ where: { id }, include: { reminders: true } });
      if (completed && transition.count > 0 && prev.repeat !== 'none') {
        const existingNext = await tx.todo.findUnique({ where: { previousId: id }, include: { reminders: true } });
        if (existingNext) {
          const row = await tx.todo.findUniqueOrThrow({ where: { id }, include: { reminders: true } });
          return { ...toTodo(row), nextTodo: toTodo(existingNext) };
        }
        const nextDue = nextRepeatDueAt(prev.dueAt, prev.repeat, now);
        const created = await tx.todo.create({
          data: {
            userId,
            title: prev.title,
            note: prev.note,
            dueAt: nextDue,
            priority: prev.priority,
            repeat: prev.repeat,
            previousId: id,
          },
        });
        const specs: ReminderInput[] = [];
        const deltaMs = prev.dueAt && nextDue ? nextDue.getTime() - prev.dueAt.getTime() : 0;
        for (const r of prev.reminders) {
          if (r.offsetMinutes !== null) {
            if (nextDue) specs.push({ offsetMinutes: r.offsetMinutes });
          } else if (deltaMs > 0) {
            specs.push({ at: new Date(r.fireAt.getTime() + deltaMs).toISOString() });
          }
        }
        if (specs.length) await this.rebuildReminders(tx, created, specs);
        const nextRow = await tx.todo.findUniqueOrThrow({ where: { id: created.id }, include: { reminders: true } });
        nextTodo = toTodo(nextRow);
      }

      const row = await tx.todo.findUniqueOrThrow({ where: { id }, include: { reminders: true } });
      return { ...toTodo(row), nextTodo };
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.owned(userId, id);
    await this.prisma.todo.delete({ where: { id } });
  }

  private fields(data: TodoData) {
    return {
      title: data.title,
      note: data.note ?? null,
      dueAt: data.dueAt ? new Date(data.dueAt) : null,
      priority: data.priority,
      repeat: data.repeat,
    };
  }

  /**
   * 按新的设置重建提醒：删除未发送的，保留已发送的作为记录。
   * 已发送过的时间点不会重复创建，所以修改待办的其他内容不会导致重复提醒。
   */
  private async rebuildReminders(tx: Tx, todo: TodoRow, specs: TodoData['reminders']) {
    await tx.reminder.deleteMany({ where: { todoId: todo.id, status: { in: ['pending', 'cancelled'] } } });
    const sent = await tx.reminder.findMany({ where: { todoId: todo.id, status: 'sent' }, select: { fireAt: true } });
    const taken = new Set(sent.map((r) => r.fireAt.getTime()));
    const dueAt = todo.dueAt?.toISOString() ?? null;
    const earliest = Date.now() - PAST_GRACE_MS;

    for (const spec of specs) {
      const fireAt = reminderFireAt(spec, dueAt);
      if (!fireAt || fireAt.getTime() < earliest || taken.has(fireAt.getTime())) continue;
      taken.add(fireAt.getTime());
      await tx.reminder.create({
        data: {
          todoId: todo.id,
          userId: todo.userId,
          offsetMinutes: 'offsetMinutes' in spec ? spec.offsetMinutes : null,
          fireAt,
          status: todo.completedAt ? 'cancelled' : 'pending',
        },
      });
    }
  }

  private async owned(userId: string, id: string) {
    const t = await this.prisma.todo.findFirst({ where: { id, userId }, select: { id: true } });
    if (!t) throw new AppException(ErrorCode.NOT_FOUND, '待办不存在', 404);
  }
}

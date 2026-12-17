import { Injectable, Logger } from '@nestjs/common';
import type { AppNotification, DeliveryResult, NotificationPage } from '@gduthelp/shared';
import type { Notification, Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PushService } from './push.service.js';

export interface NotifyInput {
  title: string;
  body: string;
  link?: string;
  /** 同一 tag 的通知在手机上会合并成一条 */
  tag?: string;
}

const toDto = (n: Notification): AppNotification => ({
  id: n.id,
  title: n.title,
  body: n.body,
  link: n.link,
  readAt: n.readAt?.toISOString() ?? null,
  createdAt: n.createdAt.toISOString(),
});

/**
 * 业务方的「认领」：在写站内信的同一事务里执行（例如把提醒从 pending 改成 sent、插入去重日志）。
 * 返回 false 表示已被别的实例或上一轮处理过，这次不再发送。
 */
export type NotifyClaim = (tx: Prisma.TransactionClient) => Promise<boolean>;

const NO_DELIVERY: DeliveryResult = { push: { sent: 0, failed: 0, removed: 0 }, email: 'skipped' };

/**
 * 统一的通知出口：先写站内通知，提交后再尝试浏览器推送和邮件。
 * 推送和邮件失败只记录日志，不影响站内通知，也不会让调用方误以为没发出去而重发。
 */
@Injectable()
export class NotifyService {
  private readonly logger = new Logger(NotifyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly mail: MailService,
  ) {}

  async notify(userId: string, input: NotifyInput): Promise<DeliveryResult> {
    return (await this.deliver(userId, input)) ?? NO_DELIVERY;
  }

  /**
   * 带认领的通知：认领和站内信在同一事务里提交，要么都成功、要么都不写（下一轮会重试），
   * 不会出现「去重日志写了但站内信没写」的漏发，也不会因外部通道失败而重复写站内信。
   * 认领失败（已处理过）时返回 null。
   */
  async notifyOnce(userId: string, input: NotifyInput, claim: NotifyClaim): Promise<DeliveryResult | null> {
    return this.deliver(userId, input, claim);
  }

  private async deliver(userId: string, input: NotifyInput, claim?: NotifyClaim): Promise<DeliveryResult | null> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, remindByEmail: true } });
    if (!user) return claim ? null : NO_DELIVERY;

    const written = await this.prisma.$transaction(async (tx) => {
      if (claim && !(await claim(tx))) return false;
      await tx.notification.create({
        data: { userId, title: input.title, body: input.body, link: input.link ?? null },
      });
      return true;
    });
    if (!written) return null;

    const [push, email] = await Promise.all([
      this.push
        .sendToUser(userId, { title: input.title, body: input.body, link: input.link, tag: input.tag })
        .catch((err: unknown) => {
          this.logger.warn(`浏览器推送失败：${err instanceof Error ? err.message : String(err)}`);
          return { sent: 0, failed: 1, removed: 0 };
        }),
      user.remindByEmail
        ? this.mail
            .sendReminder(user.email, input.title, input.body, input.link ?? null)
            .then(() => 'sent' as const)
            .catch((err: unknown) => {
              this.logger.warn(`提醒邮件发送失败：${err instanceof Error ? err.message : String(err)}`);
              return 'failed' as const;
            })
        : Promise.resolve('skipped' as const),
    ]);
    return { push, email };
  }

  async list(userId: string): Promise<NotificationPage> {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items: items.map(toDto), unread };
  }

  async markRead(userId: string, ids?: string[]): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
  }
}

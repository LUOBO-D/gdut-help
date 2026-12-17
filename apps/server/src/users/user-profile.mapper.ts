import type { UserProfile } from '@gduthelp/shared';
import type { User } from '../generated/prisma/client.js';

/**
 * 数据库用户行 → 对外的个人资料。纯映射，不依赖任何服务；
 * 认证模块和用户模块都从这里引用，避免 auth 反向依赖 users.service。
 */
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

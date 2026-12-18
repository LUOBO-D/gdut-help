import { createHash } from 'node:crypto';

export interface NamedUser {
  id: string;
  nickname: string;
  email: string;
}

/** 没改过昵称时，昵称就是注册时的邮箱前缀（见 auth.service），往往就是学号 */
export function hasDefaultNickname(user: Pick<NamedUser, 'nickname' | 'email'>): boolean {
  const local = (user.email.split('@')[0] ?? '').slice(0, 20).toLowerCase();
  const nickname = user.nickname.trim().toLowerCase();
  return nickname === '' || nickname === local;
}

/**
 * 全校榜上显示的名字。默认昵称不直接露出来，换成「广工同学 #1234」：
 * 编号由用户 id 算出，同一个人每次都一样，大家能分清是不是同一个人，但反推不出是谁。
 */
export function publicNickname(user: NamedUser): string {
  if (!hasDefaultNickname(user)) return user.nickname;
  const tag = Number.parseInt(createHash('sha256').update(user.id).digest('hex').slice(0, 8), 16) % 10_000;
  return `广工同学 #${String(tag).padStart(4, '0')}`;
}

import type { ComponentType, SVGProps } from 'react';
import { BookOpenIcon, BowlIcon, CompassIcon, SunIcon, UserIcon } from '../components/icons';

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
  /** 除主路径外也归属该导航支柱的子路由前缀（用于高亮当前主分类） */
  aliases?: readonly string[];
}

/**
 * 底部标签栏（手机）/ 侧边栏（电脑）四个入口，从左到右是同一片天的四个方向：
 * - 今天：每日总览（天气、提醒、接下来的课、待办、餐食推荐、心情）；待办整页从这里进
 * - 学业：课表 · 考试 · 成绩（绩点与体测）· 选课 · 校历
 * - 校园：3D 校园地图导航 · 空教室自习 · 广工百宝箱 · 课间小游戏
 * - 吃什么：每日随机餐食推荐 · 口碑榜 · 共享商家库
 */
export const TABS: NavItem[] = [
  { to: '/', label: '今天', icon: SunIcon, aliases: ['/todo'] },
  { to: '/study', label: '学业', icon: BookOpenIcon, aliases: ['/timetable', '/scores', '/fitness'] },
  { to: '/campus', label: '校园', icon: CompassIcon, aliases: ['/map', '/games'] },
  { to: '/food', label: '吃什么', icon: BowlIcon, aliases: ['/ranking'] },
];

export const ME: NavItem = { to: '/me', label: '我的', icon: UserIcon, aliases: ['/admin'] };

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.to === '/') {
    if (pathname === '/') return true;
  } else if (pathname === item.to || pathname.startsWith(`${item.to}/`)) {
    return true;
  }
  return Boolean(item.aliases?.some((p) => pathname === p || pathname.startsWith(`${p}/`)));
}

/** 当前路径在导航中的序号，「我的」排在最后 */
export function navIndex(pathname: string): number {
  const all = [...TABS, ME];
  const i = all.findIndex((item) => isNavItemActive(item, pathname));
  return i === -1 ? 0 : i;
}

/**
 * 天空朝向：「今天」是 0（天空保持原样），往右每个入口多转一点，「吃什么」是 1，「我的」再往右一点。
 * 只往一个方向转：太阳在右上方，往右转时它慢慢移向中间，但不会移到标题后面。
 */
export function navPan(pathname: string): number {
  return Math.min(1.25, navIndex(pathname) / (TABS.length - 1));
}

function depth(pathname: string): number {
  return pathname.split('/').filter(Boolean).length;
}

/** 页面切换方向：1 = 新页面从右边进来，-1 = 从左边进来，0 = 原地淡入 */
export function navDirection(from: string, to: string): -1 | 0 | 1 {
  if (from === to) return 0;
  const a = navIndex(from);
  const b = navIndex(to);
  if (a !== b) return b > a ? 1 : -1;
  const da = depth(from);
  const db = depth(to);
  if (da === db) return 0;
  return db > da ? 1 : -1;
}

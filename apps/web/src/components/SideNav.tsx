import { dayOffset } from '@gduthelp/shared';
import { motion } from 'motion/react';
import { Link, useLocation } from 'react-router';
import { isNavItemActive, ME, TABS, type NavItem } from '../app/nav';
import { useTodos } from '../lib/queries';
import { useNow } from '../lib/use-now';
import { useHtmlTimePhase } from '../lib/use-time-phase';
import { spring } from '../motion/presets';
import { MoonIcon } from './icons';

/** 电脑端（≥1280px）左侧导航：和手机底栏同样的四个入口 + 「我的」 */
export function SideNav() {
  const { pathname } = useLocation();
  const { data: todos = [] } = useTodos();
  const now = useNow(60_000);
  const night = useHtmlTimePhase() === 'night';
  const urgentCount = todos.filter((t) => !t.completedAt && t.dueAt && dayOffset(new Date(t.dueAt), now) <= 0).length;

  return (
    <nav aria-label="主导航" className="fixed inset-y-4 left-4 z-40 hidden w-56 xl:block">
      <div className="dock-surface flex h-full flex-col rounded-[28px] p-3">
        <div className="px-3 pb-7 pt-3">
          <p className="text-headline font-bold tracking-tight">YouHelp</p>
          <p className="mt-0.5 text-micro text-fg-muted">广工校园生活助手</p>
        </div>
        <ul className="flex flex-1 flex-col gap-0.5">
          {TABS.map((item, idx) => (
            <SideNavLink
              key={item.to}
              item={idx === 0 && night ? { ...item, icon: MoonIcon } : item}
              isActive={isNavItemActive(item, pathname)}
              shortcut={String(idx + 1)}
              badge={item.to === '/' && urgentCount > 0 ? urgentCount : undefined}
            />
          ))}
        </ul>
        <div className="border-t border-hairline pt-2">
          <ul>
            <SideNavLink item={ME} isActive={isNavItemActive(ME, pathname)} shortcut="0" />
          </ul>
          <p className="mt-2 px-3 text-micro text-fg-subtle">快捷键：1–{TABS.length} 切页 · N 新建待办</p>
        </div>
      </div>
    </nav>
  );
}

function SideNavLink({
  item: { to, label, icon: Icon },
  isActive,
  shortcut,
  badge,
}: {
  item: NavItem;
  isActive: boolean;
  shortcut: string;
  badge?: number;
}) {
  return (
    <li>
      <Link
        to={to}
        aria-current={isActive ? 'page' : undefined}
        className="group relative flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-group"
      >
        {isActive && (
          <motion.span
            layoutId="side-indicator"
            className="absolute inset-0 rounded-2xl bg-[var(--seg-active)] shadow-[0_1px_2px_rgb(0_0_0/0.06)]"
            transition={spring.snappy}
          />
        )}
        <span className={`relative ${isActive ? 'text-fg' : 'text-fg-muted group-hover:text-fg'}`}>
          <Icon size={20} strokeWidth={isActive ? 2.2 : 1.8} />
        </span>
        <span className={`relative flex-1 text-callout ${isActive ? 'font-semibold text-fg' : 'text-fg-muted group-hover:text-fg'}`}>
          {label}
        </span>
        {badge !== undefined ? (
          <span className="num relative rounded-full bg-danger px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
            {badge}
          </span>
        ) : (
          <kbd className="num relative text-[11px] text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100">
            {shortcut}
          </kbd>
        )}
      </Link>
    </li>
  );
}

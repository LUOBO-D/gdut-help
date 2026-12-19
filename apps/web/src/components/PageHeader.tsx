import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronLeftIcon } from './icons';

interface PageHeaderProps {
  title: ReactNode;
  /** 标题上方的一行小字（学期、日期、校区） */
  eyebrow?: ReactNode;
  /** 标题下方的说明，最多两行，不再被截成「…」 */
  subtitle?: ReactNode;
  /** 右上角操作：用 HeaderButton，最多三个 */
  action?: ReactNode;
  /** 子页面的返回链接，如 { to: '/', label: '今天' } */
  back?: { to: string; label: string };
  /** 放在大标题右边的小控件（如小游戏的「排位赛 / 每日挑战」），标题要短 */
  titleAside?: ReactNode;
}

/**
 * 页头：写在天空上。上面一行小字 + 右上角图标按钮，下面一个大标题。
 * 字号阶梯见 index.css 的 @theme（text-display / text-label …）。
 */
export function PageHeader({ title, eyebrow, subtitle, action, back, titleAside }: PageHeaderProps) {
  return (
    <header className="pt-1">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <div className="min-w-0">
          {back ? (
            <Link
              to={back.to}
              className="-ml-2 inline-flex items-center gap-0.5 rounded-lg py-1.5 pr-2 text-callout font-medium text-fg-muted transition-colors hover:text-fg"
            >
              <ChevronLeftIcon size={18} />
              {back.label}
            </Link>
          ) : eyebrow ? (
            <p className="truncate text-label text-fg-muted">{eyebrow}</p>
          ) : null}
        </div>
        {action && <div className="-mr-2 flex shrink-0 items-center gap-0.5">{action}</div>}
      </div>
      {titleAside ? (
        <div className="mt-1 flex items-center justify-between gap-3">
          <h1 className="min-w-0 text-display text-balance">{title}</h1>
          <div className="shrink-0">{titleAside}</div>
        </div>
      ) : (
        <h1 className="mt-1 text-display text-balance">{title}</h1>
      )}
      {back && eyebrow && <p className="mt-1 text-label text-fg-muted">{eyebrow}</p>}
      {subtitle && <p className="mt-1.5 line-clamp-2 max-w-prose text-caption text-fg-muted">{subtitle}</p>}
    </header>
  );
}

type HeaderButtonProps = {
  /** 读屏和悬停提示用的名字（必填，因为按钮里只有图标） */
  label: string;
  children: ReactNode;
  /** accent：主要操作（如「添加」），图标用强调色 */
  tone?: 'default' | 'accent';
  /** 右上角红点数字 */
  badge?: number;
  to?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>;

/** 页头右上角的图标按钮：不再是一颗颗玻璃胶囊，只在按下 / 悬停时出现底色 */
export function HeaderButton({ label, children, tone = 'default', badge, to, className = '', ...rest }: HeaderButtonProps) {
  const cls = `relative grid size-10 shrink-0 place-items-center rounded-xl transition-colors hover:bg-group active:bg-group ${
    tone === 'accent' ? 'text-accent' : 'text-fg'
  } ${className}`;
  const dot =
    badge && badge > 0 ? (
      <span className="num absolute right-0.5 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10.5px] font-semibold leading-none text-white">
        {badge > 99 ? '99+' : badge}
      </span>
    ) : null;
  if (to) {
    return (
      <Link to={to} aria-label={label} title={label} className={cls}>
        {children}
        {dot}
      </Link>
    );
  }
  return (
    <button type="button" aria-label={label} title={label} className={cls} {...rest}>
      {children}
      {dot}
    </button>
  );
}

import type { ReactNode } from 'react';

/**
 * 成绩 / 选课分页共用的几样小零件（「天光」：墨色选中、细进度条、一行提示）。
 * 只在 features/scores 与 features/study 的选课评价里用。
 */

/** 可单选 / 多选的小按钮：选中是墨色实底，不用橙色 */
export function InkChip({
  active,
  onClick,
  children,
  className = '',
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-9 items-center justify-center rounded-full px-3.5 text-caption transition-colors ${
        active ? 'bg-fg font-semibold text-fg-inverse' : 'bg-group text-fg-muted hover:text-fg'
      } ${className}`}
    >
      {children}
    </button>
  );
}

/**
 * 细进度条：底是细线色，只有「当前进度」上色（默认墨色）。
 * 用 scaleX 而不是 width，动画只动 transform。
 */
export function Meter({
  value,
  tone = 'ink',
  className = '',
  label,
}: {
  /** 0–100 */
  value: number;
  tone?: 'ink' | 'accent' | 'danger' | 'muted';
  className?: string;
  /** 给读屏的说明 */
  label?: string;
}) {
  const pct = Math.min(100, Math.max(0, value));
  const fill =
    tone === 'accent' ? 'bg-accent' : tone === 'danger' ? 'bg-danger' : tone === 'muted' ? 'bg-fg-subtle' : 'bg-fg';
  return (
    <div
      className={`relative h-1 w-full overflow-hidden rounded-full bg-hairline ${className}`}
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuenow={label ? Math.round(pct) : undefined}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
    >
      <div
        className={`absolute inset-0 origin-left rounded-full transition-transform duration-500 ease-out ${fill}`}
        style={{ transform: `scaleX(${pct / 100})` }}
      />
    </div>
  );
}

/** 小圆点：表示状态（达标 / 未达标 / 待审核），少量使用 */
export function Dot({ tone }: { tone: 'ok' | 'warn' | 'bad' | 'muted' | 'ink' }) {
  const cls =
    tone === 'ok'
      ? 'bg-emerald-500'
      : tone === 'warn'
        ? 'bg-amber-500'
        : tone === 'bad'
          ? 'bg-danger'
          : tone === 'ink'
            ? 'bg-fg'
            : 'bg-fg-subtle';
  return <span className={`inline-block size-1.5 shrink-0 rounded-full ${cls}`} aria-hidden />;
}

/** 一行提示（同步失败、需要登录等）：小圆点 + 一句话 + 可选的文字操作，不用彩色实底 */
export function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-caption text-fg-muted">
      <span className="mt-[6px]">
        <Dot tone="warn" />
      </span>
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </p>
  );
}

/** 文字操作（橙色链接） */
export function TextAction({
  onClick,
  children,
  disabled,
  className = '',
}: {
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`shrink-0 text-caption font-medium text-accent transition-opacity hover:opacity-80 disabled:opacity-45 ${className}`}
    >
      {children}
    </button>
  );
}

/** 表单里的小标题（和 Field 的标签同一级） */
export function FormLabel({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 text-callout text-fg-muted">{children}</p>;
}

/** 电脑上两栏：左窄右宽；手机上一列 */
export const TWO_COL = 'space-y-7 xl:grid xl:grid-cols-12 xl:items-start xl:gap-x-10 xl:space-y-0';
export const COL_LEFT = 'space-y-7 xl:col-span-5';
export const COL_RIGHT = 'space-y-7 xl:col-span-7';

/** 主角大数字 */
export const HERO_NUM = 'num text-[52px] font-[250] leading-[52px] tracking-[-0.05em]';

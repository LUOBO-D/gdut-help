import type { ReactNode, SVGProps } from 'react';

/**
 * 安静的筛选小块：选中是墨色实底（text-fg 反白），没选中是分组底色。
 * 用在场景筛选、标签多选这类「可以选好几个」的地方；单选二级切换用 components/TextTabs 的 Segmented。
 */
export function QuietChip({
  active,
  onClick,
  children,
  tone = 'ink',
  className = '',
  ...rest
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  /** danger：选中时用危险色（忌口） */
  tone?: 'ink' | 'danger';
  className?: string;
  'aria-label'?: string;
}) {
  const on = tone === 'danger' ? 'bg-danger text-fg-inverse' : 'bg-fg text-fg-inverse';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-caption font-medium transition-colors ${
        active ? on : 'bg-group text-fg-muted hover:bg-[var(--group-bg-hover)] hover:text-fg'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

/** 偏好（滑杆）：与 components/icons.tsx 同规格，24 网格、1.8 线宽、圆头 */
export function SlidersIcon({ size = 24, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  );
}

/** 换一批（循环箭头） */
export function RefreshIcon({ size = 24, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
      <path d="M20 20v-4h-4" />
    </svg>
  );
}

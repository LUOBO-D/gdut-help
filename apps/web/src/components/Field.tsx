import type { ReactNode } from 'react';

/** 表单项：标签 + 控件 + 可选的说明 */
export function Field({
  label,
  hint,
  className = '',
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-callout text-fg-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-caption text-fg-subtle">{hint}</span>}
    </label>
  );
}

/** 一组可单选/多选的小圆角按钮：没选是安静的分组底色，选中是墨色 */
export function Chip({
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
      className={`rounded-full px-3.5 py-1.5 text-callout transition-colors ${
        active ? 'bg-fg font-medium text-fg-inverse' : 'bg-group text-fg-muted hover:text-fg'
      } ${className}`}
    >
      {children}
    </button>
  );
}

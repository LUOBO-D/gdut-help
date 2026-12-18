import { motion, type HTMLMotionProps } from 'motion/react';
import type { ReactNode } from 'react';
import { pressable } from '../motion/presets';

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  children?: ReactNode;
  /** primary：每屏最多一个的主要操作；ghost：安静的次要操作 */
  variant?: 'primary' | 'ghost';
  loading?: boolean;
}

export function Button({ variant = 'primary', loading = false, disabled, className = '', children, ...rest }: ButtonProps) {
  const base =
    'inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-semibold transition-[opacity,background-color] disabled:cursor-not-allowed disabled:opacity-45';
  // 调用方给了文字颜色（如「删除」的 text-danger）就用调用方的，不再被默认的 text-fg 盖住
  const ownText = /(^|\s)text-(danger|accent|fg-muted|fg-subtle|emerald-\d+|red-\d+)(\s|$)/.test(className);
  const look =
    variant === 'primary'
      ? 'bg-accent text-accent-fg shadow-[0_10px_24px_-12px_var(--accent)]'
      : `bg-group ${ownText ? '' : 'text-fg'} hover:bg-[var(--group-bg-hover)]`;
  return (
    <motion.button
      type="button"
      className={`${base} ${look} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...(disabled || loading ? {} : pressable)}
      {...rest}
    >
      {loading ? <Spinner /> : null}
      {children}
    </motion.button>
  );
}

function Spinner() {
  return (
    <span
      className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
      aria-hidden="true"
    />
  );
}

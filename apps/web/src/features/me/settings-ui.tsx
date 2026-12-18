import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRightIcon } from '../../components/icons';
import { spring } from '../../motion/presets';

/**
 * 「我的」页里的设置行（docs/design-system.md「天光」）：
 * 左边名字 + 一行小字说明，右边当前值 / 开关 / ›；行与行之间由外层 ROW_LIST 画细线。
 */

function RowText({ title, description, danger }: { title: ReactNode; description?: ReactNode; danger?: boolean }) {
  return (
    <span className="min-w-0 flex-1">
      <span className={`block text-body ${danger ? 'font-medium text-danger' : ''}`}>{title}</span>
      {description && <span className="mt-0.5 block text-caption text-fg-muted">{description}</span>}
    </span>
  );
}

const ROW = 'flex min-h-14 w-full items-center gap-3 py-3 text-left';
const PRESS = 'transition-opacity active:opacity-60 disabled:cursor-not-allowed disabled:opacity-45';

interface SettingsRowProps {
  title: ReactNode;
  description?: ReactNode;
  /** 右侧的当前值或动作字（如「大学城校区」「检查更新」） */
  value?: ReactNode;
  /** value 是动作字时用强调色 */
  action?: boolean;
  to?: string;
  onClick?: () => void;
  /** 右侧不显示 › */
  noChevron?: boolean;
  danger?: boolean;
  loading?: boolean;
  disabled?: boolean;
  /** 右侧放自定义控件（选择器等） */
  control?: ReactNode;
}

/** 一行设置：可以是链接、按钮，或只是展示（再配一个右侧控件） */
export function SettingsRow({
  title,
  description,
  value,
  action,
  to,
  onClick,
  noChevron,
  danger,
  loading,
  disabled,
  control,
}: SettingsRowProps) {
  const right = (
    <>
      {loading ? (
        <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent text-fg-muted" aria-hidden />
      ) : value != null && value !== false ? (
        <span className={`max-w-[46%] shrink-0 truncate text-right text-callout ${action ? 'font-medium text-accent' : 'text-fg-muted'}`}>
          {value}
        </span>
      ) : null}
      {control}
      {(to || onClick) && !noChevron && !action && <ChevronRightIcon size={16} className="-mr-1 shrink-0 text-fg-subtle" />}
    </>
  );
  const body = (
    <>
      <RowText title={title} description={description} danger={danger} />
      {right}
    </>
  );
  if (to) {
    return (
      <li>
        <Link to={to} className={`${ROW} ${PRESS}`}>
          {body}
        </Link>
      </li>
    );
  }
  if (onClick) {
    return (
      <li>
        <button type="button" onClick={onClick} disabled={disabled || loading} aria-busy={loading || undefined} className={`${ROW} ${PRESS}`}>
          {body}
        </button>
      </li>
    );
  }
  return <li className={ROW}>{body}</li>;
}

/** 开关行：选中是墨色（不是橙色），点整行都能切换 */
export function ToggleRow({
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  title: ReactNode;
  description?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`${ROW} ${PRESS}`}
      >
        <RowText title={title} description={description} />
        <InkSwitch checked={checked} />
      </button>
    </li>
  );
}

/** 开关的外观（不带按钮语义，由外层按钮负责） */
export function InkSwitch({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-[30px] w-[50px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-200 ${
        checked ? 'justify-end bg-fg' : 'justify-start bg-fg/15'
      }`}
    >
      <motion.span
        layout
        transition={spring.snappy}
        className={`size-6 rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.25)] ${checked ? 'bg-fg-inverse' : 'bg-white'}`}
      />
    </span>
  );
}

/** 小号单选组：选中的一格浮起来（墨色字 + 选中底），用在画质、时段、字号等 */
export function OptionGroup<T extends string | number>({
  value,
  options,
  onChange,
  label,
  layoutId,
  className = '',
}: {
  value: T | null;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  label: string;
  layoutId: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex w-full items-center gap-0.5 rounded-[12px] bg-group p-[3px] ${className}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`relative h-8 min-w-0 flex-1 whitespace-nowrap rounded-[9px] px-2 text-[13px] leading-none transition-colors ${
              active ? 'font-semibold text-fg' : 'font-medium text-fg-muted hover:text-fg'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={spring.snappy}
                className="absolute inset-0 rounded-[9px] bg-[var(--seg-active)] shadow-[0_1px_2px_rgb(0_0_0/0.08),0_4px_12px_-6px_rgb(0_0_0/0.2)]"
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 行下面挂一块控件（选择器、滑块）：和上面的行算同一项，不再画细线 */
export function RowBlock({ title, description, aside, children }: { title: ReactNode; description?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <RowText title={title} description={description} />
        {aside && <div className="shrink-0 pt-0.5">{aside}</div>}
      </div>
      <div className="mt-2.5">{children}</div>
    </li>
  );
}

/** 分区底下的一行补充说明 */
export function Footnote({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`mt-2 text-caption text-fg-subtle ${className}`}>{children}</p>;
}

/** 状态小圆点 */
export function StatusDot({ tone }: { tone: 'ok' | 'warn' | 'off' | 'bad' }) {
  const cls = tone === 'ok' ? 'bg-emerald-500' : tone === 'warn' ? 'bg-amber-500' : tone === 'bad' ? 'bg-danger' : 'bg-fg-subtle';
  return <span className={`inline-block size-1.5 shrink-0 rounded-full ${cls}`} aria-hidden />;
}

/** 弹层里的小标题 */
export function SheetHeading({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-2">
      <h3 className="text-label text-fg-muted">{children}</h3>
      {aside}
    </div>
  );
}

/** 弹层 / 分区里的安静文字按钮；danger 用红字，不做红色实底 */
export function TextButton({
  children,
  onClick,
  tone = 'muted',
  disabled,
  type = 'button',
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: 'muted' | 'accent' | 'danger';
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  const color = tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : 'text-fg-muted hover:text-fg';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`-mx-1.5 rounded-lg px-1.5 py-1.5 text-callout font-medium transition-opacity hover:opacity-80 disabled:opacity-45 ${color} ${className}`}
    >
      {children}
    </button>
  );
}

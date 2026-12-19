import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { spring } from '../motion/presets';

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  /** 右上角的小数字（如待考场次）；0 / null 不显示 */
  badge?: number | null;
}

interface TabsProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  /** 同一页里唯一的 layoutId，指示条靠它滑动 */
  layoutId: string;
  /** 给读屏用的名字 */
  label: string;
  className?: string;
}

/**
 * 页面一级分页：文字 + 下划线（「课表 考试 成绩」）。写在天空上，不再用胶囊套胶囊。
 * 太多时横向滚动，手机上贴满屏宽。
 */
export function TextTabs<T extends string>({ items, value, onChange, layoutId, label, className = '' }: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`no-scrollbar -mx-4 flex gap-6 overflow-x-auto border-b border-hairline px-4 xl:mx-0 xl:px-0 ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative shrink-0 whitespace-nowrap pb-2.5 pt-1 text-[16px] font-semibold leading-6 transition-colors ${
              active ? 'text-fg' : 'text-fg-muted hover:text-fg'
            }`}
          >
            {item.label}
            {item.badge ? (
              <sup className="num ml-0.5 text-[10px] font-semibold leading-none text-accent">{item.badge}</sup>
            ) : null}
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={spring.snappy}
                className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-fg"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 二级切换：小号分段控件（「按天 / 整周」「绩点 / 学分」）。底色是安静的分组色，选中的一格浮起来。
 */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  layoutId,
  label,
  className = '',
  stretch = false,
  onSky = false,
}: TabsProps<T> & {
  stretch?: boolean;
  /** 直接放在天空上（页头里）：底色更实一点，太阳、月亮从后面经过时字也看得清 */
  onSky?: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`${stretch ? 'flex w-full' : 'inline-flex'} items-center gap-0.5 rounded-[12px] p-[3px] ${
        onSky ? 'bg-[var(--dock-bg)] shadow-[inset_0_0_0_0.5px_var(--hairline)]' : 'bg-group'
      } ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative h-8 whitespace-nowrap rounded-[9px] px-3 text-[13px] leading-none transition-colors ${
              stretch ? 'flex-1' : ''
            } ${active ? 'font-semibold text-fg' : 'font-medium text-fg-muted hover:text-fg'}`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={spring.snappy}
                className="absolute inset-0 rounded-[9px] bg-[var(--seg-active)] shadow-[0_1px_2px_rgb(0_0_0/0.08),0_4px_12px_-6px_rgb(0_0_0/0.2)]"
              />
            )}
            <span className="relative">
              {item.label}
              {item.badge ? <span className="num ml-1 text-[10px] font-semibold text-accent">{item.badge}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

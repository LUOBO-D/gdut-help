import type { InputHTMLAttributes } from 'react';
import { formatPickerValue } from '../lib/picker-format';
import { CalendarIcon, ClockIcon, XIcon } from './icons';

interface DateTimeFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  type?: 'datetime-local' | 'date' | 'time';
  placeholder?: string;
  /** 有值时右侧显示清除按钮 */
  clearable?: boolean;
}

/**
 * 日期 / 时间选择：显示成「12月19日 周六 20:00」这样好读的一行，点一下弹出系统自带的选择器。
 * 系统输入框透明地盖在上面接收点击，所以手机上的滚轮选择器、读屏都照常工作。
 */
export function DateTimeField({
  value,
  onChange,
  type = 'datetime-local',
  placeholder = '选择时间',
  clearable = true,
  className = '',
  ...rest
}: DateTimeFieldProps) {
  const Icon = type === 'time' ? ClockIcon : CalendarIcon;
  return (
    <div className={`field relative flex h-12 items-center gap-2.5 py-0 pr-1.5 focus-within:border-accent ${className}`}>
      <Icon size={17} className="shrink-0 text-fg-muted" />
      <span className={`min-w-0 flex-1 truncate text-[15px] ${value ? 'num text-fg' : 'text-fg-subtle'}`}>
        {value ? formatPickerValue(value, type) : placeholder}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            // 部分浏览器在非用户手势时不让弹出，忽略即可（点击本身仍会聚焦输入框）
          }
        }}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        {...rest}
      />
      {clearable && value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="relative z-10 grid size-9 shrink-0 place-items-center rounded-full text-fg-muted transition-colors hover:bg-group hover:text-fg"
          aria-label="清除时间"
        >
          <XIcon size={15} />
        </button>
      )}
    </div>
  );
}

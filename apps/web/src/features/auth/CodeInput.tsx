import { EMAIL_CODE_LENGTH } from '@gduthelp/shared';
import { motion } from 'motion/react';
import { useId } from 'react';
import { spring } from '../../motion/presets';

interface CodeInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}

/**
 * 验证码输入：视觉上是 6 个格子，实际是一个透明覆盖的原生输入框，
 * 这样系统的「从邮件/短信自动填充验证码」、粘贴和读屏都能正常工作。
 * 当前格用墨色描边 + 闪烁光标；出错时整排红框并轻轻摇一下。
 */
export function CodeInput({ value, onChange, disabled, invalid }: CodeInputProps) {
  const id = useId();
  const digits = Array.from({ length: EMAIL_CODE_LENGTH }, (_, i) => value[i] ?? '');
  const activeIndex = Math.min(value.length, EMAIL_CODE_LENGTH - 1);

  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {EMAIL_CODE_LENGTH} 位验证码
      </label>
      <motion.div
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${EMAIL_CODE_LENGTH}, minmax(0, 1fr))` }}
        animate={invalid ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
        transition={{ duration: 0.4 }}
        aria-hidden="true"
      >
        {digits.map((d, i) => {
          const active = !disabled && i === activeIndex && !(value.length === EMAIL_CODE_LENGTH && d);
          return (
            <div
              key={i}
              className={`grid h-[60px] place-items-center rounded-2xl border bg-group transition-colors ${
                invalid ? 'border-danger' : active ? 'border-fg' : d ? 'border-fg/25' : 'border-hairline'
              }`}
            >
              {d ? (
                <motion.span
                  className="num text-[28px] font-semibold leading-none"
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={spring.bouncy}
                >
                  {d}
                </motion.span>
              ) : active ? (
                <span className="h-7 w-0.5 rounded-full bg-fg motion-safe:animate-pulse" />
              ) : (
                <span className="size-1.5 rounded-full bg-fg-subtle opacity-60" />
              )}
            </div>
          );
        })}
      </motion.div>
      <input
        id={id}
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d*"
        maxLength={EMAIL_CODE_LENGTH}
        value={value}
        disabled={disabled}
        autoFocus
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, EMAIL_CODE_LENGTH))}
      />
    </div>
  );
}

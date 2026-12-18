import { motion } from 'motion/react';
import { spring } from '../motion/presets';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}

/** 开关：打开是墨色（和其它选中态一致），夜里自动反色 */
export function Switch({ checked, onChange, label, description }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 py-2 text-left"
    >
      <span>
        <span className="block text-body">{label}</span>
        {description && <span className="mt-0.5 block text-caption text-fg-muted">{description}</span>}
      </span>
      <span
        className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
          checked ? 'justify-end bg-fg' : 'justify-start bg-fg/15'
        }`}
      >
        <motion.span
          layout
          transition={spring.bouncy}
          className={`size-6 rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.25)] ${checked ? 'bg-fg-inverse' : 'bg-white'}`}
        />
      </span>
    </button>
  );
}

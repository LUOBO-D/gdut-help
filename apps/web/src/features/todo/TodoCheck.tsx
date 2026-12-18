import { motion } from 'motion/react';
import { spring } from '../../motion/presets';

/** 圆形勾选框：细圈，完成时墨色填满、弹一下并画出对勾；点击区域向外扩到 42px */
export function TodoCheck({ done, onToggle, label }: { done: boolean; onToggle: () => void; label: string }) {
  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `取消完成：${label}` : `完成：${label}`}
      onClick={(e) => {
        e.stopPropagation();
        navigator.vibrate?.(10);
        onToggle();
      }}
      whileTap={{ scale: 0.85 }}
      animate={{ scale: done ? [1, 1.25, 1] : 1 }}
      transition={spring.bouncy}
      className={`relative grid size-[22px] shrink-0 place-items-center rounded-full border-[1.6px] transition-colors before:absolute before:-inset-2.5 before:content-[''] ${
        done ? 'border-fg bg-fg text-fg-inverse' : 'border-fg-subtle hover:border-fg-muted'
      }`}
    >
      <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
        <motion.path d="m6 12 4 4 8-9" initial={false} animate={{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }} transition={{ duration: 0.25 }} />
      </svg>
    </motion.button>
  );
}

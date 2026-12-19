import type { HTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRightIcon } from './icons';

interface ContentSheetProps extends HTMLAttributes<HTMLDivElement> {
  /** 紧凑：离上面近一点、内边距小一点（小游戏这种一屏要放下整块棋盘的页面） */
  dense?: boolean;
}

/**
 * 内容页：「天光」布局里整页唯一的一张磨砂纸（docs/design-system.md）。
 * 页面标题和主角信息直接写在天空上，其余内容放进来；分区靠 Section 的留白和细线，不再一块块叠卡片。
 * 手机上贴满屏宽、一直铺到屏幕底（底栏浮在它上面）；电脑上是一块圆角面板。
 * 里面的 GlassCard 会自动变成安静的分组底色（见 index.css 的 .sheet-surface）。
 *
 * className 里写了 mt-* / pt-* / px-* 就用调用方的，默认值不再加：
 * Tailwind 里同一类工具类谁生效看样式表里的先后，不看 class 写在前还是后，两个都写会不可靠。
 */
export function ContentSheet({ className = '', dense = false, children, ...rest }: ContentSheetProps) {
  const has = (prefix: string) => new RegExp(`(^|\\s)-?${prefix}-`).test(className);
  const top = has('mt') ? '' : dense ? 'mt-4' : 'mt-6';
  const padTop = has('pt') ? '' : dense ? 'pt-4' : 'pt-6';
  const padX = has('px') ? '' : 'px-4 sm:px-5';
  return (
    <div
      className={`sheet-surface -mx-4 -mb-32 ${top} min-h-[calc(100dvh-11rem)] rounded-t-[30px] ${padX} pb-36 ${padTop} xl:mx-0 xl:mb-0 xl:min-h-0 xl:rounded-[30px] xl:px-7 xl:pb-8 xl:pt-7 ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

interface SectionProps {
  /** 小标题（如「接下来」「待办」） */
  title?: ReactNode;
  /** 标题旁边的数字或短提示 */
  meta?: ReactNode;
  /** 右侧操作，通常是 SectionLink 或 HeaderButton */
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/** 内容页里的一个分区：一行小标题 + 内容。分区之间由父级的 space-y-7 拉开 */
export function Section({ title, meta, action, className = '', children }: SectionProps) {
  return (
    <section className={className}>
      {(title || action) && (
        <header className="mb-1.5 flex min-h-8 items-center gap-2">
          {title && <h2 className="text-label text-fg-muted">{title}</h2>}
          {meta != null && meta !== false && <span className="num text-label font-medium text-fg-subtle">{meta}</span>}
          {action && <div className="-mr-1.5 ml-auto flex shrink-0 items-center gap-0.5">{action}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/** 分区右上角的文字链接：「课表 ›」「全部 ›」 */
export function SectionLink({
  to,
  onClick,
  children,
  className = '',
}: {
  to?: string;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
}) {
  const cls = `inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-caption font-medium text-accent transition-opacity hover:opacity-80 ${className}`;
  const body = (
    <>
      {children}
      <ChevronRightIcon size={14} strokeWidth={2.2} />
    </>
  );
  return to ? (
    <Link to={to} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  );
}

/** 细线列表：行与行之间一条 hairline，首尾不画 */
export const ROW_LIST = 'divide-y divide-hairline';

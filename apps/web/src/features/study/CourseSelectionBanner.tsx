import { nextActiveSelection, selectionCountdownText, selectionStatus } from '@gduthelp/shared';
import { useState } from 'react';
import { BellIcon, ChevronRightIcon } from '../../components/icons';
import { openJwSelectionPage } from '../../lib/jw';
import { isNative } from '../../lib/platform';
import { useCourseSelections } from '../../lib/queries';
import { useNow } from '../../lib/use-now';
import { CourseSelectionSheet } from './CourseSelectionSheet';

function formatCompactStart(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const bj = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  const m = bj.getUTCMonth() + 1;
  const day = bj.getUTCDate();
  const hh = String(bj.getUTCHours()).padStart(2, '0');
  const mm = String(bj.getUTCMinutes()).padStart(2, '0');
  return `${m}/${day} ${hh}:${mm}`;
}

/**
 * 「学业 → 选课」顶部的一行选课时间提醒：一眼看到下一场抢课倒计时，点开管理多轮次与手机提前推送。
 * 放在内容页里，用一块安静的分组底色，不再是玻璃卡片。
 */
export function CourseSelectionBanner() {
  const { data: items = [] } = useCourseSelections();
  const now = useNow(60_000);
  const [open, setOpen] = useState(false);

  const next = nextActiveSelection(items, now);
  const status = next ? selectionStatus(next, now) : null;

  return (
    <>
      <div className="flex items-center gap-2 rounded-2xl bg-group py-2 pl-3 pr-1.5">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="relative grid size-8 shrink-0 place-items-center text-fg-muted">
            <BellIcon size={18} />
            {status === 'ongoing' && (
              <span className="absolute right-1 top-1 size-2 rounded-full bg-emerald-500 ring-2 ring-[var(--group-bg)]" aria-hidden />
            )}
          </span>

          {next ? (
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="truncate text-callout font-semibold">{next.title}</span>
                <span
                  className={`num shrink-0 text-caption font-semibold ${status === 'ongoing' ? 'text-accent' : 'text-fg'}`}
                >
                  {selectionCountdownText(next, now)}
                </span>
              </span>
              <span className="num block truncate text-caption text-fg-muted">
                {formatCompactStart(next.startAt)} 开放
                {items.length > 1 ? ` · 共 ${items.length} 条提醒` : ''}
              </span>
            </span>
          ) : (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-callout font-semibold">选课时间提醒</span>
              <span className="block truncate text-caption text-fg-muted">设置公选 / 体育抢课倒计时，开抢前自动通知</span>
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center">
          {isNative && next && (
            <button
              type="button"
              onClick={() => void openJwSelectionPage()}
              className="rounded-lg px-2 py-1.5 text-caption font-semibold text-accent hover:opacity-80"
            >
              去选课
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1.5 text-caption font-medium text-fg-muted hover:text-fg"
          >
            <span>{next ? '管理' : '设置'}</span>
            <ChevronRightIcon size={14} />
          </button>
        </div>
      </div>

      <CourseSelectionSheet open={open} items={items} now={now} onClose={() => setOpen(false)} />
    </>
  );
}

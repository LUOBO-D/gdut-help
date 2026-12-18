import {
  buildCalendarWeeks,
  calendarTermProgress,
  findCalendarTermForDate,
  GDUT_CALENDAR_TERMS,
  parseDate,
  today,
  upcomingTermMilestones,
  type CalendarEventKind,
} from '@gduthelp/shared';
import { useMemo, useState } from 'react';
import { ContentSheet, ROW_LIST, Section } from '../../components/ContentSheet';
import { Segmented, type TabItem } from '../../components/TextTabs';

function shortMd(dateStr: string): string {
  const { month, day } = parseDate(dateStr);
  return `${month}/${day}`;
}

function formatRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return shortMd(startDate);
  return `${shortMd(startDate)}–${shortMd(endDate)}`;
}

/** 节点类型只用一颗小圆点区分，不再铺彩色胶囊 */
const KIND_DOT: Record<CalendarEventKind, string> = {
  start: 'bg-accent',
  holiday: 'bg-emerald-500',
  campus: 'bg-sky-500',
  exam: 'bg-amber-500',
  vacation: 'bg-violet-500',
};

interface CalendarPanelProps {
  now: Date;
}

/**
 * 广东工业大学官方教学日历（校历）：
 * 天空上是学期切换、当前周次（细体大数字）和放假倒计时；内容页里是重要节点和完整教学周历。
 * 自带一张 ContentSheet（学业页每个分页只有这一张）。
 */
export function CalendarPanel({ now }: CalendarPanelProps) {
  const todayStr = today(now);
  const currentTerm = useMemo(() => findCalendarTermForDate(todayStr), [todayStr]);
  const [selectedCode, setSelectedCode] = useState<string>(currentTerm.code);

  const term = useMemo(
    () => GDUT_CALENDAR_TERMS.find((t) => t.code === selectedCode) ?? currentTerm,
    [selectedCode, currentTerm],
  );
  const progress = useMemo(() => calendarTermProgress(term, todayStr), [term, todayStr]);
  const weeks = useMemo(() => buildCalendarWeeks(term), [term]);
  const milestones = useMemo(() => upcomingTermMilestones(term, todayStr, 4), [term, todayStr]);
  const termItems: TabItem<string>[] = GDUT_CALENDAR_TERMS.map((t) => ({ id: t.code, label: t.shortName }));

  return (
    <div className="xl:grid xl:grid-cols-12 xl:items-start xl:gap-10">
      {/* 天空上：学期切换 + 主角数字 */}
      <section className="mt-6 xl:sticky xl:top-6 xl:col-span-5" aria-label={term.name}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="no-scrollbar -mx-4 min-w-0 overflow-x-auto px-4 xl:mx-0 xl:px-0">
            <Segmented items={termItems} value={term.code} onChange={setSelectedCode} layoutId="calendar-term" label="校历学期" />
          </div>
          {term.code !== currentTerm.code && (
            <button
              type="button"
              onClick={() => setSelectedCode(currentTerm.code)}
              className="text-caption font-medium text-accent hover:opacity-80"
            >
              回到当前学期
            </button>
          )}
        </div>

        <div className="mt-5 flex items-end justify-between gap-4">
          <div className="min-w-0">
            {progress.status === 'in-term' && progress.currentWeek !== null ? (
              <>
                <p className="flex items-baseline gap-1 text-headline">
                  第<span className="num text-[52px] font-[250] leading-[52px] tracking-[-0.05em]">{progress.currentWeek}</span>周
                </p>
                <p className="mt-0.5 text-caption text-fg-muted">
                  共 <span className="num">{term.totalWeeks}</span> 周 · 已过 <span className="num">{progress.percent}%</span>
                </p>
              </>
            ) : progress.status === 'before' && progress.daysToStart !== null ? (
              <>
                <p className="flex items-baseline gap-1 text-headline">
                  距开学<span className="num text-[52px] font-[250] leading-[52px] tracking-[-0.05em]">{progress.daysToStart}</span>天
                </p>
                <p className="mt-0.5 text-caption text-fg-muted">
                  <span className="num">{shortMd(term.startDate)}</span> 正式开课
                </p>
              </>
            ) : progress.status === 'vacation' && progress.daysLeftInVacation !== null ? (
              <>
                <p className="text-title">{term.vacation.label}中</p>
                <p className="mt-0.5 text-caption text-fg-muted">
                  还剩 <span className="num">{progress.daysLeftInVacation}</span> 天
                </p>
              </>
            ) : (
              <p className="text-title text-fg-muted">本学期已结束</p>
            )}
          </div>
          {progress.daysToVacation !== null && progress.daysToVacation > 0 && (
            <div className="shrink-0 text-right">
              <p className="text-caption text-fg-muted">距{term.vacation.label}</p>
              <p className="flex items-baseline justify-end gap-1">
                <span className="num text-[34px] font-[300] leading-9 tracking-[-0.04em]">{progress.daysToVacation}</span>
                <span className="text-callout">天</span>
              </p>
            </div>
          )}
        </div>

        {/* 学期进度 */}
        <div className="mt-4" role="img" aria-label={`本学期已过 ${progress.percent}%`}>
          <div className="h-1 overflow-hidden rounded-full bg-fg/12">
            <div
              className="h-full origin-left rounded-full bg-fg transition-transform duration-500"
              style={{ transform: `scaleX(${progress.percent / 100})` }}
            />
          </div>
          <div className="num mt-1.5 flex items-center justify-between gap-2 text-micro text-fg-muted">
            <span>开课 {shortMd(term.startDate)}</span>
            <span>
              考试周 第 {term.examStartWeek}–{term.totalWeeks} 周
            </span>
            <span>
              {term.vacation.label} {formatRange(term.vacation.startDate, term.vacation.endDate)}
            </span>
          </div>
        </div>
      </section>

      <ContentSheet className="xl:col-span-7">
        <div className="space-y-7">
          {milestones.length > 0 && (
            <Section title="重要节点">
              <ul className={ROW_LIST}>
                {milestones.map((m) => (
                  <li key={m.id} className="flex min-h-14 items-center gap-3 py-2.5">
                    <span className={`size-1.5 shrink-0 rounded-full ${KIND_DOT[m.kind]}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-medium">{m.title}</span>
                      <span className="block text-caption text-fg-muted">
                        <span className="num">{formatRange(m.startDate, m.endDate)}</span>
                        {m.note ? ` · ${m.note}` : ''}
                      </span>
                    </span>
                    <span
                      className={`num shrink-0 text-caption ${m.ongoing || m.daysLeft === 0 ? 'font-semibold text-accent' : 'font-medium text-fg'}`}
                    >
                      {m.ongoing ? '进行中' : m.daysLeft === 0 ? '今天' : `${m.daysLeft} 天后`}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="教学周历" meta={`共 ${term.totalWeeks} 周 · 周一至周日`}>
            <ul className={ROW_LIST}>
              {weeks.map((row) => {
                const isCurrent = progress.currentWeek === row.week;
                const tags = [
                  ...(row.isExamWeek && !row.events.some((e) => e.kind === 'exam')
                    ? [{ id: 'exam-week', title: '考试周', kind: 'exam' as CalendarEventKind }]
                    : []),
                  ...row.events.map((ev) => ({ id: ev.id, title: ev.title, kind: ev.kind })),
                ];
                return (
                  <li
                    key={row.week}
                    aria-current={isCurrent ? 'true' : undefined}
                    className={`flex min-h-11 items-center gap-3 py-2 ${isCurrent ? '-mx-3 rounded-xl border-transparent bg-group px-3' : ''}`}
                  >
                    <span className={`num w-14 shrink-0 text-callout ${isCurrent ? 'font-semibold' : 'font-medium'}`}>
                      第 {row.week} 周
                    </span>
                    <span className="num w-[6.5rem] shrink-0 whitespace-nowrap text-caption text-fg-muted">
                      {shortMd(row.monday)} – {shortMd(row.sunday)}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-caption">
                      {isCurrent && <span className="font-semibold text-accent">本周</span>}
                      {tags.map((t) => (
                        <span key={t.id} className="inline-flex items-center gap-1.5 text-fg-muted">
                          <span className={`size-1.5 rounded-full ${KIND_DOT[t.kind]}`} aria-hidden />
                          {t.title}
                        </span>
                      ))}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Section>

          <p className="text-center text-micro text-fg-subtle">
            参考广东工业大学教务处官方教学日历（jwc.gdut.edu.cn），具体调休安排以学校最新通知为准。
          </p>
        </div>
      </ContentSheet>
    </div>
  );
}

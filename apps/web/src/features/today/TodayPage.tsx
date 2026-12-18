import {
  dayOffset,
  examCountdownText,
  formatWhen,
  nextActiveSelection,
  nextUpcomingExam,
  selectionCountdownText,
  selectionStatus,
} from '@gduthelp/shared';
import { motion, type Variants } from 'motion/react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ContentSheet, ROW_LIST, Section } from '../../components/ContentSheet';
import { ChevronRightIcon } from '../../components/icons';
import { useCourseSelections, useExams, useTodos } from '../../lib/queries';
import { useNow } from '../../lib/use-now';
import { TodayClasses } from './TodayClasses';
import { TodayHero } from './TodayHero';
import { TodayMealCard } from './TodayMealCard';
import { TodayMoodCard } from './TodayMoodCard';
import { TodoSummaryCard } from './TodoSummaryCard';
import { useTodaySchedule } from './use-today-schedule';

const EASE_OUT: [number, number, number, number] = [0.2, 0.8, 0.2, 1];

/** 内容页里的分区依次浮上来：只动位置和透明度，很轻 */
const rise: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { duration: 0.32, delay: 0.06 + i * 0.05, ease: EASE_OUT } }),
};

/**
 * 今天：「天光」布局的样板页。
 * 天空上：日期、问候、温度、现在这一节课、天光轴；
 * 内容页里：提醒 → 接下来 → 待办 → 餐食推荐 → 心情（电脑上分两栏）。
 */
export function TodayPage() {
  const now = useNow(30_000);
  const schedule = useTodaySchedule(now);
  const hour = now.getHours();
  // 饭点（11:00–13:00 / 17:00–19:00）给餐食推荐打一个「饭点」
  const mealPriority = (hour >= 11 && hour < 13) || (hour >= 17 && hour < 19);

  const blocks = {
    alerts: <TodayAlerts now={now} />,
    classes: <TodayClasses schedule={schedule} now={now} />,
    todo: <TodoSummaryCard />,
    meal: <TodayMealCard mealPriority={mealPriority} />,
    mood: <TodayMoodCard />,
  };

  return (
    <div>
      <TodayHero schedule={schedule} now={now} />
      <ContentSheet className="mt-7">
        <div className="grid grid-cols-1 gap-7 xl:grid-cols-12 xl:gap-x-10">
          <div className="space-y-7 xl:col-span-7">
            <Rise i={0} className="xl:hidden">
              {blocks.alerts}
            </Rise>
            <Rise i={1}>{blocks.classes}</Rise>
            <Rise i={2}>{blocks.todo}</Rise>
          </div>
          <div className="space-y-7 xl:col-span-5">
            <Rise i={0} className="hidden xl:block">
              {blocks.alerts}
            </Rise>
            <Rise i={3}>{blocks.meal}</Rise>
            <Rise i={4}>{blocks.mood}</Rise>
          </div>
        </div>
      </ContentSheet>
    </div>
  );
}

function Rise({ i, className = '', children }: { i: number; className?: string; children: ReactNode }) {
  return (
    <motion.div className={`empty:hidden ${className}`} variants={rise} custom={i} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

/** 提醒：7 天内截止的紧急待办、下一场考试、正在进行或一周内开始的选课。没有就不显示 */
function TodayAlerts({ now }: { now: Date }) {
  const exams = useExams().data?.exams;
  const selections = useCourseSelections().data;
  const todos = useTodos().data;

  const nextExam = exams ? nextUpcomingExam(exams, now) : null;
  const candidate = selections ? nextActiveSelection(selections, now) : null;
  const nextSelection =
    candidate &&
    (selectionStatus(candidate, now) === 'ongoing' ||
      new Date(candidate.startAt).getTime() - now.getTime() <= 7 * 24 * 3600_000)
      ? candidate
      : null;

  const urgent = todos
    ?.filter((t) => !t.completedAt && t.priority === 1 && t.dueAt)
    .map((t) => ({ todo: t, due: new Date(t.dueAt!) }))
    .filter(({ due }) => due.getTime() - now.getTime() <= 7 * 24 * 3600_000)
    .sort((a, b) => a.due.getTime() - b.due.getTime())[0];

  const ddl = urgent
    ? (() => {
        if (urgent.due.getTime() < now.getTime()) return '已逾期';
        const days = dayOffset(urgent.due, now);
        if (days === 0) return `今天 ${formatWhen(urgent.due, now).replace(/^今天\s*/, '')} 截止`;
        return `还剩 ${days} 天`;
      })()
    : null;

  if (!(urgent && ddl) && !nextExam && !nextSelection) return null;

  return (
    <Section title="提醒">
      <ul className={ROW_LIST}>
        {urgent && ddl && (
          <AlertRow to="/todo" dot="bg-danger" title={urgent.todo.title} meta={ddl} metaClass="font-semibold text-danger" />
        )}
        {nextExam && (
          <AlertRow
            to="/study?tab=exam"
            dot="bg-amber-500"
            title={`考试 · ${nextExam.courseName}`}
            meta={examCountdownText(nextExam, now)}
          />
        )}
        {nextSelection && (
          <AlertRow
            to="/study?tab=reviews"
            dot={selectionStatus(nextSelection, now) === 'ongoing' ? 'bg-emerald-500' : 'bg-fg-subtle'}
            title={`选课 · ${nextSelection.title}`}
            meta={selectionCountdownText(nextSelection, now)}
          />
        )}
      </ul>
    </Section>
  );
}

function AlertRow({
  to,
  dot,
  title,
  meta,
  metaClass = 'text-fg-muted',
}: {
  to: string;
  dot: string;
  title: string;
  meta: string;
  metaClass?: string;
}) {
  return (
    <li>
      <Link to={to} className="flex min-h-12 items-center gap-3 py-1.5 transition-opacity hover:opacity-80">
        <span className={`size-1.5 shrink-0 rounded-full ${dot}`} aria-hidden />
        <span className="min-w-0 flex-1 truncate text-body">{title}</span>
        <span className={`num inline-flex shrink-0 items-center gap-0.5 text-caption ${metaClass}`}>
          {meta}
          <ChevronRightIcon size={14} className="text-fg-subtle" />
        </span>
      </Link>
    </li>
  );
}

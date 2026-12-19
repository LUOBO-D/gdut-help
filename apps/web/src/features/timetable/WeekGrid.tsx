import { dateOf, MAX_PERIOD, parseDate, type ClassPeriod, type Course, type Semester } from '@gduthelp/shared';
import { motion } from 'motion/react';
import { spring } from '../../motion/presets';
import type { CourseDraft } from './CourseEditor';
import { WEEKDAY_LABEL } from './weekday';

const ROW = 52;

/**
 * 整周网格视图：横轴星期，纵轴节次。放在 ContentSheet 里，不再自带卡片。
 * 课程块是浅色底（课程色约 18% 混进底色）+ 左侧课程色细条 + 正文色字，夜里自动是浅色字；今天那一列轻轻铺一层底色。
 */
export function WeekGrid({
  semester,
  courses,
  shown,
  todayStr,
  periods,
  setDraft,
}: {
  semester: Semester;
  courses: Course[];
  shown: number;
  todayStr: string;
  periods: ClassPeriod[];
  setDraft: (d: CourseDraft) => void;
}) {
  const blocks = courses.flatMap((c) => c.slots.filter((s) => s.weeks.includes(shown)).map((s) => ({ course: c, slot: s })));
  const days = blocks.some((b) => b.slot.weekday >= 6) ? 7 : 5;
  const dates = Array.from({ length: days }, (_, i) => dateOf(semester, shown, i + 1));
  return (
    <div className="grid" style={{ gridTemplateColumns: `30px repeat(${days}, minmax(0, 1fr))` }}>
      <div />
      {dates.map((date, i) => {
        const isToday = date === todayStr;
        const { month, day } = parseDate(date);
        return (
          <div
            key={date}
            className={`rounded-t-xl pb-2 pt-1 text-center ${isToday ? 'bg-fg/[0.05]' : ''}`}
            aria-current={isToday ? 'date' : undefined}
          >
            <div className={`text-caption ${isToday ? 'font-semibold text-fg' : 'text-fg-muted'}`}>周{WEEKDAY_LABEL[i]}</div>
            <div className={`num text-micro ${isToday ? 'font-semibold text-accent' : 'text-fg-subtle'}`}>
              {month}/{day}
            </div>
          </div>
        );
      })}

      <div className="relative" style={{ height: ROW * MAX_PERIOD }}>
        {periods.map((p) => (
          <div key={p.no} className="flex flex-col items-center justify-center leading-tight" style={{ height: ROW }}>
            <span className="num text-caption font-semibold text-fg">{p.no}</span>
            <span className="num text-[10px] text-fg-subtle">{p.start}</span>
          </div>
        ))}
      </div>

      {dates.map((date, d) => (
        <div
          key={date}
          className={`relative border-l border-hairline ${date === todayStr ? 'rounded-b-xl bg-fg/[0.05]' : ''}`}
          style={{ height: ROW * MAX_PERIOD }}
        >
          {periods.map((p) => (
            <button
              key={p.no}
              type="button"
              aria-label={`在周${WEEKDAY_LABEL[d]}第 ${p.no} 节添加课程`}
              className={`block w-full transition-colors hover:bg-fg/[0.04] ${p.no === 4 || p.no === 9 ? 'border-b border-hairline' : ''}`}
              style={{ height: ROW }}
              onClick={() => setDraft({ weekday: d + 1, period: p.no })}
            />
          ))}
          {blocks
            .filter((b) => b.slot.weekday === d + 1)
            .map(({ course, slot }) => (
              <motion.button
                key={slot.id}
                type="button"
                layout
                transition={spring.snappy}
                whileTap={{ scale: 0.95 }}
                onClick={() => setDraft({ course })}
                className="absolute inset-x-[3px] overflow-hidden rounded-lg border-l-[3px] py-1 pl-1 pr-0.5 text-left text-[11px] leading-[14px] text-fg"
                style={{
                  top: (slot.periodStart - 1) * ROW + 2,
                  height: (slot.periodEnd - slot.periodStart + 1) * ROW - 4,
                  // 混色比例白天 20%、夜里 28%（--course-tint，见 index.css），夜里色块才不会发闷
                  background: `color-mix(in srgb, ${course.color} var(--course-tint, 20%), transparent)`,
                  borderLeftColor: course.color,
                }}
              >
                <span className="line-clamp-3 font-semibold">{course.name}</span>
                {(slot.location || course.location) && (
                  <span className="mt-0.5 line-clamp-2 text-fg-muted">{slot.location || course.location}</span>
                )}
              </motion.button>
            ))}
        </div>
      ))}
    </div>
  );
}

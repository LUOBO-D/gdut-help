import { formatDuration, formatHm, matchCampusBuilding, type ClassSession } from '@gduthelp/shared';
import { Fragment } from 'react';
import { Link } from 'react-router';
import { ROW_LIST, Section, SectionLink } from '../../components/ContentSheet';
import { NavigationIcon } from '../../components/icons';
import { sameSession, type TodaySchedule } from './use-today-schedule';

/** 两节课之间空出 40 分钟以上，就在中间写一行「午休 2 小时 40 分」 */
function gapLabel(prevEnd: Date, nextStart: Date): string | null {
  const mins = (nextStart.getTime() - prevEnd.getTime()) / 60_000;
  if (mins < 40) return null;
  const h = prevEnd.getHours() + prevEnd.getMinutes() / 60;
  const name = h >= 11 && h < 13.5 ? '午休' : h >= 16.5 && h < 18.75 ? '晚饭' : '空档';
  return `${name} ${formatDuration(mins)}`;
}

/**
 * 内容页里的「接下来」：天空上已经大字写了「现在」这一节，这里只列之后的课，不重复。
 * 今天的课都上完了就列明天的。
 */
export function TodayClasses({ schedule, now }: { schedule: TodaySchedule; now: Date }) {
  const { sessionsToday, sessionsTomorrow, spotlight } = schedule;
  const restToday = sessionsToday.filter((s) => new Date(s.end) > now && !sameSession(s, spotlight?.session));
  const doneToday = sessionsToday.length > 0 && sessionsToday.every((s) => new Date(s.end) <= now);

  let title = '接下来';
  let meta = '';
  let list: ClassSession[] = restToday;
  if (!restToday.length && (doneToday || sessionsToday.length === 0) && spotlight?.isTomorrow) {
    title = '明天';
    list = sessionsTomorrow.filter((s) => !sameSession(s, spotlight.session));
    // 第一节已经在天空上大字写着了，这里列其余几节；数字写全天总数，免得和课表对不上
    meta = `共 ${sessionsTomorrow.length} 节`;
  }
  if (!list.length) return null;

  return (
    <Section title={title} meta={meta || `${list.length} 节`} action={<SectionLink to="/study">课表</SectionLink>}>
      <ul className={ROW_LIST}>
        {list.map((s, i) => {
          const start = new Date(s.start);
          const prev = i === 0 ? (title === '接下来' && spotlight && !spotlight.isTomorrow ? spotlight.session : null) : list[i - 1];
          const gap = prev ? gapLabel(new Date(prev.end), start) : null;
          const mapped = s.location ? matchCampusBuilding(s.location) : null;
          return (
            <Fragment key={`${s.courseId}-${s.start}`}>
              {gap && (
                <li className="flex h-8 items-center gap-3 text-micro text-fg-subtle" aria-label={gap}>
                  <span className="h-px flex-1 bg-hairline" />
                  <span className="num">{gap}</span>
                  <span className="h-px flex-1 bg-hairline" />
                </li>
              )}
              <li className="flex min-h-16 items-center gap-3.5 py-2">
                <Link to="/study" className="flex min-w-0 flex-1 items-center gap-3.5">
                  <span className="num w-12 shrink-0">
                    <span className="block text-[16px] font-semibold leading-5">{formatHm(start)}</span>
                    <span className="block text-[12px] leading-4 text-fg-subtle">{formatHm(s.end)}</span>
                  </span>
                  <span className="h-8 w-[3px] shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-semibold leading-[22px]">{s.name}</span>
                    <span className="block truncate text-caption text-fg-muted">
                      {s.location ? `${s.location} · ` : ''}第 {s.periodStart}
                      {s.periodEnd > s.periodStart ? `–${s.periodEnd}` : ''} 节
                    </span>
                  </span>
                </Link>
                {mapped && s.location && (
                  <Link
                    to={`/map?q=${encodeURIComponent(s.location)}`}
                    aria-label={`导航到 ${mapped.name}`}
                    title={`导航到 ${mapped.name}`}
                    className="grid size-9 shrink-0 place-items-center rounded-full text-fg-muted transition-colors hover:bg-group hover:text-fg"
                  >
                    <NavigationIcon size={16} />
                  </Link>
                )}
              </li>
            </Fragment>
          );
        })}
      </ul>
    </Section>
  );
}

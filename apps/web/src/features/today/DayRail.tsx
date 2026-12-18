import { formatHm, type ClassSession } from '@gduthelp/shared';

const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const hm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

/**
 * 天光轴：把今天放在一根线上。课是线上的段，竖线是现在，日落后的那一截颜色更深。
 * 只读，点不了；完整的一天在「学业 → 课表」。
 */
export function DayRail({
  sessions,
  now,
  sunset,
  tomorrow = false,
}: {
  sessions: ClassSession[];
  now: Date;
  sunset?: string | null;
  /** 画的是明天：不画「现在」那条线，课都还没上 */
  tomorrow?: boolean;
}) {
  const first = sessions[0] ? minutesOf(new Date(sessions[0].start)) : 8 * 60;
  const last = sessions.length ? minutesOf(new Date(sessions[sessions.length - 1]!.end)) : 21 * 60;
  const from = Math.min(7 * 60, Math.floor((first - 30) / 60) * 60);
  const to = Math.max(22 * 60, Math.ceil((last + 30) / 60) * 60);
  const span = to - from;
  const pct = (mins: number) => Math.min(100, Math.max(0, ((mins - from) / span) * 100));

  const nowMins = minutesOf(now);
  const nowPct = !tomorrow && nowMins >= from && nowMins <= to ? pct(nowMins) : null;
  const sunsetMins = sunset ? minutesOf(new Date(sunset)) : 18 * 60 + 10;
  const sunsetPct = pct(sunsetMins);
  const noonPct = pct(12 * 60);
  const showNoon = Math.abs(noonPct - sunsetPct) > 14;

  const day = tomorrow ? '明天' : '今天';
  const summary = sessions.length
    ? `${day} ${sessions.length} 节课，${formatHm(sessions[0]!.start)} 开始，${formatHm(sessions[sessions.length - 1]!.end)} 结束`
    : `${day}没有课`;

  return (
    <div className="mt-6" role="img" aria-label={summary}>
      <div className="relative h-3.5">
        <span
          className="absolute inset-x-0 top-1.5 h-0.5 rounded-full"
          style={{
            background: `linear-gradient(90deg, color-mix(in srgb, var(--fg) 16%, transparent) ${sunsetPct}%, color-mix(in srgb, var(--fg) 34%, transparent) ${Math.min(100, sunsetPct + 4)}%)`,
          }}
        />
        {sessions.map((s) => {
          const start = new Date(s.start);
          const end = new Date(s.end);
          const done = !tomorrow && end <= now;
          const ongoing = !tomorrow && start <= now && now < end;
          const left = pct(minutesOf(start));
          const width = Math.max(1.2, pct(minutesOf(end)) - left);
          const progress = ongoing ? ((now.getTime() - start.getTime()) / (end.getTime() - start.getTime())) * 100 : 0;
          return (
            <span
              key={`${s.courseId}-${s.start}`}
              className={`absolute top-[3px] h-2 overflow-hidden rounded-full ${done ? 'bg-fg/15' : 'bg-fg/25'}`}
              style={{ left: `${left}%`, width: `${width}%` }}
            >
              {ongoing && <span className="absolute inset-y-0 left-0 rounded-full bg-fg" style={{ width: `${progress}%` }} />}
            </span>
          );
        })}
        {nowPct !== null && (
          <span
            className="absolute -top-1 h-[22px] w-0.5 -translate-x-1/2 rounded-full bg-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_22%,transparent)]"
            style={{ left: `${nowPct}%` }}
          />
        )}
      </div>
      <div className="num relative mt-1.5 h-4 text-[10.5px] font-medium leading-4 text-fg-subtle">
        <span className="absolute left-0">
          {tomorrow && <span className="mr-1 font-semibold text-fg-muted">明天</span>}
          {hm(from)}
        </span>
        {showNoon && (
          <span className="absolute -translate-x-1/2" style={{ left: `${noonPct}%` }}>
            12:00
          </span>
        )}
        {sunsetPct > 6 && sunsetPct < 90 && (
          <span className="absolute -translate-x-1/2 whitespace-nowrap text-fg-muted" style={{ left: `${sunsetPct}%` }}>
            日落 {hm(sunsetMins)}
          </span>
        )}
        <span className="absolute right-0">{hm(to)}</span>
      </div>
    </div>
  );
}

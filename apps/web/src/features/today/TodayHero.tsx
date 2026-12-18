import { findCampus, formatHm, matchCampusBuilding, weekOf, today } from '@gduthelp/shared';
import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { WeatherIcon } from '../../components/WeatherIcon';
import { NavigationIcon } from '../../components/icons';
import { useAuth } from '../../lib/auth-store';
import { useTimetable, useWeather } from '../../lib/queries';
import { DayRail } from './DayRail';
import { NotificationsButton } from './NotificationsButton';
import type { TodaySchedule } from './use-today-schedule';

function greeting(h: number): string {
  if (h < 5) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 13) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  weekday: 'short',
  timeZone: 'Asia/Shanghai',
});

/** 温度变化时数字平滑过渡 */
function RollingNumber({ value }: { value: number }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => String(Math.round(v)));
  useEffect(() => {
    const controls = animate(mv, value, { duration: 0.5, ease: 'easeOut' });
    return () => controls.stop();
  }, [mv, value]);
  return <motion.span>{text}</motion.span>;
}

/**
 * 首页上半屏：直接写在天空上。
 * 日期 → 问候与温度（细体大数字，点一下看逐小时）→ 「现在」这一节课（整屏唯一的大标题）→ 天光轴。
 */
export function TodayHero({ schedule, now }: { schedule: TodaySchedule; now: Date }) {
  const user = useAuth((s) => s.user);
  const semester = useTimetable().data?.semester;
  const week = semester ? weekOf(semester, today(now)) : null;
  const [hourlyOpen, setHourlyOpen] = useState(false);
  const weather = useWeather().data;

  return (
    <div>
      <header className="flex min-h-10 items-center justify-between gap-3 pt-1">
        <p className="truncate text-label text-fg-muted">
          {dateFormat.format(now)}
          {week !== null && ` · 第 ${week} 周`}
        </p>
        <div className="-mr-2 flex shrink-0 items-center">
          <NotificationsButton />
          <Link to="/me" className="grid size-10 place-items-center rounded-xl xl:hidden" aria-label="我的">
            <span className="grid size-[30px] place-items-center rounded-full bg-group text-[13px] font-semibold ring-1 ring-hairline">
              {user?.nickname.slice(0, 1)}
            </span>
          </Link>
        </div>
      </header>

      <div className="mt-3 flex items-start justify-between gap-4">
        <h1 className="min-w-0 pt-2 text-title text-balance">
          {greeting(now.getHours())}，{user?.nickname}
        </h1>
        <WeatherNow open={hourlyOpen} onToggle={() => setHourlyOpen((v) => !v)} />
      </div>
      {hourlyOpen && <HourlyStrip />}

      <NowBlock schedule={schedule} />
      {schedule.empty !== 'import' && schedule.empty !== 'loading' && schedule.empty !== 'init' && (
        // 大字写的是明天第一节时，天光轴也画明天（不画「现在」那条线），上下说的是同一天
        <DayRail
          sessions={schedule.spotlight?.isTomorrow ? schedule.sessionsTomorrow : schedule.sessionsToday}
          now={now}
          sunset={weather?.today.sunset}
          tomorrow={Boolean(schedule.spotlight?.isTomorrow)}
        />
      )}
    </div>
  );
}

function WeatherNow({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { data: w, isPending, isError } = useWeather();
  if (!w) {
    return (
      <div className="shrink-0 text-right">
        <span className="num block text-[52px] font-[250] leading-[48px] tracking-[-0.05em] text-fg-subtle">--°</span>
        <span className="mt-1 block text-caption text-fg-muted">{isPending ? '正在同步天气' : isError ? '天气暂时获取不到' : ''}</span>
      </div>
    );
  }
  const umbrella = w.today.pop !== null && w.today.pop >= 50;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={w.hourly.length ? open : undefined}
      aria-label={`${w.now.text} ${w.now.temp} 度，今天 ${w.today.min} 到 ${w.today.max} 度，点开看逐小时`}
      className="-mr-1 shrink-0 rounded-2xl px-1 text-right transition-opacity active:opacity-70"
    >
      <span className="num block text-[52px] font-[250] leading-[48px] tracking-[-0.05em]" aria-hidden>
        <RollingNumber value={w.now.temp} />°
      </span>
      <span className="mt-1 block whitespace-nowrap text-caption text-fg-muted" aria-hidden>
        {w.now.text} · <span className="num">{w.today.min}° / {w.today.max}°</span>
        {umbrella && <span className="font-medium text-fg"> · 带伞</span>}
      </span>
    </button>
  );
}

function HourlyStrip() {
  const { data: w } = useWeather();
  const campus = findCampus(useAuth((s) => s.user?.campusId));
  if (!w) return null;
  const hours = w.hourly.slice(0, 14);
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="mt-4"
    >
      <div className="no-scrollbar -mx-4 flex overflow-x-auto px-4">
        {hours.map((h, i) => (
          <div key={h.time} className="flex w-12 shrink-0 flex-col items-center gap-1">
            <span className="num text-micro text-fg-muted">{i === 0 ? '现在' : `${formatHm(h.time).slice(0, 2)}时`}</span>
            <WeatherIcon scene={h.scene} size={18} />
            <span className="num text-caption font-medium">{h.temp}°</span>
            <span className="num h-3 text-[10px] leading-3 text-fg-muted">{h.pop !== null && h.pop >= 30 ? `${h.pop}%` : ''}</span>
          </div>
        ))}
      </div>
      <p className="mt-1 flex justify-between gap-3 text-micro text-fg-subtle">
        <span className="truncate">
          {campus ? campus.name : w.location} · 体感 {w.now.feelsLike}°{w.now.humidity != null ? ` · 湿度 ${w.now.humidity}%` : ''}
        </span>
        <span className="shrink-0">{w.stale ? '数据较早' : w.attribution}</span>
      </p>
    </motion.div>
  );
}

function NowBlock({ schedule }: { schedule: TodaySchedule }) {
  const { spotlight, empty } = schedule;

  if (!spotlight) {
    const text =
      empty === 'loading'
        ? { kicker: '课表', title: '正在同步课表…', deck: null }
        : empty === 'init'
          ? { kicker: '课表', title: '正在初始化学期…', deck: null }
          : empty === 'import'
            ? { kicker: '课表', title: '还没有导入课表', deck: '从教务系统一键导入，之后每天这里会告诉你下一节课。' }
            : { kicker: '今明两天', title: '没有课', deck: '好好安排自己的时间。' };
    return (
      <section aria-label="现在" className="mt-8">
        <p className="text-caption font-semibold text-fg-muted">{text.kicker}</p>
        <h2 className="mt-2 text-[34px] font-bold leading-10 tracking-tight">{text.title}</h2>
        {text.deck && <p className="mt-1.5 max-w-sm text-callout text-fg-muted">{text.deck}</p>}
        {empty === 'import' && (
          <Link
            to="/study"
            className="mt-4 inline-flex h-11 items-center rounded-2xl bg-accent px-5 text-callout font-semibold text-accent-fg shadow-[0_10px_24px_-12px_var(--accent)]"
          >
            去导入课表
          </Link>
        )}
      </section>
    );
  }

  const s = spotlight.session;
  const mapped = s.location ? matchCampusBuilding(s.location) : null;
  const periods = `第 ${s.periodStart}${s.periodEnd > s.periodStart ? `–${s.periodEnd}` : ''} 节`;

  return (
    <section aria-label="现在" className="mt-8">
      <p className="flex items-center gap-2 text-caption font-semibold">
        {spotlight.ongoing ? (
          <span className="relative grid size-2 place-items-center" aria-hidden>
            <span className="absolute inset-0 rounded-full bg-accent motion-safe:animate-[now-pulse_2s_ease-out_infinite]" />
            <span className="relative size-2 rounded-full bg-accent" />
          </span>
        ) : (
          <span className="size-2 rounded-full ring-[1.5px] ring-fg-muted" aria-hidden />
        )}
        <span>{spotlight.kicker}</span>
        <span className="num font-medium text-fg-muted">{spotlight.detail}</span>
      </p>
      <div className="mt-2 flex items-start justify-between gap-3">
        <Link to="/study" className="min-w-0">
          <h2 className="line-clamp-2 text-[34px] font-bold leading-10 tracking-tight">{s.name}</h2>
        </Link>
        {mapped && s.location && (
          <Link
            to={`/map?q=${encodeURIComponent(s.location)}`}
            aria-label={`导航到 ${mapped.name}`}
            title={`导航到 ${mapped.name}`}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-group ring-1 ring-hairline transition-colors hover:bg-[var(--group-bg-hover)]"
          >
            <NavigationIcon size={19} />
          </Link>
        )}
      </div>
      <p className="mt-1.5 text-callout text-fg-muted">
        <span className="num font-medium text-fg">
          {formatHm(s.start)} – {formatHm(s.end)}
        </span>
        <span className="ml-3">
          {periods}
          {s.location ? ` · ${s.location}` : ''}
        </span>
      </p>
    </section>
  );
}

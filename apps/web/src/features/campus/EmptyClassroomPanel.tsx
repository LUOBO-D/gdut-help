import {
  calendarTermProgress,
  currentPeriodBlock,
  findCalendarTermForDate,
  GDUT_STUDY_SPOTS,
  parseDate,
  parseEmptyClassrooms,
  periodBlocksFor,
  today,
  weekOf,
  type EmptyClassroom,
  type EmptyRoomsInferenceResponse,
} from '@gduthelp/shared';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/Button';
import { ROW_LIST, Section } from '../../components/ContentSheet';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  ExternalLinkIcon,
  NavigationIcon,
  PinIcon,
} from '../../components/icons';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import {
  jwEmptyClassroomsPayload,
  JwLoginRequired,
  jwSemesters,
  loginToJw,
  openJwEmptyRoomPage,
} from '../../lib/jw';
import { isNative } from '../../lib/platform';
import { useTimetable } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { useNow } from '../../lib/use-now';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'] as const;

type RoomSource = 'jw' | 'timetable' | null;

/**
 * 空教室查询与常驻自习空间推荐面板：
 * - 安卓端优先通过统一认证自动探测广工教务实时空教室；
 * - 若学校当前未向学生开放教务空教室 AJAX 接口（或网页端查询），自动无缝降级为「全校已同步课表脱敏空闲推算」，
 *   同时提供一键打开广工教务原页查看，绝不卡在无解报错。
 */
export function EmptyClassroomPanel() {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const timetable = useTimetable().data;
  const now = useNow(60_000);
  const todayStr = today(now);
  const todayWeekday = parseDate(todayStr).weekday;

  const calendarTerm = findCalendarTermForDate(todayStr);
  const semester = timetable?.semester ?? null;
  const defaultWeek =
    (semester ? weekOf(semester, todayStr) : null) ??
    calendarTermProgress(calendarTerm, todayStr).currentWeek ??
    1;

  const periodBlocks = useMemo(() => periodBlocksFor(user?.campusId), [user?.campusId]);
  const defaultBlock = currentPeriodBlock(now, user?.campusId);

  const [week, setWeek] = useState<number>(defaultWeek);
  const [weekday, setWeekday] = useState<number>(todayWeekday);
  const [periodCode, setPeriodCode] = useState<string>(defaultBlock.code);

  const [querying, setQuerying] = useState(false);
  const [hasQueried, setHasQueried] = useState(false);
  const [roomSource, setRoomSource] = useState<RoomSource>(null);
  const [queryNote, setQueryNote] = useState<string | null>(null);
  const [discoveredJwUrl, setDiscoveredJwUrl] = useState<string | null>(null);
  const [rooms, setRooms] = useState<EmptyClassroom[]>([]);
  const [buildingFilter, setBuildingFilter] = useState<string>('全部');

  const selectedBlock = periodBlocks.find((b) => b.code === periodCode) ?? periodBlocks[0]!;

  const buildingGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rooms) {
      counts.set(r.building, (counts.get(r.building) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    if (buildingFilter === '全部') return rooms;
    return rooms.filter((r) => r.building === buildingFilter);
  }, [rooms, buildingFilter]);

  const queryFallbackFromTimetables = async (): Promise<EmptyRoomsInferenceResponse> => {
    const qs = new URLSearchParams({
      week: String(week),
      weekday: String(weekday),
      periodStart: String(selectedBlock.startPeriod),
      periodEnd: String(selectedBlock.endPeriod),
    });
    return api<EmptyRoomsInferenceResponse>(`/timetable/empty-rooms?${qs.toString()}`);
  };

  const queryRooms = async () => {
    setQuerying(true);
    setQueryNote(null);

    try {
      // 1. 安卓端先尝试直连广工教务实时空教室
      if (isNative) {
        let jwAuthed = false;
        let semesterCode = calendarTerm.code;
        try {
          const { current } = await jwSemesters();
          if (current?.code) semesterCode = current.code;
          jwAuthed = true;
        } catch (err) {
          if (err instanceof JwLoginRequired) {
            const ok = await loginToJw();
            if (ok) {
              try {
                const { current } = await jwSemesters();
                if (current?.code) semesterCode = current.code;
                jwAuthed = true;
              } catch {
                jwAuthed = false;
              }
            }
          }
        }

        if (jwAuthed) {
          const jwRes = await jwEmptyClassroomsPayload({
            semesterCode,
            week,
            weekday,
            periodCode,
          });
          setDiscoveredJwUrl(jwRes.discoveredPageUrl);
          const liveRooms = parseEmptyClassrooms(jwRes.raw);
          if (liveRooms.length > 0) {
            setRooms(liveRooms);
            setRoomSource('jw');
            setBuildingFilter('全部');
            setHasQueried(true);
            toast.success(`教务实时查到 ${liveRooms.length} 间空闲教室`);
            return;
          }
        }
      }

      // 2. 教务未开放学生端空教室接口或网页端使用时，无缝走全校课表脱敏空闲推算
      const fallback = await queryFallbackFromTimetables();
      setRooms(fallback.rooms);
      setRoomSource('timetable');
      setBuildingFilter('全部');
      setHasQueried(true);

      if (fallback.rooms.length > 0) {
        const prefix = isNative
          ? '学校教务当前未开放学生端空教室直查接口，已自动切换为「全校已导入课表空闲推算」'
          : '已根据全校已同步课表推算当前时段未排课教室';
        setQueryNote(
          `${prefix}（参考 ${fallback.totalKnownRooms} 间校内课室，其中 ${fallback.occupiedCount} 间正在上课）。`,
        );
        toast.success(`已推算 ${fallback.rooms.length} 间大概率空闲教室`);
      } else {
        setQueryNote(
          isNative
            ? '当前教务未向学生端开放空教室接口，且校内课表样本仍在积累中；可点下方「打开广工教务页」查看或直接前往常驻自习楼。'
            : '当前时段暂无足够的校内课表样本推算，可直接参考下方广工常驻开放自习楼并一键 3D 导航。',
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '查询暂时受限，请稍后重试';
      setQueryNote(msg);
      toast.error(msg);
    } finally {
      setQuerying(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* 时段选择 + 查询 */}
      <Section
        title="查空闲教室"
        meta={`周${WEEKDAYS[weekday - 1]} · ${selectedBlock.label}`}
        action={
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              className="grid size-8 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-group hover:text-fg disabled:opacity-35"
              disabled={week <= 1}
              onClick={() => setWeek((w) => Math.max(1, w - 1))}
              aria-label="上一周"
            >
              <ChevronLeftIcon size={16} />
            </button>
            <span className="num min-w-[4.5rem] text-center text-callout font-semibold">第 {week} 周</span>
            <button
              type="button"
              className="grid size-8 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-group hover:text-fg disabled:opacity-35"
              disabled={week >= 22}
              onClick={() => setWeek((w) => Math.min(22, w + 1))}
              aria-label="下一周"
            >
              <ChevronRightIcon size={16} />
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {/* 星期 */}
          <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label="星期">
            {WEEKDAYS.map((label, idx) => {
              const wd = idx + 1;
              const active = wd === weekday;
              const isToday = wd === todayWeekday && week === defaultWeek;
              return (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setWeekday(wd)}
                  className={`relative flex h-12 flex-col items-center justify-center rounded-xl text-callout transition-colors ${
                    active ? 'bg-fg font-semibold text-fg-inverse' : 'text-fg-muted hover:bg-group hover:text-fg'
                  }`}
                >
                  周{label}
                  {isToday && (
                    <span
                      className={`mt-0.5 block size-1 rounded-full ${active ? 'bg-fg-inverse' : 'bg-accent'}`}
                      aria-label="今天"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* 2 节连堂时段 */}
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6" role="radiogroup" aria-label="时段">
            {periodBlocks.map((block) => {
              const active = block.code === periodCode;
              return (
                <button
                  key={block.code}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPeriodCode(block.code)}
                  className={`rounded-xl px-2 py-2 text-center transition-colors ${
                    active ? 'bg-fg text-fg-inverse' : 'bg-group text-fg hover:bg-[var(--group-bg-hover)]'
                  }`}
                >
                  <span className="num block text-callout font-semibold">{block.label}</span>
                  <span className={`num mt-0.5 block text-micro ${active ? 'opacity-75' : 'text-fg-muted'}`}>{block.timeRange}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button className="flex-1 sm:flex-none sm:px-8" loading={querying} onClick={() => void queryRooms()}>
              {isNative ? '查询当前空教室' : '推算当前空教室'}
            </Button>
            {isNative && (
              <Button variant="ghost" className="gap-1.5 px-4 text-callout" onClick={() => void openJwEmptyRoomPage(discoveredJwUrl)}>
                <ExternalLinkIcon size={15} />
                打开教务原页
              </Button>
            )}
          </div>

          {queryNote && <p className="num rounded-2xl bg-group px-3.5 py-2.5 text-caption text-fg-muted">{queryNote}</p>}
        </div>
      </Section>

      {/* 查询结果 */}
      {hasQueried && rooms.length > 0 && (
        <Section
          title="空闲教室"
          meta={`${filteredRooms.length} 间`}
        >
          <p className="num mb-2 text-caption text-fg-muted">
            <span className="font-semibold text-fg">{roomSource === 'jw' ? '教务实时' : '校内课表推算'}</span> · 第 {week} 周 周
            {WEEKDAYS[weekday - 1]} {selectedBlock.label}
          </p>
          {buildingGroups.length > 1 && (
            <div className="no-scrollbar -mx-4 mb-1 flex gap-1.5 overflow-x-auto px-4 py-1 xl:mx-0 xl:flex-wrap xl:px-0">
              {[['全部', rooms.length] as const, ...buildingGroups].map(([b, count]) => {
                const active = buildingFilter === b;
                return (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBuildingFilter(b)}
                    className={`h-8 shrink-0 rounded-full px-3 text-caption font-medium transition-colors ${
                      active ? 'bg-fg text-fg-inverse' : 'bg-group text-fg-muted hover:text-fg'
                    }`}
                  >
                    {b} <span className="num opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
          )}

          <ul className={`${ROW_LIST} sm:grid sm:grid-cols-2 sm:gap-x-8 sm:divide-y-0`}>
            {filteredRooms.slice(0, 60).map((room) => (
              <li key={room.name} className="flex min-h-14 items-center gap-3 py-2 sm:border-b sm:border-hairline">
                <div className="min-w-0 flex-1">
                  <p className="num truncate text-body font-semibold">{room.name}</p>
                  <p className="num truncate text-caption text-fg-muted">
                    {room.seats ? `${room.seats} 座` : room.building}
                    {room.roomType ? ` · ${room.roomType}` : ''}
                  </p>
                </div>
                {room.mapBuildingId && (
                  <button
                    type="button"
                    onClick={() => void navigate(`/map?q=${encodeURIComponent(room.name)}`)}
                    aria-label={`导航到 ${room.name}`}
                    title={`在 3D 地图中导航到 ${room.name}`}
                    className="grid size-9 shrink-0 place-items-center rounded-full text-fg-muted transition-colors hover:bg-group hover:text-fg"
                  >
                    <NavigationIcon size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {filteredRooms.length > 60 && (
            <p className="pt-3 text-center text-caption text-fg-muted">已展示前 60 间，可按上方教学楼筛选缩小范围</p>
          )}
        </Section>
      )}

      {/* 常驻自习去处（全端可用 + 一键去自习导航） */}
      <Section title="常驻自习去处" meta="点「去自习」直达 3D 导航">
        <ul className={`${ROW_LIST} xl:grid xl:grid-cols-2 xl:gap-x-10 xl:divide-y-0`}>
          {GDUT_STUDY_SPOTS.map((spot) => (
            <li key={spot.id} className="flex items-start gap-3 py-3.5 xl:border-b xl:border-hairline">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <h3 className="min-w-0 truncate text-headline">{spot.name}</h3>
                  <span className="num inline-flex shrink-0 items-center gap-1 text-caption text-fg-muted">
                    <ClockIcon size={12} />
                    {spot.hours}
                  </span>
                </div>
                <p className="mt-0.5 flex items-center gap-1 text-caption text-fg-muted">
                  <PinIcon size={12} className="shrink-0" />
                  <span className="truncate">{spot.area}</span>
                </p>
                <p className="mt-1.5 text-caption text-fg-muted">{spot.tip}</p>
                {spot.tags.length > 0 && <p className="mt-1.5 text-micro font-medium text-fg-subtle">{spot.tags.join(' · ')}</p>}
              </div>
              <button
                type="button"
                onClick={() => void navigate(`/map?q=${encodeURIComponent(spot.mapQuery)}`)}
                className="mt-0.5 inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-callout font-semibold text-accent transition-colors hover:bg-group"
              >
                <NavigationIcon size={14} />
                去自习
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

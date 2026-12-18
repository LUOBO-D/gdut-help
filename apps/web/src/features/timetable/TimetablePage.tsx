import {
  addDays,
  dateOf,
  daysBetween,
  examStatus,
  formatDuration,
  formatHm,
  matchCampusBuilding,
  parseDate,
  periodsFor,
  sessionsOn,
  today,
  weekOf,
  type ClassSession,
  type Exam,
  type Semester,
  type TimetableData,
  type TimetableShareCreated,
} from '@gduthelp/shared';
import { useMutation } from '@tanstack/react-query';
import { motion, type PanInfo } from 'motion/react';
import { Fragment, lazy, Suspense, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button } from '../../components/Button';
import { ContentSheet, Section } from '../../components/ContentSheet';
import { ChevronLeftIcon, ChevronRightIcon, DownloadCloudIcon, NavigationIcon, PlusIcon } from '../../components/icons';
import { HeaderButton, PageHeader } from '../../components/PageHeader';
import { Sheet } from '../../components/Sheet';
import { CardSkeleton } from '../../components/Skeleton';
import { Segmented, TextTabs, type TabItem } from '../../components/TextTabs';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { useExams, useTimetable } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { useNow } from '../../lib/use-now';
import { spring } from '../../motion/presets';
import type { ScoresSubTab } from '../scores/ScoresContent';
import { CourseEditor, type CourseDraft } from './CourseEditor';
import { ExamEditorSheet, type ExamDraft } from './ExamEditorSheet';
import { ExamPanel } from './ExamPanel';
import { ShareIcon } from './icons';
import { WEEKDAY_LABEL } from './weekday';
import { WeekGrid } from './WeekGrid';

// 低频子面板与导入弹窗按需加载，控制首屏 JS 体积
const ImportSheet = lazy(() => import('./ImportSheet').then((m) => ({ default: m.ImportSheet })));
const ExamImportSheet = lazy(() => import('./ExamImportSheet').then((m) => ({ default: m.ExamImportSheet })));
const ScoresContent = lazy(() => import('../scores/ScoresContent').then((m) => ({ default: m.ScoresContent })));
const CourseReviewPanel = lazy(() => import('../study/CourseReviewPanel').then((m) => ({ default: m.CourseReviewPanel })));
const CalendarPanel = lazy(() => import('../study/CalendarPanel').then((m) => ({ default: m.CalendarPanel })));

type StudyTab = 'timetable' | 'exam' | 'scores' | 'reviews' | 'calendar';
type TimetableMode = 'day' | 'week';

const MODE_KEY = 'gduthelp-timetable-view';
const EMPTY_EXAMS: Exam[] = [];
const MODE_ITEMS: TabItem<TimetableMode>[] = [
  { id: 'day', label: '按天' },
  { id: 'week', label: '整周' },
];

function parseStudyTab(params: URLSearchParams): StudyTab | null {
  const tab = params.get('tab');
  if (tab === 'timetable' || tab === 'exam' || tab === 'scores' || tab === 'reviews' || tab === 'calendar') {
    return tab;
  }
  const legacyView = params.get('view');
  if (legacyView === 'exam') return 'exam';
  if (legacyView === 'day' || legacyView === 'week') return 'timetable';
  return null;
}

function parseScoreSub(raw: string | null): ScoresSubTab | null {
  if (raw === 'gpa' || raw === 'credits' || raw === 'fitness' || raw === 'cet') return raw;
  return null;
}

function readSavedMode(): TimetableMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'week' ? 'week' : 'day';
  } catch {
    return 'day';
  }
}

/** 学期已经过去的比例（0–100），没开学 / 已结束时返回 null */
function semesterPercent(semester: Semester, todayStr: string): number | null {
  const passed = daysBetween(semester.startDate, todayStr) + 1;
  const total = semester.totalWeeks * 7;
  if (passed < 1 || passed > total) return null;
  return Math.round((passed / total) * 100);
}

/** 两节课之间空出 40 分钟以上，就在中间写一行「午休 2 小时 40 分」（同今天页的 TodayClasses） */
function gapLabel(prevEnd: Date, nextStart: Date): string | null {
  const mins = (nextStart.getTime() - prevEnd.getTime()) / 60_000;
  if (mins < 40) return null;
  const h = prevEnd.getHours() + prevEnd.getMinutes() / 60;
  const name = h >= 11 && h < 13.5 ? '午休' : h >= 16.5 && h < 18.75 ? '晚饭' : '空档';
  return `${name} ${formatDuration(mins)}`;
}

const SHEET_FALLBACK = (
  <ContentSheet>
    <CardSkeleton rows={4} />
  </ContentSheet>
);

/**
 * 统一「学业」中心：课表 · 考试 · 成绩 · 选课 · 校历 收拢为一级分页。
 * 天空上写页头、分页和每页的主角信息（周次、日期条、倒计时），其余内容放进唯一的一张 ContentSheet。
 */
export function TimetablePage() {
  const { data, isPending } = useTimetable();
  const examsQuery = useExams();
  const user = useAuth((s) => s.user);
  const now = useNow();
  const [searchParams, setSearchParams] = useSearchParams();
  const semester = data?.semester ?? null;
  const todayStr = today(now);
  const currentWeek = semester ? weekOf(semester, todayStr) : null;

  const [localTab, setLocalTab] = useState<StudyTab>('timetable');
  const [localMode, setLocalMode] = useState<TimetableMode>(readSavedMode);
  const [week, setWeek] = useState<number | null>(null);
  /** 选中的是星期几（1–7）。没选时：本周默认今天，其他周默认周一 */
  const [weekday, setWeekday] = useState<number | null>(null);
  const [draft, setDraft] = useState<CourseDraft | null>(null);
  const [importing, setImporting] = useState(false);
  /** 打开过一次后保持挂载，关闭时才有收起动画 */
  const [importLoaded, setImportLoaded] = useState(false);
  const [examDraft, setExamDraft] = useState<ExamDraft | null>(null);
  const [examImporting, setExamImporting] = useState(false);
  const [examImportLoaded, setExamImportLoaded] = useState(false);
  const [shareInfo, setShareInfo] = useState<TimetableShareCreated | null>(null);

  const activeTab: StudyTab = parseStudyTab(searchParams) ?? localTab;
  const legacyView = searchParams.get('view');
  const activeMode: TimetableMode = legacyView === 'day' || legacyView === 'week' ? legacyView : localMode;
  const requestedScoreSub = parseScoreSub(searchParams.get('sub'));

  const exams = examsQuery.data?.exams ?? EMPTY_EXAMS;
  const upcomingExamCount = useMemo(
    () => exams.filter((e) => examStatus(e, now) !== 'finished').length,
    [exams, now],
  );

  const shareMutation = useMutation({
    mutationFn: () => api<TimetableShareCreated>('/timetable/share', { method: 'POST' }),
    onSuccess: (res) => setShareInfo(res),
    onError: (err) => toast.error(err instanceof ApiError ? err.message : '生成分享码失败'),
  });

  const copyShareCode = async () => {
    if (!shareInfo) return;
    try {
      await navigator.clipboard.writeText(shareInfo.code);
      toast.success(`已复制分享码 ${shareInfo.code}`);
    } catch {
      toast.info(`分享码：${shareInfo.code}`);
    }
  };

  const switchStudyTab = (next: StudyTab) => {
    setLocalTab(next);
    if (searchParams.has('tab') || searchParams.has('view') || searchParams.has('sub')) {
      const sp = new URLSearchParams(searchParams);
      sp.delete('tab');
      sp.delete('view');
      sp.delete('sub');
      setSearchParams(sp, { replace: true });
    }
  };

  const switchMode = (next: TimetableMode) => {
    setLocalMode(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // ignore
    }
    if (searchParams.has('view')) {
      const sp = new URLSearchParams(searchParams);
      sp.delete('view');
      setSearchParams(sp, { replace: true });
    }
  };

  const clearScoreSubParam = () => {
    if (searchParams.has('sub')) {
      const sp = new URLSearchParams(searchParams);
      sp.delete('sub');
      setSearchParams(sp, { replace: true });
    }
  };

  const openImport = () => {
    setImportLoaded(true);
    setImporting(true);
  };
  const openExamImport = () => {
    setExamImportLoaded(true);
    setExamImporting(true);
  };

  const shown = semester ? (week ?? currentWeek ?? (todayStr < semester.startDate ? 1 : semester.totalWeeks)) : 1;
  const selectedWeekday = semester ? (weekday ?? (shown === currentWeek ? parseDate(todayStr).weekday : 1)) : 1;
  const selectedDate = semester ? dateOf(semester, shown, selectedWeekday) : todayStr;
  const periods = periodsFor(user?.campusId);

  const goWeek = (w: number) => {
    if (!semester) return;
    const next = Math.min(semester.totalWeeks, Math.max(1, w));
    setWeek(next);
    if (next === currentWeek) setWeekday(null);
  };

  const tabs: TabItem<StudyTab>[] = [
    { id: 'timetable', label: '课表' },
    { id: 'exam', label: '考试', badge: upcomingExamCount },
    { id: 'scores', label: '成绩' },
    { id: 'reviews', label: '选课' },
    { id: 'calendar', label: '校历' },
  ];

  const headerAction =
    activeTab === 'timetable' && semester ? (
      <>
        {data!.courses.length > 0 && (
          <HeaderButton
            label={shareMutation.isPending ? '正在生成分享码' : '分享课表'}
            disabled={shareMutation.isPending}
            onClick={() => shareMutation.mutate()}
            className={shareMutation.isPending ? 'opacity-50' : ''}
          >
            <ShareIcon size={22} />
          </HeaderButton>
        )}
        <HeaderButton label="导入课表" onClick={openImport}>
          <DownloadCloudIcon size={22} />
        </HeaderButton>
        <HeaderButton
          label="添加课程"
          tone="accent"
          onClick={() => setDraft(activeMode === 'day' ? { weekday: selectedWeekday } : {})}
        >
          <PlusIcon size={24} />
        </HeaderButton>
      </>
    ) : activeTab === 'exam' ? (
      <>
        <HeaderButton label="同步考试安排" onClick={openExamImport}>
          <DownloadCloudIcon size={22} />
        </HeaderButton>
        <HeaderButton label="添加考试" tone="accent" onClick={() => setExamDraft({})}>
          <PlusIcon size={24} />
        </HeaderButton>
      </>
    ) : undefined;

  const eyebrow = semester?.name ?? (isPending ? '正在同步课表…' : '课表与学期安排');

  return (
    <div>
      <PageHeader eyebrow={eyebrow} title="学业" action={headerAction} />
      <TextTabs
        items={tabs}
        value={activeTab}
        onChange={switchStudyTab}
        layoutId="study-tab"
        label="学业板块"
        className="mt-5"
      />

      {activeTab === 'timetable' ? (
        isPending && !data ? (
          SHEET_FALLBACK
        ) : !semester ? (
          <ContentSheet>
            <p className="py-8 text-center text-body text-fg-muted">
              {user?.role === 'admin' ? (
                <>
                  还没有设置当前学期。请先到{' '}
                  <Link to="/me" className="font-medium text-accent">
                    我的 → 学期设置
                  </Link>{' '}
                  填写开学日期和总周数。
                </>
              ) : (
                '正在初始化当前学期，稍候刷新即可导入或添加课程。'
              )}
            </p>
          </ContentSheet>
        ) : (
          (() => {
            const heading = (
              <WeekHeading
                shown={shown}
                currentWeek={currentWeek}
                percent={semesterPercent(semester, todayStr)}
                totalWeeks={semester.totalWeeks}
                mode={activeMode}
                onMode={switchMode}
                onWeek={goWeek}
              />
            );
            const emptyHint =
              data!.courses.length === 0 ? (
                <p className="mt-6 text-center text-caption text-fg-muted">
                  点右上角「添加」录入第一门课，或者「导入」教务系统的课表
                </p>
              ) : null;
            return activeMode === 'day' ? (
              <div className="xl:grid xl:grid-cols-12 xl:items-start xl:gap-10">
                <div className="mt-6 xl:sticky xl:top-6 xl:col-span-5">
                  {heading}
                  <WeekStrip
                    data={data!}
                    campusId={user?.campusId}
                    week={shown}
                    selected={selectedWeekday}
                    todayStr={todayStr}
                    onSelect={setWeekday}
                    onSwipe={(dir) => goWeek(shown + dir)}
                  />
                </div>
                <ContentSheet className="xl:col-span-7">
                  <DayList
                    key={selectedDate}
                    sessions={sessionsOn(data!, selectedDate, user?.campusId)}
                    date={selectedDate}
                    todayStr={todayStr}
                    now={now}
                    onOpen={(id) => {
                      const course = data!.courses.find((c) => c.id === id);
                      if (course) setDraft({ course });
                    }}
                  />
                  {emptyHint}
                </ContentSheet>
              </div>
            ) : (
              <>
                <div className="mt-6">{heading}</div>
                <ContentSheet className="px-2 sm:px-3">
                  <WeekGrid
                    semester={semester}
                    courses={data!.courses}
                    shown={shown}
                    todayStr={todayStr}
                    periods={periods}
                    setDraft={setDraft}
                  />
                  {emptyHint}
                </ContentSheet>
              </>
            );
          })()
        )
      ) : activeTab === 'exam' ? (
        <ExamPanel
          exams={exams}
          isLoading={examsQuery.isPending}
          now={now}
          onAdd={() => setExamDraft({})}
          onImport={openExamImport}
          onEdit={(exam) => setExamDraft({ exam })}
        />
      ) : activeTab === 'scores' ? (
        <ContentSheet>
          <Suspense fallback={<CardSkeleton rows={4} />}>
            <div className="space-y-7">
              <ScoresContent requestedSub={requestedScoreSub} onSubChange={clearScoreSubParam} />
            </div>
          </Suspense>
        </ContentSheet>
      ) : activeTab === 'reviews' ? (
        <ContentSheet>
          <Suspense fallback={<CardSkeleton rows={4} />}>
            <div className="space-y-7">
              <CourseReviewPanel />
            </div>
          </Suspense>
        </ContentSheet>
      ) : (
        <Suspense fallback={SHEET_FALLBACK}>
          <CalendarPanel now={now} />
        </Suspense>
      )}

      {semester && <CourseEditor draft={draft} semester={semester} onClose={() => setDraft(null)} />}
      <ExamEditorSheet draft={examDraft} onClose={() => setExamDraft(null)} />
      <Sheet open={Boolean(shareInfo)} onClose={() => setShareInfo(null)} title="分享本学期课表">
        {shareInfo && (
          <div className="space-y-5 pb-2 text-center">
            <p className="text-callout text-fg-muted">
              把 6 位分享码发给同班或室友，在「学业 → 导入」里输入，就能复制这 {shareInfo.courseCount} 门课（不含你的个人信息）。
            </p>
            <div className="rounded-3xl bg-group py-6">
              <p className="num text-[34px] font-semibold leading-10 tracking-[0.28em]">{shareInfo.code}</p>
              <p className="mt-2 text-caption text-fg-muted">{shareInfo.semesterName} · 7 天内有效</p>
            </div>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => void copyShareCode()}>
                复制分享码
              </Button>
              <Button variant="ghost" onClick={() => setShareInfo(null)}>
                关闭
              </Button>
            </div>
          </div>
        )}
      </Sheet>
      {importLoaded && semester && (
        <Suspense fallback={null}>
          <ImportSheet open={importing} onClose={() => setImporting(false)} semester={semester} courses={data!.courses} />
        </Suspense>
      )}
      {examImportLoaded && (
        <Suspense fallback={null}>
          <ExamImportSheet open={examImporting} onClose={() => setExamImporting(false)} exams={exams} />
        </Suspense>
      )}
    </div>
  );
}

/** 天空上的一行：「第 16 周 · 已过 77%」+ 按天/整周 + 前后周 */
function WeekHeading({
  shown,
  currentWeek,
  percent,
  totalWeeks,
  mode,
  onMode,
  onWeek,
}: {
  shown: number;
  currentWeek: number | null;
  percent: number | null;
  totalWeeks: number;
  mode: TimetableMode;
  onMode: (m: TimetableMode) => void;
  onWeek: (w: number) => void;
}) {
  const isCurrent = currentWeek !== null && shown === currentWeek;
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="flex min-w-0 items-baseline gap-1 whitespace-nowrap text-headline">
        第<span className="num text-[38px] font-[250] leading-[38px] tracking-[-0.05em]">{shown}</span>周
        <span className="ml-1 text-callout font-normal text-fg-muted">
          {currentWeek !== null && !isCurrent ? (
            <button type="button" className="font-medium text-accent" onClick={() => onWeek(currentWeek)}>
              回到本周
            </button>
          ) : percent !== null ? (
            <>
              · 已过 <span className="num">{percent}%</span>
            </>
          ) : (
            <span className="num">· 共 {totalWeeks} 周</span>
          )}
        </span>
      </p>
      <div className="flex shrink-0 items-center gap-0.5">
        <Segmented items={MODE_ITEMS} value={mode} onChange={onMode} layoutId="timetable-mode" label="课表显示模式" />
        <span className="mx-0.5 h-5 w-px bg-hairline" aria-hidden />
        <HeaderButton
          label="上一周"
          disabled={shown <= 1}
          onClick={() => onWeek(shown - 1)}
          className="size-9! disabled:opacity-35"
        >
          <ChevronLeftIcon size={18} />
        </HeaderButton>
        <HeaderButton
          label="下一周"
          disabled={shown >= totalWeeks}
          onClick={() => onWeek(shown + 1)}
          className="-mr-2 size-9! disabled:opacity-35"
        >
          <ChevronRightIcon size={18} />
        </HeaderButton>
      </div>
    </div>
  );
}

/** 一周七天的日期条：选中的一天是墨色圆，有课的日子下面一个小点，周末淡一点；左右滑动切换周 */
function WeekStrip({
  data,
  campusId,
  week,
  selected,
  todayStr,
  onSelect,
  onSwipe,
}: {
  data: TimetableData;
  campusId: string | null | undefined;
  week: number;
  selected: number;
  todayStr: string;
  onSelect: (weekday: number) => void;
  onSwipe: (dir: 1 | -1) => void;
}) {
  const semester = data.semester!;
  const days = useMemo(
    () =>
      WEEKDAY_LABEL.map((label, i) => {
        const wd = i + 1;
        const date = dateOf(semester, week, wd);
        const parsed = parseDate(date);
        return {
          label,
          wd,
          date,
          month: parsed.month,
          day: parsed.day,
          hasClass: sessionsOn(data, date, campusId).length > 0,
        };
      }),
    [campusId, data, semester, week],
  );
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 60 && Math.abs(info.offset.x) > Math.abs(info.offset.y)) onSwipe(info.offset.x < 0 ? 1 : -1);
  };
  return (
    <motion.div
      key={week}
      className="-mx-2 mt-3 grid touch-pan-y grid-cols-7"
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.25}
      onDragEnd={onDragEnd}
    >
      {days.map(({ label, wd, date, month, day, hasClass }) => {
        const active = wd === selected;
        const isToday = date === todayStr;
        const weekend = wd >= 6;
        return (
          <button
            key={label}
            type="button"
            onClick={() => onSelect(wd)}
            className="flex flex-col items-center gap-1 py-1"
            aria-pressed={active}
            aria-label={`周${label} ${month}月${day}日${isToday ? '，今天' : ''}${hasClass ? '，有课' : ''}`}
          >
            <span
              className={`text-caption ${active || isToday ? 'font-semibold text-fg' : weekend ? 'text-fg-subtle' : 'text-fg-muted'}`}
            >
              {label}
            </span>
            <span className="relative grid size-10 place-items-center">
              {active && (
                <motion.span
                  layoutId="timetable-day"
                  className="absolute inset-0 rounded-full bg-fg"
                  transition={spring.snappy}
                />
              )}
              {!active && isToday && <span className="absolute inset-0 rounded-full ring-[1.5px] ring-fg/60" />}
              <span
                className={`num relative text-[19px] font-medium ${
                  active ? 'text-fg-inverse' : weekend ? 'text-fg-muted' : 'text-fg'
                }`}
              >
                {day}
              </span>
            </span>
            <span className={`size-1 rounded-full ${hasClass ? 'bg-fg/45' : 'bg-transparent'}`} aria-hidden />
          </button>
        );
      })}
    </motion.div>
  );
}

/** 选中那天的课：细线行，正在上的那节突出并带进度，空出 40 分钟以上写一行空档 */
function DayList({
  sessions,
  date,
  todayStr,
  now,
  onOpen,
}: {
  sessions: ClassSession[];
  date: string;
  todayStr: string;
  now: Date;
  onOpen: (courseId: string) => void;
}) {
  const navigate = useNavigate();
  const d = parseDate(date);
  const label = date === todayStr ? '今天' : date === addDays(todayStr, 1) ? '明天' : `周${WEEKDAY_LABEL[d.weekday - 1]}`;
  const first = sessions[0];
  const last = sessions[sessions.length - 1];
  return (
    <Section
      title={`${label} · ${d.month}月${d.day}日`}
      meta={sessions.length ? `${sessions.length} 节课` : null}
      action={
        first && last ? (
          <span className="num pr-1.5 text-caption text-fg-subtle">
            {formatHm(first.start)} – {formatHm(last.end)}
          </span>
        ) : undefined
      }
    >
      {sessions.length === 0 ? (
        <p className="py-12 text-center text-callout text-fg-muted">这天没有课，好好休息</p>
      ) : (
        <motion.ul initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: 'easeOut' }}>
          {sessions.map((s, i) => {
            const start = new Date(s.start);
            const end = new Date(s.end);
            const ongoing = now >= start && now < end;
            const done = now >= end;
            const prev = i > 0 ? sessions[i - 1]! : null;
            const prevOngoing = prev ? now >= new Date(prev.start) && now < new Date(prev.end) : false;
            const gap = prev ? gapLabel(new Date(prev.end), start) : null;
            const line = i > 0 && !gap && !ongoing && !prevOngoing;
            const mapped = s.location ? matchCampusBuilding(s.location) : null;
            const leftMin = Math.max(1, Math.ceil((end.getTime() - now.getTime()) / 60_000));
            const progress = ongoing ? (now.getTime() - start.getTime()) / (end.getTime() - start.getTime()) : 0;
            return (
              <Fragment key={`${s.courseId}-${s.periodStart}`}>
                {gap && (
                  <li className="flex h-8 items-center gap-3 text-micro text-fg-subtle" aria-label={gap}>
                    <span className="h-px flex-1 bg-hairline" />
                    <span className="num">{gap}</span>
                    <span className="h-px flex-1 bg-hairline" />
                  </li>
                )}
                <li
                  className={`relative flex items-center gap-2 ${line ? 'border-t border-hairline' : ''} ${
                    ongoing ? '-mx-3 overflow-hidden rounded-2xl bg-group px-3' : ''
                  } ${done ? 'opacity-55' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onOpen(s.courseId)}
                    className="flex min-h-[72px] min-w-0 flex-1 items-center gap-3.5 py-3 text-left transition-opacity active:opacity-70"
                  >
                    <span className="num w-12 shrink-0">
                      <span className="block text-[16px] font-semibold leading-5">{formatHm(start)}</span>
                      <span className="block text-[12px] leading-4 text-fg-subtle">{formatHm(end)}</span>
                    </span>
                    <span className="w-[3px] shrink-0 self-stretch rounded-full" style={{ background: s.color }} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[16px] font-semibold leading-[22px]">{s.name}</span>
                      <span className="block text-caption text-fg-muted">
                        {s.location ? `${s.location} · ` : ''}第 {s.periodStart}
                        {s.periodEnd > s.periodStart ? `–${s.periodEnd}` : ''} 节
                      </span>
                      {ongoing && (
                        <span className="mt-0.5 block text-caption font-semibold text-accent">
                          进行中 · 还剩 <span className="num">{leftMin}</span> 分钟
                        </span>
                      )}
                    </span>
                  </button>
                  {mapped && s.location && (
                    <button
                      type="button"
                      onClick={() => void navigate(`/map?q=${encodeURIComponent(s.location!)}`)}
                      title={`在 3D 校园地图中导航到 ${mapped.name}`}
                      aria-label={`导航到 ${s.location}`}
                      className="grid size-9 shrink-0 place-items-center rounded-full text-fg-muted transition-colors hover:bg-group hover:text-fg"
                    >
                      <NavigationIcon size={16} />
                    </button>
                  )}
                  {ongoing && (
                    <span className="absolute inset-x-3 bottom-0 h-[3px] overflow-hidden rounded-full bg-hairline" aria-hidden>
                      <span
                        className="block h-full origin-left rounded-full bg-accent"
                        style={{ transform: `scaleX(${progress})` }}
                      />
                    </span>
                  )}
                </li>
              </Fragment>
            );
          })}
        </motion.ul>
      )}
    </Section>
  );
}

import {
  daysBetween,
  examCountdownText,
  examStatus,
  matchCampusBuilding,
  nextUpcomingExam,
  parseDate,
  sortExams,
  today,
  type Exam,
} from '@gduthelp/shared';
import { motion } from 'motion/react';
import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/Button';
import { ContentSheet, ROW_LIST, Section, SectionLink } from '../../components/ContentSheet';
import { NavigationIcon } from '../../components/icons';
import { CardSkeleton } from '../../components/Skeleton';
import { isNative } from '../../lib/platform';
import { WEEKDAY_LABEL } from './weekday';

interface ExamPanelProps {
  exams: Exam[];
  isLoading: boolean;
  now: Date;
  onAdd: () => void;
  onImport: () => void;
  onEdit: (exam: Exam) => void;
}

/**
 * 考试分页：天空上是下一场考试的倒计时（细体大数字），内容页里是待考 / 已结束两组细线行。
 * 自带一张 ContentSheet（学业页每个分页只有这一张）。
 */
export function ExamPanel({ exams, isLoading, now, onAdd, onImport, onEdit }: ExamPanelProps) {
  const navigate = useNavigate();

  const { activeExams, finishedExams, nextExam } = useMemo(() => {
    const sorted = sortExams(exams, now);
    const active: Exam[] = [];
    const finished: Exam[] = [];
    for (const e of sorted) {
      if (examStatus(e, now) === 'finished') finished.push(e);
      else active.push(e);
    }
    return { activeExams: active, finishedExams: finished, nextExam: nextUpcomingExam(exams, now) };
  }, [exams, now]);

  if (isLoading && exams.length === 0) {
    return (
      <ContentSheet>
        <CardSkeleton rows={3} />
      </ContentSheet>
    );
  }

  if (exams.length === 0) {
    return (
      <ContentSheet>
        <div className="mx-auto max-w-md py-10 text-center">
          <p className="text-headline">还没有考试安排</p>
          <p className="mt-1.5 text-callout text-fg-muted">
            可以从广工教务系统一键同步期末考试的时间、考场和座位号，也可以手动录入四六级、期中测验。
            {isNative ? '导入后会自动排好考前一天与考前 1 小时提醒。' : ''}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Button className="h-11 px-5 text-callout" onClick={onImport}>
              {isNative ? '从教务系统同步' : '导入考试安排'}
            </Button>
            <Button variant="ghost" className="h-11 px-5 text-callout" onClick={onAdd}>
              手动添加考试
            </Button>
          </div>
        </div>
      </ContentSheet>
    );
  }

  const goMap = (loc: string) => void navigate(`/map?q=${encodeURIComponent(loc)}`);

  return (
    <div className="xl:grid xl:grid-cols-12 xl:items-start xl:gap-10">
      <ExamHero
        next={nextExam}
        now={now}
        activeCount={activeExams.length}
        finishedCount={finishedExams.length}
        onOpen={onEdit}
      />
      <ContentSheet className="xl:col-span-7">
        <div className="space-y-7">
          {activeExams.length > 0 && (
            <Section
              title="待考"
              meta={activeExams.length}
              action={<SectionLink onClick={onImport}>{isNative ? '教务同步' : '导入'}</SectionLink>}
            >
              <ul className={ROW_LIST}>
                {activeExams.map((exam) => (
                  <ExamRow key={exam.id} exam={exam} now={now} onEdit={() => onEdit(exam)} onNavigate={goMap} />
                ))}
              </ul>
            </Section>
          )}
          {finishedExams.length > 0 && (
            <Section title="已结束" meta={finishedExams.length}>
              <ul className={ROW_LIST}>
                {finishedExams.map((exam) => (
                  <ExamRow key={exam.id} exam={exam} now={now} onEdit={() => onEdit(exam)} onNavigate={goMap} />
                ))}
              </ul>
            </Section>
          )}
        </div>
      </ContentSheet>
    </div>
  );
}

/** 天空上的倒计时：「还剩 7 天」里的 7 是全页的主角 */
function ExamHero({
  next,
  now,
  activeCount,
  finishedCount,
  onOpen,
}: {
  next: Exam | null;
  now: Date;
  activeCount: number;
  finishedCount: number;
  onOpen: (exam: Exam) => void;
}) {
  const summary = (
    <p className="mt-2 text-caption text-fg-muted">
      待考 <span className="num">{activeCount}</span> 场 · 已结束 <span className="num">{finishedCount}</span> 场
    </p>
  );
  if (!next) {
    return (
      <section className="mt-7 xl:col-span-5">
        <p className="text-caption font-semibold text-fg-muted">考试</p>
        <h2 className="mt-1.5 text-title">记录的考试都考完了</h2>
        {summary}
      </section>
    );
  }
  const status = examStatus(next, now);
  const days = daysBetween(today(now), next.examDate);
  const big = status === 'upcoming' && days >= 2;
  const parsed = parseDate(next.examDate);
  return (
    <section className="mt-7 xl:sticky xl:top-6 xl:col-span-5" aria-label="下一场考试">
      <p className="flex items-center gap-2 text-caption font-semibold">
        <span className={`size-2 rounded-full ${status === 'upcoming' ? 'bg-amber-500' : 'bg-accent'}`} aria-hidden />
        下一场
      </p>
      <button type="button" onClick={() => onOpen(next)} className="mt-1 block max-w-full text-left">
        <span className="line-clamp-2 text-[26px] font-bold leading-8 tracking-tight">{next.courseName}</span>
      </button>
      <div className="mt-2 flex items-end gap-5">
        {big ? (
          <p className="flex items-baseline gap-1.5">
            <span className="text-callout text-fg-muted">还剩</span>
            <span className="num text-[64px] font-[250] leading-[60px] tracking-[-0.05em]">{days}</span>
            <span className="text-headline">天</span>
          </p>
        ) : (
          <p className={`num text-title ${status === 'upcoming' ? '' : 'text-accent'}`}>{examCountdownText(next, now)}</p>
        )}
        <p className="num pb-1.5 text-callout text-fg-muted">
          {parsed.month}月{parsed.day}日 周{WEEKDAY_LABEL[parsed.weekday - 1]} · {next.startTime}–{next.endTime}
          {next.location ? <span className="block">{next.location}</span> : null}
        </p>
      </div>
      {summary}
    </section>
  );
}

function ExamRow({
  exam,
  now,
  onEdit,
  onNavigate,
}: {
  exam: Exam;
  now: Date;
  onEdit: () => void;
  onNavigate: (location: string) => void;
}) {
  const status = examStatus(exam, now);
  const countdown = examCountdownText(exam, now);
  const parsed = parseDate(exam.examDate);
  const weekdayLabel = WEEKDAY_LABEL[parsed.weekday - 1] ?? '';
  const canNavigate = Boolean(exam.location && matchCampusBuilding(exam.location));
  const countdownClass =
    status === 'ongoing' || status === 'today'
      ? 'font-semibold text-accent'
      : status === 'finished'
        ? 'text-fg-subtle'
        : 'font-medium text-fg';

  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className={`flex items-center gap-2 ${status === 'finished' ? 'opacity-60' : ''}`}
    >
      <button
        type="button"
        onClick={onEdit}
        className="flex min-h-[76px] min-w-0 flex-1 items-center gap-3.5 py-3 text-left transition-opacity active:opacity-70"
      >
        <span className="num w-11 shrink-0 self-start pt-0.5 text-center">
          <span className="block text-[17px] font-semibold leading-[22px]">
            {parsed.month}/{parsed.day}
          </span>
          <span className="block text-micro text-fg-subtle">周{weekdayLabel}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-3">
            <span className="line-clamp-2 min-w-0 flex-1 text-[16px] font-semibold leading-[22px]">{exam.courseName}</span>
            <span className={`num shrink-0 text-caption ${countdownClass}`}>{countdown}</span>
          </span>
          <span className="block text-caption text-fg-muted">
            <span className="num">
              {exam.startTime}–{exam.endTime}
            </span>
            {exam.location ? ` · ${exam.location}` : ''}
            {exam.seatNo ? (
              <span className="whitespace-nowrap">
                {' · 座位 '}
                <span className="num font-medium text-fg">{exam.seatNo}</span>
              </span>
            ) : null}
          </span>
          {(exam.examType || exam.campus || exam.source === 'import') && (
            <span className="block text-caption text-fg-subtle">
              {[exam.examType, exam.campus, exam.source === 'import' ? '教务同步' : null].filter(Boolean).join(' · ')}
            </span>
          )}
          {exam.note && <span className="block text-caption text-fg-subtle">备注：{exam.note}</span>}
        </span>
      </button>
      {canNavigate && status !== 'finished' && (
        <button
          type="button"
          onClick={() => onNavigate(exam.location!)}
          aria-label={`去考场 ${exam.location}`}
          title="去考场"
          className="grid size-9 shrink-0 place-items-center rounded-full text-fg-muted transition-colors hover:bg-group hover:text-fg"
        >
          <NavigationIcon size={16} />
        </button>
      )}
    </motion.li>
  );
}

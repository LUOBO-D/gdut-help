import {
  computeGpaSummary,
  simulateGpaWithCourse,
  type CourseGrade,
} from '@gduthelp/shared';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { ROW_LIST, Section } from '../../components/ContentSheet';
import { CardSkeleton } from '../../components/Skeleton';
import { Segmented } from '../../components/TextTabs';
import { isNative } from '../../lib/platform';
import { formatRelativeSyncTime } from '../../lib/scores-sync';
import { stagger } from '../../motion/presets';
import { COL_LEFT, COL_RIGHT, Dot, HERO_NUM, InkChip, Notice, TextAction, TWO_COL } from './score-ui';

interface GpaPanelProps {
  grades: CourseGrade[];
  syncedAt: string | null;
  isLoading: boolean;
  syncing: boolean;
  syncHint: string | null;
  onSync: () => void;
  onAdd: () => void;
  onImport: () => void;
  onEdit: (grade: CourseGrade) => void;
}

const SCOPE_ITEMS = [
  { id: 'all', label: '全部' },
  { id: 'required', label: '仅必修' },
] as const;

/** 分数：深色数字；挂科用危险色，4.0 以上加粗，不用彩色徽标 */
function scoreClass(g: CourseGrade): string {
  if (g.gradePoint <= 0) return 'font-semibold text-danger';
  if (g.gradePoint >= 4.0) return 'font-semibold text-fg';
  return 'font-normal text-fg';
}

export function GpaPanel({
  grades,
  syncedAt,
  isLoading,
  syncing,
  syncHint,
  onSync,
  onAdd,
  onImport,
  onEdit,
}: GpaPanelProps) {
  const [requiredOnly, setRequiredOnly] = useState(false);
  const [selectedSem, setSelectedSem] = useState<string | null>(null);
  const [simOpen, setSimOpen] = useState(false);
  const [simCredits, setSimCredits] = useState('3');
  const [simScore, setSimScore] = useState('90');

  const allSummary = computeGpaSummary(grades, { requiredOnly });
  const activeSem =
    selectedSem && allSummary.semesters.some((s) => s.semesterCode === selectedSem) ? selectedSem : null;
  const viewSummary = activeSem
    ? computeGpaSummary(grades, { requiredOnly, semesterCode: activeSem })
    : allSummary;

  const simCreditsNum = Number(simCredits);
  const simResult =
    simOpen && Number.isFinite(simCreditsNum) && simCreditsNum > 0 && simScore.trim()
      ? simulateGpaWithCourse(allSummary, simCreditsNum, simScore)
      : null;

  if (isLoading && grades.length === 0) {
    return <CardSkeleton rows={4} />;
  }

  if (grades.length === 0) {
    return (
      <Section title="绩点">
        <p className="text-headline">还没有课程成绩</p>
        <p className="mt-1 max-w-md text-callout text-fg-muted">
          {isNative
            ? '登录一次广工统一认证，自动拉取全部已出分课程，按广工 5.0 制算总绩点和必修绩点；之后进页自动刷新。'
            : '粘贴教务系统的成绩表格一键导入，或手动录入课程，按广工 5.0 制算绩点。'}
        </p>
        {syncHint && (
          <div className="mt-3">
            <Notice>{syncHint}</Notice>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2.5">
          {isNative ? (
            <Button className="h-11 px-5 text-callout" loading={syncing} onClick={onSync}>
              同步教务成绩
            </Button>
          ) : (
            <Button className="h-11 px-5 text-callout" onClick={onImport}>
              粘贴导入成绩
            </Button>
          )}
          <Button variant="ghost" className="h-11 px-5 text-callout" onClick={onAdd}>
            手动添加 / 试算
          </Button>
        </div>
      </Section>
    );
  }

  const scopeLabel = requiredOnly ? '必修' : '全部课程';

  return (
    <motion.div variants={stagger.container} initial="hidden" animate="show" className={TWO_COL}>
      {/* 左：绩点总览（电脑上停在左侧） */}
      <motion.div variants={stagger.item} className={`${COL_LEFT} xl:sticky xl:top-6`}>
        <Section
          title={activeSem ? (viewSummary.semesters[0]?.semesterName ?? activeSem) : '累计绩点'}
          meta="5.0 制"
          action={
            <Segmented
              items={SCOPE_ITEMS}
              value={requiredOnly ? 'required' : 'all'}
              onChange={(v) => setRequiredOnly(v === 'required')}
              layoutId="gpa-scope-seg"
              label="绩点统计范围"
            />
          }
        >
          <div className="mt-1 flex items-end gap-4">
            <span className={HERO_NUM}>{viewSummary.gpa.toFixed(2)}</span>
            <div className="min-w-0 pb-1">
              <p className="flex items-center gap-1.5 text-caption font-semibold">
                <Dot tone={viewSummary.meetsDegreeLine ? 'ok' : 'bad'} />
                <span className={viewSummary.meetsDegreeLine ? 'text-fg' : 'text-danger'}>
                  {viewSummary.meetsDegreeLine ? '已达学位要求（绩点 1.6）' : '未达学位要求（绩点 1.6）'}
                </span>
              </p>
              <p className="mt-0.5 text-caption text-fg-muted">
                {scopeLabel}平均学分绩点 · <span className="num">满分 5.00</span>
              </p>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-4 border-y border-hairline py-3">
            <Stat label="加权均分" value={viewSummary.weightedAvg !== null ? viewSummary.weightedAvg.toFixed(1) : '--'} />
            <Stat label="已获学分" value={`${viewSummary.earnedCredits}`} />
            <Stat label="课程" value={`${viewSummary.courseCount}`} />
            <Stat label="未通过" value={`${viewSummary.failedCount}`} danger={viewSummary.failedCount > 0} />
          </dl>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span className="text-caption text-fg-subtle">{formatRelativeSyncTime(syncedAt)}</span>
            <div className="flex items-center gap-4">
              <TextAction onClick={onAdd}>添课</TextAction>
              <TextAction onClick={() => setSimOpen((v) => !v)}>{simOpen ? '收起试算' : '目标试算'}</TextAction>
              {isNative ? (
                <TextAction disabled={syncing} onClick={onSync}>
                  {syncing ? '正在同步…' : '刷新'}
                </TextAction>
              ) : (
                <TextAction onClick={onImport}>粘贴更新</TextAction>
              )}
            </div>
          </div>

          {syncHint && (
            <div className="mt-3">
              <Notice action={isNative ? <TextAction onClick={onSync}>去同步</TextAction> : undefined}>{syncHint}</Notice>
            </div>
          )}

          {/* 目标绩点试算 */}
          {simOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="mt-4 rounded-2xl bg-group p-4"
            >
              <p className="text-callout font-medium">下一门课考到这个分，累计绩点会变成多少？</p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-callout text-fg-muted">
                <input
                  className="field num h-10 w-16 px-3 text-callout"
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="20"
                  value={simCredits}
                  onChange={(e) => setSimCredits(e.target.value)}
                  aria-label="模拟学分"
                />
                <span>学分，考</span>
                <input
                  className="field num h-10 w-24 px-3 text-callout"
                  value={simScore}
                  onChange={(e) => setSimScore(e.target.value)}
                  placeholder="90 或 优秀"
                  aria-label="模拟成绩"
                />
              </div>
              {simResult && (
                <p className="mt-3 flex items-baseline gap-2">
                  <span className="text-caption text-fg-muted">累计变为</span>
                  <span className="num text-title font-semibold">{simResult.newGpa.toFixed(2)}</span>
                  <span className={`num text-caption font-medium ${simResult.delta < 0 ? 'text-danger' : 'text-fg-muted'}`}>
                    {simResult.delta >= 0 ? `+${simResult.delta.toFixed(2)}` : simResult.delta.toFixed(2)}
                  </span>
                </p>
              )}
            </motion.div>
          )}
        </Section>
      </motion.div>

      {/* 右：学期筛选 + 各学期课程成绩 */}
      <motion.div variants={stagger.item} className={COL_RIGHT}>
        {allSummary.semesters.length > 1 && (
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 xl:mx-0 xl:flex-wrap xl:px-0">
            <InkChip active={activeSem === null} onClick={() => setSelectedSem(null)} className="shrink-0">
              全部学期
            </InkChip>
            {allSummary.semesters.map((sem) => (
              <InkChip
                key={sem.semesterCode}
                active={activeSem === sem.semesterCode}
                onClick={() => setSelectedSem(sem.semesterCode)}
                className="shrink-0 whitespace-nowrap"
              >
                {sem.semesterName}
                <span className="num ml-1.5 opacity-70">{sem.gpa.toFixed(2)}</span>
              </InkChip>
            ))}
          </div>
        )}

        {viewSummary.semesters.map((sem) => (
          <Section
            key={sem.semesterCode}
            title={sem.semesterName}
            action={
              <span className="num text-caption text-fg-muted">
                绩点 <span className="font-semibold text-fg">{sem.gpa.toFixed(2)}</span> · {sem.totalCredits} 学分
              </span>
            }
          >
            <ul className={ROW_LIST}>
              {sem.grades.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => onEdit(g)}
                    className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors active:bg-group"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-body">{g.courseName}</p>
                      <p className="mt-0.5 truncate text-caption text-fg-muted">
                        <span className="num">
                          {g.credits} 学分 · 绩点 {g.gradePoint.toFixed(1)}
                        </span>
                        {g.courseType ? ` · ${g.courseType}` : ''}
                        {g.examType && !/正常/.test(g.examType) ? ` · ${g.examType}` : ''}
                        {g.source === 'manual' ? ' · 手动' : ''}
                      </p>
                    </div>
                    <span className={`num min-w-10 shrink-0 text-right text-headline ${scoreClass(g)}`}>{g.scoreText}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        ))}
      </motion.div>
    </motion.div>
  );
}

function Stat({ label, value, danger = false }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-micro text-fg-muted">{label}</dt>
      <dd className={`num mt-0.5 text-headline ${danger ? 'text-danger' : ''}`}>{value}</dd>
    </div>
  );
}

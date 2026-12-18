import {
  computeCreditProgress,
  DEFAULT_CREDIT_PLAN,
  type CourseGrade,
  type CreditBucketKey,
  type CreditPlan,
} from '@gduthelp/shared';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { ROW_LIST, Section, SectionLink } from '../../components/ContentSheet';
import { ChevronRightIcon } from '../../components/icons';
import { CardSkeleton } from '../../components/Skeleton';
import { isNative } from '../../lib/platform';
import { formatRelativeSyncTime } from '../../lib/scores-sync';
import { stagger } from '../../motion/presets';
import { COL_LEFT, COL_RIGHT, Dot, HERO_NUM, Meter, TWO_COL } from './score-ui';

interface CreditProgressPanelProps {
  grades: CourseGrade[];
  plan: CreditPlan | undefined;
  syncedAt: string | null;
  isLoading: boolean;
  syncing: boolean;
  onSync: () => void;
  onImportGrades: () => void;
  onEditPlan: () => void;
}

/**
 * 广工毕业学分进度：
 * - 已修学分按五大培养模块归类，显示总进度、各模块缺口和待重修课程；
 * - 目标可按本专业培养方案调整；安卓端可直连教务核对培养方案学分。
 */
export function CreditProgressPanel({
  grades,
  plan,
  syncedAt,
  isLoading,
  syncing,
  onSync,
  onImportGrades,
  onEditPlan,
}: CreditProgressPanelProps) {
  const [expandedBucket, setExpandedBucket] = useState<CreditBucketKey | null>(null);

  if (isLoading && grades.length === 0) {
    return <CardSkeleton rows={4} />;
  }

  const effectivePlan = plan ?? DEFAULT_CREDIT_PLAN;
  const summary = computeCreditProgress(grades, effectivePlan);

  return (
    <motion.div variants={stagger.container} initial="hidden" animate="show" className={TWO_COL}>
      <motion.div variants={stagger.item} className={`${COL_LEFT} xl:sticky xl:top-6`}>
        {/* 毕业学分总进度 */}
        <Section
          title="毕业学分"
          meta={effectivePlan.majorName ?? '默认工科参考'}
          action={<SectionLink onClick={onEditPlan}>调目标</SectionLink>}
        >
          <div className="mt-1 flex items-end justify-between gap-4">
            <p className="flex items-baseline gap-2">
              <span className={HERO_NUM}>{summary.earnedTotal}</span>
              <span className="num text-callout text-fg-muted">/ {summary.targetTotal} 学分</span>
            </p>
            <p className="pb-1 text-right text-caption text-fg-muted">
              {summary.remainingTotal > 0 ? (
                <>
                  还差 <span className="num text-headline text-fg">{summary.remainingTotal}</span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
                  <Dot tone="ok" />
                  已修满
                </span>
              )}
            </p>
          </div>

          <Meter value={summary.percent} className="mt-4" label={`毕业学分进度 ${summary.percent}%`} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-caption text-fg-muted">
            <span>
              <span className="num font-medium text-fg">{summary.percent}%</span> · 已通过{' '}
              <span className="num">{summary.passedCourseCount}</span> 门
              {summary.failedCourses.length > 0 && (
                <span className="text-danger">
                  {' '}
                  · 待重修 <span className="num font-semibold">{summary.failedCourses.length}</span> 门
                </span>
              )}
            </span>
            <span className="text-fg-subtle">{formatRelativeSyncTime(effectivePlan.officialSyncedAt ?? syncedAt)}</span>
          </div>

          <div className="mt-5">
            {isNative ? (
              <Button className="h-11 px-5 text-callout" loading={syncing} onClick={onSync}>
                查询教务最新学分
              </Button>
            ) : (
              <Button className="h-11 px-5 text-callout" onClick={onImportGrades}>
                导入教务成绩核算
              </Button>
            )}
          </div>
        </Section>

        {/* 教务官方培养方案审核（安卓直连同步到时才有） */}
        {summary.hasOfficialAudit && (
          <Section title="教务培养方案审核" meta="教务直连">
            <ul className={ROW_LIST}>
              {effectivePlan.officialModules.map((m) => {
                const pct = m.required > 0 ? Math.min(100, Math.round((m.earned / m.required) * 100)) : 100;
                return (
                  <li key={m.name} className="py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-body">{m.name}</span>
                      <span className="num shrink-0 text-caption text-fg-muted">
                        <span className="text-callout font-semibold text-fg">{m.earned}</span> / {m.required}
                        {m.missing > 0 ? (
                          <span className="ml-2 text-fg">缺 {m.missing}</span>
                        ) : (
                          <span className="ml-2 inline-flex items-center gap-1">
                            <Dot tone="ok" />
                            已满
                          </span>
                        )}
                      </span>
                    </div>
                    <Meter value={pct} className="mt-2" />
                  </li>
                );
              })}
            </ul>
          </Section>
        )}
      </motion.div>

      <motion.div variants={stagger.item} className={COL_RIGHT}>
        {/* 五大培养模块（点开看课程） */}
        <Section title="各模块进度" meta="点开看已修课程">
          <ul className={ROW_LIST}>
            {summary.buckets.map((b) => {
              const isOpen = expandedBucket === b.key;
              const done = b.target > 0 && b.earned >= b.target;
              return (
                <li key={b.key}>
                  <button
                    type="button"
                    onClick={() => setExpandedBucket(isOpen ? null : b.key)}
                    aria-expanded={isOpen}
                    className="w-full py-3 text-left"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span className="truncate text-body">{b.label}</span>
                        <span className="num shrink-0 text-caption text-fg-subtle">{b.courseCount} 门</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="num text-caption text-fg-muted">
                          <span className="text-callout font-semibold text-fg">{b.earned}</span> / {b.target}
                        </span>
                        <ChevronRightIcon
                          size={14}
                          className={`text-fg-subtle transition-transform ${isOpen ? 'rotate-90' : ''}`}
                        />
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <Meter value={b.percent} className="flex-1" />
                      <span className="num w-16 shrink-0 text-right text-caption text-fg-muted">
                        {done ? (
                          <span className="inline-flex items-center gap-1">
                            <Dot tone="ok" />
                            已达标
                          </span>
                        ) : (
                          `差 ${b.remaining}`
                        )}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                      className="mb-3 rounded-2xl bg-group px-3.5 py-1"
                    >
                      {b.courses.length === 0 ? (
                        <p className="py-2.5 text-caption text-fg-muted">这个模块还没有已通过的课程</p>
                      ) : (
                        <ul className={ROW_LIST}>
                          {b.courses.map((c) => (
                            <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                              <div className="min-w-0">
                                <p className="truncate text-callout">{c.courseName}</p>
                                <p className="truncate text-caption text-fg-muted">
                                  {c.semesterName}
                                  {c.courseType ? ` · ${c.courseType}` : ''}
                                </p>
                              </div>
                              <span className="num shrink-0 text-caption text-fg-muted">
                                {c.credits} 分 · <span className="text-fg">{c.scoreText}</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </motion.div>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>

        {/* 未通过 / 待补考重修 */}
        {summary.failedCourses.length > 0 && (
          <Section
            title={<span className="text-danger">未通过 · 待补考重修</span>}
            meta={`${summary.failedCredits} 学分`}
          >
            <ul className={ROW_LIST}>
              {summary.failedCourses.map((c) => (
                <li key={c.id} className="flex min-h-12 items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-body">{c.courseName}</p>
                    <p className="text-caption text-fg-muted">{c.semesterName}</p>
                  </div>
                  <span className="num shrink-0 text-caption text-fg-muted">
                    {c.credits} 分 · <span className="text-headline font-semibold text-danger">{c.scoreText}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </motion.div>
    </motion.div>
  );
}

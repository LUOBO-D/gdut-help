import {
  SECOND_CLASS_CATEGORY_LABELS,
  type SecondClassCategory,
  type SecondClassRecord,
  type SecondClassSummaryResponse,
} from '@gduthelp/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { ROW_LIST, Section } from '../../components/ContentSheet';
import { ExternalLinkIcon } from '../../components/icons';
import { CardSkeleton } from '../../components/Skeleton';
import { openOfficialWebPage } from '../../lib/jw';
import { isNative } from '../../lib/platform';
import { formatRelativeSyncTime } from '../../lib/scores-sync';
import { GDUT_WECOM_GUIDE_URL, GDUT_XSGL_STUDENT_URL } from '../../lib/second-class';
import { COL_LEFT, COL_RIGHT, Dot, InkChip, Meter, Notice, TextAction, TWO_COL } from './score-ui';
import type { SecondClassDraft } from './SecondClassEditorSheet';

type Scope = 'semester' | 'year';

const QUICK_TEMPLATES: { title: string; category: SecondClassCategory; hours: number }[] = [
  { title: '学术/创新讲座', category: 'innovation', hours: 2 },
  { title: '校园志愿服务', category: 'volunteer', hours: 4 },
  { title: '文体/社团活动', category: 'culture', hours: 2 },
  { title: '社会实践调研', category: 'practice', hours: 8 },
];

interface SecondClassPanelProps {
  summary: SecondClassSummaryResponse | undefined;
  isLoading: boolean;
  syncing: boolean;
  syncHint: string | null;
  onSync: () => void;
  onAdd: (draft?: SecondClassDraft) => void;
  onOpenImport: () => void;
  onEdit: (record: SecondClassRecord) => void;
}

/**
 * 广工第二课堂时长：「当前学期」和「当前学年」两个口径并排对照，点哪个看哪个的模块分布和活动明细。
 */
export function SecondClassPanel({
  summary,
  isLoading,
  syncing,
  syncHint,
  onSync,
  onAdd,
  onOpenImport,
  onEdit,
}: SecondClassPanelProps) {
  const [scope, setScope] = useState<Scope>('semester');

  if (isLoading && !summary) {
    return <CardSkeleton rows={4} />;
  }

  if (!summary) {
    return <p className="py-2 text-callout text-fg-muted">正在加载第二课堂数据…</p>;
  }

  const sem = summary.currentSemester;
  const yr = summary.currentAcademicYear;
  const active = scope === 'semester' ? sem : yr;
  const scopeName = scope === 'semester' ? '当前学期' : '当前学年';

  return (
    <div className={TWO_COL}>
      <div className={COL_LEFT}>
        {/* 学期 / 学年 两个口径并排，点选切换下面的明细 */}
        <Section title="第二课堂时长" meta={formatRelativeSyncTime(summary.syncedAt)}>
          <div className="mt-1 grid grid-cols-2 gap-2" role="group" aria-label="统计口径">
            {(
              [
                { key: 'semester', badge: '当前学期', title: summary.semesterName, stats: sem },
                { key: 'year', badge: '当前学年', title: `${summary.academicYear} 学年`, stats: yr },
              ] as const
            ).map(({ key, badge, title, stats }) => {
              const selected = scope === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setScope(key)}
                  aria-pressed={selected}
                  className={`rounded-2xl p-3.5 text-left transition-colors ${
                    selected ? 'bg-group ring-1 ring-fg' : 'text-fg-muted hover:bg-group'
                  }`}
                >
                  <span className="flex items-center justify-between gap-1 text-label">
                    <span className={selected ? 'text-fg' : ''}>{badge}</span>
                    <span className="num font-medium text-fg-muted">{stats.percent}%</span>
                  </span>
                  <span className={`num mt-1.5 block text-[40px] font-[250] leading-[44px] tracking-[-0.04em] ${selected ? 'text-fg' : ''}`}>
                    {stats.totalHours}
                    <span className="ml-1 text-caption font-medium tracking-normal text-fg-muted">小时</span>
                  </span>
                  <span className="mt-0.5 block truncate text-caption text-fg-muted">
                    {title} · 目标 <span className="num">{stats.targetHours}h</span>
                  </span>
                  <Meter value={stats.percent} tone={selected ? 'ink' : 'muted'} className="mt-2.5" />
                </button>
              );
            })}
          </div>

          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg-muted">
            <span>
              已认定 <span className="num font-semibold text-fg">{active.approvedHours}h</span>
            </span>
            {active.pendingHours > 0 && (
              <span className="inline-flex items-center gap-1">
                <Dot tone="warn" />
                待审核 <span className="num font-semibold text-fg">{active.pendingHours}h</span>
              </span>
            )}
            {active.totalCredits > 0 && (
              <span>
                折算二课分 <span className="num font-semibold text-fg">{active.totalCredits}</span>
              </span>
            )}
            <span>
              {active.remainingHours > 0 ? (
                <>
                  距目标还差 <span className="num">{active.remainingHours}h</span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-fg">
                  <Dot tone="ok" />
                  已达成目标
                </span>
              )}
            </span>
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button className="h-11 px-5 text-callout" onClick={onOpenImport}>
              粘贴导入 / 调目标
            </Button>
            <Button variant="ghost" className="h-11 px-4 text-callout" onClick={() => onAdd({})}>
              手动记一笔
            </Button>
            {isNative && (
              <Button variant="ghost" className="h-11 px-4 text-callout" loading={syncing} onClick={onSync}>
                同步教务创新项
              </Button>
            )}
          </div>

          {syncHint && (
            <div className="mt-3">
              <Notice>{syncHint}</Notice>
            </div>
          )}
        </Section>

        {/* 官方入口：企业微信工作台 */}
        <Section title="官方查时长" meta="企业微信端内授权">
          <ol className="space-y-1.5 text-caption text-fg-muted">
            <li>
              <span className="num mr-1.5 text-fg">1</span>打开「企业微信」→「广东工业大学」→ 底部「工作台」→「第二课堂」看实时时长。
            </li>
            <li>
              <span className="num mr-1.5 text-fg">2</span>
              工作台只能在企业微信里打开；看完可复制活动列表到「粘贴导入」，或「手动记一笔」存档对照目标。
            </li>
          </ol>
          <div className="mt-3 flex flex-wrap gap-4">
            <TextAction onClick={() => void openOfficialWebPage(GDUT_WECOM_GUIDE_URL)} className="inline-flex items-center gap-1">
              <ExternalLinkIcon size={13} />
              企微激活攻略
            </TextAction>
            <TextAction onClick={() => void openOfficialWebPage(GDUT_XSGL_STUDENT_URL)} className="inline-flex items-center gap-1">
              <ExternalLinkIcon size={13} />
              学工系统（劳动 / 综测）
            </TextAction>
          </div>
        </Section>
      </div>

      <div className={COL_RIGHT}>
        {/* 六大模块分布 */}
        <Section title={`六大模块 · ${scopeName}`} meta={`${active.count} 项活动`}>
          <ul className={`${ROW_LIST} sm:grid sm:grid-cols-2 sm:gap-x-8 sm:divide-y-0`}>
            {active.byCategory.map((item) => (
              <li key={item.category} className="flex items-baseline justify-between gap-3 py-2.5 sm:border-b sm:border-hairline">
                <span className="text-body">{item.label}</span>
                <span className="num text-caption text-fg-muted">
                  <span className="text-callout font-semibold text-fg">{item.hours}h</span> · {item.count} 次
                </span>
              </li>
            ))}
          </ul>
        </Section>

        {/* 活动明细 */}
        <Section
          title={scope === 'semester' ? `${summary.semesterName}活动` : `${summary.academicYear} 学年活动`}
          action={active.records.length ? <span className="pr-1.5 text-caption text-fg-subtle">点一条可编辑</span> : undefined}
        >
          {active.records.length === 0 ? (
            <div className="py-1">
              <p className="text-callout text-fg-muted">{scopeName}还没有记录。选一个常见活动快速记一笔：</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {QUICK_TEMPLATES.map((tpl) => (
                  <InkChip
                    key={tpl.title}
                    active={false}
                    onClick={() =>
                      onAdd({
                        presetTitle: tpl.title,
                        presetCategory: tpl.category,
                        presetHours: tpl.hours,
                      })
                    }
                  >
                    {tpl.title}
                    <span className="num ml-1">{tpl.hours}h</span>
                  </InkChip>
                ))}
              </div>
            </div>
          ) : (
            <ul className={ROW_LIST}>
              {active.records.map((rec) => (
                <li key={rec.id}>
                  <button
                    type="button"
                    onClick={() => onEdit(rec)}
                    className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-xl px-2 py-2.5 text-left transition-colors active:bg-group"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2">
                        <span className="truncate text-body">{rec.title}</span>
                        {rec.status === 'pending' && (
                          <span className="inline-flex shrink-0 items-center gap-1 text-caption text-fg-muted">
                            <Dot tone="warn" />
                            待审核
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 truncate text-caption text-fg-muted">
                        {SECOND_CLASS_CATEGORY_LABELS[rec.category]}
                        <span className="num"> · {rec.activityDate}</span>
                        {scope === 'year' && ` · ${rec.semesterName}`}
                        {rec.organizer && ` · ${rec.organizer}`}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="num text-headline">+{rec.hours}h</p>
                      {rec.credits > 0 && <p className="num text-micro text-fg-muted">{rec.credits} 二课分</p>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

import {
  CET_MAX_LISTENING,
  CET_MAX_READING,
  CET_MAX_WRITING,
  CET_OFFICIAL_LINKS,
  CET_SCHEDULE_GUIDE,
  CET_SHORT_LABELS,
  CET_TIER_LABELS,
  cetScoreTier,
  summarizeCetRecords,
  type CetRecord,
  type CetScoreTier,
} from '@gduthelp/shared';
import { motion } from 'motion/react';
import type { KeyboardEvent } from 'react';
import { Button } from '../../components/Button';
import { ROW_LIST, Section } from '../../components/ContentSheet';
import { CopyIcon, ExternalLinkIcon, PlusIcon } from '../../components/icons';
import { CardSkeleton } from '../../components/Skeleton';
import { openOfficialWebPage } from '../../lib/jw';
import { isNative } from '../../lib/platform';
import { toast } from '../../lib/toast-store';
import { stagger } from '../../motion/presets';
import { COL_LEFT, COL_RIGHT, Dot, HERO_NUM, Meter, Notice, TextAction, TWO_COL } from './score-ui';

interface CetPanelProps {
  records: CetRecord[];
  isLoading: boolean;
  syncing: boolean;
  syncHint: string | null;
  onSyncJw: () => void;
  onAdd: () => void;
  onEdit: (record: CetRecord) => void;
}

function tierDot(tier: CetScoreTier): 'ok' | 'ink' | 'bad' {
  if (tier === 'fail') return 'bad';
  if (tier === 'high') return 'ok';
  return 'ink';
}

function maskTicketNo(no: string): string {
  if (no.length <= 8) return no;
  return `${no.slice(0, 4)}••••${no.slice(-4)}`;
}

/**
 * 四六级（位于「学业 → 成绩 → 四六级」）：
 * - CET-4 / CET-6 最高分与 425 过线状态；
 * - 直达中国教育考试网查分和报名，安卓端可从教务同步等级考试；
 * - 粘贴查分文本即可存档，听力 / 阅读 / 写作翻译三项分开看。
 */
export function CetPanel({
  records,
  isLoading,
  syncing,
  syncHint,
  onSyncJw,
  onAdd,
  onEdit,
}: CetPanelProps) {
  const summary = summarizeCetRecords(records);

  const openLink = async (url: string) => {
    try {
      await openOfficialWebPage(url);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const copyTicket = async (no: string) => {
    try {
      await navigator.clipboard.writeText(no);
      toast.success('已复制准考证号');
    } catch {
      toast.info(`准考证号：${no}`);
    }
  };

  if (isLoading && records.length === 0) {
    return <CardSkeleton rows={3} />;
  }

  return (
    <motion.div variants={stagger.container} initial="hidden" animate="show" className={TWO_COL}>
      {/* 四级 / 六级概览 + 官方查分 */}
      <motion.div variants={stagger.item} className={`${COL_LEFT} xl:sticky xl:top-6`}>
        <Section title="四六级" meta="425 分过线">
          <div className="mt-1 grid grid-cols-2 divide-x divide-hairline">
            <BestScore label="CET-4 四级" record={summary.bestCet4} passed={summary.cet4Passed} />
            <BestScore label="CET-6 六级" record={summary.bestCet6} passed={summary.cet6Passed} className="pl-5" />
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button className="h-11 flex-1 gap-1.5 px-4 text-callout" onClick={() => void openLink(CET_OFFICIAL_LINKS.scoreQuery)}>
              <ExternalLinkIcon size={16} />
              中国教育考试网查分
            </Button>
            <Button variant="ghost" className="h-11 gap-1 px-4 text-callout" onClick={onAdd}>
              <PlusIcon size={16} />
              记录 / 粘贴
            </Button>
            {isNative && (
              <Button variant="ghost" className="h-11 px-4 text-callout" loading={syncing} onClick={onSyncJw}>
                教务同步
              </Button>
            )}
          </div>

          {syncHint && (
            <div className="mt-3">
              <Notice>{syncHint}</Notice>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-hairline pt-3">
            <span className="text-caption text-fg-subtle">查完分可粘贴整段存档</span>
            <div className="flex items-center gap-4">
              <TextAction onClick={() => void openLink(CET_OFFICIAL_LINKS.register)}>报名 / 准考证</TextAction>
              <TextAction onClick={() => void openLink(CET_OFFICIAL_LINKS.chsiQuery)}>学信网查分</TextAction>
            </div>
          </div>
        </Section>
      </motion.div>

      <motion.div variants={stagger.item} className={COL_RIGHT}>
        {/* 历次成绩 */}
        <Section title="已存档成绩" meta={records.length || null} action={records.length ? <span className="pr-1.5 text-caption text-fg-subtle">点一条可修改</span> : undefined}>
          {records.length === 0 ? (
            <p className="py-1 text-callout text-fg-muted">
              在中国教育考试网查到成绩后，复制整段文字，点「记录 / 粘贴」自动识别听力、阅读、写作分项并存档。
            </p>
          ) : (
            <ul className={ROW_LIST}>
              {records.map((rec) => {
                const tier = cetScoreTier(rec.totalScore);
                const hasParts = rec.listening !== null || rec.reading !== null || rec.writing !== null;
                const open = () => onEdit(rec);
                const onKey = (e: KeyboardEvent) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    open();
                  }
                };
                return (
                  <li
                    key={rec.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`修改 ${CET_SHORT_LABELS[rec.level]} ${rec.examSession} ${rec.totalScore} 分`}
                    onClick={open}
                    onKeyDown={onKey}
                    className="-mx-2 cursor-pointer rounded-xl px-2 py-3 transition-colors active:bg-group"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-baseline gap-x-2">
                          <span className="num text-label text-fg-muted">{CET_SHORT_LABELS[rec.level]}</span>
                          <span className="text-body">{rec.examSession}</span>
                          {rec.oralGrade && <span className="text-caption text-fg-muted">口语 {rec.oralGrade}</span>}
                        </p>
                        {rec.ticketNo && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void copyTicket(rec.ticketNo!);
                            }}
                            className="mt-0.5 inline-flex items-center gap-1 text-caption text-fg-muted transition-colors hover:text-fg"
                            aria-label="复制准考证号"
                          >
                            <span className="num">准考证 {maskTicketNo(rec.ticketNo)}</span>
                            <CopyIcon size={12} />
                          </button>
                        )}
                      </div>

                      <div className="shrink-0 text-right">
                        <p className={`num text-title font-semibold ${tier === 'fail' ? 'text-danger' : ''}`}>{rec.totalScore}</p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-caption text-fg-muted">
                          <Dot tone={tierDot(tier)} />
                          {CET_TIER_LABELS[tier]}
                        </p>
                      </div>
                    </div>

                    {hasParts && (
                      <div className="mt-2.5 grid grid-cols-3 gap-4">
                        <SubScore label="听力" value={rec.listening} max={CET_MAX_LISTENING} />
                        <SubScore label="阅读" value={rec.reading} max={CET_MAX_READING} />
                        <SubScore label="写作翻译" value={rec.writing} max={CET_MAX_WRITING} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        {/* 全年考次参考 */}
        <Section title="一年两次" meta="报名 · 笔试 · 查分">
          <ul className={ROW_LIST}>
            {CET_SCHEDULE_GUIDE.map((item) => (
              <li key={item.term} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2.5">
                <span className="text-body">{item.term}</span>
                <span className="num text-caption text-fg-muted">
                  {item.register}报名 · {item.writtenExam}考 · {item.scoreRelease}查分
                </span>
              </li>
            ))}
          </ul>
        </Section>
      </motion.div>
    </motion.div>
  );
}

function BestScore({
  label,
  record,
  passed,
  className = '',
}: {
  label: string;
  record: CetRecord | null;
  passed: boolean;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="text-caption text-fg-muted">{label}</p>
      <p className={`mt-1 ${HERO_NUM} ${record ? '' : 'text-fg-subtle'}`}>{record ? record.totalScore : '--'}</p>
      <p className="mt-1.5 flex items-center gap-1.5 truncate text-caption">
        {record ? (
          <>
            <Dot tone={passed ? 'ok' : 'bad'} />
            <span className={passed ? 'font-semibold' : 'font-semibold text-danger'}>{passed ? '已过线' : '未过线'}</span>
            <span className="truncate text-fg-muted">{record.examSession}</span>
          </>
        ) : (
          <span className="text-fg-subtle">还没记录 · 满分 710</span>
        )}
      </p>
    </div>
  );
}

function SubScore({ label, value, max }: { label: string; value: number | null; max: number }) {
  const pct = value !== null ? Math.round((value / max) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between text-caption">
        <span className="text-fg-muted">{label}</span>
        <span className="num font-medium">{value ?? '--'}</span>
      </div>
      <Meter value={pct} tone="muted" className="mt-1" />
    </div>
  );
}

import {
  evaluateFitnessRecord,
  FITNESS_GENDER_LABELS,
  FITNESS_GRADE_LABELS,
  FITNESS_LEVEL_LABELS,
  type FitnessItemEvaluation,
  type FitnessLevel,
  type FitnessRecord,
} from '@gduthelp/shared';
import { motion } from 'motion/react';
import { Button } from '../../components/Button';
import { ROW_LIST, Section, SectionLink } from '../../components/ContentSheet';
import { CardSkeleton } from '../../components/Skeleton';
import { isNative } from '../../lib/platform';
import { formatRelativeSyncTime } from '../../lib/scores-sync';
import { toast } from '../../lib/toast-store';
import { stagger } from '../../motion/presets';
import { COL_LEFT, COL_RIGHT, Dot, HERO_NUM, Meter, Notice, TextAction, TWO_COL } from './score-ui';

interface CurrentFitnessPanelProps {
  academicYear: string;
  record: FitnessRecord | null;
  syncedAt: string | null;
  isLoading: boolean;
  syncing: boolean;
  syncHint: string | null;
  onQuery: () => void;
  onEdit: () => void;
}

const TZCS_URL = 'http://tzcs.gdut.edu.cn/';
const SCALE_MARKS = [
  { at: 60, word: '及格' },
  { at: 80, word: '良好' },
  { at: 90, word: '优秀' },
] as const;

/** 等级只用小圆点区分，文字统一墨色 */
function levelDot(level: FitnessLevel): 'ok' | 'ink' | 'bad' | 'muted' {
  switch (level) {
    case 'excellent':
      return 'ok';
    case 'good':
    case 'pass':
    case 'exempt':
      return 'ink';
    case 'fail':
      return 'bad';
    default:
      return 'muted';
  }
}

export function CurrentFitnessPanel({
  academicYear,
  record,
  syncedAt,
  isLoading,
  syncing,
  syncHint,
  onQuery,
  onEdit,
}: CurrentFitnessPanelProps) {
  const copyTzcsUrl = async () => {
    try {
      await navigator.clipboard.writeText(TZCS_URL);
      toast.success('已复制广工体测系统网址');
    } catch {
      toast.info(`体测查询网址：${TZCS_URL}`);
    }
  };

  if (isLoading && !record) {
    return <CardSkeleton rows={4} />;
  }

  if (!record) {
    return (
      <div className="space-y-7">
        <Section title={`${academicYear} 学年体测`}>
          <p className="text-headline">还没有本学年的体测成绩</p>
          <p className="mt-1 max-w-md text-callout text-fg-muted">
            {isNative
              ? '公网、校园网都能直接从广工教务系统（xstccjxx）拉取并自动刷新；也可以手动录入，按国家标准算分。'
              : '安卓 App 可直连广工教务系统自动更新；网页端可手动录入或粘贴成绩，实时算分。'}
          </p>
          {syncHint && (
            <div className="mt-3">
              <Notice>{syncHint}</Notice>
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-2.5">
            {isNative && (
              <Button className="h-11 px-5 text-callout" loading={syncing} onClick={onQuery}>
                查询本学年体测
              </Button>
            )}
            <Button variant={isNative ? 'ghost' : 'primary'} className="h-11 px-5 text-callout" onClick={onEdit}>
              手动录入 / 粘贴算分
            </Button>
          </div>
        </Section>

        <Section title="成绩什么时候出">
          <p className="flex items-start justify-between gap-4 text-caption text-fg-muted">
            <span className="min-w-0">
              体测结束约 3 天后上传到 <span className="num text-fg">{TZCS_URL}</span>
              （校园网）和「广东工业大学体育学院」公众号。
            </span>
            <TextAction onClick={() => void copyTzcsUrl()}>复制网址</TextAction>
          </p>
        </Section>
      </div>
    );
  }

  const ev = evaluateFitnessRecord(record);
  const hasScore = ev.completedCount > 0 || record.exempt;

  return (
    <motion.div variants={stagger.container} initial="hidden" animate="show" className={TWO_COL}>
      {/* 本学年总分 */}
      <motion.div variants={stagger.item} className={`${COL_LEFT} xl:sticky xl:top-6`}>
        <Section
          title={`${academicYear} 学年体测`}
          meta={`${FITNESS_GRADE_LABELS[record.gradeYear]} · ${FITNESS_GENDER_LABELS[record.gender]}`}
          action={<SectionLink onClick={onEdit}>编辑 / 试算</SectionLink>}
        >
          <div className="mt-1 flex items-end gap-4">
            <span className={HERO_NUM}>{hasScore ? ev.totalScore.toFixed(1) : '--'}</span>
            <div className="min-w-0 pb-1">
              <p className="flex items-center gap-1.5 text-callout font-semibold">
                <Dot tone={levelDot(ev.level)} />
                <span className={ev.level === 'fail' ? 'text-danger' : ''}>{FITNESS_LEVEL_LABELS[ev.level]}</span>
                {ev.bonusScore > 0 && <span className="num text-caption font-medium text-fg-muted">+{ev.bonusScore} 附加</span>}
              </p>
              <p className="num mt-0.5 text-caption text-fg-muted">
                {record.exempt ? '已免测，按国家标准记 60.0' : `已出 ${ev.completedCount}/7 项`}
              </p>
            </div>
          </div>

          {/* 0–100 进度：只有当前分数上色，刻度标在下方 */}
          {hasScore && (
            <div className="mt-5">
              <Meter
                value={ev.totalScore}
                tone={ev.level === 'fail' ? 'danger' : 'ink'}
                label={`体测总分 ${ev.totalScore.toFixed(1)}`}
              />
              {/* 刻度：条下只写数字（80 和 90 挨得近，写字会挤），再用一行写每档的名字 */}
              <div className="num relative mt-1.5 h-4 text-micro text-fg-subtle">
                <span className="absolute left-0">0</span>
                {SCALE_MARKS.map((m) => (
                  <span key={m.at} className="absolute -translate-x-1/2" style={{ left: `${m.at}%` }}>
                    {m.at}
                  </span>
                ))}
                <span className="absolute right-0">100</span>
              </div>
              <p className="mt-1 text-micro text-fg-subtle">
                {SCALE_MARKS.map((m, i) => (
                  <span key={m.at}>
                    {i > 0 && ' · '}
                    <span className="num">{m.at}</span> {m.word}
                  </span>
                ))}
              </p>
            </div>
          )}

          <p className="num mt-3 text-caption text-fg-muted">
            {record.exempt ? '本学年已办理免测' : `标准分 ${ev.standardScore.toFixed(1)} + 附加分 ${ev.bonusScore}`}
            {record.officialTotal !== null ? ` · 系统原分 ${record.officialTotal.toFixed(1)}` : ''}
          </p>

          <div className="mt-3 flex items-center justify-between gap-3 border-t border-hairline pt-3">
            <span className="text-caption text-fg-subtle">{formatRelativeSyncTime(syncedAt)}</span>
            {isNative ? (
              <TextAction disabled={syncing} onClick={onQuery}>
                {syncing ? '正在查询…' : '直连刷新'}
              </TextAction>
            ) : (
              <TextAction onClick={() => void copyTzcsUrl()}>复制体测系统网址</TextAction>
            )}
          </div>

          {syncHint && (
            <div className="mt-3">
              <Notice action={isNative ? <TextAction onClick={onQuery}>去查询</TextAction> : undefined}>{syncHint}</Notice>
            </div>
          )}
        </Section>
      </motion.div>

      {/* 七项成绩拆解与提分建议 */}
      {!record.exempt && (
        <motion.div variants={stagger.item} className={COL_RIGHT}>
          <Section title="各项成绩" meta="7 项">
            <ul className={ROW_LIST}>
              {ev.items.map((item) => (
                <FitnessItemRow key={item.key} item={item} />
              ))}
            </ul>
          </Section>
        </motion.div>
      )}
    </motion.div>
  );
}

function FitnessItemRow({ item }: { item: FitnessItemEvaluation }) {
  const pct = item.score !== null ? item.score : 0;

  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-body">{item.label}</span>
          <span className="num shrink-0 text-caption text-fg-subtle">{item.weightPercent}%</span>
        </div>
        <div className="flex shrink-0 items-baseline gap-2">
          <span className="num text-caption text-fg-muted">{item.displayValue ?? '—'}</span>
          {item.score !== null ? (
            <span className="num w-12 text-right">
              <span className={`text-headline ${item.level === 'fail' ? 'text-danger' : ''}`}>{item.score}</span>
              {item.bonus > 0 && <span className="ml-0.5 text-micro text-fg-muted">+{item.bonus}</span>}
            </span>
          ) : (
            <span className="w-12 text-right text-caption text-fg-subtle">未出分</span>
          )}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <Meter value={pct} tone={item.level === 'fail' ? 'danger' : 'ink'} className="flex-1" />
        {item.weightedScore !== null && (
          <span className="num w-16 shrink-0 text-right text-micro text-fg-muted">折合 +{item.weightedScore.toFixed(1)}</span>
        )}
      </div>
      {item.nextTargetTip && <p className="mt-1.5 text-caption text-fg-subtle">{item.nextTargetTip}</p>}
    </li>
  );
}

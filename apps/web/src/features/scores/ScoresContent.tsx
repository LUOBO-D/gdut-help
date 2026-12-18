import {
  DEFAULT_CREDIT_PLAN,
  defaultAcademicYear,
  parseJwCetScores,
  type CetRecord,
  type CetSyncResult,
  type CourseGrade,
} from '@gduthelp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Segmented } from '../../components/TextTabs';
import { api } from '../../lib/api';
import { jwCetScoresPayload, JwLoginRequired, loginToJw } from '../../lib/jw';
import { isNative } from '../../lib/platform';
import {
  keys,
  useCetRecords,
  useCreditPlan,
  useCurrentFitness,
  useGrades,
} from '../../lib/queries';
import {
  getAutoSyncEnabled,
  setAutoSyncEnabled,
  shouldAutoSyncFitness,
  shouldAutoSyncGrades,
  syncCreditAuditFromSchool,
  syncCurrentFitnessFromSchool,
  syncGradesFromSchool,
} from '../../lib/scores-sync';
import { toast } from '../../lib/toast-store';
import { CetEditorSheet, type CetDraft } from './CetEditorSheet';
import { CetPanel } from './CetPanel';
import { CreditPlanEditorSheet } from './CreditPlanEditorSheet';
import { CreditProgressPanel } from './CreditProgressPanel';
import { CurrentFitnessEditorSheet } from './CurrentFitnessEditorSheet';
import { CurrentFitnessPanel } from './CurrentFitnessPanel';
import { GpaPanel } from './GpaPanel';
import { GradeEditorSheet, type GradeDraft } from './GradeEditorSheet';
import { Dot } from './score-ui';

const GradeImportSheet = lazy(() =>
  import('./GradeImportSheet').then((m) => ({ default: m.GradeImportSheet })),
);

export type ScoresSubTab = 'gpa' | 'credits' | 'fitness' | 'cet';
const TAB_STORAGE_KEY = 'gduthelp-scores-tab';
const EMPTY_GRADES: CourseGrade[] = [];
const EMPTY_CET: CetRecord[] = [];
const SUB_TABS = [
  { id: 'gpa', label: '绩点' },
  { id: 'credits', label: '学分' },
  { id: 'fitness', label: '体测' },
  { id: 'cet', label: '四六级' },
] as const satisfies readonly { id: ScoresSubTab; label: string }[];

function readSavedSubTab(): ScoresSubTab {
  try {
    const saved = localStorage.getItem(TAB_STORAGE_KEY);
    if (saved === 'gpa' || saved === 'credits' || saved === 'fitness' || saved === 'cet') {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'gpa';
}

interface ScoresContentProps {
  /** 从外部深链指定初始子面板（例如 /study?tab=scores&sub=cet） */
  requestedSub?: ScoresSubTab | null;
  /** 切换子面板后用于清理 URL 上的 sub 参数 */
  onSubChange?: (next: ScoresSubTab) => void;
}

/**
 * 成绩与学业进度统一内容区（位于「学业 → 成绩」下）：
 * 一个二级分段切换（绩点 · 学分 · 体测 · 四六级）+ 各面板的若干 Section。
 * 由 TimetablePage 放进它的 ContentSheet，这里不自带内容页、页头或外层卡片。
 */
export function ScoresContent({ requestedSub = null, onSubChange }: ScoresContentProps) {
  const qc = useQueryClient();
  const [localTab, setLocalTab] = useState<ScoresSubTab>(readSavedSubTab);
  const tab: ScoresSubTab = requestedSub ?? localTab;
  const [autoSync, setAutoSync] = useState<boolean>(() => getAutoSyncEnabled());

  const academicYear = defaultAcademicYear();
  const gradesQuery = useGrades();
  const creditPlanQuery = useCreditPlan();
  const fitnessQuery = useCurrentFitness(academicYear);
  const cetQuery = useCetRecords();

  const grades = gradesQuery.data?.grades ?? EMPTY_GRADES;
  const creditPlan = creditPlanQuery.data ?? DEFAULT_CREDIT_PLAN;
  const currentFitness = fitnessQuery.data?.record ?? null;
  const cetRecords = cetQuery.data ?? EMPTY_CET;

  const [gradeSyncing, setGradeSyncing] = useState(false);
  const [gradeHint, setGradeHint] = useState<string | null>(null);
  const [creditSyncing, setCreditSyncing] = useState(false);
  const [fitnessSyncing, setFitnessSyncing] = useState(false);
  const [fitnessHint, setFitnessHint] = useState<string | null>(null);
  const [cetSyncing, setCetSyncing] = useState(false);
  const [cetHint, setCetHint] = useState<string | null>(null);

  const [gradeDraft, setGradeDraft] = useState<GradeDraft | null>(null);
  const [gradeImportOpen, setGradeImportOpen] = useState(false);
  const [gradeImportLoaded, setGradeImportLoaded] = useState(false);
  const [creditPlanOpen, setCreditPlanOpen] = useState(false);
  const [fitnessEditOpen, setFitnessEditOpen] = useState(false);
  const [cetDraft, setCetDraft] = useState<CetDraft>(null);

  const switchTab = (next: ScoresSubTab) => {
    setLocalTab(next);
    try {
      localStorage.setItem(TAB_STORAGE_KEY, next);
    } catch {
      // ignore
    }
    onSubChange?.(next);
  };

  const toggleAutoSync = () => {
    const next = !autoSync;
    setAutoSync(next);
    setAutoSyncEnabled(next);
    toast.info(next ? '已开启自动更新：进入成绩页将静默刷新最新数据' : '已暂停自动更新，可随时手动刷新');
  };

  const runGradeSync = useCallback(
    async (interactive: boolean) => {
      setGradeSyncing(true);
      if (interactive) setGradeHint(null);
      const outcome = await syncGradesFromSchool({ interactive, queryClient: qc });
      setGradeSyncing(false);

      if (outcome.status === 'synced') {
        setGradeHint(null);
        if (interactive || outcome.added > 0 || outcome.changed > 0) {
          toast.success(outcome.message);
        }
      } else if (outcome.status === 'empty') {
        setGradeHint(interactive ? outcome.message : null);
      } else if (outcome.status === 'login-required') {
        setGradeHint(outcome.message);
      } else if (outcome.status === 'error' && interactive) {
        setGradeHint(outcome.message);
        toast.error(outcome.message);
      }
    },
    [qc],
  );

  const runCreditSync = useCallback(async () => {
    setCreditSyncing(true);
    const outcome = await syncCreditAuditFromSchool({
      interactive: true,
      queryClient: qc,
      currentPlan: creditPlan,
    });
    setCreditSyncing(false);
    if (outcome.status === 'synced') {
      toast.success(outcome.message);
    } else if (outcome.status === 'error') {
      toast.error(outcome.message);
    } else if (outcome.status === 'empty' || outcome.status === 'login-required') {
      toast.info(outcome.message);
    }
  }, [qc, creditPlan]);

  const runFitnessSync = useCallback(
    async (interactive: boolean) => {
      setFitnessSyncing(true);
      if (interactive) setFitnessHint(null);
      const outcome = await syncCurrentFitnessFromSchool({
        interactive,
        queryClient: qc,
        academicYear,
        defaultGender: currentFitness?.gender,
        defaultGradeYear: currentFitness?.gradeYear,
      });
      setFitnessSyncing(false);

      if (outcome.status === 'synced') {
        setFitnessHint(null);
        toast.success(outcome.message);
      } else if (outcome.status === 'empty') {
        if (interactive) {
          setFitnessHint(outcome.message);
          toast.info(outcome.message);
        }
      } else if (outcome.status === 'login-required') {
        setFitnessHint(outcome.message);
      } else if (outcome.status === 'error' && interactive) {
        setFitnessHint(outcome.message);
        toast.error(outcome.message);
      }
    },
    [qc, academicYear, currentFitness?.gender, currentFitness?.gradeYear],
  );

  const runCetSync = useCallback(async () => {
    if (!isNative) return;
    setCetSyncing(true);
    setCetHint(null);
    try {
      let raw = await jwCetScoresPayload();
      if (!raw) {
        const ok = await loginToJw();
        if (ok) raw = await jwCetScoresPayload();
      }
      const parsed = parseJwCetScores(raw);
      if (parsed.length === 0) {
        setCetHint('教务系统暂未同步四六级记录，建议点击上方「中国教育考试网查分」后粘贴存档。');
        toast.info('教务暂未返回四六级成绩，可直接走教育考试网查询');
        return;
      }
      const res = await api<CetSyncResult>('/cet/sync', {
        method: 'POST',
        body: {
          records: parsed.map((p) => ({ ...p, note: null })),
        },
      });
      void qc.invalidateQueries({ queryKey: keys.cetRecords });
      toast.success(`已同步 ${parsed.length} 条四六级成绩（新增 ${res.added}，更新 ${res.updated}）`);
    } catch (err) {
      if (err instanceof JwLoginRequired) {
        setCetHint('请先完成广工统一认证后再同步。');
      } else {
        const msg = err instanceof Error ? err.message : '同步失败';
        setCetHint(msg);
        toast.error(msg);
      }
    } finally {
      setCetSyncing(false);
    }
  }, [qc]);

  // 安卓端自动静默刷新：进入成绩视图或切回前台且超过冷却时间，自动后台同步当前面板
  useEffect(() => {
    if (!isNative || !autoSync) return;

    const trigger = () => {
      if ((tab === 'gpa' || tab === 'credits') && shouldAutoSyncGrades()) {
        void runGradeSync(false);
      } else if (tab === 'fitness' && shouldAutoSyncFitness()) {
        void runFitnessSync(false);
      }
    };

    trigger();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') trigger();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [tab, autoSync, runGradeSync, runFitnessSync]);

  const openGradeImport = () => {
    setGradeImportLoaded(true);
    setGradeImportOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* 二级切换：绩点 · 学分 · 体测 · 四六级；安卓端右侧附一个「进页自动刷新」开关 */}
      <div className="flex items-center gap-3">
        <Segmented
          items={SUB_TABS}
          value={tab}
          onChange={switchTab}
          layoutId="scores-sub-seg"
          label="成绩与学业进度视图"
          stretch
          className="min-w-0 flex-1 xl:max-w-md xl:flex-none"
        />
        {isNative && (tab === 'gpa' || tab === 'fitness') && (
          <button
            type="button"
            onClick={toggleAutoSync}
            aria-pressed={autoSync}
            aria-label={autoSync ? '进页自动刷新已开启，点按暂停' : '自动刷新已暂停，点按开启'}
            className="inline-flex shrink-0 items-center gap-1.5 text-micro font-medium text-fg-muted transition-colors hover:text-fg"
          >
            <Dot tone={autoSync ? 'ok' : 'muted'} />
            <span>{autoSync ? '自动刷新' : '已暂停'}</span>
          </button>
        )}
      </div>

      {tab === 'gpa' ? (
        <GpaPanel
          grades={grades}
          syncedAt={gradesQuery.data?.syncedAt ?? null}
          isLoading={gradesQuery.isPending}
          syncing={gradeSyncing}
          syncHint={gradeHint}
          onSync={() => void runGradeSync(true)}
          onAdd={() => setGradeDraft({})}
          onImport={openGradeImport}
          onEdit={(grade) => setGradeDraft({ grade })}
        />
      ) : tab === 'credits' ? (
        <CreditProgressPanel
          grades={grades}
          plan={creditPlanQuery.data}
          syncedAt={gradesQuery.data?.syncedAt ?? null}
          isLoading={gradesQuery.isPending || creditPlanQuery.isPending}
          syncing={creditSyncing}
          onSync={() => void runCreditSync()}
          onImportGrades={openGradeImport}
          onEditPlan={() => setCreditPlanOpen(true)}
        />
      ) : tab === 'fitness' ? (
        <CurrentFitnessPanel
          academicYear={academicYear}
          record={currentFitness}
          syncedAt={fitnessQuery.data?.syncedAt ?? null}
          isLoading={fitnessQuery.isPending}
          syncing={fitnessSyncing}
          syncHint={fitnessHint}
          onQuery={() => void runFitnessSync(true)}
          onEdit={() => setFitnessEditOpen(true)}
        />
      ) : (
        <CetPanel
          records={cetRecords}
          isLoading={cetQuery.isPending}
          syncing={cetSyncing}
          syncHint={cetHint}
          onSyncJw={() => void runCetSync()}
          onAdd={() => setCetDraft({})}
          onEdit={(record) => setCetDraft({ record })}
        />
      )}

      <GradeEditorSheet draft={gradeDraft} onClose={() => setGradeDraft(null)} />
      {gradeImportLoaded && (
        <Suspense fallback={null}>
          <GradeImportSheet
            open={gradeImportOpen}
            onClose={() => setGradeImportOpen(false)}
            existingGrades={grades}
          />
        </Suspense>
      )}
      <CreditPlanEditorSheet open={creditPlanOpen} plan={creditPlan} onClose={() => setCreditPlanOpen(false)} />
      <CurrentFitnessEditorSheet
        open={fitnessEditOpen}
        academicYear={academicYear}
        record={currentFitness}
        onClose={() => setFitnessEditOpen(false)}
      />
      <CetEditorSheet draft={cetDraft} onClose={() => setCetDraft(null)} />
    </div>
  );
}

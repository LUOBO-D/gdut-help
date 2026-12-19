import {
  computeGpaSummary,
  defaultAcademicYear,
  evaluateFitnessRecord,
  findCampus,
  FITNESS_LEVEL_LABELS,
  updateProfileSchema,
  type UserProfile,
} from '@gduthelp/shared';
import { motion, type Variants } from 'motion/react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button } from '../../components/Button';
import { ContentSheet, ROW_LIST, Section } from '../../components/ContentSheet';
import { Field } from '../../components/Field';
import { Sheet } from '../../components/Sheet';
import { ChevronLeftIcon } from '../../components/icons';
import { ApiError, logout } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { useOtaStore } from '../../lib/ota-store';
import { DEFAULT_API_ORIGIN, getApiOrigin, isNative, NATIVE_APP_VERSION, normalizeApiOrigin, setApiOriginOverride } from '../../lib/platform';
import { useCurrentFitness, useGrades, usePreferences } from '../../lib/queries';
import {
  SCENE_STYLES,
  SCENES,
  TIME_PHASE_LABELS,
  TIME_PHASES,
  type Scene,
  type TimePhase,
} from '../../lib/scene';
import { useSceneTarget } from '../../lib/use-scene';
import { toast } from '../../lib/toast-store';
import { useUi } from '../../lib/ui-store';
import { PreferencesSheet } from '../food/PreferencesSheet';
import { AccountSecurityCard } from './AccountSecurityCenter';
import { CampusPicker } from './CampusPicker';
import { DisplaySettings } from './DisplaySettings';
import { GdutAuthCard } from './GdutAuthCard';
import { ReminderSettings } from './ReminderSettings';
import { SemesterSettings } from './SemesterSettings';
import { OptionGroup, RowBlock, SettingsRow, TextButton } from './settings-ui';
import { useUpdateProfile } from './useUpdateProfile';
import { WidgetSettingsCard } from './WidgetSettingsCard';

const EASE_OUT: [number, number, number, number] = [0.2, 0.8, 0.2, 1];
const rise: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { duration: 0.32, delay: 0.06 + i * 0.05, ease: EASE_OUT } }),
};

function Rise({ i, children }: { i: number; children: ReactNode }) {
  return (
    <motion.div variants={rise} custom={i} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

/**
 * 我的：天空上是身份（头像首字、昵称、邮箱、校区），下面一张内容页，按组列出设置。
 * 每组是细线行：左边名字 + 一行说明，右边当前值 / 开关 / ›；长说明收进点开的弹层。
 */
export function MePage() {
  const user = useAuth((s) => s.user);
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [prefOpen, setPrefOpen] = useState(false);
  const prefQuery = usePreferences();
  const gradesQuery = useGrades();
  const fitnessQuery = useCurrentFitness(defaultAcademicYear());
  if (!user) return null;

  const gpaSummary = computeGpaSummary(gradesQuery.data?.grades ?? []);
  const currentFitness = fitnessQuery.data?.record ?? null;
  const fitnessEval = currentFitness ? evaluateFitnessRecord(currentFitness) : null;
  const scoresSummaryParts: string[] = [];
  if (gpaSummary.courseCount > 0) {
    scoresSummaryParts.push(`绩点 ${gpaSummary.gpa.toFixed(2)}`);
  }
  if (fitnessEval && (fitnessEval.completedCount > 0 || currentFitness?.exempt)) {
    scoresSummaryParts.push(`体测 ${fitnessEval.totalScore.toFixed(1)} 分（${FITNESS_LEVEL_LABELS[fitnessEval.level]}）`);
  }
  const scoresSummary =
    scoresSummaryParts.length > 0 ? scoresSummaryParts.join(' · ') : '广工 5.0 绩点与本学年体测，支持自动更新';

  const pref = prefQuery.data;
  const prefSummary =
    pref && (pref.tastes.length || pref.dislikes.length || pref.budgetMin != null || pref.budgetMax != null)
      ? [
          pref.tastes.length ? `偏好 ${pref.tastes.slice(0, 3).join('·')}` : null,
          pref.dislikes.length ? `忌口 ${pref.dislikes.slice(0, 3).join('·')}` : null,
          pref.budgetMin != null || pref.budgetMax != null
            ? `预算 ¥${pref.budgetMin ?? '不限'}–${pref.budgetMax ?? '不限'}`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : '还没设口味、忌口与预算';

  const doLogout = async () => {
    setLoggingOut(true);
    await logout().catch(() => undefined);
    navigate('/login', { replace: true });
  };

  return (
    <div>
      <ProfileHeader user={user} />

      <ContentSheet className="mt-8">
        <div className="grid grid-cols-1 gap-8 xl:grid-cols-12 xl:gap-x-10">
          <div className="space-y-8 xl:col-span-7">
            <Rise i={0}>
              <Section title="校园与学业">
                <ul className={ROW_LIST}>
                  <CampusPicker />
                  <GdutAuthCard />
                  <SettingsRow title="成绩与体测" description={<span className="num">{scoresSummary}</span>} to="/study?tab=scores" />
                  <SettingsRow title="饮食偏好" description={prefSummary} onClick={() => setPrefOpen(true)} />
                </ul>
              </Section>
            </Rise>

            <Rise i={1}>
              <ReminderSettings />
            </Rise>

            <Rise i={2}>
              <Section title="桌面小组件">
                <ul className={ROW_LIST}>
                  <WidgetSettingsCard />
                </ul>
              </Section>
            </Rise>

            {user.role === 'admin' && (
              <Rise i={3}>
                <Section title="管理员">
                  <ul className={ROW_LIST}>
                    <SettingsRow title="商家管理" description="审核待上架商家、编辑信息或标记关店" to="/admin" />
                    <SemesterSettings />
                  </ul>
                </Section>
              </Rise>
            )}
          </div>

          <div className="space-y-8 xl:col-span-5">
            <Rise i={1}>
              <Section title="显示">
                <ul className={ROW_LIST}>
                  <ScenePicker />
                  <DisplaySettings />
                </ul>
              </Section>
            </Rise>

            {isNative && (
              <Rise i={2}>
                <Section title="关于">
                  <ul className={ROW_LIST}>
                    <AppUpdateCard />
                  </ul>
                </Section>
              </Rise>
            )}

            <Rise i={3}>
              <AccountSecurityCard
                email={user.email}
                hasPassword={user.hasPassword}
                onLoggedOut={() => navigate('/login', { replace: true })}
                footer={
                  <Button variant="ghost" className="mt-4 w-full" loading={loggingOut} onClick={() => void doLogout()}>
                    退出当前设备
                  </Button>
                }
              />
            </Rise>
          </div>
        </div>
      </ContentSheet>
      <PreferencesSheet open={prefOpen} onClose={() => setPrefOpen(false)} initial={pref} />
    </div>
  );
}

/** 天空上的身份区：返回今天、头像首字、昵称（点一下改）、邮箱、校区 */
function ProfileHeader({ user }: { user: UserProfile }) {
  const [editing, setEditing] = useState(false);
  const [nickname, setNickname] = useState(user.nickname);
  const [error, setError] = useState<string | null>(null);
  const save = useUpdateProfile();
  const campus = findCampus(user.campusId);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = updateProfileSchema.safeParse({ nickname });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? '昵称不合法');
    save.mutate(parsed.data, {
      onSuccess: () => setEditing(false),
      onError: (err) => setError(err instanceof ApiError ? err.message : '保存失败'),
    });
  };

  return (
    <header className="pt-1">
      {/* 电脑上「我的」在左侧导航里有自己的一格，不算「今天」的子页面，不再显示返回 */}
      <div className="flex min-h-10 items-center xl:hidden">
        <Link
          to="/"
          className="-ml-2 inline-flex items-center gap-0.5 rounded-lg py-1.5 pr-2 text-callout font-medium text-fg-muted transition-colors hover:text-fg"
        >
          <ChevronLeftIcon size={18} />
          今天
        </Link>
      </div>

      <div className="mt-5 flex items-center gap-4">
        <span
          className="grid size-[68px] shrink-0 place-items-center rounded-full bg-group text-[28px] font-semibold ring-1 ring-hairline"
          aria-hidden
        >
          {user.nickname.slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          {editing ? (
            <form onSubmit={submit} className="flex items-center gap-2">
              <input
                className="field h-11 py-0 text-body"
                value={nickname}
                maxLength={20}
                autoFocus
                aria-label="昵称"
                onChange={(e) => {
                  setNickname(e.target.value);
                  setError(null);
                }}
              />
              <Button type="submit" className="h-11 shrink-0 px-4 text-callout" loading={save.isPending}>
                保存
              </Button>
            </form>
          ) : (
            <h1 className="text-display">
              <button
                type="button"
                className="flex max-w-full items-baseline gap-2 text-left"
                onClick={() => setEditing(true)}
                title="修改昵称"
              >
                <span className="truncate">{user.nickname}</span>
                <span className="shrink-0 text-caption font-normal text-fg-muted">修改</span>
              </button>
            </h1>
          )}
          {error && <p className="mt-1 text-caption text-danger">{error}</p>}
          <p className="mt-1 truncate text-callout text-fg-muted">{user.email}</p>
          <p className="mt-0.5 text-caption text-fg-muted">
            {campus?.name ?? '未选校区'}
            {user.role === 'admin' && <span className="font-semibold text-fg"> · 管理员</span>}
          </p>
        </div>
      </div>
    </header>
  );
}

/** 手动预览各天气与时段光影；选「自动」时随实时天气与北京时间自动切换全站 UI */
function ScenePicker() {
  const override = useUi((s) => s.sceneOverride);
  const timeOverride = useUi((s) => s.timeOverride);
  const setOverride = useUi((s) => s.setSceneOverride);
  const setTimeOverride = useUi((s) => s.setTimeOverride);
  const active = useSceneTarget();
  const options: (Scene | null)[] = [null, ...SCENES];
  const timeOptions = [{ value: 'auto' as const, label: '自动' }, ...TIME_PHASES.map((p) => ({ value: p, label: TIME_PHASE_LABELS[p] }))];
  const hasOverride = override !== null || timeOverride !== null;

  return (
    <>
      <RowBlock
        title="天气与昼夜"
        description={
          <>
            当前 <span className="font-medium text-fg">{SCENE_STYLES[active.scene].label} · {TIME_PHASE_LABELS[active.timePhase]}</span>
            {hasOverride ? '，预览中' : '，跟随实时天气与时间'}
          </>
        }
        aside={
          hasOverride ? (
            <TextButton
              tone="accent"
              onClick={() => {
                setOverride(null);
                setTimeOverride(null);
              }}
            >
              恢复自动
            </TextButton>
          ) : null
        }
      >
        <div className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="group" aria-label="天气氛围">
          {options.map((scene) => {
            const isPicked = override === scene;
            return (
              <button
                key={scene ?? 'auto'}
                type="button"
                onClick={() => setOverride(scene)}
                className={`flex w-[54px] shrink-0 flex-col items-center gap-1.5 rounded-xl py-1.5 text-caption transition-colors active:opacity-70 ${
                  isPicked ? 'font-semibold text-fg' : 'text-fg-muted hover:text-fg'
                }`}
                aria-pressed={isPicked}
              >
                <span
                  className={`size-9 rounded-full ring-offset-2 ring-offset-transparent transition-shadow ${
                    isPicked ? 'ring-2 ring-fg' : 'ring-1 ring-hairline'
                  }`}
                  style={{ background: scene ? SCENE_STYLES[scene].sky : 'conic-gradient(#ffc27a, #4b6cb7, #0f2027, #a1c4fd, #ffc27a)' }}
                />
                <span>{scene ? SCENE_STYLES[scene].label : '自动'}</span>
              </button>
            );
          })}
        </div>
      </RowBlock>
      <RowBlock title="时段光影" description="清晨 / 白天 / 黄昏 / 夜晚">
        <OptionGroup
          label="时段光影"
          layoutId="me-time-phase"
          value={timeOverride ?? 'auto'}
          options={timeOptions}
          onChange={(v) => setTimeOverride(v === 'auto' ? null : (v as TimePhase))}
        />
      </RowBlock>
    </>
  );
}

/** 安卓 App 专属：显示当前资源包版本、一键检查热更新，并支持无需退出直接切换服务器地址 */
function AppUpdateCard() {
  const [info, setInfo] = useState<{ bundleVersion: string; nativeVersion: number; isOtaActive: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const available = useOtaStore((s) => s.available);
  const openUpdateModal = useOtaStore((s) => s.openModal);
  const [origin, setOrigin] = useState(() => getApiOrigin());
  const [serverOpen, setServerOpen] = useState(false);
  const [draftOrigin, setDraftOrigin] = useState(() => getApiOrigin());
  const [testing, setTesting] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    void import('../../lib/ota-updater').then((m) => m.getOtaInfo()).then(setInfo);
  }, []);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const { checkForOtaUpdate } = await import('../../lib/ota-updater');
      const res = await checkForOtaUpdate({ interactive: true });
      if (res.status === 'up-to-date') {
        toast.info(`当前已是最新版本 v${res.currentVersion}`);
      } else if (res.status === 'error') {
        toast.error(res.message);
      }
    } finally {
      setChecking(false);
    }
  };

  const testServer = async () => {
    const cleaned = normalizeApiOrigin(draftOrigin);
    if (!/^https?:\/\//i.test(cleaned)) {
      setHint('请输入以 https:// 开头的服务器地址');
      return;
    }
    setTesting(true);
    setHint(null);
    try {
      const res = await fetch(`${cleaned}/api/v1/health`, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHint('连接正常，后端健康检查已通过');
    } catch {
      setHint('暂时连不上该地址，请确认后端和隧道在线');
    } finally {
      setTesting(false);
    }
  };

  const saveServer = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeApiOrigin(draftOrigin);
    if (cleaned && !/^https?:\/\//i.test(cleaned)) {
      setHint('地址需以 https:// 开头');
      return;
    }
    const saved = setApiOriginOverride(cleaned);
    setOrigin(saved);
    setServerOpen(false);
    toast.success('已切换服务器地址');
  };

  return (
    <>
      {available && (
        <SettingsRow
          title={<span className="num">新版本 v{available.latest.version}</span>}
          description="查看更新说明，由你决定是否在线升级"
          value="查看"
          action
          onClick={openUpdateModal}
        />
      )}
      <SettingsRow
        title="应用更新"
        description={
          <span className="num">
            当前 v{info?.bundleVersion ?? '…'} · 外壳 v{info?.nativeVersion ?? NATIVE_APP_VERSION}
            {info?.isOtaActive ? ' · 已热更新' : ''}
            <span className="block font-sans">有新版本会弹出说明，日常改动不用重装安装包</span>
          </span>
        }
        value={available ? '查看更新' : '检查更新'}
        action
        loading={checking}
        onClick={() => void handleCheck()}
      />
      <SettingsRow
        title="服务器地址"
        description={origin ? <span className="num break-all">{origin}</span> : '未配置'}
        onClick={() => {
          setDraftOrigin(origin);
          setHint(null);
          setServerOpen(true);
        }}
      />

      <Sheet open={serverOpen} onClose={() => setServerOpen(false)} title="切换服务器地址">
        <form onSubmit={saveServer} className="space-y-4 pb-2">
          <p className="text-caption text-fg-muted">隧道换址或迁到正式云服务器时，粘贴新地址即可生效，不用退出登录或重装 APK。</p>
          <Field label="后端地址（不含 /api/v1）">
            <input
              className="field num text-callout"
              type="url"
              placeholder="https://xxxx.trycloudflare.com"
              value={draftOrigin}
              onChange={(e) => {
                setDraftOrigin(e.target.value);
                setHint(null);
              }}
            />
          </Field>
          {hint && <p className="text-caption text-fg-muted">{hint}</p>}
          <div className="flex items-center gap-4">
            <TextButton onClick={() => void testServer()} disabled={testing}>
              {testing ? '测试中…' : '测试连通性'}
            </TextButton>
            {DEFAULT_API_ORIGIN && draftOrigin !== DEFAULT_API_ORIGIN && (
              <TextButton
                onClick={() => {
                  setDraftOrigin(DEFAULT_API_ORIGIN);
                  setHint(null);
                }}
              >
                恢复默认
              </TextButton>
            )}
          </div>
          <Button type="submit" className="w-full">
            保存并使用
          </Button>
        </form>
      </Sheet>
    </>
  );
}

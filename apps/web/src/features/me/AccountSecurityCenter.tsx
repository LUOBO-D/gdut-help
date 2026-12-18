import {
  changePasswordSchema,
  deleteAccountSchema,
  today,
  type AppUpdateCheckResponse,
  type UserDataExport,
  type UserProfile,
  type UserSecurityOverview,
} from '@gduthelp/shared';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '../../components/Button';
import { ROW_LIST, Section } from '../../components/ContentSheet';
import { Field } from '../../components/Field';
import { Sheet } from '../../components/Sheet';
import { api, ApiError, deleteAccount, logoutAll } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { getTokenStorageStatus, type TokenStorageStatus } from '../../lib/native-token';
import { useOtaStore } from '../../lib/ota-store';
import { isNative } from '../../lib/platform';
import { toast } from '../../lib/toast-store';
import { SettingsRow, SheetHeading, StatusDot, TextButton } from './settings-ui';

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${m}-${day} ${h}:${min}`;
}

/**
 * 账号与安全中心：
 * - 登录密码管理、个人数据 JSON 导出、永久注销账号；
 * - 活跃设备管理（查看已登录设备/脱敏 IP，支持单设备下线与一键退出全部设备）与最近安全事件时间线；
 * - 透明可核验的《隐私与安全说明》（含 Android 硬件密钥库状态与官方 APK SHA-256 指纹）。
 * 渲染成「账号与安全」分区：细线行 + 点开的弹层；危险操作是红字，不是红底。
 */
export function AccountSecurityCard({
  email,
  hasPassword,
  onLoggedOut,
  footer,
}: {
  email: string;
  hasPassword: boolean;
  onLoggedOut: () => void;
  /** 列表和危险操作之间的内容（如「退出当前设备」按钮） */
  footer?: ReactNode;
}) {
  const setUser = useAuth((s) => s.setUser);
  const storeApkSha = useOtaStore((s) => s.latestApkSha256);
  const setStoreApkSha = useOtaStore((s) => s.setLatestApkSha256);

  const [exporting, setExporting] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [storageStatus, setStorageStatus] = useState<TokenStorageStatus | null>(null);

  // 密码弹窗
  const [pwdOpen, setPwdOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  // 活跃设备与安全记录弹窗
  const [activityOpen, setActivityOpen] = useState(false);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overview, setOverview] = useState<UserSecurityOverview | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // 隐私与安全白皮书弹窗
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [apkSha256, setApkSha256] = useState<string | null>(storeApkSha);

  // 注销弹窗
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    void getTokenStorageStatus().then(setStorageStatus);
  }, []);

  const loadSecurityOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const data = await api<UserSecurityOverview>('/me/security');
      setOverview(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '加载安全记录失败');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const openActivitySheet = () => {
    setActivityOpen(true);
    void loadSecurityOverview();
  };

  const openPrivacySheet = () => {
    setPrivacyOpen(true);
    if (!apkSha256) {
      void api<AppUpdateCheckResponse>('/app/update', { auth: false })
        .then((res) => {
          if (res.apkSha256) {
            setApkSha256(res.apkSha256);
            setStoreApkSha(res.apkSha256);
          }
        })
        .catch(() => undefined);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setRevokingId(sessionId);
    try {
      await api<{ revoked: boolean }>(`/me/sessions/${sessionId}`, { method: 'DELETE' });
      toast.success('已下线该设备');
      await loadSecurityOverview();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '下线设备失败');
    } finally {
      setRevokingId(null);
    }
  };

  const handleSavePassword = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = changePasswordSchema.safeParse({
      currentPassword: hasPassword ? currentPassword : undefined,
      newPassword,
    });
    if (!parsed.success) {
      setPwdError(parsed.error.issues[0]?.message ?? '请检查输入的密码');
      return;
    }
    if (hasPassword && !currentPassword) {
      setPwdError('请输入当前登录密码');
      return;
    }
    setSavingPwd(true);
    setPwdError(null);
    try {
      const updated = await api<UserProfile>('/auth/password/change', { method: 'POST', body: parsed.data });
      setUser(updated);
      toast.success(hasPassword ? '登录密码已修改，其他旧设备会话已自动失效' : '已设置登录密码，下次可直接用密码登录');
      setPwdOpen(false);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setPwdError(err instanceof ApiError ? err.message : '保存密码失败');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const data = await api<UserDataExport>('/me/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gduthelp-export-${today()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('已导出个人数据备份');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '导出数据失败');
    } finally {
      setExporting(false);
    }
  };

  const handleLogoutAll = async () => {
    setLoggingOutAll(true);
    try {
      const res = await logoutAll();
      toast.success(`已退出全部设备（吊销 ${res.revokedCount} 个会话）`);
      onLoggedOut();
    } catch {
      onLoggedOut();
    } finally {
      setLoggingOutAll(false);
    }
  };

  const handleDelete = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = deleteAccountSchema.safeParse({ confirmEmail });
    if (!parsed.success) {
      setDeleteError(parsed.error.issues[0]?.message ?? '请输入有效的邮箱');
      return;
    }
    if (parsed.data.confirmEmail !== email.toLowerCase()) {
      setDeleteError('输入的邮箱与当前账号不一致');
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteAccount(parsed.data.confirmEmail);
      toast.info('账号已永久注销');
      setDeleteOpen(false);
      onLoggedOut();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : '注销失败，请稍后重试');
    } finally {
      setDeleting(false);
    }
  };

  const copySha256 = async () => {
    if (!apkSha256) return;
    try {
      await navigator.clipboard.writeText(apkSha256);
      toast.success('已复制官方安装包 SHA-256 指纹');
    } catch {
      toast.info('请长按上方指纹文本复制');
    }
  };

  const storageBadge = storageStatus
    ? isNative
      ? storageStatus.hardwareBacked
        ? 'AndroidKeyStore 硬件加密已启用'
        : storageStatus.available
          ? 'AES-256-GCM 密钥库保护中'
          : '应用私有存储'
      : 'HttpOnly Cookie + TLS 1.3'
    : '安全加密保护中';

  const sessionCount = overview?.activeSessions.length ?? 0;

  return (
    <>
      <Section title="账号与安全">
        <ul className={ROW_LIST}>
          <SettingsRow title="设备与安全记录" description="查看登录过的设备和最近的安全活动，可单独下线" onClick={openActivitySheet} />
          <SettingsRow
            title="隐私与安全说明"
            description={
              <span className="inline-flex items-center gap-1.5">
                <StatusDot tone="ok" />
                {storageBadge}
              </span>
            }
            onClick={openPrivacySheet}
          />
          <SettingsRow
            title={hasPassword ? '修改登录密码' : '设置登录密码'}
            description={hasPassword ? '改完后其他旧设备需要重新登录' : '设好后登录不用每次收验证码'}
            onClick={() => {
              setCurrentPassword('');
              setNewPassword('');
              setPwdError(null);
              setPwdOpen(true);
            }}
          />
          <SettingsRow
            title="导出个人数据"
            description="下载一份 JSON 备份"
            value="导出"
            action
            loading={exporting}
            onClick={() => void handleExport()}
          />
        </ul>
        {footer}
        <div className="mt-3 flex items-center justify-between gap-3">
          <TextButton disabled={loggingOutAll} onClick={() => void handleLogoutAll()}>
            {loggingOutAll ? '正在退出全部设备…' : '退出全部设备'}
          </TextButton>
          <TextButton
            tone="danger"
            onClick={() => {
              setConfirmEmail('');
              setDeleteError(null);
              setDeleteOpen(true);
            }}
          >
            永久注销账号…
          </TextButton>
        </div>
      </Section>

      {/* 活跃设备与安全审计时间线 */}
      <Sheet open={activityOpen} onClose={() => setActivityOpen(false)} title="设备与安全记录">
        <div className="space-y-6 pb-3">
          <section>
            <SheetHeading
              aside={
                <TextButton tone="danger" disabled={loggingOutAll} onClick={() => void handleLogoutAll()}>
                  全部下线
                </TextButton>
              }
            >
              当前活跃设备 <span className="num font-medium text-fg-subtle">{sessionCount}</span>
            </SheetHeading>
            {loadingOverview && !overview ? (
              <p className="py-3 text-caption text-fg-muted">正在加载设备列表…</p>
            ) : overview && overview.activeSessions.length > 0 ? (
              <ul className={ROW_LIST}>
                {overview.activeSessions.map((s) => (
                  <li key={s.id} className="flex min-h-14 items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-body">{s.deviceLabel}</p>
                      <p className="num mt-0.5 text-caption text-fg-muted">
                        登录 {formatShortTime(s.createdAt)}
                        {s.ipMasked ? ` · IP ${s.ipMasked}` : ''}
                      </p>
                    </div>
                    <TextButton tone="danger" disabled={revokingId === s.id} onClick={() => void handleRevokeSession(s.id)}>
                      {revokingId === s.id ? '下线中…' : '下线'}
                    </TextButton>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-3 text-caption text-fg-muted">暂无其他活跃设备会话</p>
            )}
          </section>

          <section>
            <SheetHeading>最近安全活动</SheetHeading>
            {loadingOverview && !overview ? (
              <p className="py-3 text-caption text-fg-muted">正在加载安全日志…</p>
            ) : overview && overview.recentEvents.length > 0 ? (
              <ul className={`max-h-[34dvh] overflow-y-auto ${ROW_LIST}`}>
                {overview.recentEvents.map((ev) => (
                  <li key={ev.id} className="flex items-start gap-3 py-2.5">
                    <span className="pt-2">
                      <StatusDot tone={ev.severity === 'critical' ? 'bad' : ev.severity === 'warn' ? 'warn' : 'ok'} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-body">
                        {ev.label}
                        {ev.severity === 'critical' && <span className="ml-1.5 text-caption font-semibold text-danger">严重</span>}
                      </p>
                      <p className="num mt-0.5 truncate text-caption text-fg-muted">
                        {[ev.deviceLabel, ev.ipMasked ? `IP ${ev.ipMasked}` : null].filter(Boolean).join(' · ') || '系统安全记录'}
                      </p>
                    </div>
                    <span className="num shrink-0 pt-0.5 text-caption text-fg-muted">{formatShortTime(ev.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-3 text-caption text-fg-muted">暂无近期安全事件记录</p>
            )}
          </section>
        </div>
      </Sheet>

      {/* 隐私与安全白皮书 */}
      <Sheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} title="隐私与安全说明">
        <ol className={`pb-3 ${ROW_LIST}`}>
          <PrivacyItem index={1} title="教务密码与 Cookie 绝不经过服务器">
            广工统一身份认证全程在你的手机本地 WebView 直连学校官网完成，YouHelp 后端从不采集、不缓存也不记录你的统一认证密码或教务
            Cookie；默认开启「用完即焚」，全量同步完成后自动清除本地学校 Cookie。
          </PrivacyItem>
          <PrivacyItem index={2} title="硬件密钥库与正式版防篡改加固">
            安卓正式版启用独立 4096 位签名证书与 R8 代码混淆，关闭调试权限（禁止 <code className="font-mono">adb run-as</code>
            ）与系统备份导出，仅信任系统根证书防止代理抓包；登录刷新令牌使用 Android Keystore（AES-256-GCM）加密存储。
            {storageStatus && (
              <span className="mt-1.5 flex items-center gap-1.5 font-medium text-fg">
                <StatusDot tone="ok" />
                当前设备保护：{storageStatus.algorithm}
              </span>
            )}
          </PrivacyItem>
          <PrivacyItem index={3} title="你的数据完全属于你">
            匿名课程评价对他人展示时严格隐藏账号 ID，防止跨接口关联去匿名化；你可随时在此一键导出全部个人 JSON
            数据、管理活跃设备或永久注销账号并级联清空云端记录。
          </PrivacyItem>
          <PrivacyItem
            index={4}
            title="官方安装包 SHA-256 核验指纹"
            aside={
              apkSha256 ? (
                <TextButton tone="accent" onClick={() => void copySha256()}>
                  复制指纹
                </TextButton>
              ) : null
            }
          >
            请仅从官方站点 <code className="font-mono text-fg">https://youhelp.top</code> 下载正式签名安装包，并核对 SHA-256：
            <span className="mt-2 block select-all break-all rounded-xl bg-group px-3 py-2.5 font-mono text-micro text-fg">
              {apkSha256 ?? '加载中或仅服务端托管 APK 时显示'}
            </span>
          </PrivacyItem>
        </ol>
      </Sheet>

      <Sheet open={pwdOpen} onClose={() => setPwdOpen(false)} title={hasPassword ? '修改登录密码' : '设置登录密码'}>
        <form onSubmit={(e) => void handleSavePassword(e)} className="space-y-4 pb-2">
          <p className="text-caption text-fg-muted">
            {hasPassword
              ? '修改后其他旧设备的登录状态会自动失效，可直接用新密码在手机 App 或网页端登录。'
              : '设置密码后，之后登录不用每次收邮箱验证码，在 App 端切换设备也更方便。'}
          </p>
          {hasPassword && (
            <Field label="当前密码">
              <input
                className="field"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setPwdError(null);
                }}
              />
            </Field>
          )}
          <Field label="新密码（至少 8 位）">
            <input
              className="field"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setPwdError(null);
              }}
              placeholder="建议字母与数字组合"
            />
          </Field>
          {pwdError && <p className="text-caption text-danger">{pwdError}</p>}
          <Button type="submit" className="w-full" loading={savingPwd}>
            保存密码
          </Button>
        </form>
      </Sheet>

      <Sheet open={deleteOpen} onClose={() => setDeleteOpen(false)} title="永久注销账号">
        <form onSubmit={(e) => void handleDelete(e)} className="space-y-4 pb-2">
          <p className="text-callout text-fg-muted">
            注销后将<span className="font-semibold text-fg">永久删除</span>你的课表、待办、提醒、心情、口味偏好与评价记录，且无法恢复。建议先「导出个人数据」留一份备份。
          </p>
          <Field label={`输入当前账号邮箱 ${email} 以确认`}>
            <input
              className="field"
              type="email"
              value={confirmEmail}
              onChange={(e) => {
                setConfirmEmail(e.target.value);
                setDeleteError(null);
              }}
              placeholder={email}
              autoComplete="off"
            />
          </Field>
          {deleteError && <p className="text-caption text-danger">{deleteError}</p>}
          <div className="flex gap-2">
            <Button variant="ghost" type="button" className="flex-1" onClick={() => setDeleteOpen(false)}>
              取消
            </Button>
            <Button
              type="submit"
              variant="ghost"
              className="flex-1 text-danger!"
              disabled={confirmEmail.trim().toLowerCase() !== email.toLowerCase()}
              loading={deleting}
            >
              确认永久注销
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}

function PrivacyItem({ index, title, aside, children }: { index: number; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3 py-4 first:pt-1">
      <span className="num w-5 shrink-0 pt-0.5 text-callout font-semibold text-fg-subtle">{index}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-body font-semibold">{title}</p>
          {aside}
        </div>
        <p className="mt-1 text-caption text-fg-muted">{children}</p>
      </div>
    </li>
  );
}

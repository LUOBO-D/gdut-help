import {
  EMAIL_CODE_LENGTH,
  emailCodeRequestSchema,
  passwordLoginRequestSchema,
  passwordSchema,
  type AuthConfig,
  type AuthSession,
  type EmailCodeSent,
} from '@gduthelp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { Button } from '../../components/Button';
import { ContentSheet } from '../../components/ContentSheet';
import { Field } from '../../components/Field';
import { Sheet } from '../../components/Sheet';
import { TextTabs } from '../../components/TextTabs';
import { ChevronLeftIcon, ChevronRightIcon, MailIcon, MapIcon } from '../../components/icons';
import { api, ApiError, saveSession } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import {
  DEFAULT_API_ORIGIN,
  getApiOrigin,
  isNative,
  normalizeApiOrigin,
  setApiOriginOverride,
} from '../../lib/platform';
import { toast } from '../../lib/toast-store';
import { spring } from '../../motion/presets';
import { CodeInput } from './CodeInput';

type Mode = 'password' | 'code' | 'register' | 'reset';

export function LoginPage() {
  const status = useAuth((s) => s.status);
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';

  const configQuery = useQuery({
    queryKey: ['auth-config'],
    queryFn: () => api<AuthConfig>('/auth/config', { auth: false }),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const authConfig = configQuery.data;

  const [mode, setMode] = useState<Mode>('password');
  const [codeStep, setCodeStep] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [nickname, setNickname] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setCodeStep(false);
    setCode('');
    setPassword('');
    setError(null);
  };

  const sendCode = useMutation({
    mutationFn: (payload: { email: string; inviteCode?: string }) =>
      api<EmailCodeSent>('/auth/email-code', { method: 'POST', body: payload, auth: false }),
    onSuccess: (data) => {
      setCodeStep(true);
      setCode('');
      setError(null);
      setCooldown(data.cooldownSeconds);
    },
    onError: (err) => setError(messageOf(err)),
  });

  const codeLogin = useMutation({
    mutationFn: (input: { email: string; code: string; inviteCode?: string }) =>
      api<AuthSession>('/auth/login', { method: 'POST', body: input, auth: false }),
    onSuccess: async (session) => {
      await saveSession(session);
      navigate(from, { replace: true });
    },
    onError: (err) => {
      setError(messageOf(err));
      setCode('');
    },
  });

  const passwordLogin = useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      api<AuthSession>('/auth/login/password', { method: 'POST', body: input, auth: false }),
    onSuccess: async (session) => {
      await saveSession(session);
      navigate(from, { replace: true });
    },
    onError: (err) => setError(messageOf(err)),
  });

  const registerMutation = useMutation({
    mutationFn: (input: { email: string; code: string; password: string; nickname?: string; inviteCode?: string }) =>
      api<AuthSession>('/auth/register', { method: 'POST', body: input, auth: false }),
    onSuccess: async (session) => {
      await saveSession(session);
      toast.success('注册并设置密码成功');
      navigate(from, { replace: true });
    },
    onError: (err) => setError(messageOf(err)),
  });

  const resetMutation = useMutation({
    mutationFn: (input: { email: string; code: string; newPassword: string }) =>
      api<null>('/auth/password/reset', { method: 'POST', body: input, auth: false }),
    onSuccess: () => {
      toast.success('密码已重置，请使用新密码登录');
      switchMode('password');
    },
    onError: (err) => setError(messageOf(err)),
  });

  if (status === 'authenticated') return <Navigate to={from} replace />;

  const domainHint = authConfig?.allowedEmailDomains.length
    ? `支持 ${authConfig.allowedEmailDomains.map((d) => `@${d}`).join(' / ')} 邮箱`
    : '支持广工邮箱、QQ 邮箱等常用邮箱';

  const requestEmailCode = (e?: FormEvent) => {
    e?.preventDefault();
    const parsed = emailCodeRequestSchema.safeParse({
      email,
      inviteCode: authConfig?.inviteRequired && mode !== 'reset' ? inviteCode : undefined,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? '邮箱格式不正确');
    setEmail(parsed.data.email);
    sendCode.mutate({ email: parsed.data.email, inviteCode: parsed.data.inviteCode });
  };

  const submitPasswordLogin = (e: FormEvent) => {
    e.preventDefault();
    const parsed = passwordLoginRequestSchema.safeParse({ email, password });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? '请检查邮箱和密码');
    setEmail(parsed.data.email);
    passwordLogin.mutate(parsed.data);
  };

  const changeQuickCode = (value: string) => {
    setCode(value);
    setError(null);
    if (mode === 'code' && value.length === EMAIL_CODE_LENGTH && !codeLogin.isPending) {
      codeLogin.mutate({
        email,
        code: value,
        inviteCode: authConfig?.inviteRequired ? inviteCode.trim() || undefined : undefined,
      });
    }
  };

  const submitRegisterOrReset = (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== EMAIL_CODE_LENGTH) return setError(`请输入 ${EMAIL_CODE_LENGTH} 位邮箱验证码`);
    const pwd = passwordSchema.safeParse(password);
    if (!pwd.success) return setError(pwd.error.issues[0]?.message ?? '密码至少 8 位');

    if (mode === 'register') {
      registerMutation.mutate({
        email,
        code,
        password: pwd.data,
        nickname: nickname.trim() || undefined,
        inviteCode: authConfig?.inviteRequired ? inviteCode.trim() || undefined : undefined,
      });
    } else {
      resetMutation.mutate({ email, code, newPassword: pwd.data });
    }
  };

  const isMainTab = mode === 'password' || mode === 'code';

  const heading =
    mode === 'password'
      ? { title: '欢迎回来', deck: domainHint }
      : mode === 'code'
        ? codeStep
          ? { title: '输入验证码', deck: `已发送到 ${email}` }
          : { title: '验证码登录', deck: `首次验证会自动注册账号 · ${domainHint}` }
        : mode === 'register'
          ? {
              title: '注册并设密码',
              deck: codeStep ? `验证码已发送到 ${email}` : `验证邮箱并设置密码，以后不用收邮件直接登录 · ${domainHint}`,
            }
          : { title: '重置密码', deck: codeStep ? `验证码已发送到 ${email}` : '通过邮箱验证码重置密码，并自动退出其他设备' };

  const emailField = (placeholder: string) => (
    <label className="relative block">
      <span className="sr-only">邮箱</span>
      <MailIcon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-fg-muted" />
      <input
        className="field pl-11"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder={placeholder}
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setError(null);
        }}
        autoFocus
      />
    </label>
  );

  const passwordField = (autoComplete: string, placeholder: string) => (
    <div className="relative">
      <input
        className="field pr-16"
        type={showPassword ? 'text' : 'password'}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-label={placeholder}
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          setError(null);
        }}
      />
      <button
        type="button"
        onClick={() => setShowPassword((v) => !v)}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1.5 text-caption font-medium text-fg-muted hover:text-fg"
      >
        {showPassword ? '隐藏' : '显示'}
      </button>
    </div>
  );

  const inviteField = (placeholder: string) => (
    <input
      className="field"
      type="text"
      placeholder={placeholder}
      aria-label="校园邀请码"
      value={inviteCode}
      onChange={(e) => {
        setInviteCode(e.target.value);
        setError(null);
      }}
    />
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[max(env(safe-area-inset-top),16px)] xl:justify-center xl:py-12">
      <header className="flex min-h-10 items-center">
        <p className="text-label text-fg-muted">YouHelp · 广工校园生活助手</p>
      </header>

      {/* 天空上：大标题 + 一句说明（随登录方式变化） */}
      <div className="flex flex-1 flex-col justify-end pb-1 pt-12 xl:flex-none xl:pt-8">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${mode}-${codeStep}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <h1 className="text-[40px] font-bold leading-[46px] tracking-[-0.03em] text-balance">{heading.title}</h1>
            <p className="mt-2 max-w-sm break-all text-callout text-fg-muted">{heading.deck}</p>
          </motion.div>
        </AnimatePresence>
      </div>

      <ContentSheet className="mb-0! min-h-0! pb-[max(env(safe-area-inset-bottom),24px)]! xl:pb-7!">
        {isMainTab && !codeStep ? (
          <TextTabs
            items={[
              { id: 'password', label: '密码登录' },
              { id: 'code', label: '验证码登录' },
            ]}
            value={mode as 'password' | 'code'}
            onChange={(id) => switchMode(id)}
            layoutId="login-mode-tab"
            label="登录方式"
            className="mb-5"
          />
        ) : (
          <button
            type="button"
            className="-ml-2 mb-4 inline-flex items-center gap-0.5 rounded-lg py-1.5 pr-2 text-callout font-medium text-fg-muted transition-colors hover:text-fg"
            onClick={() => {
              if (mode === 'code') {
                setCodeStep(false);
                setError(null);
              } else if (codeStep) setCodeStep(false);
              else switchMode('password');
            }}
            aria-label={mode === 'code' ? '返回修改邮箱' : '返回'}
          >
            <ChevronLeftIcon size={18} />
            {mode === 'code' || codeStep ? '换个邮箱' : '返回登录'}
          </button>
        )}

        <AnimatePresence mode="wait" initial={false}>
          {mode === 'password' && (
            <FormMotion key="password">
              <form onSubmit={submitPasswordLogin} className="space-y-3.5" noValidate>
                {emailField('邮箱地址')}
                {passwordField('current-password', '登录密码')}
                <ErrorText message={error} />
                <Button type="submit" className="mt-1 w-full" loading={passwordLogin.isPending}>
                  登录
                </Button>
                <div className="flex items-center justify-between pt-1">
                  <button type="button" className="py-1.5 text-callout font-medium text-accent hover:opacity-80" onClick={() => switchMode('register')}>
                    新同学注册 / 设密码
                  </button>
                  <button type="button" className="py-1.5 text-callout text-fg-muted hover:text-fg" onClick={() => switchMode('reset')}>
                    忘记密码？
                  </button>
                </div>
              </form>
            </FormMotion>
          )}

          {mode === 'code' && !codeStep && (
            <FormMotion key="code-email">
              <form onSubmit={requestEmailCode} className="space-y-3.5" noValidate>
                {emailField('你的邮箱')}
                {authConfig?.inviteRequired && inviteField('校园邀请码（新用户必填，老用户可留空）')}
                <ErrorText message={error} />
                <Button type="submit" className="mt-1 w-full" loading={sendCode.isPending}>
                  获取 <span className="num">{EMAIL_CODE_LENGTH}</span> 位验证码
                </Button>
              </form>
            </FormMotion>
          )}

          {mode === 'code' && codeStep && (
            <FormMotion key="code-verify">
              <div className="space-y-4">
                <CodeInput value={code} onChange={changeQuickCode} disabled={codeLogin.isPending} invalid={!!error} />
                <ErrorText message={error} />
                <Button
                  variant="ghost"
                  className="w-full"
                  disabled={cooldown > 0}
                  loading={sendCode.isPending}
                  onClick={() => requestEmailCode()}
                >
                  {cooldown > 0 ? <span className="num">{cooldown} 秒后可重新发送</span> : '重新发送验证码'}
                </Button>
              </div>
            </FormMotion>
          )}

          {(mode === 'register' || mode === 'reset') && !codeStep && (
            <FormMotion key={`${mode}-email`}>
              <form onSubmit={requestEmailCode} className="space-y-3.5" noValidate>
                {emailField('你的邮箱')}
                {mode === 'register' && authConfig?.inviteRequired && inviteField('校园邀请码（新用户必填）')}
                <ErrorText message={error} />
                <Button type="submit" className="mt-1 w-full" loading={sendCode.isPending}>
                  发送验证码
                </Button>
              </form>
            </FormMotion>
          )}

          {(mode === 'register' || mode === 'reset') && codeStep && (
            <FormMotion key={`${mode}-verify`}>
              <form onSubmit={submitRegisterOrReset} className="space-y-3.5" noValidate>
                <CodeInput
                  value={code}
                  onChange={(v) => {
                    setCode(v);
                    setError(null);
                  }}
                  invalid={!!error}
                />
                {mode === 'register' && (
                  <input
                    className="field"
                    type="text"
                    maxLength={20}
                    placeholder="昵称（可选，如：大学城干饭王）"
                    aria-label="昵称"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                  />
                )}
                {passwordField('new-password', mode === 'register' ? '设置登录密码（至少 8 位）' : '输入新密码（至少 8 位）')}
                <ErrorText message={error} />
                <Button type="submit" className="mt-1 w-full" loading={registerMutation.isPending || resetMutation.isPending}>
                  {mode === 'register' ? '完成注册并登录' : '确认重置密码'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  disabled={cooldown > 0}
                  loading={sendCode.isPending}
                  onClick={() => requestEmailCode()}
                >
                  {cooldown > 0 ? <span className="num">{cooldown} 秒后可重新发送</span> : '重新发送验证码'}
                </Button>
              </form>
            </FormMotion>
          )}
        </AnimatePresence>

        <div className="mt-7 border-t border-hairline">
          <Link
            to="/map"
            state={{ fromLogin: true }}
            className="flex min-h-14 items-center gap-3 py-3 transition-opacity active:opacity-60"
          >
            <MapIcon size={19} className="shrink-0 text-fg-muted" />
            <span className="min-w-0 flex-1">
              <span className="block text-body">先逛逛大学城 3D 校园地图</span>
              <span className="block text-caption text-fg-muted">免登录</span>
            </span>
            <ChevronRightIcon size={16} className="shrink-0 text-fg-subtle" />
          </Link>
          {isNative ? (
            <NativeServerSettings />
          ) : (
            <Link
              to="/official"
              className="flex min-h-12 items-center border-t border-hairline py-3 text-caption text-fg-muted transition-colors hover:text-fg"
            >
              返回 YouHelp 官网 · 下载 Android 客户端
            </Link>
          )}
        </div>
      </ContentSheet>
    </div>
  );
}

/** 表单切换：轻轻横移淡入，只动 transform / opacity */
function FormMotion({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -16 }}
      transition={spring.snappy}
    >
      {children}
    </motion.div>
  );
}

/** 安卓 App 专属：支持运行时切换后端地址，临时隧道换址或迁移云服务器无需重新安装 APK */
function NativeServerSettings() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [currentOrigin, setCurrentOrigin] = useState(() => getApiOrigin());
  const [draft, setDraft] = useState(() => getApiOrigin());
  const [testing, setTesting] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  const openSheet = () => {
    const cur = getApiOrigin();
    setCurrentOrigin(cur);
    setDraft(cur);
    setHint(null);
    setOpen(true);
  };

  const testConnection = async (raw: string) => {
    const origin = normalizeApiOrigin(raw);
    if (!/^https?:\/\//i.test(origin)) {
      setHint('请输入以 https:// 开头的服务器地址');
      return false;
    }
    setTesting(true);
    setHint(null);
    try {
      const res = await fetch(`${origin}/api/v1/health`, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHint('连接正常，后端健康检查已通过');
      return true;
    } catch {
      setHint('暂时连不上该地址，请确认后端和公网隧道正在运行');
      return false;
    } finally {
      setTesting(false);
    }
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeApiOrigin(draft);
    if (cleaned && !/^https?:\/\//i.test(cleaned)) {
      setHint('地址需以 https:// 开头');
      return;
    }
    const saved = setApiOriginOverride(cleaned);
    setCurrentOrigin(saved);
    void qc.invalidateQueries({ queryKey: ['auth-config'] });
    toast.success('已切换服务器地址');
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        className="flex min-h-12 w-full items-center gap-2 border-t border-hairline py-3 text-left text-caption text-fg-muted transition-colors hover:text-fg"
      >
        <span className="shrink-0">服务器地址</span>
        <span className="num min-w-0 flex-1 truncate text-right">
          {currentOrigin ? currentOrigin.replace(/^https?:\/\//, '') : '未配置'}
        </span>
        <ChevronRightIcon size={15} className="shrink-0 text-fg-subtle" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="服务器地址设置">
        <form onSubmit={save} className="space-y-4 pb-2">
          <p className="text-caption text-fg-muted">换用新的临时公网隧道或迁移到云服务器时，在这里粘贴新地址即可直接连接，无需重新安装 APK。</p>
          <Field label="后端地址（不含 /api/v1）">
            <input
              className="field num text-callout"
              type="url"
              placeholder="https://xxxx.trycloudflare.com"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setHint(null);
              }}
            />
          </Field>
          {hint && <p className="text-caption text-fg-muted">{hint}</p>}
          <div className="flex items-center gap-4">
            <button
              type="button"
              disabled={testing}
              onClick={() => void testConnection(draft)}
              className="py-1.5 text-callout font-medium text-fg-muted hover:text-fg disabled:opacity-45"
            >
              {testing ? '测试中…' : '测试连通性'}
            </button>
            {DEFAULT_API_ORIGIN && draft !== DEFAULT_API_ORIGIN && (
              <button
                type="button"
                className="py-1.5 text-callout font-medium text-fg-muted hover:text-fg"
                onClick={() => {
                  setDraft(DEFAULT_API_ORIGIN);
                  setHint(null);
                }}
              >
                恢复默认
              </button>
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

function ErrorText({ message }: { message: string | null }) {
  return (
    <AnimatePresence>
      {message && (
        <motion.p
          role="alert"
          className="text-callout font-medium text-danger"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
        >
          {message}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

function messageOf(err: unknown): string {
  return err instanceof ApiError ? err.message : '出了点问题，请稍后再试';
}

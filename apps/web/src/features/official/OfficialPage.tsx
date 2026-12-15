import type { AppUpdateCheckResponse } from '@gduthelp/shared';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react';
import { Link } from 'react-router';
import {
  CheckIcon,
  ClockIcon,
  CopyIcon,
  DownloadCloudIcon,
  ExternalLinkIcon,
  MapIcon,
  NavigationIcon,
  ScoreIcon,
} from '../../components/icons';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { getApiOrigin } from '../../lib/platform';
import { toast } from '../../lib/toast-store';

type PreviewTab = 'schedule' | 'scores' | 'toolbox';

const FALLBACK_VERSION = '1.0.0';
const FALLBACK_APK_PATH = '/api/v1/app/apk/latest';
/** 当前正式签名 Release APK 的公开 SHA-256 指纹兜底值（线上优先使用 /api/v1/app/update 实时返回） */
const FALLBACK_APK_SHA256 = 'feb4d6cb707a17eb83b395e8a70b21015007a71c9d34718e1163c2e8615eca1c';
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const PREVIEW_TABS: { id: PreviewTab; index: string; label: string }[] = [
  { id: 'schedule', index: '01', label: '今日课表' },
  { id: 'scores', index: '02', label: '学业成绩' },
  { id: 'toolbox', index: '03', label: '实用百宝箱' },
];

/** 极轻星点坐标（呼应 YouHelp 标志性星月夜空，克制不喧宾夺主） */
const STARFIELD: readonly { left: string; top: string; size: number; opacity: number }[] = [
  { left: '11%', top: '14%', size: 1.5, opacity: 0.42 },
  { left: '19%', top: '28%', size: 1, opacity: 0.28 },
  { left: '26%', top: '9%', size: 1.5, opacity: 0.35 },
  { left: '34%', top: '21%', size: 1, opacity: 0.22 },
  { left: '43%', top: '7%', size: 1, opacity: 0.3 },
  { left: '61%', top: '11%', size: 1.5, opacity: 0.38 },
  { left: '72%', top: '19%', size: 1, opacity: 0.26 },
  { left: '81%', top: '12%', size: 1.5, opacity: 0.45 },
  { left: '88%', top: '26%', size: 1, opacity: 0.3 },
  { left: '15%', top: '44%', size: 1, opacity: 0.22 },
  { left: '85%', top: '42%', size: 1.5, opacity: 0.28 },
  { left: '7%', top: '62%', size: 1, opacity: 0.2 },
  { left: '92%', top: '58%', size: 1, opacity: 0.24 },
];

const OFFICIAL_THEME_VARS = {
  '--accent': '#cbd8ff',
} as CSSProperties;

/**
 * YouHelp 官方主页（面向浏览器访客与客户端分发）：
 * 以「更深而不是更大」为设计准则，收敛为首屏交互舞台、核心体验四象限与安全校验收尾三幕，
 * 提供 Android 官方客户端一键下载与 Web 端直达入口。
 */
export function OfficialPage() {
  const authStatus = useAuth((s) => s.status);
  const [activePreview, setActivePreview] = useState<PreviewTab>('schedule');
  const [copiedSha, setCopiedSha] = useState(false);

  const updateQuery = useQuery({
    queryKey: ['official-app-release'],
    queryFn: () => api<AppUpdateCheckResponse>('/app/update', { auth: false }),
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    const prev = document.title;
    document.title = 'YouHelp — 个人学习与生活助手';
    return () => {
      document.title = prev;
    };
  }, []);

  const release = updateQuery.data;
  const version = release?.latest?.version ?? FALLBACK_VERSION;
  const apiOrigin = getApiOrigin();
  const apkHref =
    release?.apkUrl ??
    (release?.apkPath ? `${apiOrigin}${release.apkPath}` : `${apiOrigin}${FALLBACK_APK_PATH}`);
  const apkSha256 = release?.apkSha256 ?? FALLBACK_APK_SHA256;
  const webEntryTo = authStatus === 'authenticated' ? '/' : '/login';
  const webEntryLabel = authStatus === 'authenticated' ? '回到 Web 工作台' : '进入 Web 端';

  const handleCardPointer = (e: MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  const copySha256 = async () => {
    try {
      await navigator.clipboard.writeText(apkSha256);
      setCopiedSha(true);
      toast.success('已复制官方 APK SHA-256 指纹');
      window.setTimeout(() => setCopiedSha(false), 2000);
    } catch {
      toast.info(apkSha256);
    }
  };

  return (
    <div
      style={OFFICIAL_THEME_VARS}
      className="relative min-h-dvh overflow-x-clip bg-[#05070D] text-[#F5F7FB] selection:bg-indigo-300/25 selection:text-white"
    >
      {/* 深空月晕、极轻星点与建筑细格纹背景（纯 CSS，零 WebGL 负担） */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute -top-48 left-1/2 h-[540px] w-[960px] -translate-x-1/2 rounded-full opacity-95 blur-3xl"
          style={{
            background:
              'radial-gradient(ellipse at 50% 34%, rgba(132, 164, 255, 0.22) 0%, rgba(56, 86, 178, 0.1) 44%, transparent 72%)',
          }}
        />
        <div
          className="absolute right-[-140px] top-[36%] h-[420px] w-[420px] rounded-full opacity-50 blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(165, 196, 255, 0.13) 0%, transparent 68%)',
          }}
        />
        {/* 极细建筑网格，径向渐隐 */}
        <div
          className="absolute inset-0 opacity-[0.2]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
            maskImage: 'radial-gradient(ellipse 72% 54% at 50% 16%, black 12%, transparent 80%)',
            WebkitMaskImage: 'radial-gradient(ellipse 72% 54% at 50% 16%, black 12%, transparent 80%)',
          }}
        />
        {/* 极细天穹轨道光环与静态微星点 */}
        <div className="absolute -top-[310px] left-1/2 size-[680px] -translate-x-1/2 rounded-full border border-white/[0.045]" />
        {STARFIELD.map((star, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-indigo-100"
            style={{
              left: star.left,
              top: star.top,
              width: `${star.size}px`,
              height: `${star.size}px`,
              opacity: star.opacity,
            }}
          />
        ))}
      </div>

      {/* 顶部极简磨砂导航栏 */}
      <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#05070D]/76 backdrop-blur-xl">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between px-5 sm:px-8">
          <Link to="/official" className="group flex items-center gap-2.5 focus-visible:outline-none">
            <YouHelpMark className="size-7 transition-transform duration-300 group-hover:scale-105" />
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">YouHelp</span>
              <span className="hidden rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-num text-[10px] font-medium tracking-wide text-slate-400 sm:inline-block">
                v{version}
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-7 text-[13px] text-slate-400 md:flex" aria-label="官网导航">
            <a href="#experience" className="transition-colors hover:text-white">
              核心体验
            </a>
            <a href="#security" className="transition-colors hover:text-white">
              安全架构
            </a>
            <Link to="/map" state={{ fromLogin: true }} className="transition-colors hover:text-white">
              3D 实景地图
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to={webEntryTo}
              className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
            >
              {authStatus === 'authenticated' ? 'Web 工作台' : 'Web 端'}
            </Link>
            <a
              href={apkHref}
              download
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F7FB] px-3.5 py-1.5 text-xs font-semibold text-[#060914] shadow-[0_1px_16px_rgba(255,255,255,0.18)] transition-all hover:bg-white hover:shadow-[0_4px_24px_rgba(255,255,255,0.28)] active:scale-[0.98]"
            >
              <DownloadCloudIcon size={13} />
              <span>下载 App</span>
            </a>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* ============================================================
            第一幕 · 首屏叙事与雕塑感交互舞台（桌面端一屏黄金构图）
           ============================================================ */}
        <section className="mx-auto max-w-5xl px-5 pb-16 pt-11 sm:px-8 sm:pb-20 sm:pt-14 lg:pt-16">
          <div className="mx-auto max-w-2xl text-center">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE_OUT_EXPO }}
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.038] px-3.5 py-1 text-xs text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
            >
              <span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]" />
              <span className="font-num tabular-nums text-slate-100">v{version}</span>
              <span className="text-white/20">·</span>
              <span>轻盈克制的个人学习与生活助手</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.05, ease: EASE_OUT_EXPO }}
              className="mt-5 text-[34px] font-semibold leading-[1.12] tracking-[-0.035em] text-white sm:text-[50px] lg:text-[56px]"
            >
              日常学习与生活，
              <span className="block bg-gradient-to-b from-white via-[#E6EEFF] to-[#8EA3CE] bg-clip-text text-transparent">
                从此轻盈有序。
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1, ease: EASE_OUT_EXPO }}
              className="mx-auto mt-4 max-w-xl text-[14.5px] leading-[1.75] text-slate-400 sm:text-[15.5px]"
            >
              课表、成绩、待办提醒、自定义桌面小组件与
              <span className="whitespace-nowrap">实用百宝箱</span>，一处直达。
              <br className="hidden sm:inline" />
              零广告打扰，<span className="whitespace-nowrap">零教务密码托管</span>，
              随时随地同样流畅。
            </motion.p>

            {/* 双核心主按钮：下载 Android 客户端 + 进入 Web 端 */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.16, ease: EASE_OUT_EXPO }}
              className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-3.5"
            >
              <a
                href={apkHref}
                download
                className="group relative inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-[#F8FAFC] px-7 text-[15px] font-semibold text-[#050814] shadow-[0_12px_36px_-8px_rgba(220,232,255,0.44),inset_0_1px_0_rgba(255,255,255,1)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_18px_44px_-8px_rgba(220,232,255,0.6)] active:translate-y-0 active:scale-[0.985] sm:w-auto"
              >
                <DownloadCloudIcon size={18} className="transition-transform duration-200 group-hover:translate-y-0.5" />
                <span>下载 Android 客户端</span>
              </a>

              <Link
                to={webEntryTo}
                className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-white/[0.15] bg-white/[0.048] px-7 text-[15px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-white/30 hover:bg-white/[0.095] active:translate-y-0 active:scale-[0.985] sm:w-auto"
              >
                <span>{webEntryLabel}</span>
                <ExternalLinkIcon
                  size={15}
                  className="text-slate-300 transition-transform duration-200 group-hover:translate-x-0.5"
                />
              </Link>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.65, delay: 0.24 }}
              className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-400/90"
            >
              <span>Android 8.0+ · 官方正式签名 APK · 免费无广告</span>
              <span className="hidden text-white/15 sm:inline">|</span>
              <Link
                to="/map"
                state={{ fromLogin: true }}
                className="inline-flex items-center gap-1 text-slate-300 transition-colors hover:text-white"
              >
                <MapIcon size={13} className="text-indigo-300" />
                <span>免登录体验 3D 实景地图</span>
              </Link>
            </motion.div>
            <p className="mt-2.5 text-[11px] text-slate-500">
              注：教务直连与部分校园服务目前仅适配广东工业大学，通用课表与个人工具持续完善中。
            </p>
          </div>

          {/* 精雕产品交互舞台（带顶部钛金高光脊线） */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.2, ease: EASE_OUT_EXPO }}
            className="mx-auto mt-10 max-w-4xl sm:mt-11"
          >
            <div className="relative rounded-[28px] border border-white/[0.11] bg-gradient-to-b from-white/[0.068] via-white/[0.024] to-white/[0.014] p-3 shadow-[0_36px_96px_-28px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-2xl sm:p-4">
              {/* 1px 顶部高光折射脊线 */}
              <div
                className="pointer-events-none absolute inset-x-12 -top-px h-px bg-gradient-to-r from-transparent via-indigo-200/60 to-transparent"
                aria-hidden="true"
              />

              {/* 舞台顶部视角切换条（移动端居中单排，桌面端左右呼应） */}
              <div className="flex items-center justify-center border-b border-white/[0.07] px-2 pb-3 pt-0.5 sm:justify-between">
                <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
                  <span className="size-2.5 rounded-full bg-white/15" />
                  <span className="size-2.5 rounded-full bg-white/15" />
                  <span className="size-2.5 rounded-full bg-white/15" />
                  <span className="ml-2 font-num text-[11px] tracking-wide text-slate-500">youhelp.top</span>
                </div>

                <div
                  className="inline-flex rounded-full border border-white/[0.09] bg-black/40 p-1"
                  role="tablist"
                  aria-label="产品界面预览"
                >
                  {PREVIEW_TABS.map((t) => {
                    const active = activePreview === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActivePreview(t.id)}
                        className={`relative rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-indigo-200/70 ${
                          active ? 'text-[#070B17]' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="official-preview-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-full bg-[#F5F7FB]"
                          />
                        )}
                        <span className="relative flex items-center gap-1.5">
                          <span className={`font-num text-[10px] ${active ? 'text-slate-500' : 'text-slate-600'}`}>
                            {t.index}
                          </span>
                          <span>{t.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 舞台主展示面（三个视角保持严格一致的视觉密度与平衡高度） */}
              <div className="relative min-h-[268px] overflow-hidden rounded-[20px] bg-gradient-to-br from-[#0B1224] via-[#080D1B] to-[#060913] p-5 sm:min-h-[256px] sm:p-6">
                <div
                  className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full opacity-55 blur-3xl"
                  style={{
                    background: 'radial-gradient(circle, rgba(139, 172, 255, 0.24) 0%, transparent 70%)',
                  }}
                />
                <AnimatePresence mode="wait" initial={false}>
                  {activePreview === 'schedule' && <SchedulePreview key="schedule" />}
                  {activePreview === 'scores' && <ScoresPreview key="scores" />}
                  {activePreview === 'toolbox' && <ToolboxPreview key="toolbox" />}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </section>

        {/* 极细渐隐分割线 */}
        <div className="mx-auto h-px max-w-5xl bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />

        {/* ============================================================
            第二幕 · 核心体验（4 卡非对称精密 Bento，少即是多）
           ============================================================ */}
        <section id="experience" className="mx-auto max-w-5xl px-5 py-18 sm:px-8 sm:py-22">
          <div className="max-w-xl">
            <p className="font-num text-[11px] font-semibold uppercase tracking-[0.22em] text-indigo-300/85">
              PERSONAL ASSISTANT
            </p>
            <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.025em] text-white sm:text-[32px]">
              克制功能数量，
              <span className="inline-block">打磨每一次开启。</span>
            </h2>
          </div>

          <div className="mt-9 grid grid-cols-1 gap-4 md:grid-cols-12">
            {/* 卡 1 · 教务原生直连（7 栏） */}
            <BentoCard
              className="md:col-span-7"
              onMouseMove={handleCardPointer}
              eyebrow="DIRECT SYNC"
              title="教务与学业本机直连"
              description="覆盖课表、考试安排、绩点、培养方案学分、体测与四六级记录，支持自定义多尺寸桌面小组件。手机本地直连教务，校园网与移动网络均可丝滑更新。"
            >
              <div className="mt-6 grid grid-cols-2 gap-2">
                {[
                  { label: '课表与倒计时', dot: 'bg-indigo-300' },
                  { label: '绩点与培养方案', dot: 'bg-sky-300' },
                  { label: '体测国标算分', dot: 'bg-emerald-300' },
                  { label: '四六级直同步', dot: 'bg-slate-300' },
                ].map((tag) => (
                  <div
                    key={tag.label}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.028] px-2.5 py-2 text-xs text-slate-200 sm:px-3"
                  >
                    <span className={`size-1.5 shrink-0 rounded-full ${tag.dot}`} aria-hidden="true" />
                    <span className="whitespace-nowrap">{tag.label}</span>
                  </div>
                ))}
              </div>
            </BentoCard>

            {/* 卡 2 · 3D 大学城地图（5 栏） */}
            <BentoCard
              className="md:col-span-5"
              onMouseMove={handleCardPointer}
              eyebrow="3D ATLAS"
              title="3D 实景地图漫游"
              description="按实时昼夜与天气光影渲染 3D 建筑与街景，教学楼、场馆、食堂与生活设施一键检索定位。"
            >
              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-300">
                  {['昼夜光影', '建筑检索', '一键导航'].map((chip) => (
                    <span
                      key={chip}
                      className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-white/[0.07] pt-3.5">
                  <span className="text-xs text-slate-400">支持 Web 端与 App 免登录体验</span>
                  <Link
                    to="/map"
                    state={{ fromLogin: true }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-200 transition-colors hover:text-white"
                  >
                    <NavigationIcon size={12} />
                    <span>立即漫游</span>
                  </Link>
                </div>
              </div>
            </BentoCard>

            {/* 卡 3 · 实操级百宝箱（5 栏） */}
            <BentoCard
              className="md:col-span-5"
              onMouseMove={handleCardPointer}
              eyebrow="TOOLBOX"
              title="实操级效率百宝箱"
              description="告别只给官网公告栏的无效跳转。学生邮箱、正版软件授权、文献免 VPN 检索与高频生活服务均配分步指引与一键直达。"
            >
              <div className="mt-6 flex flex-wrap items-center gap-2 font-num text-[11px]">
                <span className="rounded-md border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 text-emerald-300">
                  公网直达
                </span>
                <span className="rounded-md border border-amber-400/25 bg-amber-400/10 px-2.5 py-0.5 text-amber-200">
                  仅校园网标注
                </span>
                <span className="rounded-md border border-white/[0.1] bg-white/[0.035] px-2.5 py-0.5 text-slate-300">
                  一键复制微信号
                </span>
              </div>
            </BentoCard>

            {/* 卡 4 · 零密码隐私安全架构（7 栏） */}
            <BentoCard
              id="security"
              className="md:col-span-7"
              onMouseMove={handleCardPointer}
              eyebrow="PRIVACY BY ARCHITECTURE"
              title="零密码托管与硬件级凭证加密"
              description="教务与统一身份认证全程在手机本地直连完成，YouHelp 服务器从不接触、不存储你的教务密码。客户端采用 AndroidKeyStore 硬件加密并默认开启会话「用完即焚」。"
            >
              <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-white/[0.09] bg-black/40 px-3.5 py-2.5 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span>官方正式签名 APK · SHA-256 指纹</span>
                    <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-num text-[10px] text-slate-300">
                      v{version}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-slate-200">{apkSha256}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copySha256()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.14] bg-white/[0.055] px-3 py-1.5 text-[11px] font-medium text-slate-100 transition-colors hover:border-white/28 hover:bg-white/[0.12]"
                >
                  {copiedSha ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
                  <span>{copiedSha ? '已复制' : '复制指纹'}</span>
                </button>
              </div>
            </BentoCard>
          </div>
        </section>

        {/* 极细渐隐分割线 */}
        <div className="mx-auto h-px max-w-5xl bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />

        {/* ============================================================
            第三幕 · 极简收束行动区 + 页脚
           ============================================================ */}
        <section className="relative mx-auto max-w-5xl px-5 py-20 text-center sm:px-8 sm:py-24">
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-60 blur-3xl"
            style={{
              background: 'radial-gradient(ellipse, rgba(132, 164, 255, 0.16) 0%, transparent 70%)',
            }}
            aria-hidden="true"
          />
          <div className="relative">
            <p className="font-num text-[11px] font-semibold uppercase tracking-[0.22em] text-indigo-300/75">
              GET STARTED
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-[-0.025em] text-white sm:text-4xl">
              手机直连，浏览器同步。
            </h2>
            <p className="mx-auto mt-3.5 max-w-lg text-sm leading-[1.8] text-slate-400">
              在 Android 上获得完整的教务直连与本地提醒；
              <br className="hidden sm:inline" />
              在电脑浏览器上，打开 Web 端即刻同步查看。
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-3.5">
              <a
                href={apkHref}
                download
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#F8FAFC] px-7 text-[15px] font-semibold text-[#050814] shadow-[0_10px_32px_-8px_rgba(220,232,255,0.42)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-white active:translate-y-0 sm:w-auto"
              >
                <DownloadCloudIcon size={17} />
                <span>下载 Android 客户端</span>
              </a>
              <Link
                to={webEntryTo}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-white/[0.15] bg-white/[0.048] px-7 text-[15px] font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:border-white/30 hover:bg-white/[0.095] active:translate-y-0 sm:w-auto"
              >
                <span>{webEntryLabel}</span>
                <ExternalLinkIcon size={15} className="text-slate-300" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/[0.07]">
        <div className="mx-auto max-w-5xl px-5 py-7 text-xs text-slate-400 sm:px-8">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-2.5">
              <YouHelpMark className="size-5 opacity-95" />
              <span className="font-medium text-slate-200">YouHelp</span>
              <span className="text-white/15">·</span>
              <span className="font-num">youhelp.top</span>
              <span className="text-white/15">·</span>
              <span className="font-num tabular-nums text-slate-500">v{version}</span>
            </div>

            <div className="flex items-center gap-5">
              <a href={apkHref} download className="transition-colors hover:text-white">
                下载 APK
              </a>
              <Link to={webEntryTo} className="transition-colors hover:text-white">
                Web 端
              </Link>
              <Link to="/map" state={{ fromLogin: true }} className="transition-colors hover:text-white">
                3D 实景地图
              </Link>
            </div>
          </div>
          <p className="mt-3 border-t border-white/[0.05] pt-3 text-center text-[11px] text-slate-500 sm:text-left">
            说明：YouHelp 定位为轻量化个人助手，当前教务直连与校园专属模块仅适配广东工业大学。
          </p>
        </div>
      </footer>
    </div>
  );
}

/** YouHelp 品牌徽标（与 App 桌面图标一致） */
function YouHelpMark({ className = 'size-7' }: { className?: string }) {
  return (
    <img
      src="/icons/logo-256.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`${className} shrink-0 select-none object-contain`}
    />
  );
}

function BentoCard({
  id,
  className = '',
  eyebrow,
  title,
  description,
  onMouseMove,
  children,
}: {
  id?: string;
  className?: string;
  eyebrow: string;
  title: string;
  description: string;
  onMouseMove: (e: MouseEvent<HTMLElement>) => void;
  children?: React.ReactNode;
}) {
  return (
    <article
      id={id}
      onMouseMove={onMouseMove}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-[24px] border border-white/[0.09] bg-white/[0.028] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] transition-colors duration-300 hover:border-white/[0.17] hover:bg-white/[0.044] sm:p-7 ${className}`}
    >
      {/* 桌面端细腻光标高光（纯 CSS 变量驱动，零 React 重渲染） */}
      <div
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background:
            'radial-gradient(280px circle at var(--spot-x, 50%) var(--spot-y, 0%), rgba(160, 190, 255, 0.11), transparent 72%)',
        }}
        aria-hidden="true"
      />
      <div className="relative">
        <p className="font-num text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">{eyebrow}</p>
        <h3 className="mt-2 text-lg font-semibold tracking-[-0.02em] text-white sm:text-[20px]">{title}</h3>
        <p className="mt-2.5 text-[13.5px] leading-[1.75] text-slate-400">{description}</p>
      </div>
      {children && <div className="relative">{children}</div>}
    </article>
  );
}

function SchedulePreview() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
      className="grid gap-4 sm:grid-cols-12"
    >
      <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 sm:col-span-5">
        <div>
          <span className="font-num text-[11px] text-indigo-300">第 13 周 · 星期三</span>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="font-num text-4xl font-semibold tracking-tight text-white tabular-nums">23°</span>
            <span className="text-sm text-slate-300">晴朗微风</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">今日 3 节课程 · 1 项待办提醒</p>
        </div>
        <div className="mt-6 flex items-center gap-2 rounded-xl border border-indigo-300/20 bg-indigo-400/10 px-3 py-2 text-xs text-indigo-200">
          <ClockIcon size={13} />
          <span className="font-num tabular-nums">下一节 · 18 分钟后开课</span>
        </div>
      </div>

      <div className="space-y-2.5 sm:col-span-7">
        {[
          { time: '08:30–10:05', name: '数据结构与算法', room: '教3-305', status: '已完成', muted: true },
          { time: '13:50–15:25', name: '计算机组成原理', room: '教2-212', status: '即将开始', muted: false },
          { time: '18:30–20:05', name: '现代建筑设计导论', room: '综合楼-102', status: '公选课', muted: true },
        ].map((c) => (
          <div
            key={c.name}
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
              c.muted
                ? 'border-white/[0.06] bg-white/[0.02]'
                : 'border-indigo-300/25 bg-indigo-400/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
            }`}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{c.name}</p>
              <p className="mt-0.5 font-num text-xs text-slate-400 tabular-nums">
                {c.time} · {c.room}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                c.muted ? 'bg-white/[0.05] text-slate-400' : 'bg-[#F5F7FB] text-[#060914]'
              }`}
            >
              {c.status}
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

function ScoresPreview() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
      className="grid gap-4 sm:grid-cols-12"
    >
      <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 sm:col-span-5">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <ScoreIcon size={13} className="text-indigo-300" />
            <span>平均学分绩点</span>
          </span>
          <p className="mt-3 font-num text-4xl font-semibold tracking-tight text-white tabular-nums">
            3.86
            <span className="ml-1.5 text-sm font-normal text-slate-500">/ 5.0</span>
          </p>
        </div>
        <div className="mt-6 space-y-1.5">
          <div className="flex justify-between font-num text-xs text-slate-400 tabular-nums">
            <span>培养方案进度</span>
            <span className="text-slate-200">96.5 / 160 学分</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
            <div className="h-full w-[60%] rounded-full bg-gradient-to-r from-indigo-300 to-white" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:col-span-7 sm:grid-cols-2">
        {[
          { label: '大学英语六级', value: '548', unit: '分', badge: '高分通过', accent: 'text-emerald-300' },
          { label: '本学年体质测试', value: '86.4', unit: '分', badge: '教务直连 · 良好', accent: 'text-sky-300' },
          { label: '专业必修均分', value: '89.2', unit: '分', badge: '已修 48 学分', accent: 'text-indigo-200' },
          { label: '通识公选学分', value: '12.0', unit: '学分', badge: '毕业要求已修满', accent: 'text-slate-300' },
        ].map((item) => (
          <div
            key={item.label}
            className="flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5"
          >
            <span className="text-xs text-slate-400">{item.label}</span>
            <p className="mt-1.5 font-num text-2xl font-semibold text-white tabular-nums">
              {item.value}
              <span className="ml-1 text-xs font-normal text-slate-500">{item.unit}</span>
            </p>
            <span className={`mt-1 text-[11px] font-medium ${item.accent}`}>{item.badge}</span>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

function ToolboxPreview() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
      className="flex flex-col justify-between gap-3"
    >
      <div className="grid gap-2.5 sm:grid-cols-2">
        {[
          {
            title: '文献（CNKI）免 VPN 检索',
            meta: 'CARSI 机构登录 · 4 步实操教程',
            action: 'fsso.cnki.net',
            tag: '公网直达',
            tagStyle: 'bg-emerald-400/12 text-emerald-300',
          },
          {
            title: '高校正版软件授权平台',
            meta: 'Office · CAD · 正版激活指引',
            action: '正版授权直达',
            tag: '校内服务',
            tagStyle: 'bg-amber-400/14 text-amber-200',
          },
          {
            title: '学生邮箱 & 开发者权益',
            meta: '教育邮箱 · JetBrains · GitHub',
            action: '3 步开通与验证',
            tag: '分步指南',
            tagStyle: 'bg-indigo-400/15 text-indigo-200',
          },
          {
            title: '高频生活与账单服务',
            meta: '水电查询 · 一卡通 · 一键复制搜索',
            action: '快捷入口直查',
            tag: '高频生活',
            tagStyle: 'bg-white/[0.08] text-slate-200',
          },
        ].map((card) => (
          <div
            key={card.title}
            className="flex flex-col justify-between rounded-2xl border border-white/[0.075] bg-white/[0.028] p-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13.5px] font-medium text-white">{card.title}</p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${card.tagStyle}`}>
                {card.tag}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">{card.meta}</p>
            <p className="mt-2 font-num text-[11px] text-indigo-200/80">{card.action}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2 text-[11px] text-slate-400">
        <span>已收录多项高频实操指南与直达入口 · 告别部门通告栏</span>
        <span className="font-num text-slate-300">全部实测核验</span>
      </div>
    </motion.div>
  );
}

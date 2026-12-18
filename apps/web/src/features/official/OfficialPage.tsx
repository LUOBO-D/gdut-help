import type { AppUpdateCheckResponse } from '@gduthelp/shared';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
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

/** 版心：电脑上 1152px，左右留白随屏幕放大 */
const WRAP = 'mx-auto w-full max-w-6xl px-5 sm:px-8 lg:px-12';

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, delay, ease: EASE_OUT_EXPO },
});

/**
 * YouHelp 官方主页（面向浏览器访客与客户端分发）：
 * 编辑式排版：超大标题 → 交互舞台 → 四条核心体验（编号细线行）→ 收尾行动区。
 * 颜色只用墨黑、白和一点月光蓝；数字一律 Geist 等宽。提供 Android 客户端下载与 Web 端入口。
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

  const ctas = (
    <div className="flex flex-col gap-3 sm:flex-row">
      <a
        href={apkHref}
        download
        className="group inline-flex h-13 items-center justify-center gap-2.5 rounded-full bg-[#F5F7FB] px-7 text-[15px] font-semibold text-[#050814] transition-[background-color,transform] duration-200 hover:bg-white active:scale-[0.985]"
      >
        <DownloadCloudIcon size={18} className="transition-transform duration-200 group-hover:translate-y-0.5" />
        <span>下载 Android 客户端</span>
      </a>
      <Link
        to={webEntryTo}
        className="group inline-flex h-13 items-center justify-center gap-2 rounded-full border border-white/[0.16] px-7 text-[15px] font-medium text-white transition-[border-color,background-color,transform] duration-200 hover:border-white/35 hover:bg-white/[0.05] active:scale-[0.985]"
      >
        <span>{webEntryLabel}</span>
        <ExternalLinkIcon size={15} className="text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5" />
      </Link>
    </div>
  );

  return (
    <div
      style={OFFICIAL_THEME_VARS}
      className="relative min-h-dvh overflow-x-clip bg-[#05070D] text-[#F5F7FB] selection:bg-indigo-300/25 selection:text-white"
    >
      {/* 深空月晕与极轻星点（纯 CSS，零 WebGL 负担） */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute -top-56 left-[58%] h-[620px] w-[1100px] -translate-x-1/2 rounded-full opacity-90 blur-3xl"
          style={{
            background:
              'radial-gradient(ellipse at 50% 34%, rgba(132, 164, 255, 0.2) 0%, rgba(56, 86, 178, 0.08) 46%, transparent 72%)',
          }}
        />
        <div className="absolute -top-[340px] left-[62%] size-[760px] -translate-x-1/2 rounded-full border border-white/[0.04]" />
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

      {/* 顶部导航 */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#05070D]/80 backdrop-blur-xl">
        <div className={`${WRAP} flex h-16 items-center justify-between gap-4`}>
          <Link to="/official" className="group flex items-center gap-2.5 focus-visible:outline-none">
            <YouHelpMark className="size-7 transition-transform duration-300 group-hover:scale-105" />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">YouHelp</span>
            <span className="num hidden text-[11px] text-slate-500 sm:inline">v{version}</span>
          </Link>

          <nav className="hidden items-center gap-8 text-[13px] text-slate-400 md:flex" aria-label="官网导航">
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

          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link
              to={webEntryTo}
              className="rounded-full px-3 py-1.5 text-[13px] font-medium text-slate-300 transition-colors hover:text-white"
            >
              {authStatus === 'authenticated' ? 'Web 工作台' : 'Web 端'}
            </Link>
            <a
              href={apkHref}
              download
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F7FB] px-3.5 py-1.5 text-[13px] font-semibold text-[#060914] transition-colors hover:bg-white active:scale-[0.98]"
            >
              <DownloadCloudIcon size={14} />
              <span>下载 App</span>
            </a>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* ── 第一幕 · 超大标题 ── */}
        <section className={`${WRAP} pb-14 pt-14 sm:pb-20 sm:pt-24 lg:pt-28`}>
          <motion.p {...rise(0)} className="flex items-center gap-2.5 text-[13px] text-slate-400">
            <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
            <span className="num text-slate-200">v{version}</span>
            <span className="h-3 w-px bg-white/15" aria-hidden />
            <span>轻盈克制的个人学习与生活助手</span>
          </motion.p>

          <motion.h1
            {...rise(0.05)}
            className="mt-6 text-[40px] font-semibold leading-[1.08] tracking-[-0.045em] text-white sm:mt-8 sm:text-[68px] lg:text-[100px] lg:leading-[1.02]"
          >
            <span className="block">日常学习与生活，</span>
            <span className="block text-slate-500">从此轻盈有序。</span>
          </motion.h1>

          <div className="mt-9 grid gap-9 sm:mt-12 lg:grid-cols-12 lg:items-end lg:gap-12">
            <motion.p
              {...rise(0.12)}
              className="max-w-xl text-[16px] leading-[1.75] text-slate-400 sm:text-[18px] lg:col-span-6"
            >
              <span className="text-slate-100">课表、成绩、待办提醒、自定义桌面小组件与实用百宝箱，一处直达。</span>
              零广告打扰，<span className="whitespace-nowrap">零教务密码托管</span>，随时随地同样流畅。
            </motion.p>

            <motion.div {...rise(0.18)} className="lg:col-span-6 lg:justify-self-end">
              {ctas}
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-slate-500 lg:justify-end">
                <span className="num">Android 8.0+ · 官方正式签名 APK · 免费无广告</span>
                <Link
                  to="/map"
                  state={{ fromLogin: true }}
                  className="inline-flex items-center gap-1.5 text-slate-300 transition-colors hover:text-white"
                >
                  <MapIcon size={14} />
                  <span>免登录体验 3D 实景地图</span>
                </Link>
              </div>
            </motion.div>
          </div>
          <p className="mt-8 border-l border-white/10 pl-3 text-[12px] leading-relaxed text-slate-500">
            注：教务直连与部分校园服务目前仅适配广东工业大学，通用课表与个人工具持续完善中。
          </p>

          {/* 产品交互舞台 */}
          <motion.div {...rise(0.24)} className="mt-14 sm:mt-20">
            <div className="rounded-[28px] border border-white/[0.09] bg-[#0A0E19] p-3 shadow-[0_40px_100px_-40px_rgba(0,0,0,0.9)] sm:p-4">
              <div className="flex items-center justify-center border-b border-white/[0.06] px-2 pb-3 pt-0.5 sm:justify-between">
                <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
                  <span className="size-2.5 rounded-full bg-white/12" />
                  <span className="size-2.5 rounded-full bg-white/12" />
                  <span className="size-2.5 rounded-full bg-white/12" />
                  <span className="num ml-2 text-[11px] text-slate-500">youhelp.top</span>
                </div>

                <div className="inline-flex gap-5" role="tablist" aria-label="产品界面预览">
                  {PREVIEW_TABS.map((t) => {
                    const active = activePreview === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActivePreview(t.id)}
                        className={`relative flex items-center gap-1.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/50 ${
                          active ? 'text-white' : 'text-slate-500 hover:text-slate-200'
                        }`}
                      >
                        <span className="num text-[10.5px] text-slate-600">{t.index}</span>
                        <span>{t.label}</span>
                        {active && (
                          <motion.span
                            layoutId="official-preview-line"
                            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                            className="absolute inset-x-0 -bottom-[13px] h-px bg-white"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="relative mt-3 min-h-[268px] overflow-hidden rounded-[20px] bg-[#070B15] p-5 sm:min-h-[256px] sm:p-6">
                <AnimatePresence mode="wait" initial={false}>
                  {activePreview === 'schedule' && <SchedulePreview key="schedule" />}
                  {activePreview === 'scores' && <ScoresPreview key="scores" />}
                  {activePreview === 'toolbox' && <ToolboxPreview key="toolbox" />}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </section>

        {/* ── 第二幕 · 核心体验：编号细线行 ── */}
        <section id="experience" className={`${WRAP} py-20 sm:py-28`}>
          <div className="grid gap-5 lg:grid-cols-12 lg:gap-12">
            <p className="num text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500 lg:col-span-4 lg:pt-4">
              Personal assistant
            </p>
            <h2 className="text-[32px] font-semibold leading-[1.12] tracking-[-0.035em] text-white sm:text-[48px] lg:col-span-8 lg:text-[60px]">
              克制功能数量，
              <span className="block text-slate-500">打磨每一次开启。</span>
            </h2>
          </div>

          <div className="mt-14 border-b border-white/[0.08] sm:mt-20">
            <Feature
              index="01"
              eyebrow="Direct sync"
              title="教务与学业本机直连"
              description="覆盖课表、考试安排、绩点、培养方案学分、体测与四六级记录，支持自定义多尺寸桌面小组件。手机本地直连教务，校园网与移动网络均可丝滑更新。"
            >
              <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-[14px] text-slate-200 sm:grid-cols-4">
                {['课表与倒计时', '绩点与培养方案', '体测国标算分', '四六级直同步'].map((label) => (
                  <li key={label} className="flex items-center gap-2">
                    <span className="size-1 shrink-0 rounded-full bg-slate-400" aria-hidden="true" />
                    <span className="whitespace-nowrap">{label}</span>
                  </li>
                ))}
              </ul>
            </Feature>

            <Feature
              index="02"
              eyebrow="3D atlas"
              title="3D 实景地图漫游"
              description="按实时昼夜与天气光影渲染 3D 建筑与街景，教学楼、场馆、食堂与生活设施一键检索定位。"
            >
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <p className="text-[14px] text-slate-300">昼夜光影 · 建筑检索 · 一键导航</p>
                <span className="text-[13px] text-slate-500">支持 Web 端与 App 免登录体验</span>
                <Link
                  to="/map"
                  state={{ fromLogin: true }}
                  className="inline-flex items-center gap-1.5 text-[14px] font-medium text-white underline decoration-white/30 underline-offset-4 transition-colors hover:decoration-white"
                >
                  <NavigationIcon size={14} />
                  <span>立即漫游</span>
                </Link>
              </div>
            </Feature>

            <Feature
              index="03"
              eyebrow="Toolbox"
              title="实操级效率百宝箱"
              description="告别只给官网公告栏的无效跳转。学生邮箱、正版软件授权、文献免 VPN 检索与高频生活服务均配分步指引与一键直达。"
            >
              <ul className="flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[14px] text-slate-300">
                <li className="flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  公网直达
                </li>
                <li className="flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-amber-300" aria-hidden="true" />
                  仅校园网标注
                </li>
                <li className="flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-slate-400" aria-hidden="true" />
                  一键复制微信号
                </li>
              </ul>
            </Feature>

            <Feature
              id="security"
              index="04"
              eyebrow="Privacy by architecture"
              title="零密码托管与硬件级凭证加密"
              description="教务与统一身份认证全程在手机本地直连完成，YouHelp 服务器从不接触、不存储你的教务密码。客户端采用 AndroidKeyStore 硬件加密并默认开启会话「用完即焚」。"
            >
              <div className="flex flex-col gap-3 rounded-2xl border border-white/[0.09] bg-white/[0.02] p-4 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-[12px] text-slate-400">
                    <span>官方正式签名 APK · SHA-256 指纹</span>
                    <span className="num text-slate-300">v{version}</span>
                  </p>
                  <p className="mt-1.5 break-all font-mono text-[12px] leading-relaxed text-slate-200">{apkSha256}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copySha256()}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-full border border-white/[0.16] px-3.5 py-2 text-[12.5px] font-medium text-slate-100 transition-colors hover:border-white/35 hover:bg-white/[0.05] sm:self-center"
                >
                  {copiedSha ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                  <span>{copiedSha ? '已复制' : '复制指纹'}</span>
                </button>
              </div>
            </Feature>
          </div>
        </section>

        {/* ── 第三幕 · 收尾行动区 ── */}
        <section className={`${WRAP} pb-24 pt-8 sm:pb-32 sm:pt-12`}>
          <p className="num text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Get started</p>
          <h2 className="mt-5 text-[40px] font-semibold leading-[1.06] tracking-[-0.045em] text-white sm:text-[68px] lg:text-[92px]">
            手机直连，
            <span className="block text-slate-500">浏览器同步。</span>
          </h2>
          <div className="mt-10 grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-12">
            <p className="max-w-lg text-[16px] leading-[1.75] text-slate-400 sm:text-[17px] lg:col-span-6">
              在 Android 上获得完整的教务直连与本地提醒；在电脑浏览器上，打开 Web 端即刻同步查看。
            </p>
            <div className="lg:col-span-6 lg:justify-self-end">{ctas}</div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/[0.07]">
        <div className={`${WRAP} py-8 text-[13px] text-slate-400`}>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <YouHelpMark className="size-5 opacity-95" />
              <span className="font-medium text-slate-200">YouHelp</span>
              <span className="text-white/15">·</span>
              <span className="num">youhelp.top</span>
              <span className="text-white/15">·</span>
              <span className="num text-slate-500">v{version}</span>
            </div>

            <div className="flex items-center gap-6">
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
          <p className="mt-5 border-t border-white/[0.05] pt-5 text-[12px] text-slate-500">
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

/** 一条核心体验：编号 · 标题 · 说明，细线分隔（电脑上三栏，手机上竖排） */
function Feature({
  id,
  index,
  eyebrow,
  title,
  description,
  children,
}: {
  id?: string;
  index: string;
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <article
      id={id}
      className="grid scroll-mt-24 gap-4 border-t border-white/[0.08] py-10 sm:py-14 lg:grid-cols-12 lg:gap-12"
    >
      <div className="lg:col-span-4">
        <p className="num flex items-baseline gap-3 text-slate-500">
          <span className="text-[13px] text-slate-300">{index}</span>
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.22em]">{eyebrow}</span>
        </p>
        <h3 className="mt-3 text-[24px] font-semibold leading-[1.25] tracking-[-0.025em] text-white sm:text-[30px]">{title}</h3>
      </div>
      <div className="lg:col-span-8 lg:pt-8">
        <p className="max-w-2xl text-[15px] leading-[1.85] text-slate-400 sm:text-[16px]">{description}</p>
        {children && <div className="mt-7">{children}</div>}
      </div>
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
          <span className="num text-[11px] text-indigo-300">第 13 周 · 星期三</span>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="num text-4xl font-semibold tracking-tight text-white ">23°</span>
            <span className="text-sm text-slate-300">晴朗微风</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">今日 3 节课程 · 1 项待办提醒</p>
        </div>
        <div className="mt-6 flex items-center gap-2 rounded-xl border border-indigo-300/20 bg-indigo-400/10 px-3 py-2 text-xs text-indigo-200">
          <ClockIcon size={13} />
          <span className="num ">下一节 · 18 分钟后开课</span>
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
              <p className="mt-0.5 num text-xs text-slate-400 ">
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
          <p className="mt-3 num text-4xl font-semibold tracking-tight text-white ">
            3.86
            <span className="ml-1.5 text-sm font-normal text-slate-500">/ 5.0</span>
          </p>
        </div>
        <div className="mt-6 space-y-1.5">
          <div className="flex justify-between num text-xs text-slate-400 ">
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
            <p className="mt-1.5 num text-2xl font-semibold text-white ">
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
            <p className="mt-2 num text-[11px] text-indigo-200/80">{card.action}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2 text-[11px] text-slate-400">
        <span>已收录多项高频实操指南与直达入口 · 告别部门通告栏</span>
        <span className="num text-slate-300">全部实测核验</span>
      </div>
    </motion.div>
  );
}

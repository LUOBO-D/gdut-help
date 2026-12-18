import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { ErrorBoundary, PageErrorFallback } from '../components/ErrorBoundary';
import { SideNav } from '../components/SideNav';
import { TabBar } from '../components/TabBar';
import { useAuth } from '../lib/auth-store';
import { initGdutSessionKeepAlive } from '../lib/gdut-auth';
import { isNative } from '../lib/platform';
import { useExams, useTimetable, useTodos, useWeather } from '../lib/queries';
import { useAppShortcuts } from '../lib/use-shortcuts';
import { buildWidgetSnapshot, syncNativeWidget, useWidgetPrefs } from '../lib/widget-bridge';
import { skyInput } from '../three/sky-input';
import { navDirection, navPan } from './nav';

/** 新页面进场：顺着切换方向滑进来（只动新页面，旧页面立刻卸载，不会两页玻璃叠着动） */
const PAGE_ENTER = { duration: 0.3, ease: [0.2, 0.8, 0.2, 1] } as const;

/** 路由变化时：算出这次切换的方向，并把天空转到对应的朝向 */
function usePageMotion(pathname: string): -1 | 0 | 1 {
  const [move, setMove] = useState<{ path: string; direction: -1 | 0 | 1 }>({ path: pathname, direction: 0 });
  if (move.path !== pathname) setMove({ path: pathname, direction: navDirection(move.path, pathname) });
  useEffect(() => {
    const pan = navPan(pathname);
    skyInput.pan = pan;
    document.documentElement.style.setProperty('--sky-pan', pan.toFixed(3));
  }, [pathname]);
  return move.path === pathname ? move.direction : navDirection(move.path, pathname);
}

function useWidgetSync() {
  const status = useAuth((s) => s.status);
  const campusId = useAuth((s) => s.user?.campusId ?? null);
  const { data: timetable } = useTimetable();
  const { data: examData } = useExams();
  const { data: todos } = useTodos();
  const { data: weather } = useWeather();
  const theme = useWidgetPrefs((s) => s.theme);
  const accent = useWidgetPrefs((s) => s.accent);
  const fontSize = useWidgetPrefs((s) => s.fontSize);
  const bgOpacity = useWidgetPrefs((s) => s.bgOpacity);
  const imageOpacity = useWidgetPrefs((s) => s.imageOpacity);
  const showNextClass = useWidgetPrefs((s) => s.showNextClass);
  const showUpcomingList = useWidgetPrefs((s) => s.showUpcomingList);
  const showWeather = useWidgetPrefs((s) => s.showWeather);
  const showExam = useWidgetPrefs((s) => s.showExam);
  const showTodo = useWidgetPrefs((s) => s.showTodo);
  const showVacation = useWidgetPrefs((s) => s.showVacation);
  const showCustomNote = useWidgetPrefs((s) => s.showCustomNote);
  const customNote = useWidgetPrefs((s) => s.customNote);

  const snapshot = useMemo(() => {
    if (!isNative || status !== 'authenticated') return null;
    return buildWidgetSnapshot({
      timetable,
      exams: examData?.exams,
      todos,
      weather,
      campusId,
      prefs: {
        theme,
        accent,
        fontSize,
        bgOpacity,
        imageOpacity,
        showNextClass,
        showUpcomingList,
        showWeather,
        showExam,
        showTodo,
        showVacation,
        showCustomNote,
        customNote,
      },
    });
  }, [
    status,
    campusId,
    timetable,
    examData?.exams,
    todos,
    weather,
    theme,
    accent,
    fontSize,
    bgOpacity,
    imageOpacity,
    showNextClass,
    showUpcomingList,
    showWeather,
    showExam,
    showTodo,
    showVacation,
    showCustomNote,
    customNote,
  ]);

  const lastSignatureRef = useRef<string>('');

  useEffect(() => {
    if (!snapshot) return;
    const signature = JSON.stringify({ ...snapshot, updatedAt: 0 });
    if (signature === lastSignatureRef.current) return;
    lastSignatureRef.current = signature;
    void syncNativeWidget(JSON.stringify(snapshot));
  }, [snapshot]);
}

/**
 * 登录后的主框架：手机底部标签栏 / 电脑侧边栏。
 *
 * 性能说明：原先使用 AnimatePresence mode="popLayout" 同时叠加两整页带 backdrop-filter 的玻璃卡片位移，
 * 在安卓 WebView（Skia 合成器）上会触发全屏重复模糊重绘导致严重掉帧。
 * 现在只让新页面进场（旧页面立刻卸载，零双页重叠模糊），每页也只有一张磨砂内容页；
 * 新页面顺着切换方向轻滑 18px 进来，天空同时转向（three/Rig.tsx、.sky-pan-layer）。
 */
export function AppShell() {
  useAppShortcuts();
  useWidgetSync();
  const { pathname } = useLocation();
  const direction = usePageMotion(pathname);

  // 安卓端前台轻量心跳保活：已连接广工统一认证时每 15 分钟保活，避免教务会话闲置掉线
  useEffect(() => initGdutSessionKeepAlive(), []);

  // 首屏渲染后空闲预加载其余常用主 Tab 分包，切换学业/校园/吃什么/待办零等待
  useEffect(() => {
    const preload = () => {
      void import('../features/timetable/TimetablePage');
      void import('../features/campus/CampusPage');
      void import('../features/food/FoodPage');
      void import('../features/todo/TodoPage');
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(preload, { timeout: 1200 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(preload, 300);
    return () => window.clearTimeout(id);
  }, []);

  const isMapRoute = pathname.startsWith('/map');

  return (
    <div className="min-h-dvh xl:pl-64">
      <SideNav />
      {isMapRoute ? (
        <main className="relative h-dvh w-full overflow-hidden">
          <ErrorBoundary key={pathname} fallback={<PageErrorFallback />}>
            <Outlet />
          </ErrorBoundary>
        </main>
      ) : (
        <div className="relative mx-auto max-w-5xl overflow-x-clip px-4 pb-32 pt-[max(env(safe-area-inset-top),16px)] xl:px-8 xl:pb-12 xl:pt-8">
          <motion.main
            key={pathname}
            initial={{ opacity: 0.01, x: direction * 18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={PAGE_ENTER}
          >
            <ErrorBoundary key={pathname} fallback={<PageErrorFallback />}>
              <Outlet />
            </ErrorBoundary>
          </motion.main>
        </div>
      )}
      <TabBar />
    </div>
  );
}

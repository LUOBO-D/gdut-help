/**
 * 安卓原生桌面小组件与 WebView Cookie 落盘桥接层。
 *
 * 1. 所有调用在浏览器 Web 端或旧版原生壳上自动安全降级，零运行时报错；
 * 2. 遵循 Capacitor Proxy 规范：禁止直接 resolve 成原生插件代理，统一用 `{ plugin }` 对象包裹；
 * 3. 小组件快照与自定义底图仅存于应用私有存储，不含账号凭据，退出/吊销时立即清理。
 */
import {
  addDays,
  calendarTermProgress,
  examCountdownText,
  findCalendarTermForDate,
  formatHm,
  nextUpcomingExam,
  parseDate,
  sessionsOn,
  today,
  weekOf,
  type Exam,
  type TimetableData,
  type Todo,
  type WeatherReport,
} from '@gduthelp/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { isNative } from './platform';

export type WidgetTheme = 'dark' | 'light' | 'transparent' | 'amoled';
export type WidgetAccent = 'sky' | 'emerald' | 'amber' | 'violet' | 'rose' | 'mono';
export type WidgetFontSize = 'compact' | 'normal' | 'large';
export type WidgetType = 'strip' | 'next_class' | 'dashboard';
export type WidgetSizeOption = WidgetType | 'large';

export interface WidgetPrefs {
  theme: WidgetTheme;
  accent: WidgetAccent;
  fontSize: WidgetFontSize;
  bgOpacity: number;
  imageOpacity: number;
  showNextClass: boolean;
  showUpcomingList: boolean;
  showWeather: boolean;
  showExam: boolean;
  showTodo: boolean;
  showVacation: boolean;
  showCustomNote: boolean;
  customNote: string;
}

export interface WidgetSessionItem {
  courseName: string;
  location: string;
  timeRange: string;
  startMs: number;
  endMs: number;
  isTomorrow: boolean;
}

export interface WidgetSnapshot {
  weekLabel: string;
  weatherText: string;
  examText: string;
  todoText: string;
  vacationText: string;
  customNote: string;
  prefs: WidgetPrefs;
  sessions: WidgetSessionItem[];
  updatedAt: number;
}

export interface WidgetStatusInfo {
  pinnedCount: number;
  stripCount: number;
  nextClassCount: number;
  dashboardCount: number;
  hasBackgroundImage: boolean;
}

export interface WidgetBridgeNative {
  flushCookies(): Promise<{ ok: boolean }>;
  syncSnapshot(options: { payload: string }): Promise<{ ok: boolean }>;
  clearSnapshot(): Promise<{ ok: boolean }>;
  setBackgroundImage(options: { base64: string }): Promise<{ ok: boolean }>;
  clearBackgroundImage(): Promise<{ ok: boolean }>;
  getWidgetStatus(): Promise<WidgetStatusInfo>;
  requestPinWidget(options: { type: WidgetType }): Promise<{ supported: boolean; requested: boolean }>;
  openAppSettings(): Promise<{ ok: boolean }>;
}

interface WidgetPluginHolder {
  plugin: WidgetBridgeNative | null;
}

export const WIDGET_PREFS_STORAGE_KEY = 'gduthelp-widget-prefs-v1';
export const WIDGET_BG_PREVIEW_KEY = 'gduthelp-widget-bg-preview-v1';

const WEEKDAY_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const;

export const DEFAULT_WIDGET_PREFS: WidgetPrefs = {
  theme: 'dark',
  accent: 'sky',
  fontSize: 'normal',
  bgOpacity: 92,
  imageOpacity: 65,
  showNextClass: true,
  showUpcomingList: true,
  showWeather: true,
  showExam: true,
  showTodo: true,
  showVacation: false,
  showCustomNote: false,
  customNote: '',
};

export type WidgetToggleKey =
  | 'showNextClass'
  | 'showUpcomingList'
  | 'showWeather'
  | 'showExam'
  | 'showTodo'
  | 'showVacation'
  | 'showCustomNote';

interface WidgetPrefsStore extends WidgetPrefs {
  setTheme: (theme: WidgetTheme) => void;
  setAccent: (accent: WidgetAccent) => void;
  setFontSize: (fontSize: WidgetFontSize) => void;
  setBgOpacity: (val: number) => void;
  setImageOpacity: (val: number) => void;
  setCustomNote: (note: string) => void;
  setToggle: (key: WidgetToggleKey, value: boolean) => void;
  reset: () => void;
}

function clampOpacity(val: number): number {
  if (!Number.isFinite(val)) return 92;
  return Math.max(0, Math.min(100, Math.round(val)));
}

export const useWidgetPrefs = create<WidgetPrefsStore>()(
  persist(
    (set, get) => ({
      ...DEFAULT_WIDGET_PREFS,
      setTheme: (theme) => {
        const prevTheme = get().theme;
        const prevOpacity = get().bgOpacity;
        const nextOpacity =
          theme === 'transparent'
            ? 22
            : prevTheme === 'transparent' && prevOpacity <= 35
              ? 92
              : prevOpacity;
        set({ theme, bgOpacity: nextOpacity });
      },
      setAccent: (accent) => set({ accent }),
      setFontSize: (fontSize) => set({ fontSize }),
      setBgOpacity: (val) => set({ bgOpacity: clampOpacity(val) }),
      setImageOpacity: (val) => set({ imageOpacity: clampOpacity(val) }),
      setCustomNote: (note) => set({ customNote: note.slice(0, 40) }),
      setToggle: (key, value) => set({ [key]: value }),
      reset: () => set({ ...DEFAULT_WIDGET_PREFS }),
    }),
    { name: WIDGET_PREFS_STORAGE_KEY },
  ),
);

let widgetPluginPromise: Promise<WidgetPluginHolder> | null = null;

/** 仅用于单元测试注入 mock 原生插件并重置缓存 */
export function __resetWidgetBridgeForTest(holder?: Promise<WidgetPluginHolder> | null): void {
  widgetPluginPromise = holder ?? null;
}

function loadWidgetPluginHolder(): Promise<WidgetPluginHolder> {
  if (!isNative && !widgetPluginPromise) return Promise.resolve({ plugin: null });
  if (!widgetPluginPromise) {
    widgetPluginPromise = import('@capacitor/core')
      .then(({ Capacitor, registerPlugin }) => {
        if (!Capacitor.isPluginAvailable('WidgetBridge')) return { plugin: null };
        return { plugin: registerPlugin<WidgetBridgeNative>('WidgetBridge') };
      })
      .catch(() => ({ plugin: null }));
  }
  return widgetPluginPromise;
}

/** 根据勾选内容智能推荐最匹配的桌面卡片尺寸 */
export function recommendWidgetSize(
  prefs: Pick<
    WidgetPrefs,
    'showNextClass' | 'showUpcomingList' | 'showWeather' | 'showExam' | 'showTodo' | 'showVacation' | 'showCustomNote'
  >,
): { size: WidgetSizeOption; label: string; reason: string } {
  const extraModules = [
    prefs.showUpcomingList,
    prefs.showExam,
    prefs.showTodo,
    prefs.showVacation,
    prefs.showCustomNote,
  ].filter(Boolean).length;

  if (extraModules >= 4) {
    return {
      size: 'large',
      label: '4×4 全日课表',
      reason: '当前勾选内容较多，桌面拉大为 4×3 / 4×4 展示最舒展',
    };
  }
  if (extraModules === 0) {
    return {
      size: 'strip',
      label: '4×1 极简横条',
      reason: '只看下节课教室与天气，4×1 横条最省桌面图标位',
    };
  }
  if (extraModules === 1 && !prefs.showUpcomingList) {
    return {
      size: 'next_class',
      label: '2×2 教室焦点',
      reason: '精简聚焦大字教室号与单行提示，适合角落 2×2 卡片',
    };
  }
  return {
    size: 'dashboard',
    label: '4×2 校园看板',
    reason: '左栏下节课焦点 + 右栏多模块清单，4×2 黄金比例最平衡',
  };
}

export interface BuildWidgetPayloadInput {
  timetable?: TimetableData | null;
  exams?: Exam[] | null;
  todos?: Todo[] | null;
  weather?: WeatherReport | null;
  campusId?: string | null;
  prefs: WidgetPrefs;
  now?: Date;
}

/** 构造供桌面小组件与预览面板共用的脱敏纯数据快照 */
export function buildWidgetSnapshot({
  timetable,
  exams,
  todos,
  weather,
  campusId,
  prefs,
  now = new Date(),
}: BuildWidgetPayloadInput): WidgetSnapshot {
  const todayStr = today(now);
  const tomorrowStr = addDays(todayStr, 1);
  const weekdayLabel = WEEKDAY_NAMES[parseDate(todayStr).weekday] ?? '';

  const week = timetable?.semester ? weekOf(timetable.semester, todayStr) : null;
  const weekLabel = week ? `第${week}周 · ${weekdayLabel}` : `${todayStr.slice(5).replace('-', '/')} ${weekdayLabel}`;

  const toItem = (
    s: ReturnType<typeof sessionsOn>[number],
    isTomorrow: boolean,
  ): WidgetSessionItem => ({
    courseName: s.name,
    location: s.location?.trim() ?? '',
    timeRange: `${formatHm(s.start)}-${formatHm(s.end)}`,
    startMs: Date.parse(s.start),
    endMs: Date.parse(s.end),
    isTomorrow,
  });

  const todaySessions = timetable ? sessionsOn(timetable, todayStr, campusId).map((s) => toItem(s, false)) : [];
  const tomorrowSessions = timetable ? sessionsOn(timetable, tomorrowStr, campusId).map((s) => toItem(s, true)) : [];
  const sessions = [...todaySessions, ...tomorrowSessions]
    .filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs))
    .sort((a, b) => a.startMs - b.startMs);

  const weatherText =
    prefs.showWeather && weather ? `${Math.round(weather.now.temp)}° ${weather.now.text}` : '';

  let examText = '';
  if (prefs.showExam && exams?.length) {
    const nextExam = nextUpcomingExam(exams, now);
    if (nextExam) {
      const cd = examCountdownText(nextExam, now);
      const loc = nextExam.location ? ` ${nextExam.location}` : '';
      examText = `${nextExam.courseName} · ${cd}${loc}`;
    }
  }

  let todoText = '';
  if (prefs.showTodo && todos?.length) {
    const active = todos
      .filter((t) => !t.completedAt)
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        if (a.dueAt && b.dueAt) return Date.parse(a.dueAt) - Date.parse(b.dueAt);
        if (a.dueAt) return -1;
        if (b.dueAt) return 1;
        return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      });
    if (active.length > 0) {
      const top = active[0]!;
      todoText = active.length > 1 ? `${active.length}项 · ${top.title}` : top.title;
    }
  }

  let vacationText = '';
  if (prefs.showVacation) {
    const term = findCalendarTermForDate(todayStr);
    const progress = calendarTermProgress(term, todayStr);
    if (progress.status === 'in-term' && progress.daysToVacation !== null) {
      vacationText = `距${term.vacation.label} ${progress.daysToVacation}天`;
    } else if (progress.status === 'vacation' && progress.daysLeftInVacation !== null) {
      vacationText = `${term.vacation.label}剩 ${progress.daysLeftInVacation}天`;
    } else if (progress.status === 'before' && progress.daysToStart !== null) {
      vacationText = `距开学 ${progress.daysToStart}天`;
    }
  }

  const customNote = prefs.showCustomNote ? prefs.customNote.trim().slice(0, 40) : '';

  return {
    weekLabel,
    weatherText,
    examText,
    todoText,
    vacationText,
    customNote,
    prefs: {
      theme: prefs.theme,
      accent: prefs.accent,
      fontSize: prefs.fontSize,
      bgOpacity: clampOpacity(prefs.bgOpacity),
      imageOpacity: clampOpacity(prefs.imageOpacity),
      showNextClass: prefs.showNextClass,
      showUpcomingList: prefs.showUpcomingList,
      showWeather: prefs.showWeather,
      showExam: prefs.showExam,
      showTodo: prefs.showTodo,
      showVacation: prefs.showVacation,
      showCustomNote: prefs.showCustomNote,
      customNote,
    },
    sessions,
    updatedAt: now.getTime(),
  };
}

export function buildWidgetPayload(input: BuildWidgetPayloadInput): string {
  return JSON.stringify(buildWidgetSnapshot(input));
}

export function readWidgetBgPreview(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(WIDGET_BG_PREVIEW_KEY) : null;
  } catch {
    return null;
  }
}

export function writeWidgetBgPreview(dataUrl: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WIDGET_BG_PREVIEW_KEY, dataUrl);
    }
  } catch {
    // 忽略配额异常
  }
}

export function clearWidgetBgPreview(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(WIDGET_BG_PREVIEW_KEY);
    }
  } catch {
    // ignore
  }
}

export async function flushNativeCookies(): Promise<boolean> {
  const { plugin } = await loadWidgetPluginHolder();
  if (!plugin) return false;
  try {
    const res = await plugin.flushCookies();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function syncNativeWidget(payload: string): Promise<boolean> {
  if (!payload || payload.length > 65_536) return false;
  const { plugin } = await loadWidgetPluginHolder();
  if (!plugin) return false;
  try {
    const res = await plugin.syncSnapshot({ payload });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function clearNativeWidget(): Promise<boolean> {
  clearWidgetBgPreview();
  const { plugin } = await loadWidgetPluginHolder();
  if (!plugin) return false;
  try {
    const res = await plugin.clearSnapshot();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function setNativeWidgetBackground(base64: string): Promise<boolean> {
  const { plugin } = await loadWidgetPluginHolder();
  if (!plugin) return false;
  try {
    const res = await plugin.setBackgroundImage({ base64 });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function clearNativeWidgetBackground(): Promise<boolean> {
  clearWidgetBgPreview();
  const { plugin } = await loadWidgetPluginHolder();
  if (!plugin) return false;
  try {
    const res = await plugin.clearBackgroundImage();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function getNativeWidgetStatus(): Promise<WidgetStatusInfo | null> {
  const { plugin } = await loadWidgetPluginHolder();
  if (!plugin) return null;
  try {
    return await plugin.getWidgetStatus();
  } catch {
    return null;
  }
}

export async function requestPinNativeWidget(type: WidgetType): Promise<{ supported: boolean; requested: boolean }> {
  const { plugin } = await loadWidgetPluginHolder();
  if (!plugin) return { supported: false, requested: false };
  try {
    return await plugin.requestPinWidget({ type });
  } catch {
    return { supported: false, requested: false };
  }
}

export async function openNativeAppSettings(): Promise<boolean> {
  const { plugin } = await loadWidgetPluginHolder();
  if (!plugin) return false;
  try {
    const res = await plugin.openAppSettings();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

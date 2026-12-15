import type { Exam, TimetableData, Todo, WeatherReport } from '@gduthelp/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetWidgetBridgeForTest,
  buildWidgetPayload,
  buildWidgetSnapshot,
  clearNativeWidget,
  clearNativeWidgetBackground,
  DEFAULT_WIDGET_PREFS,
  flushNativeCookies,
  getNativeWidgetStatus,
  openNativeAppSettings,
  recommendWidgetSize,
  requestPinNativeWidget,
  setNativeWidgetBackground,
  syncNativeWidget,
  type WidgetBridgeNative,
} from './widget-bridge';

// 2026-11-23 周一，大学城第 13 周，北京时间 09:00
const NOW_MON_0900 = new Date('2026-11-23T01:00:00.000Z');

const SAMPLE_TIMETABLE: TimetableData = {
  semester: {
    id: 'sem-1',
    name: '2026-2027 秋季学期',
    startDate: '2026-08-31',
    totalWeeks: 20,
  },
  courses: [
    {
      id: 'c1',
      name: '高等数学',
      teacher: '张老师',
      location: '教3-305',
      color: '#3b82f6',
      source: 'manual',
      importKey: null,
      slots: [{ id: 's1', weekday: 1, periodStart: 1, periodEnd: 2, weeks: [13] }],
    },
    {
      id: 'c2',
      name: '大学物理',
      teacher: '李老师',
      location: '教2-104',
      color: '#10b981',
      source: 'manual',
      importKey: null,
      slots: [{ id: 's2', weekday: 1, periodStart: 5, periodEnd: 6, weeks: [13] }],
    },
    {
      id: 'c3',
      name: '线性代数',
      teacher: '王老师',
      location: '教1-201',
      color: '#f59e0b',
      source: 'manual',
      importKey: null,
      slots: [{ id: 's3', weekday: 2, periodStart: 1, periodEnd: 2, weeks: [13] }],
    },
  ],
};

const SAMPLE_EXAMS: Exam[] = [
  {
    id: 'e1',
    courseName: '概率论与数理统计',
    examDate: '2026-11-26',
    startTime: '09:00',
    endTime: '11:00',
    location: '教4-302',
    seatNo: '12',
    examType: '期末考试',
    campus: '大学城校区',
    note: null,
    source: 'manual',
    importKey: null,
  },
];

const SAMPLE_TODOS: Todo[] = [
  {
    id: 't1',
    title: '已完成任务',
    note: null,
    dueAt: '2026-11-24T12:00:00.000Z',
    priority: 1,
    repeat: 'none',
    completedAt: '2026-11-22T08:00:00.000Z',
    createdAt: '2026-11-20T08:00:00.000Z',
    reminders: [],
  },
  {
    id: 't2',
    title: '普通待办',
    note: null,
    dueAt: null,
    priority: 3,
    repeat: 'none',
    completedAt: null,
    createdAt: '2026-11-21T08:00:00.000Z',
    reminders: [],
  },
  {
    id: 't3',
    title: '提交实验报告',
    note: null,
    dueAt: '2026-11-24T12:00:00.000Z',
    priority: 1,
    repeat: 'none',
    completedAt: null,
    createdAt: '2026-11-22T08:00:00.000Z',
    reminders: [],
  },
];

const SAMPLE_WEATHER: WeatherReport = {
  source: 'open-meteo',
  location: '广州·番禺',
  fetchedAt: '2026-11-23T00:00:00.000Z',
  now: { temp: 23.4, feelsLike: 24, text: '多云', scene: 'cloudy', humidity: 65 },
  today: { min: 18, max: 26, pop: 10, sunrise: null, sunset: null },
  hourly: [],
  stale: false,
  attribution: 'Open-Meteo',
};

describe('widget-bridge', () => {
  beforeEach(() => {
    __resetWidgetBridgeForTest(null);
  });

  it('能生成按时间排序的今日+明日课表与脱敏摘要快照', () => {
    const snap = buildWidgetSnapshot({
      timetable: SAMPLE_TIMETABLE,
      exams: SAMPLE_EXAMS,
      todos: SAMPLE_TODOS,
      weather: SAMPLE_WEATHER,
      campusId: 'hemc',
      prefs: DEFAULT_WIDGET_PREFS,
      now: NOW_MON_0900,
    });

    expect(snap.weekLabel).toBe('第13周 · 周一');
    expect(snap.weatherText).toBe('23° 多云');
    expect(snap.examText).toContain('概率论与数理统计');
    expect(snap.examText).toContain('教4-302');
    expect(snap.todoText).toBe('2项 · 提交实验报告');
    expect(snap.vacationText).toBe('');
    expect(snap.customNote).toBe('');
    expect(snap.sessions).toHaveLength(3);
    expect(snap.sessions[0]!.courseName).toBe('高等数学');
    expect(snap.sessions[0]!.location).toBe('教3-305');
    expect(snap.sessions[0]!.isTomorrow).toBe(false);
    expect(snap.sessions[2]!.courseName).toBe('线性代数');
    expect(snap.sessions[2]!.isTomorrow).toBe(true);
    expect(snap.sessions[0]!.startMs).toBeLessThan(snap.sessions[1]!.startMs);
    expect(snap.sessions[1]!.startMs).toBeLessThan(snap.sessions[2]!.startMs);
  });

  it('能正确生成放假倒计时、截断超长自定义便签并保留透明度配置', () => {
    const longNote = '  早八别忘带校园卡和实验报告还有计算器以免迟到扣分超越四十个字的尾巴  ';
    const payloadStr = buildWidgetPayload({
      timetable: SAMPLE_TIMETABLE,
      exams: SAMPLE_EXAMS,
      todos: SAMPLE_TODOS,
      weather: SAMPLE_WEATHER,
      campusId: 'hemc',
      prefs: {
        theme: 'transparent',
        accent: 'emerald',
        fontSize: 'large',
        bgOpacity: 18,
        imageOpacity: 75,
        showNextClass: true,
        showUpcomingList: false,
        showWeather: false,
        showExam: false,
        showTodo: false,
        showVacation: true,
        showCustomNote: true,
        customNote: longNote,
      },
      now: NOW_MON_0900,
    });

    const parsed = JSON.parse(payloadStr) as ReturnType<typeof buildWidgetSnapshot>;
    expect(parsed.prefs.theme).toBe('transparent');
    expect(parsed.prefs.accent).toBe('emerald');
    expect(parsed.prefs.fontSize).toBe('large');
    expect(parsed.prefs.bgOpacity).toBe(18);
    expect(parsed.prefs.imageOpacity).toBe(75);
    expect(parsed.weatherText).toBe('');
    expect(parsed.examText).toBe('');
    expect(parsed.todoText).toBe('');
    expect(parsed.vacationText).toMatch(/^距.+ \d+天$/);
    expect(parsed.customNote.length).toBeLessThanOrEqual(40);
    expect(parsed.customNote.startsWith('早八别忘带校园卡')).toBe(true);
  });

  it('能根据勾选模块智能推荐最适合的桌面卡片尺寸', () => {
    expect(
      recommendWidgetSize({
        showNextClass: true,
        showUpcomingList: false,
        showWeather: true,
        showExam: false,
        showTodo: false,
        showVacation: false,
        showCustomNote: false,
      }).size,
    ).toBe('strip');

    expect(
      recommendWidgetSize({
        showNextClass: true,
        showUpcomingList: false,
        showWeather: true,
        showExam: false,
        showTodo: false,
        showVacation: true,
        showCustomNote: false,
      }).size,
    ).toBe('next_class');

    expect(recommendWidgetSize(DEFAULT_WIDGET_PREFS).size).toBe('dashboard');

    expect(
      recommendWidgetSize({
        ...DEFAULT_WIDGET_PREFS,
        showVacation: true,
        showCustomNote: true,
      }).size,
    ).toBe('large');
  });

  it('在浏览器端或未安装原生插件的旧壳中安全降级，不抛出异常', async () => {
    __resetWidgetBridgeForTest(Promise.resolve({ plugin: null }));
    await expect(flushNativeCookies()).resolves.toBe(false);
    await expect(syncNativeWidget('{"ok":true}')).resolves.toBe(false);
    await expect(clearNativeWidget()).resolves.toBe(false);
    await expect(setNativeWidgetBackground('abc')).resolves.toBe(false);
    await expect(clearNativeWidgetBackground()).resolves.toBe(false);
    await expect(getNativeWidgetStatus()).resolves.toBeNull();
    await expect(requestPinNativeWidget('strip')).resolves.toEqual({ supported: false, requested: false });
    await expect(openNativeAppSettings()).resolves.toBe(false);
  });

  it('当原生 WidgetBridge 插件可用时能正确透传全部原生方法', async () => {
    const statusPayload = {
      pinnedCount: 2,
      stripCount: 1,
      nextClassCount: 0,
      dashboardCount: 1,
      hasBackgroundImage: true,
    };
    const mock: WidgetBridgeNative = {
      flushCookies: vi.fn().mockResolvedValue({ ok: true }),
      syncSnapshot: vi.fn().mockResolvedValue({ ok: true }),
      clearSnapshot: vi.fn().mockResolvedValue({ ok: true }),
      setBackgroundImage: vi.fn().mockResolvedValue({ ok: true }),
      clearBackgroundImage: vi.fn().mockResolvedValue({ ok: true }),
      getWidgetStatus: vi.fn().mockResolvedValue(statusPayload),
      requestPinWidget: vi.fn().mockResolvedValue({ supported: true, requested: true }),
      openAppSettings: vi.fn().mockResolvedValue({ ok: true }),
    };
    __resetWidgetBridgeForTest(Promise.resolve({ plugin: mock }));

    await expect(flushNativeCookies()).resolves.toBe(true);
    await expect(syncNativeWidget('{"test":1}')).resolves.toBe(true);
    await expect(clearNativeWidget()).resolves.toBe(true);
    await expect(setNativeWidgetBackground('data:image/jpeg;base64,abc')).resolves.toBe(true);
    await expect(clearNativeWidgetBackground()).resolves.toBe(true);
    await expect(getNativeWidgetStatus()).resolves.toEqual(statusPayload);
    await expect(requestPinNativeWidget('dashboard')).resolves.toEqual({ supported: true, requested: true });
    await expect(openNativeAppSettings()).resolves.toBe(true);

    expect(mock.setBackgroundImage).toHaveBeenCalledWith({ base64: 'data:image/jpeg;base64,abc' });
    expect(mock.clearBackgroundImage).toHaveBeenCalledTimes(1);
    expect(mock.getWidgetStatus).toHaveBeenCalledTimes(1);
    expect(mock.openAppSettings).toHaveBeenCalledTimes(1);
  });
});

import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Button } from '../../components/Button';
import { GlassCard } from '../../components/GlassCard';
import { Switch } from '../../components/Switch';
import { useAuth } from '../../lib/auth-store';
import { isNative } from '../../lib/platform';
import { useExams, useTimetable, useTodos, useWeather } from '../../lib/queries';
import { toast } from '../../lib/toast-store';
import { useNow } from '../../lib/use-now';
import {
  buildWidgetSnapshot,
  clearNativeWidgetBackground,
  getNativeWidgetStatus,
  openNativeAppSettings,
  readWidgetBgPreview,
  recommendWidgetSize,
  requestPinNativeWidget,
  setNativeWidgetBackground,
  useWidgetPrefs,
  writeWidgetBgPreview,
  type WidgetAccent,
  type WidgetFontSize,
  type WidgetSizeOption,
  type WidgetStatusInfo,
  type WidgetTheme,
  type WidgetToggleKey,
  type WidgetType,
} from '../../lib/widget-bridge';
import { spring } from '../../motion/presets';

const MODULE_TOGGLES: { key: WidgetToggleKey; label: string; description: string }[] = [
  { key: 'showNextClass', label: '下节课与教室', description: '突出显示当前/下一节课程名、教室号与倒计时' },
  { key: 'showUpcomingList', label: '后续课程列表', description: '在 4×2 / 4×4 看板中展示后续最多 4 节排课' },
  { key: 'showExam', label: '最近考试倒计时', description: '显示最近一场未结束考试的时间与考场教室' },
  { key: 'showTodo', label: '高优待办提醒', description: '显示未完成事项数量及最高优先级待办' },
  { key: 'showWeather', label: '实时校园天气', description: '展示当前所在校区的实时气温与天气' },
  { key: 'showVacation', label: '放假 / 开学倒计时', description: '结合广工官方校历显示距离寒暑假天数' },
  { key: 'showCustomNote', label: '自定义桌面便签', description: '在卡片上附带一句备忘、座右铭或提醒' },
];

const THEME_OPTIONS: { value: WidgetTheme; label: string }[] = [
  { value: 'dark', label: '深邃' },
  { value: 'light', label: '浅白' },
  { value: 'transparent', label: '透明' },
  { value: 'amoled', label: '纯黑' },
];

const ACCENT_OPTIONS: { value: WidgetAccent; label: string; swatch: string; darkClass: string; lightClass: string }[] = [
  { value: 'sky', label: '晴空蓝', swatch: 'bg-sky-400', darkClass: 'text-sky-400', lightClass: 'text-sky-600' },
  { value: 'emerald', label: '翡翠绿', swatch: 'bg-emerald-400', darkClass: 'text-emerald-400', lightClass: 'text-emerald-600' },
  { value: 'amber', label: '落日橙', swatch: 'bg-amber-400', darkClass: 'text-amber-400', lightClass: 'text-amber-600' },
  { value: 'violet', label: '星云紫', swatch: 'bg-violet-400', darkClass: 'text-violet-400', lightClass: 'text-violet-600' },
  { value: 'rose', label: '绯红粉', swatch: 'bg-rose-400', darkClass: 'text-rose-400', lightClass: 'text-rose-600' },
  { value: 'mono', label: '极简白黑', swatch: 'bg-slate-400', darkClass: 'text-slate-100', lightClass: 'text-slate-900' },
];

const FONT_OPTIONS: { value: WidgetFontSize; label: string }[] = [
  { value: 'compact', label: '紧凑' },
  { value: 'normal', label: '标准' },
  { value: 'large', label: '大字' },
];

const SIZE_TABS: { value: WidgetSizeOption; label: string }[] = [
  { value: 'strip', label: '4×1 横条' },
  { value: 'next_class', label: '2×2 教室' },
  { value: 'dashboard', label: '4×2 看板' },
  { value: 'large', label: '4×4 全天' },
];

async function compressImageToJpegDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('图片解码失败，请选择常规 JPG/PNG/WebP 图片'));
      el.src = objectUrl;
    });

    const maxEdge = 480;
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前环境不支持图片压缩');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function WidgetSettingsCard() {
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

  const setTheme = useWidgetPrefs((s) => s.setTheme);
  const setAccent = useWidgetPrefs((s) => s.setAccent);
  const setFontSize = useWidgetPrefs((s) => s.setFontSize);
  const setBgOpacity = useWidgetPrefs((s) => s.setBgOpacity);
  const setImageOpacity = useWidgetPrefs((s) => s.setImageOpacity);
  const setCustomNote = useWidgetPrefs((s) => s.setCustomNote);
  const setToggle = useWidgetPrefs((s) => s.setToggle);

  const now = useNow(60_000);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [manualPreviewSize, setManualPreviewSize] = useState<WidgetSizeOption | null>(null);
  const [bgPreviewUrl, setBgPreviewUrl] = useState<string | null>(() => readWidgetBgPreview());
  const [widgetStatus, setWidgetStatus] = useState<WidgetStatusInfo | null>(null);
  const [savingBg, setSavingBg] = useState(false);
  const [pinning, setPinning] = useState<WidgetType | null>(null);

  useEffect(() => {
    if (!isNative) return;
    void getNativeWidgetStatus().then((st) => {
      if (st) setWidgetStatus(st);
    });
  }, []);

  const prefs = useMemo(
    () => ({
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
    }),
    [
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
    ],
  );

  const recommended = useMemo(() => recommendWidgetSize(prefs), [prefs]);
  const activePreviewSize = manualPreviewSize ?? recommended.size;

  const preview = useMemo(() => {
    const nowMs = now.getTime();
    const snap = buildWidgetSnapshot({
      timetable,
      exams: examData?.exams,
      todos,
      weather,
      campusId,
      prefs,
      now,
    });
    const upcoming = snap.sessions.filter((s) => s.endMs > nowMs);
    const isSample = upcoming.length === 0;
    const extraLine = [
      prefs.showVacation ? snap.vacationText || '距寒假 32天' : '',
      prefs.showCustomNote ? snap.customNote || '早八带好校园卡与实验报告' : '',
    ]
      .filter(Boolean)
      .join(' · ');

    return {
      weekLabel: snap.weekLabel,
      weatherText: prefs.showWeather ? snap.weatherText || '23° 多云' : '',
      primary: upcoming[0] ?? {
        courseName: '数据结构与算法',
        location: '教3-305',
        timeRange: '14:00-15:35',
        startMs: nowMs + 25 * 60_000,
        endMs: nowMs + 120 * 60_000,
        isTomorrow: false,
      },
      secondary: isSample
        ? [
            { startMs: 1, courseName: '大学物理', location: '教2-104', timeRange: '16:00-17:35', isTomorrow: false },
            { startMs: 2, courseName: '高等数学', location: '教1-202', timeRange: '19:00-20:35', isTomorrow: false },
            { startMs: 3, courseName: '线性代数', location: '教4-101', timeRange: '08:30-10:05', isTomorrow: true },
          ]
        : upcoming.slice(1, 5),
      examText: prefs.showExam ? snap.examText || '概率论 · 3 天后开考 教4-302' : '',
      todoText: prefs.showTodo ? snap.todoText || '提交实验报告' : '',
      extraLine,
    };
  }, [timetable, examData?.exams, todos, weather, campusId, prefs, now]);

  const handleSelectBgFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSavingBg(true);
    try {
      const dataUrl = await compressImageToJpegDataUrl(file);
      writeWidgetBgPreview(dataUrl);
      setBgPreviewUrl(dataUrl);
      if (isNative) {
        const ok = await setNativeWidgetBackground(dataUrl);
        if (ok) {
          toast.success('已同步自定义底图到手机桌面小组件');
          const st = await getNativeWidgetStatus();
          if (st) setWidgetStatus(st);
        } else {
          toast.info('已更新界面预览；需升级至 v9 安装包才支持写入桌面底图');
        }
      } else {
        toast.success('已生成卡片底图预览');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '图片处理失败');
    } finally {
      setSavingBg(false);
    }
  };

  const handleClearBg = async () => {
    setSavingBg(true);
    setBgPreviewUrl(null);
    await clearNativeWidgetBackground();
    const st = await getNativeWidgetStatus();
    if (st) setWidgetStatus(st);
    setSavingBg(false);
    toast.success('已恢复纯色 / 透明底图样式');
  };

  const handlePin = async (type: WidgetType) => {
    if (!isNative) {
      toast.info('桌面小组件仅在安卓客户端生效，请用手机安装最新版 APK 后在桌面添加');
      return;
    }
    const beforeStatus = await getNativeWidgetStatus();
    setPinning(type);
    const res = await requestPinNativeWidget(type);
    setPinning(null);

    if (!res.supported) {
      toast.info('请升级至新版安装包或长按手机桌面空白处 → 添加小组件 → 找到 YouHelp');
      return;
    }
    const afterStatus = await getNativeWidgetStatus();
    if (afterStatus) setWidgetStatus(afterStatus);

    if (res.requested && afterStatus && beforeStatus && afterStatus.pinnedCount > beforeStatus.pinnedCount) {
      toast.success('已添加到手机桌面');
    } else {
      toast.info('如未见系统弹窗（一加/OPPO/小米常见拦截），请开启「创建桌面快捷方式」权限，或直接在桌面长按添加 YouHelp 卡片');
    }
  };

  const isLight = theme === 'light';
  const accentSpec = ACCENT_OPTIONS.find((a) => a.value === accent) ?? ACCENT_OPTIONS[0]!;
  const accentTextClass = isLight ? accentSpec.lightClass : accentSpec.darkClass;

  const baseColorRgb = theme === 'light' ? '255, 255, 255' : theme === 'amoled' ? '0, 0, 0' : '15, 23, 42';
  const fontScaleClass = fontSize === 'compact' ? 'text-[11px]' : fontSize === 'large' ? 'text-[14px]' : 'text-xs';

  const hasRightCol =
    (showUpcomingList && preview.secondary.length > 0) ||
    Boolean(preview.examText) ||
    Boolean(preview.todoText) ||
    Boolean(preview.extraLine);

  const visibleUpcoming = activePreviewSize === 'large' ? preview.secondary.slice(0, 4) : preview.secondary.slice(0, 2);

  return (
    <GlassCard className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold">安卓桌面小组件</h3>
            {isNative && widgetStatus && (
              <span className="surface-subtle rounded-full px-2 py-0.5 text-[11px] text-fg-muted">
                桌面已添加 {widgetStatus.pinnedCount} 个
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-fg-muted">
            支持自定义底图、透明度、主题与配色；桌面长按拖大可自动展开为 4×4 全日课表
          </p>
        </div>
      </div>

      {/* 尺寸预览切换 + 智能推荐角标 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-fg-muted">
            智能推荐：<strong className="text-fg">{recommended.label}</strong> · {recommended.reason}
          </span>
          {manualPreviewSize && (
            <button
              type="button"
              onClick={() => setManualPreviewSize(null)}
              className="shrink-0 font-medium text-accent hover:underline"
            >
              恢复跟随推荐
            </button>
          )}
        </div>

        <div className="glass-thin grid grid-cols-4 gap-1 rounded-xl p-1 text-xs" role="tablist" aria-label="预览尺寸">
          {SIZE_TABS.map((tab) => {
            const active = activePreviewSize === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setManualPreviewSize(tab.value)}
                className={`relative rounded-lg py-1.5 ${active ? 'font-semibold' : 'text-fg-muted'}`}
              >
                {active && (
                  <motion.span
                    layoutId="widget-size-pill"
                    transition={spring.snappy}
                    className="absolute inset-0 rounded-lg bg-white/35"
                  />
                )}
                <span className="relative">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 棋盘格透视衬底 + 实时卡片预览 */}
      <div className="relative overflow-hidden rounded-2xl border border-current/10 bg-[linear-gradient(135deg,#334155_0%,#0f172a_50%,#1e1b4b_100%)] p-3">
        <div
          className={`relative overflow-hidden rounded-[20px] border transition-all ${
            isLight ? 'border-slate-900/15 text-slate-900' : 'border-white/20 text-slate-50'
          } ${activePreviewSize === 'next_class' ? 'mx-auto max-w-[210px]' : 'w-full'}`}
          style={{ backgroundColor: `rgba(${baseColorRgb}, ${(bgOpacity / 100).toFixed(2)})` }}
        >
          {bgPreviewUrl && imageOpacity > 0 && (
            <>
              <img
                src={bgPreviewUrl}
                alt="自定义小组件底图预览"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                style={{ opacity: imageOpacity / 100 }}
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundColor: isLight
                    ? `rgba(255,255,255,${((imageOpacity / 100) * 0.28).toFixed(2)})`
                    : `rgba(15,23,42,${((imageOpacity / 100) * 0.36).toFixed(2)})`,
                }}
              />
            </>
          )}

          <div className={`relative z-10 p-3.5 ${fontScaleClass}`}>
            {activePreviewSize === 'strip' ? (
              <div className="flex items-center gap-2">
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    isLight ? 'bg-sky-500/15' : 'bg-sky-400/20'
                  } ${accentTextClass}`}
                >
                  下节课
                </span>
                <span className="min-w-0 flex-1 truncate font-bold">{preview.primary.courseName}</span>
                <span className={`shrink-0 font-bold ${accentTextClass}`}>{preview.primary.location || '未填教室'}</span>
                <span className={`shrink-0 font-num text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  {preview.primary.timeRange}
                </span>
                {preview.weatherText && (
                  <span className={`hidden shrink-0 text-[11px] sm:inline ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                    {preview.weatherText}
                  </span>
                )}
              </div>
            ) : activePreviewSize === 'next_class' ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isLight ? 'bg-sky-500/15' : 'bg-sky-400/20'
                    } ${accentTextClass}`}
                  >
                    {preview.primary.isTomorrow ? '明日首节' : '下节课'}
                  </span>
                  {preview.weatherText && (
                    <span className={`text-[10px] ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                      {preview.weatherText}
                    </span>
                  )}
                </div>
                <p className="line-clamp-2 text-sm font-bold">{preview.primary.courseName}</p>
                <p className={`truncate text-base font-bold ${accentTextClass}`}>{preview.primary.location || '未填教室'}</p>
                <p className={`font-num text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  {preview.primary.isTomorrow ? `明日 ${preview.primary.timeRange}` : preview.primary.timeRange}
                </p>
                {preview.extraLine && (
                  <p className={`truncate text-[10px] ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                    {preview.extraLine}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={`font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {preview.weekLabel}
                  </span>
                  {preview.weatherText && (
                    <span className={isLight ? 'text-slate-600' : 'text-slate-300'}>{preview.weatherText}</span>
                  )}
                </div>

                {!showNextClass && !hasRightCol ? (
                  <p className={`py-5 text-center text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    请至少开启一项展示内容
                  </p>
                ) : (
                  <div className={`mt-2.5 flex gap-3 ${activePreviewSize === 'large' ? 'flex-col' : ''}`}>
                    {showNextClass && (
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              isLight ? 'bg-sky-500/15' : 'bg-sky-400/20'
                            } ${accentTextClass}`}
                          >
                            {preview.primary.isTomorrow ? '明日首节' : '下节课'}
                          </span>
                          {activePreviewSize === 'large' && (
                            <span className={`font-num text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {preview.primary.timeRange}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-sm font-bold">{preview.primary.courseName}</p>
                        <p className={`truncate text-sm font-bold ${accentTextClass}`}>
                          {preview.primary.location || '未填教室'}
                        </p>
                        {activePreviewSize !== 'large' && (
                          <p className={`font-num text-[11px] tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            {preview.primary.isTomorrow ? `明日 ${preview.primary.timeRange}` : preview.primary.timeRange}
                          </p>
                        )}
                      </div>
                    )}

                    {hasRightCol && (
                      <div className="min-w-0 flex-1 space-y-1 self-center text-[11px]">
                        {showUpcomingList &&
                          visibleUpcoming.map((s) => (
                            <p key={`${s.startMs}-${s.courseName}`} className="truncate">
                              {s.isTomorrow ? '明 ' : ''}
                              {s.timeRange.split('-')[0]} {s.courseName}
                              {s.location ? ` @${s.location}` : ''}
                            </p>
                          ))}
                        {preview.examText && (
                          <p className={`truncate font-medium ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
                            考试 · {preview.examText}
                          </p>
                        )}
                        {preview.todoText && (
                          <p className={`truncate ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                            待办 · {preview.todoText}
                          </p>
                        )}
                        {preview.extraLine && (
                          <p className={`truncate text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            {preview.extraLine}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 外观定制：主题 + 底图 + 双透明度 + 强调色 + 字号 */}
      <div className="space-y-3">
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-muted">卡片主题底色</p>
          <div className="glass-thin grid grid-cols-4 gap-1 rounded-xl p-1 text-xs" role="radiogroup" aria-label="小组件主题">
            {THEME_OPTIONS.map((t) => {
              const active = theme === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setTheme(t.value)}
                  className={`relative rounded-lg py-1.5 ${active ? 'font-semibold' : 'text-fg-muted'}`}
                >
                  {active && (
                    <motion.span
                      layoutId="widget-theme-pill"
                      transition={spring.snappy}
                      className="absolute inset-0 rounded-lg bg-white/35"
                    />
                  )}
                  <span className="relative">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 自定义卡片底图与双透明度调节 */}
        <div className="surface-subtle space-y-3 rounded-2xl p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold">自定义卡片底图</p>
              <p className="text-[11px] text-fg-muted">无需相册权限，裁剪压缩存本机私有目录</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleSelectBgFile(e)}
              />
              <Button
                variant="ghost"
                className="h-8 px-3 text-xs"
                loading={savingBg}
                onClick={() => fileInputRef.current?.click()}
              >
                {bgPreviewUrl ? '更换图片' : '选一张底图'}
              </Button>
              {bgPreviewUrl && (
                <button
                  type="button"
                  disabled={savingBg}
                  onClick={() => void handleClearBg()}
                  className="text-xs font-medium text-danger hover:underline"
                >
                  清除
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {bgPreviewUrl && (
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-fg-muted">
                  <span>底图不透明度</span>
                  <span className="font-num tabular-nums">{imageOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={imageOpacity}
                  onChange={(e) => setImageOpacity(Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
              </label>
            )}

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-fg-muted">
                <span>卡片底色不透明度</span>
                <span className="font-num tabular-nums">{bgOpacity}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={bgOpacity}
                onChange={(e) => setBgOpacity(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </label>
          </div>
        </div>

        {/* 强调色 & 字号 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-fg-muted">教室号强调色</p>
            <div className="flex items-center gap-2">
              {ACCENT_OPTIONS.map((a) => {
                const selected = accent === a.value;
                return (
                  <button
                    key={a.value}
                    type="button"
                    aria-label={a.label}
                    title={a.label}
                    onClick={() => setAccent(a.value)}
                    className={`size-6 rounded-full ${a.swatch} transition-transform ${
                      selected ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-slate-900/40' : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-fg-muted">文字大小</p>
            <div className="glass-thin grid grid-cols-3 gap-1 rounded-xl p-0.5 text-xs">
              {FONT_OPTIONS.map((f) => {
                const active = fontSize === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setFontSize(f.value)}
                    className={`rounded-lg px-2.5 py-1 ${active ? 'bg-white/35 font-semibold' : 'text-fg-muted'}`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 展示字段自定义开关 + 便签输入 */}
      <div className="divide-y divide-current/10">
        {MODULE_TOGGLES.map((item) => (
          <div key={item.key} className="py-1 first:pt-0 last:pb-0">
            <Switch
              checked={prefs[item.key]}
              label={item.label}
              description={item.description}
              onChange={(checked) => setToggle(item.key, checked)}
            />
          </div>
        ))}
      </div>

      {showCustomNote && (
        <div className="surface-subtle rounded-2xl p-3">
          <label className="block space-y-1.5">
            <div className="flex justify-between text-xs text-fg-muted">
              <span>自定义便签文案</span>
              <span className="font-num tabular-nums">{customNote.length}/40</span>
            </div>
            <input
              type="text"
              maxLength={40}
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="例如：早八带好校园卡 · 冲刺四六级"
              className="w-full rounded-xl border border-current/15 bg-transparent px-3 py-2 text-xs outline-none focus:border-accent"
            />
          </label>
        </div>
      )}

      {/* 添加到手机桌面 */}
      <div className="space-y-2.5 pt-1">
        <div className="grid grid-cols-3 gap-2">
          <Button
            variant="ghost"
            className="h-9 px-2 text-xs"
            loading={pinning === 'strip'}
            onClick={() => void handlePin('strip')}
          >
            + 4×1 横条
          </Button>
          <Button
            className="h-9 px-2 text-xs"
            loading={pinning === 'next_class'}
            onClick={() => void handlePin('next_class')}
          >
            + 2×2 教室
          </Button>
          <Button
            variant="ghost"
            className="h-9 px-2 text-xs"
            loading={pinning === 'dashboard'}
            onClick={() => void handlePin('dashboard')}
          >
            + 4×2 看板
          </Button>
        </div>

        <div className="surface-subtle space-y-1.5 rounded-2xl p-3 text-[11px] leading-relaxed text-fg-muted">
          <p className="font-medium text-fg">一加 ColorOS / 小米 / vivo 添加小组件说明</p>
          <p>
            部分系统默认禁止 App 内一键弹窗，推荐直接在手机桌面 <strong>长按空白处 → 卡片/小组件 → 底部传统微件 → YouHelp</strong> 拖出；放到桌面后长按边框可自由拉成 4×4 全天课表。
          </p>
          {isNative && (
            <button
              type="button"
              onClick={() => void openNativeAppSettings()}
              className="font-semibold text-accent hover:underline"
            >
              去应用权限页开启「创建桌面快捷方式」 →
            </button>
          )}
        </div>
      </div>
    </GlassCard>
  );
}

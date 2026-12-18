import type { WeatherReport } from '@gduthelp/shared';
import { useEffect, useRef, useState } from 'react';
import { buildSnapshot, readSnapshot, sampleFromSnapshot, trustedScene, writeSnapshot, type WeatherSample } from './atmosphere';
import { useAuth } from './auth-store';
import { useWeather } from './queries';
import { beijingMinutes, phaseAt, phaseBounds, resolveAtmosphere, resolveScenePalette, type Scene, type TimePhase } from './scene';
import { useUi } from './ui-store';
import { useNow } from './use-now';

export interface ActiveAtmosphere {
  scene: Scene;
  timePhase: TimePhase;
}

/** 离开这么久再回来，天气会重新拉（天气的 staleTime 是 10 分钟） */
const RESUME_HOLD_AFTER_MS = 10 * 60_000;
/** 回来后最多等新天气这么久，时间和天气一起只换一次背景 */
const RESUME_HOLD_MS = 2500;

function sampleOf(report: WeatherReport, at: number): WeatherSample {
  return { scene: report.now.scene, at, sunrise: report.today.sunrise ?? null, sunset: report.today.sunset ?? null };
}

/**
 * 现在应该显示的氛围（只算，不改页面）：
 * - 天气：手动预览 > 天气（12 小时内的才算）> 按昼夜默认；
 * - 时段：手动预览 > 北京时间（结合当日日出日落）。
 * 缓存的天气要等 IndexedDB 读回来，所以第一次渲染先用本机记录里的同一份天气，读回来以后画面不变。
 */
export function useSceneTarget(): ActiveAtmosphere & { sample: WeatherSample | null } {
  const sceneOverride = useUi((s) => s.sceneOverride);
  const timeOverride = useUi((s) => s.timeOverride);
  const now = useNow(60_000);
  const query = useWeather();
  const [bootSample] = useState(() => sampleFromSnapshot(readSnapshot()));
  const sample = query.data ? sampleOf(query.data, query.dataUpdatedAt) : bootSample;
  const nowMs = now.getTime();
  const phase = phaseAt(beijingMinutes(nowMs), phaseBounds(sample?.sunrise, sample?.sunset));
  const { scene, timePhase } = resolveAtmosphere(phase, {
    weatherScene: trustedScene(sample, nowMs),
    sceneOverride,
    timeOverride,
  });
  return { scene, timePhase, sample };
}

/**
 * 全站氛围，只在 RootLayout 调一次：同步到 <html data-scene data-time> 与状态栏颜色，驱动全站 UI 与动效，
 * 并把开屏要用的表写到本机（public/boot.js 读）。
 * 切回前台时如果天气要重新拉，先保持原样，等新天气回来（最多 2.5 秒）再一起换，免得连闪两下。
 */
export function useScene(): ActiveAtmosphere {
  const target = useSceneTarget();
  const sceneOverride = useUi((s) => s.sceneOverride);
  const timeOverride = useUi((s) => s.timeOverride);
  const query = useWeather();
  const loggedIn = useAuth((s) => s.status === 'authenticated' && !s.offline);
  const [hold, setHold] = useState<{ atmosphere: ActiveAtmosphere; since: number; until: number } | null>(null);
  const shownRef = useRef<ActiveAtmosphere>(target);
  const loggedInRef = useRef(loggedIn);

  const released = hold !== null && (query.dataUpdatedAt > hold.since || query.errorUpdatedAt > hold.since);
  const shown: ActiveAtmosphere = hold && !released ? hold.atmosphere : { scene: target.scene, timePhase: target.timePhase };

  useEffect(() => {
    shownRef.current = shown;
    loggedInRef.current = loggedIn;
  });

  useEffect(() => {
    let hiddenAt: number | null = document.visibilityState === 'hidden' ? Date.now() : null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (away < RESUME_HOLD_AFTER_MS || !loggedInRef.current || !navigator.onLine) return;
      const since = Date.now();
      setHold({ atmosphere: shownRef.current, since, until: since + RESUME_HOLD_MS });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // 等太久就不等了
  useEffect(() => {
    if (!hold) return;
    const id = window.setTimeout(() => setHold(null), Math.max(0, hold.until - Date.now()));
    return () => window.clearTimeout(id);
  }, [hold]);

  useEffect(() => {
    const palette = resolveScenePalette(shown.scene, shown.timePhase);
    document.documentElement.dataset.scene = shown.scene;
    document.documentElement.dataset.time = shown.timePhase;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.themeColor);
  }, [shown.scene, shown.timePhase]);

  const { sample } = target;
  const sampleScene = sample?.scene ?? null;
  const sampleAt = sample?.at ?? null;
  const sunrise = sample?.sunrise ?? null;
  const sunset = sample?.sunset ?? null;
  useEffect(() => {
    const value = sampleScene !== null && sampleAt !== null ? { scene: sampleScene, at: sampleAt, sunrise, sunset } : null;
    writeSnapshot(buildSnapshot(value, { sceneOverride, timeOverride }));
  }, [sampleScene, sampleAt, sunrise, sunset, sceneOverride, timeOverride]);

  return shown;
}

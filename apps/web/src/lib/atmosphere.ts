import {
  phaseBounds,
  resolveAtmosphere,
  resolveScenePalette,
  TIME_PHASES,
  type AtmosphereChoice,
  type Scene,
  type TimePhase,
} from './scene';

/**
 * 开屏不闪：把「什么时段该显示什么背景」提前算好存在本机，
 * 页面第一帧之前由 public/boot.js 读出来，直接设好 <html data-scene data-time> 和底色，
 * React 第一次渲染也用同一份记录，所以从开屏到 App 画出来是同一个画面。
 */
export const ATMOSPHERE_KEY = 'gduthelp-atmosphere';

/** 天气多久之内还拿来定背景：晚上用过、第二天早上打开也还算；再久就按昼夜默认，等新天气 */
export const WEATHER_TRUST_MS = 12 * 3600_000;

/** 某个时段要显示的：[data-scene, data-time, 天空渐变, 状态栏颜色] */
export type BootEntry = [Scene, TimePhase, string, string];

export interface AtmosphereSnapshot {
  v: 1;
  /** 最近一次天气的场景和抓取时间（毫秒） */
  weatherScene: Scene | null;
  weatherAt: number | null;
  sunrise: string | null;
  sunset: string | null;
  trustMs: number;
  /** 给开屏脚本：今天四个时段的起点（北京时间当天第几分钟） */
  bounds: [number, number, number, number];
  /** 给开屏脚本：天气还算数时每个时段显示什么 */
  withWeather: Record<TimePhase, BootEntry> | null;
  /** 给开屏脚本：没有天气或天气太旧时每个时段显示什么 */
  withoutWeather: Record<TimePhase, BootEntry>;
}

export interface WeatherSample {
  scene: Scene;
  /** 这份天气是什么时候抓的（毫秒） */
  at: number;
  sunrise: string | null;
  sunset: string | null;
}

/** 天气还算不算数 */
export function trustedScene(sample: Pick<WeatherSample, 'scene' | 'at'> | null, nowMs: number): Scene | null {
  if (!sample || nowMs - sample.at >= WEATHER_TRUST_MS) return null;
  return sample.scene;
}

function table(choice: AtmosphereChoice): Record<TimePhase, BootEntry> {
  const out = {} as Record<TimePhase, BootEntry>;
  for (const phase of TIME_PHASES) {
    const { scene, timePhase } = resolveAtmosphere(phase, choice);
    const palette = resolveScenePalette(scene, timePhase);
    out[phase] = [scene, timePhase, palette.sky, palette.themeColor];
  }
  return out;
}

/** 生成存到本机的记录（含开屏脚本要查的表） */
export function buildSnapshot(
  sample: WeatherSample | null,
  overrides: Pick<AtmosphereChoice, 'sceneOverride' | 'timeOverride'>,
): AtmosphereSnapshot {
  return {
    v: 1,
    weatherScene: sample?.scene ?? null,
    weatherAt: sample?.at ?? null,
    sunrise: sample?.sunrise ?? null,
    sunset: sample?.sunset ?? null,
    trustMs: WEATHER_TRUST_MS,
    bounds: phaseBounds(sample?.sunrise, sample?.sunset),
    withWeather: sample ? table({ ...overrides, weatherScene: sample.scene }) : null,
    withoutWeather: table({ ...overrides, weatherScene: null }),
  };
}

export function readSnapshot(): AtmosphereSnapshot | null {
  try {
    const raw = localStorage.getItem(ATMOSPHERE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AtmosphereSnapshot> | null;
    return parsed?.v === 1 ? (parsed as AtmosphereSnapshot) : null;
  } catch {
    return null;
  }
}

export function writeSnapshot(snapshot: AtmosphereSnapshot): void {
  try {
    localStorage.setItem(ATMOSPHERE_KEY, JSON.stringify(snapshot));
  } catch {
    // 存不下只是下次开屏可能闪一下
  }
}

/** 记录里的天气（React 第一次渲染时用，那时缓存的天气还没从 IndexedDB 读回来） */
export function sampleFromSnapshot(snapshot: AtmosphereSnapshot | null): WeatherSample | null {
  if (!snapshot?.weatherScene || snapshot.weatherAt === null) return null;
  return { scene: snapshot.weatherScene, at: snapshot.weatherAt, sunrise: snapshot.sunrise, sunset: snapshot.sunset };
}

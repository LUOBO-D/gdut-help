import { afterEach, describe, expect, it, vi } from 'vitest';
import BOOT_JS from '../../public/boot.js?raw';
import {
  ATMOSPHERE_KEY,
  buildSnapshot,
  readSnapshot,
  sampleFromSnapshot,
  trustedScene,
  WEATHER_TRUST_MS,
  writeSnapshot,
  type WeatherSample,
} from './atmosphere';
import { beijingMinutes, phaseAt, phaseBounds, resolveAtmosphere, resolveScenePalette } from './scene';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

/** 在假的页面上跑一遍 public/boot.js，返回它设好的属性 */
function runBoot(storage: Storage) {
  const attrs: Record<string, string> = {};
  const vars: Record<string, string> = {};
  const meta = { content: '#ff9a76', setAttribute: (_k: string, v: string) => (meta.content = v) };
  const document = {
    documentElement: {
      setAttribute: (k: string, v: string) => (attrs[k] = v),
      style: { setProperty: (k: string, v: string) => (vars[k] = v) },
    },
    querySelector: () => meta,
  };
  new Function('document', 'localStorage', BOOT_JS)(document, storage);
  return { attrs, vars, themeColor: meta.content };
}

/** App 第一次渲染时会显示什么（和 use-scene.ts 的算法一样） */
function appFirstFrame(sample: WeatherSample | null, nowMs: number) {
  const phase = phaseAt(beijingMinutes(nowMs), phaseBounds(sample?.sunrise, sample?.sunset));
  const atmosphere = resolveAtmosphere(phase, { weatherScene: trustedScene(sample, nowMs), sceneOverride: null, timeOverride: null });
  return { ...atmosphere, palette: resolveScenePalette(atmosphere.scene, atmosphere.timePhase) };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('atmosphere snapshot', () => {
  const sample: WeatherSample = {
    scene: 'cloudy',
    at: new Date('2026-12-18T22:30:00+08:00').getTime(),
    sunrise: '2026-12-18T07:02:00+08:00',
    sunset: '2026-12-18T17:48:00+08:00',
  };

  it('trusts the last weather for 12 hours', () => {
    expect(trustedScene(sample, sample.at + 1000)).toBe('cloudy');
    expect(trustedScene(sample, sample.at + WEATHER_TRUST_MS - 1)).toBe('cloudy');
    expect(trustedScene(sample, sample.at + WEATHER_TRUST_MS)).toBeNull();
    expect(trustedScene(null, sample.at)).toBeNull();
  });

  it('round-trips through local storage for the first render', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    expect(readSnapshot()).toBeNull();
    writeSnapshot(buildSnapshot(sample, { sceneOverride: null, timeOverride: null }));
    expect(sampleFromSnapshot(readSnapshot())).toEqual(sample);
  });

  it('lets public/boot.js paint exactly what the app shows first, night and next morning alike', () => {
    const storage = memoryStorage();
    storage.setItem(ATMOSPHERE_KEY, JSON.stringify(buildSnapshot(sample, { sceneOverride: null, timeOverride: null })));
    vi.useFakeTimers();
    const times = [
      '2026-12-18T23:10:00+08:00', // 当晚：多云的夜
      '2026-12-19T06:40:00+08:00', // 清晨
      '2026-12-19T08:30:00+08:00', // 第二天早上：天气还算数，换成白天的多云
      '2026-12-19T12:00:00+08:00', // 超过 12 小时：按晴天默认，等新天气
      '2026-12-19T17:30:00+08:00', // 黄昏
      '2026-12-19T19:00:00+08:00', // 夜里
    ];
    for (const time of times) {
      const nowMs = new Date(time).getTime();
      vi.setSystemTime(nowMs);
      const boot = runBoot(storage);
      const app = appFirstFrame(sample, nowMs);
      expect(boot.attrs['data-scene'], time).toBe(app.scene);
      expect(boot.attrs['data-time'], time).toBe(app.timePhase);
      expect(boot.vars['--boot-sky'], time).toBe(app.palette.sky);
      expect(boot.themeColor, time).toBe(app.palette.themeColor);
    }
  });

  it('keeps the manual theme preview on the boot screen', () => {
    const storage = memoryStorage();
    storage.setItem(ATMOSPHERE_KEY, JSON.stringify(buildSnapshot(null, { sceneOverride: 'snow', timeOverride: 'dusk' })));
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T12:00:00+08:00'));
    expect(runBoot(storage).attrs).toMatchObject({ 'data-scene': 'snow', 'data-time': 'dusk' });
  });

  it('sets the saved picture quality before the first frame', () => {
    const storage = memoryStorage();
    const quality = (state: object) => storage.setItem('gduthelp-quality', JSON.stringify({ state, version: 0 }));
    quality({ preference: 'auto', detected: 'high', cap: 'medium' });
    expect(runBoot(storage).attrs['data-quality']).toBe('medium');
    quality({ preference: 'low', detected: 'high', cap: null });
    expect(runBoot(storage).attrs['data-quality']).toBe('low');
    quality({ preference: 'auto', detected: null, cap: null });
    expect(runBoot(storage).attrs['data-quality']).toBe('medium');
  });

  it('does nothing without a saved record or with a broken one', () => {
    const storage = memoryStorage();
    expect(runBoot(storage).attrs).toEqual({});
    storage.setItem(ATMOSPHERE_KEY, '{not json');
    expect(runBoot(storage).attrs).toEqual({});
  });
});

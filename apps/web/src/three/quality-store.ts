import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { detectQuality, lowerQuality, minQuality, type Quality, type QualityPreference } from './quality';

const GPU_CACHE_TTL_MS = 7 * 24 * 3600_000;

interface QualityState {
  preference: QualityPreference;
  /** 自动检测结果；null 表示还在检测 */
  detected: Quality | null;
  gpu: string | null;
  detectedAt: number | null;
  detectedUa: string | null;
  /** 运行时帧率不足或 WebGL 出错后的上限，只在「自动」下生效，可在设置里重新检测清除 */
  cap: Quality | null;
  showFps: boolean;
  gyro: boolean;
  setPreference: (p: QualityPreference) => void;
  setDetected: (q: Quality, gpu: string) => void;
  downgrade: () => void;
  markWebglFailed: () => void;
  redetect: () => void;
  setShowFps: (v: boolean) => void;
  setGyro: (v: boolean) => void;
}

export const useQualityStore = create<QualityState>()(
  persist(
    (set, get) => ({
      preference: 'auto',
      detected: null,
      gpu: null,
      detectedAt: null,
      detectedUa: null,
      cap: null,
      showFps: false,
      gyro: false,
      setPreference: (preference) => set({ preference }),
      setDetected: (detected, gpu) =>
        set({
          detected,
          gpu,
          detectedAt: Date.now(),
          detectedUa: typeof navigator !== 'undefined' ? navigator.userAgent : null,
        }),
      downgrade: () => {
        const current = effectiveQuality(get());
        if (current && current !== 'low') set({ cap: lowerQuality(current) });
      },
      markWebglFailed: () => set({ cap: 'low' }),
      redetect: () => set({ detected: null, gpu: null, detectedAt: null, detectedUa: null, cap: null }),
      setShowFps: (showFps) => set({ showFps }),
      setGyro: (gyro) => set({ gyro }),
    }),
    {
      name: 'gduthelp-quality',
      // 同一设备/浏览器 7 天内复用 GPU 检测结果，避免每次冷启动主线程卡顿；保留偏好与降级上限
      partialize: ({ preference, detected, gpu, detectedAt, detectedUa, cap, showFps, gyro }) => ({
        preference,
        detected,
        gpu,
        detectedAt,
        detectedUa,
        cap,
        showFps,
        gyro,
      }),
    },
  ),
);

/** 实际使用的画质；自动模式下检测完成前返回 null */
export function effectiveQuality(s: Pick<QualityState, 'preference' | 'detected' | 'cap'>): Quality | null {
  if (s.preference !== 'auto') return s.preference;
  if (!s.detected) return null;
  return s.cap ? minQuality(s.detected, s.cap) : s.detected;
}

export const useEffectiveQuality = () => useQualityStore(effectiveQuality);

/** 首屏绘制空闲后再检测 GPU（同设备 7 天内直接复用缓存），并将画质写到 <html data-quality> */
export function useQualityDetection() {
  const detected = useQualityStore((s) => s.detected);
  const detectedAt = useQualityStore((s) => s.detectedAt);
  const detectedUa = useQualityStore((s) => s.detectedUa);
  const quality = useEffectiveQuality();

  useEffect(() => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : null;
    const isFresh = Boolean(detected && detectedAt && Date.now() - detectedAt < GPU_CACHE_TTL_MS && detectedUa === ua);
    if (isFresh) return;

    let cancelled = false;
    const run = () => {
      void detectQuality().then(({ quality: q, gpu }) => {
        if (!cancelled) useQualityStore.getState().setDetected(q, gpu);
      });
    };

    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 2000 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(id);
      };
    }
    const id = window.setTimeout(run, 800);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [detected, detectedAt, detectedUa]);

  useEffect(() => {
    document.documentElement.dataset.quality = quality ?? 'medium';
  }, [quality]);
}

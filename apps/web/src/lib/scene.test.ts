import { describe, expect, it } from 'vitest';
import {
  beijingMinutes,
  phaseAt,
  phaseBounds,
  resolveAtmosphere,
  resolveScenePalette,
  resolveTimePhase,
  SCENE_STYLES,
} from './scene';

describe('phase helpers', () => {
  it('splits the Beijing day at sunrise and sunset', () => {
    expect(beijingMinutes(new Date('2026-11-23T06:30:00+08:00').getTime())).toBe(390);
    const bounds = phaseBounds('2026-11-23T06:40:00+08:00', '2026-11-23T17:40:00+08:00');
    expect(bounds).toEqual([365, 460, 1005, 1090]);
    expect(phaseAt(364, bounds)).toBe('night');
    expect(phaseAt(365, bounds)).toBe('dawn');
    expect(phaseAt(460, bounds)).toBe('day');
    expect(phaseAt(1005, bounds)).toBe('dusk');
    expect(phaseAt(1090, bounds)).toBe('night');
  });
});

describe('resolveAtmosphere', () => {
  const auto = { sceneOverride: null, timeOverride: null };

  it('uses the weather, or a sunny day and a night sky without it', () => {
    expect(resolveAtmosphere('day', { ...auto, weatherScene: null })).toEqual({ scene: 'sunny', timePhase: 'day' });
    expect(resolveAtmosphere('night', { ...auto, weatherScene: null })).toEqual({ scene: 'night', timePhase: 'night' });
    expect(resolveAtmosphere('night', { ...auto, weatherScene: 'rain' })).toEqual({ scene: 'rain', timePhase: 'night' });
    // 昨晚的「夜」天气到了早上显示晴天，白天的「晴」入夜后显示夜空
    expect(resolveAtmosphere('dawn', { ...auto, weatherScene: 'night' })).toEqual({ scene: 'sunny', timePhase: 'dawn' });
    expect(resolveAtmosphere('night', { ...auto, weatherScene: 'sunny' })).toEqual({ scene: 'night', timePhase: 'night' });
  });

  it('lets the manual preview win', () => {
    expect(resolveAtmosphere('day', { weatherScene: 'rain', sceneOverride: 'snow', timeOverride: null })).toEqual({
      scene: 'snow',
      timePhase: 'day',
    });
    expect(resolveAtmosphere('day', { weatherScene: null, sceneOverride: 'night', timeOverride: null })).toEqual({
      scene: 'night',
      timePhase: 'night',
    });
    expect(resolveAtmosphere('day', { weatherScene: 'sunny', sceneOverride: null, timeOverride: 'dusk' })).toEqual({
      scene: 'sunny',
      timePhase: 'dusk',
    });
  });
});

describe('resolveTimePhase', () => {
  const sunrise = '2026-11-23T06:40:00+08:00';
  const sunset = '2026-11-23T17:40:00+08:00';

  it('classifies Beijing dawn, day, dusk, and night using sunrise/sunset', () => {
    expect(resolveTimePhase(new Date('2026-11-23T06:30:00+08:00'), sunrise, sunset)).toBe('dawn');
    expect(resolveTimePhase(new Date('2026-11-23T12:00:00+08:00'), sunrise, sunset)).toBe('day');
    expect(resolveTimePhase(new Date('2026-11-23T17:20:00+08:00'), sunrise, sunset)).toBe('dusk');
    expect(resolveTimePhase(new Date('2026-11-23T22:30:00+08:00'), sunrise, sunset)).toBe('night');
    expect(resolveTimePhase(new Date('2026-11-23T03:00:00+08:00'), sunrise, sunset)).toBe('night');
  });

  it('falls back to default Guangzhou sunrise/sunset when weather has none', () => {
    expect(resolveTimePhase(new Date('2026-11-23T06:15:00+08:00'))).toBe('dawn');
    expect(resolveTimePhase(new Date('2026-11-23T14:00:00+08:00'))).toBe('day');
    expect(resolveTimePhase(new Date('2026-11-23T18:00:00+08:00'))).toBe('dusk');
    expect(resolveTimePhase(new Date('2026-11-23T23:00:00+08:00'))).toBe('night');
  });
});

describe('resolveScenePalette', () => {
  it('adapts cloudy, rain, and sunny skies by time phase', () => {
    const dayCloudy = resolveScenePalette('cloudy', 'day');
    const duskCloudy = resolveScenePalette('cloudy', 'dusk');
    const nightCloudy = resolveScenePalette('cloudy', 'night');
    expect(dayCloudy.sky).toBe(SCENE_STYLES.cloudy.sky);
    expect(duskCloudy.sky).not.toBe(dayCloudy.sky);
    expect(nightCloudy.sky).not.toBe(dayCloudy.sky);
    expect(nightCloudy.themeColor).not.toBe(dayCloudy.themeColor);

    const dayRain = resolveScenePalette('rain', 'day');
    const nightRain = resolveScenePalette('rain', 'night');
    expect(nightRain.sky).not.toBe(dayRain.sky);

    expect(resolveScenePalette('sunny', 'night').sky).toBe(SCENE_STYLES.night.sky);
  });
});

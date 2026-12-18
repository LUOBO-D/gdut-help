import { describe, expect, it } from 'vitest';
import {
  createSchulteLayout,
  SCHULTE_CELLS,
  SCHULTE_PENALTY_MS,
  SCHULTE_SIZE,
  schulteTotalMs,
  verifySchulte,
} from './schulte.js';

/** 按 1→25 正确顺序点的格子下标 */
function correctTaps(seed: string): number[] {
  const layout = createSchulteLayout(seed);
  return Array.from({ length: SCHULTE_CELLS }, (_, i) => layout.indexOf(i + 1));
}

describe('createSchulteLayout', () => {
  it('常量', () => {
    expect(SCHULTE_SIZE).toBe(5);
    expect(SCHULTE_CELLS).toBe(25);
    expect(SCHULTE_PENALTY_MS).toBe(1000);
  });

  it('是 1-25 的排列', () => {
    for (const seed of ['a', 'schulte:2026-12-18:abc', '', '中文种子']) {
      const layout = createSchulteLayout(seed);
      expect(layout).toHaveLength(25);
      expect([...layout].sort((x, y) => x - y)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    }
  });

  it('同一种子得到同一排列', () => {
    const seed = 'schulte:2026-12-18:x7k2';
    expect(createSchulteLayout(seed)).toEqual(createSchulteLayout(seed));
    expect(JSON.parse(JSON.stringify(createSchulteLayout(seed)))).toEqual(createSchulteLayout(seed));
  });

  it('不同种子得到不同排列', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) seen.add(createSchulteLayout(`schulte:2026-12-18:${i}`).join(','));
    expect(seen.size).toBe(50);
  });

  it('确实打乱了', () => {
    const layout = createSchulteLayout('shuffle-check');
    expect(layout).not.toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
  });
});

describe('verifySchulte', () => {
  const seed = 'schulte:2026-12-18:verify';

  it('正确顺序通过', () => {
    expect(verifySchulte(seed, correctTaps(seed))).toBe(true);
  });

  it('换了种子就不通过', () => {
    expect(verifySchulte('other-seed', correctTaps(seed))).toBe(false);
  });

  it('顺序错不通过', () => {
    const taps = correctTaps(seed);
    [taps[3], taps[4]] = [taps[4]!, taps[3]!];
    expect(verifySchulte(seed, taps)).toBe(false);
  });

  it('长度不对不通过', () => {
    const taps = correctTaps(seed);
    expect(verifySchulte(seed, taps.slice(0, 24))).toBe(false);
    expect(verifySchulte(seed, [...taps, taps[0]!])).toBe(false);
    expect(verifySchulte(seed, [])).toBe(false);
  });

  it('越界或非整数不通过', () => {
    const taps = correctTaps(seed);
    for (const bad of [-1, 25, 100, 1.5, Number.NaN]) {
      const t = [...taps];
      t[0] = bad;
      expect(verifySchulte(seed, t)).toBe(false);
    }
  });
});

describe('schulteTotalMs', () => {
  it('每错一次加 1 秒', () => {
    expect(schulteTotalMs(12345.6, 0)).toBe(12346);
    expect(schulteTotalMs(10000, 3)).toBe(13000);
  });
});

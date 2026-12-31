import { describe, expect, it } from 'vitest';
import { NATION_PRESETS } from '../core/nation-presets';
import { formatSpan, formatYear, overlaps, yearStops } from './years';

describe('years', () => {
  it('are written the German way', () => {
    expect([-323, 476, 1683].map(formatYear)).toEqual(['323 v. Chr.', '476 n. Chr.', '1683']);
    expect(formatSpan([-550, 476])).toBe('550 v. Chr. – 476 n. Chr.');
    expect(formatSpan([1869, 1869])).toBe('1869');
  });

  it('match when the spans overlap, ends included', () => {
    expect(overlaps([-27, 476], [-3000, -27])).toBe(true);
    expect(overlaps([-27, 476], [477, 1500])).toBe(false);
    expect(overlaps([962, 1806], [1500, 1900])).toBe(true);
  });

  it('give one step per year that occurs, with the period borders inside the span', () => {
    expect(yearStops([1914, -500, 1914, 117])).toEqual([-500, 117, 500, 1500, 1900, 1914]);
    expect(yearStops([1914])).toEqual([1914]);
  });

  it('are given for every historic and ancient nation, in order', () => {
    for (const p of NATION_PRESETS.filter((p) => p.category === 'historic' || p.category === 'ancient')) {
      expect(p.years, p.id).toBeDefined();
      expect(p.years![0], p.id).toBeLessThanOrEqual(p.years![1]);
    }
  });
});

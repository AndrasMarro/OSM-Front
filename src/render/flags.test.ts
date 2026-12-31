import { describe, expect, it } from 'vitest';
import { NATION_PRESETS } from '../core/nation-presets';
import { flagUrl, SAME_FLAG } from './flag-library';

const svgs = import.meta.glob<string>('/src/assets/flags/*.svg', { query: '?raw', import: 'default', eager: true });
const all = import.meta.glob<string>('/src/assets/flags/*', { query: '?url', import: 'default', eager: true });

describe('flag files', () => {
  it('are pictures (SVG, PNG or WebP), each for a historic empire of the library', () => {
    const ids = new Set(NATION_PRESETS.map((p) => p.id));
    expect(Object.keys(all).length).toBeGreaterThanOrEqual(10);
    for (const path of Object.keys(all)) {
      expect(path).toMatch(/\/[hr]-[a-z-]+\.(svg|webp|png)$/);
      expect(ids.has(path.replace(/^.*\//, '').replace(/\.\w+$/, ''))).toBe(true);
    }
  });

  it('draw nothing in code: every preset with a picture has a file or the flag-icons set, the rest has none', () => {
    const files = new Set(Object.keys(all).map((p) => p.replace(/^.*\//, '').replace(/\.\w+$/, '')));
    for (const p of NATION_PRESETS) {
      if (p.category === 'modern' || p.id in SAME_FLAG || files.has(p.id)) expect(flagUrl(p.id), p.id).toBeTruthy();
      else expect(flagUrl(p.id), p.id).toBeUndefined();
    }
    expect(flagUrl('f-tharsis')).toBeUndefined();
    expect(flagUrl('h-macedon')).toBeTruthy();
    expect(flagUrl('h-assyria')).toBeUndefined();
  });

  it('are 3:2 SVGs, not error pages of a refused download', () => {
    for (const [path, text] of Object.entries(svgs)) {
      expect(text.slice(0, 400), path).toMatch(/<svg/);
      expect(text.slice(0, 300), path).toMatch(/width="900" height="600"/);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { NATION_PRESETS } from '../core/nation-presets';

const svgs = import.meta.glob<string>('/src/assets/flags/*.svg', { query: '?raw', import: 'default', eager: true });
const all = import.meta.glob<string>('/src/assets/flags/*', { query: '?url', import: 'default', eager: true });

describe('flag files', () => {
  it('are pictures (SVG or WebP), each for a historic empire of the library', () => {
    const ids = new Set(NATION_PRESETS.map((p) => p.id));
    expect(Object.keys(all).length).toBeGreaterThanOrEqual(10);
    for (const path of Object.keys(all)) {
      expect(path).toMatch(/\/h-[a-z-]+\.(svg|webp)$/);
      expect(ids.has(path.replace(/^.*\//, '').replace(/\.\w+$/, ''))).toBe(true);
    }
  });

  it('are 3:2 SVGs, not error pages of a refused download', () => {
    for (const [path, text] of Object.entries(svgs)) {
      expect(text.slice(0, 400), path).toMatch(/<svg/);
      expect(text.slice(0, 300), path).toMatch(/width="900" height="600"/);
    }
  });
});

import { afterEach, expect, test } from 'vitest';
import type { Faction } from '../core/faction';
import { assignColors, borderColor, factionColor, LAND, regionColor } from './territory';
import { distance, setVision, type Vision } from './vision';

const faction = (id: number, over: Partial<Faction> = {}) => ({ id, type: 'AI_NATION', elite: false, nation: null, ...over }) as Faction;
const blank = faction(0, { type: 'AI_TRIBE' });
const roster = (nations: number) => [blank, faction(1, { type: 'HUMAN_NATION' }), ...Array.from({ length: nations }, (_, i) => faction(i + 2))];

/** The closest pair among these colours, as this eye sees them. */
const closest = (colors: number[][], v: Vision) => Math.min(...colors.flatMap((a, i) => colors.slice(i + 1).map((b) => distance(a, b, v))));

afterEach(() => setVision('normal'));

test('normal vision: exactly the colours as before, and no palette', () => {
  const game = roster(12);
  const before = game.slice(1).map((f) => [factionColor(f), borderColor(f)]);
  setVision('protan');
  assignColors(game, 1);
  setVision('normal');
  expect(assignColors(game, 1)).toBe(0);
  expect(game.slice(1).map((f) => [factionColor(f), borderColor(f)])).toEqual(before);
  expect([factionColor(game[1]), regionColor(0)]).toEqual([[36, 120, 255], [208, 185, 154]]);
});

// OKLab distances after simulating the deficiency (0.02 is about the smallest visible step).
const FLOOR: Record<number, number> = { 12: 0.08, 40: 0.04 };
for (const v of ['protan', 'deutan', 'tritan'] as const) {
  for (const n of [12, 40]) {
    test(`${v}, ${n} factions: told apart, and far better than today`, () => {
      const game = roster(n - 1);
      const colors = () => game.slice(1).map(factionColor);
      const today = closest(colors(), v);
      setVision(v);
      assignColors(game, 1);
      const now = closest(colors(), v);
      const mine = Math.min(...colors().slice(1).map((c) => distance(colors()[0], c, v)));
      expect(now).toBeGreaterThanOrEqual(FLOOR[n]);
      expect(now).toBeGreaterThan(2 * today);
      expect(mine).toBeGreaterThanOrEqual(FLOOR[n]);
      expect(Math.min(...colors().flatMap((c) => LAND.map((l) => distance(c, l, v))))).toBeGreaterThanOrEqual(0.07);
    });
  }
}

test('colours stay while factions die or join, and peaceful tribes stay quiet', () => {
  setVision('protan');
  const game = [...roster(6), faction(8, { type: 'AI_TRIBE' })];
  const stamp = assignColors(game, 1);
  const before = game.map(factionColor);
  expect(assignColors(game, 1)).toBe(stamp);
  game[3].alive = false;
  game.push(faction(9, { type: 'HUMAN_NATION' }));
  expect(assignColors(game, 1)).not.toBe(stamp);
  expect(game.slice(0, -1).map(factionColor)).toEqual(before);
  const [r, g, b] = factionColor(game[8]);
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(20);
});

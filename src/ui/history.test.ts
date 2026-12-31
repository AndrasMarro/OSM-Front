import { describe, expect, it } from 'vitest';
import type { Game } from '../core/game';
import { newShareHistory, recordShares, topShares } from './history';

const nation = (id: number, cells: number, type = 'AI_NATION') => ({ id, name: `N${id}`, type, alive: true, cells, elite: false, nation: null });
const fake = (factions: ReturnType<typeof nation>[], provinces: number[] | null = null) =>
  ({ tick: 0, landCells: 1000, factions: [nation(0, 0, 'AI_TRIBE'), ...factions], provinces: provinces && { provinces: provinces.map((owner) => ({ owner })) } }) as unknown as Game & { tick: number };

describe('share history', () => {
  it('samples every 50 ticks, then halves the resolution and stays bounded', () => {
    const game = fake([nation(1, 100)]);
    const h = newShareHistory();
    for (game.tick = 0; game.tick <= 200_000; game.tick += 7) {
      // The share rises with time, so equal spacing shows in the values.
      game.factions[1].cells = game.tick / 1000;
      recordShares(h, game);
      expect(h.length).toBeLessThanOrEqual(300);
    }
    const points = h.series.get(1)!;
    expect(points).toHaveLength(h.length);
    expect(h.step).toBeGreaterThan(100);
    const gaps = points.slice(1).map((v, i) => v - points[i]);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.002);
  });

  it('keeps the curve of a nation that died and ends it at 0', () => {
    const game = fake([nation(1, 100), nation(2, 300)]);
    const h = newShareHistory();
    recordShares(h, game);
    game.tick = 50;
    recordShares(h, game);
    game.factions[2].alive = false;
    game.tick = 60; // the game ends before the next sample is due
    const top = topShares(h, 1, game);
    expect(top[0]).toMatchObject({ name: 'N1', mine: true, points: [10, 10, 10] });
    expect(top[1]).toMatchObject({ name: 'N2', mine: false, points: [30, 30, 0] });
  });

  it('counts provinces in provinces mode and leaves out tribes', () => {
    const game = fake([nation(1, 0), nation(2, 0, 'AI_TRIBE')], [1, 1, 2, 0]);
    const h = newShareHistory();
    recordShares(h, game);
    expect(topShares(h, 1, game).map((s) => s.points)).toEqual([[50]]);
  });

  it('shows the player plus the five largest', () => {
    const game = fake([1, 2, 3, 4, 5, 6, 7, 8].map((id) => nation(id, id * 10)));
    const h = newShareHistory();
    recordShares(h, game);
    expect(topShares(h, 1, game).map((s) => s.name)).toEqual(['N1', 'N8', 'N7', 'N6', 'N5', 'N4']);
  });
});

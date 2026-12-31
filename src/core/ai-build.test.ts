import { describe, expect, it } from 'vitest';
import { build } from './buildings';
import { at, run, world } from './testkit';

describe('AI construction', () => {
  it('sells what it has far too many of', () => {
    const g = world(60, 60);
    const ai = g.addFaction({ name: 'KI', type: 'AI_NATION' }, at(g, 30, 30))!;
    for (let c = 0; c < 200; c++) g.setOwner(c, ai.id); // about 280 cells: two bunkers are more than it wants
    ai.gold = 100_000;
    for (let i = 0; i < 8; i++) expect(build(g, ai.id, 'MissileSilo', at(g, 5 * i + 2, 1))).toBe('ok');
    run(g, 21);
    expect(g.buildings.filter((b) => b.def.id === 'MissileSilo')).toHaveLength(7);
  });
});

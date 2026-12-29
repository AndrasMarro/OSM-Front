import { describe, expect, it } from 'vitest';
import { build } from './buildings';
import { Game, NEUTRAL } from './game';
import { mulberry32 } from './rng';
import { Terrain } from './terrain';
import { at, human, run, world } from './testkit';

const { WATER, PLAINS, MOUNTAIN, FOREST } = Terrain;

describe('start strength', () => {
  it('gives a strength-3 nation more land, troops and gold than a strength-1 one', () => {
    const g = world(60, 30);
    const weak = g.addFaction({ name: 'A', type: 'AI_NATION' }, at(g, 12, 15))!;
    const strong = g.addFaction({ name: 'B', type: 'AI_NATION', strength: 3 }, at(g, 45, 15))!;
    expect(strong.cells).toBeGreaterThan(weak.cells * 2);
    expect(strong.troops).toBe(weak.troops * 3);
    expect(strong.gold).toBe(weak.gold * 3);
    expect(strong.bonus.growthPct).toBe(weak.bonus.growthPct + 40);
  });

  it('multiplies the start province and the reserve in provinces mode', () => {
    const g = world(60, 30, undefined, 1, { mode: 'provinces' });
    const weak = g.addFaction({ name: 'A', type: 'AI_NATION' }, at(g, 5, 15))!;
    const strong = g.addFaction({ name: 'B', type: 'AI_NATION', strength: 3 }, at(g, 55, 15))!;
    expect(strong.reserve).toBe(weak.reserve * 3);
    expect(strong.troops).toBe(weak.troops * 3);
  });

  it('still finds room for a strong nation on a small island', () => {
    const g = world(20, 20);
    g.terrain.fill(WATER);
    for (let y = 5; y < 10; y++) for (let x = 5; x < 10; x++) g.terrain[at(g, x, y)] = PLAINS;
    expect(g.addFaction({ name: 'A', type: 'AI_NATION', strength: 4 }, at(g, 7, 7))!.cells).toBe(25);
  });
});

describe('mulberry32', () => {
  it('repeats for the same seed and stays in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v >= 0 && v < 1).toBe(true);
    }
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe('cell flooding', () => {
  it('floods free land but never water or the land behind it', () => {
    const g = world(40, 40, (x) => (x === 20 ? WATER : PLAINS));
    const me = human(g, 8, 20);
    me.troops = 10_000; // settling free land costs troops: enough to fill the whole west
    const before = me.cells;
    expect(g.attack(me.id, NEUTRAL, 100)).toBe(true);
    run(g, 300);
    expect(me.cells).toBeGreaterThan(before * 3);
    for (let y = 0; y < 40; y++) for (let x = 20; x < 40; x++) expect(g.owner[at(g, x, y)]).toBe(NEUTRAL);
  });

  it('advances faster over plains than over mountains', () => {
    const g = world(80, 21, (x) => (x < 40 ? MOUNTAIN : PLAINS));
    const me = human(g, 40, 10);
    g.attack(me.id, NEUTRAL, 100);
    run(g, 40);
    let mountain = 0;
    let plains = 0;
    for (let x = 0; x < 80; x++) if (g.owner[at(g, x, 10)] === me.id) x < 40 ? mountain++ : plains++;
    expect(plains).toBeGreaterThan(mountain + 3);
  });

  it('refuses targets without a shared border and keeps the troops', () => {
    const g = world(60, 20, (x) => (x === 30 ? WATER : PLAINS));
    const me = human(g, 10, 10);
    const far = g.addFaction({ name: 'Fern', type: 'AI_TRIBE' }, at(g, 50, 10))!;
    const troops = me.troops;
    expect(g.attack(me.id, far.id, 100)).toBe(false);
    expect(me.troops).toBe(troops);
    expect(g.attacks.length).toBe(0);
  });

  it('returns unused troops when the front runs out of land', () => {
    const g = world(30, 30, (x, y) => (Math.abs(x - 15) < 8 && Math.abs(y - 15) < 8 ? PLAINS : WATER));
    const me = human(g, 15, 15);
    me.troops = 50_000;
    g.attack(me.id, NEUTRAL, 100);
    for (let t = 0; t < 100 && g.attacks.length > 0; t++) run(g, 1); // check right away: troops above the cap melt later
    expect(me.cells).toBe(g.landCells);
    expect(g.attacks.length).toBe(0);
    expect(me.troops).toBeGreaterThan(40_000);
  });
});

describe('factions', () => {
  it('lets a strong player overrun a standard tribe', () => {
    const g = world(60, 30);
    const me = human(g, 10, 15);
    const tribe = g.addFaction({ name: 'Stamm', type: 'AI_TRIBE' }, at(g, 19, 15))!;
    const home = at(g, 19, 15);
    expect(g.owner[home]).toBe(tribe.id);
    me.troops = 20_000;
    expect(g.attack(me.id, tribe.id, 100)).toBe(true);
    run(g, 300);
    expect(tribe.alive).toBe(false);
    expect(tribe.cells).toBe(0);
    expect(g.owner[home]).toBe(me.id);
  });

  it('makes elite tribes costlier to take and has them strike back', () => {
    const g = world(60, 30, () => FOREST);
    const me = human(g, 10, 15);
    const elite = g.addFaction({ name: 'Clan', type: 'AI_TRIBE', elite: true }, at(g, 20, 15))!;
    expect(elite.troops).toBeGreaterThan(me.troops);
    expect(elite.homeTerrain).toBe(FOREST);
    g.attack(me.id, elite.id, 50);
    let struckBack = false;
    for (let i = 0; i < 100; i++) {
      g.step();
      struckBack ||= g.attacks.some((a) => a.attacker === elite.id && a.target === me.id);
    }
    expect(struckBack).toBe(true);
    expect(elite.alive).toBe(true);
  });

  it('grows standard tribes far slower than nations', () => {
    const g = world(60, 20, (x) => (x === 30 ? WATER : PLAINS));
    const nation = human(g, 10, 10);
    const tribe = g.addFaction({ name: 'Stamm', type: 'AI_TRIBE' }, at(g, 50, 10))!;
    tribe.troops = nation.troops = 200;
    run(g, 19); // before the tribe's first AI decision
    expect(nation.troops - 200).toBeGreaterThan((tribe.troops - 200) * 2);
  });
});

describe('determinism', () => {
  const play = (seed: number) => {
    const g = world(90, 60, (x, y) => (x % 23 === 0 && y % 7 !== 0 ? WATER : (x + y) % 11 === 0 ? MOUNTAIN : PLAINS), seed);
    for (let i = 0; i < 4; i++) g.addFaction({ name: `N${i}`, type: 'AI_NATION' }, at(g, 12 + i * 22, 15 + (i % 2) * 30));
    for (let i = 0; i < 6; i++) g.addFaction({ name: `T${i}`, type: 'AI_TRIBE', elite: i === 0 }, at(g, 8 + i * 14, 30));
    run(g, 1200);
    return g;
  };

  it('replays identically from the same seed', () => {
    const a = play(7);
    const b = play(7);
    expect(a.owner).toEqual(b.owner);
    expect(a.factions.map((f) => f.troops)).toEqual(b.factions.map((f) => f.troops));
    expect(a.factions.map((f) => f.gold)).toEqual(b.factions.map((f) => f.gold));
    expect(a.buildings.map((x) => [x.def.id, x.owner, x.cell])).toEqual(b.buildings.map((x) => [x.def.id, x.owner, x.cell]));
    expect(a.units.map((u) => [u.def.id, u.x, u.y])).toEqual(b.units.map((u) => [u.def.id, u.x, u.y]));
    // ...and the AIs actually did something worth comparing: they grew, built and fought.
    expect(a.factions.some((f) => f.type === 'AI_NATION' && f.cells > 200)).toBe(true);
    expect(a.buildings.length).toBeGreaterThan(5);
    expect(a.factions.some((f) => f.id > 0 && !f.alive)).toBe(true);
  });

  it('keeps the per-faction bookkeeping consistent with the grid', () => {
    const g = play(3);
    const cells = new Array(g.factions.length).fill(0);
    for (const o of g.owner) cells[o]++;
    for (const f of g.factions.slice(1)) expect(f.cells).toBe(cells[f.id]);
    for (let i = 0; i < g.owner.length; i++) if (g.terrain[i] === WATER) expect(g.owner[i]).toBe(NEUTRAL);
  });
});

describe('difficulty', () => {
  const duel = (difficulty: 'easy' | 'normal' | 'hard', seed = 5) => {
    const terrain = new Uint8Array(60 * 30).fill(PLAINS);
    const g = new Game(60, 30, terrain, { seed, difficulty });
    const me = g.addFaction({ name: 'Mensch', type: 'HUMAN_NATION' }, at(g, 10, 15))!;
    const ai = g.addFaction({ name: 'KI', type: 'AI_NATION' }, at(g, 21, 15))!;
    return { g, me, ai };
  };

  it('lets the AI grow slower on easy and faster on hard, and leaves players alone', () => {
    const grown = (difficulty: 'easy' | 'normal' | 'hard') => {
      const { g, me, ai } = duel(difficulty);
      ai.troops = me.troops = 500;
      run(g, 10); // before the AI spends anything
      return [me.troops - 500, ai.troops - 500];
    };
    const [easy, normal, hard] = [grown('easy'), grown('normal'), grown('hard')];
    expect(easy[0]).toBe(normal[0]);
    expect(hard[0]).toBe(normal[0]);
    // Measured against the player, whose growth is the same on every level: 60, 85 and 110 percent of it.
    expect(easy[1] / easy[0]).toBeCloseTo(0.6, 1);
    expect(normal[1] / normal[0]).toBeCloseTo(0.85, 1);
    expect(hard[1] / hard[0]).toBeCloseTo(1.1, 1);
  });

  it('gives players a head start before the AI may pick on them', () => {
    // Fenced in: the AI's only neighbour is the player, far weaker than itself.
    const attackedAt = (difficulty: 'easy' | 'normal' | 'hard') => {
      const terrain = new Uint8Array(40 * 13).fill(WATER);
      for (let y = 1; y < 12; y++) for (let x = 1; x < 39; x++) terrain[y * 40 + x] = PLAINS;
      const g = new Game(40, 13, terrain, { seed: 9, difficulty });
      const me = g.addFaction({ name: 'Mensch', type: 'HUMAN_NATION' }, at(g, 8, 6))!;
      const ai = g.addFaction({ name: 'KI', type: 'AI_NATION' }, at(g, 30, 6))!;
      ai.aggression = 100;
      for (let t = 0; t < 2000; t++) {
        me.troops = 100;
        g.step();
        if (g.attacks.some((a) => a.attacker === ai.id && a.target === me.id)) return g.tick;
      }
      return Infinity;
    };
    const hard = attackedAt('hard');
    const normal = attackedAt('normal');
    const easy = attackedAt('easy');
    expect(hard).toBeLessThan(normal);
    expect(normal).toBeGreaterThanOrEqual(450);
    expect(normal).toBeLessThan(1200);
    expect(easy).toBeGreaterThanOrEqual(1200);
    expect(easy).toBeLessThan(2000);
  });
});

describe('troop growth', () => {
  it('is what one step adds below the cap, and negative above it', () => {
    const g = world(30, 30);
    const me = human(g, 15, 15);
    run(g, 1); // the economy is in place
    const grown = g.growthOf(me);
    expect(grown).toBeGreaterThan(0);
    const before = me.troops;
    run(g, 1);
    expect(me.troops).toBe(before + grown);
    me.troops = g.maxTroops(me) * 2;
    expect(g.growthOf(me)).toBeLessThan(0);
  });
});

describe('AI spending', () => {
  it('arms a nation with many cities instead of saving for the next one for ever', () => {
    const g = world(200, 200);
    const ai = g.addFaction({ name: 'KI', type: 'AI_NATION' }, at(g, 100, 100))!;
    for (let c = 0; c < g.owner.length; c++) g.setOwner(c, ai.id);
    ai.gold = 1_000_000;
    for (let i = 0; i < 30; i++) expect(build(g, ai.id, 'City', at(g, 10 + (i % 10) * 12, 10 + Math.floor(i / 10) * 12))).toBe('ok');
    ai.gold = 6000; // enough for the whole arsenal, not for a 31st city
    run(g, 400);
    const ids = g.buildings.map((b) => b.def.id);
    expect(ids).toContain('MissileSilo');
    expect(ids).toContain('SAMSite');
  });
});

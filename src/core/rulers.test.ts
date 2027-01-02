import { describe, expect, it } from 'vitest';
import { execute } from './commands';
import { DEFAULT_RULES, normalizeRules, type Rules } from './game';
import { GridProjection } from './maps/projection';
import { mapRegistry } from './maps/registry';
import { DEFAULT_NATION } from './nation';
import { roundTicks } from './provinces';
import { MAX_SEATS, rulerRegistry, TEMPERS } from './rulers';
import { createGame } from './setup';
import { Terrain } from './terrain';
import { at, run, world } from './testkit';

const pack = mapRegistry.get('Switzerland')!;
const proj = new GridProjection(pack.bbox, 120);
const plains = new Uint8Array(proj.width * proj.height).fill(Terrain.PLAINS);
const board = (rules: Partial<Rules> = {}, seed = 7, terrain = plains) => createGame({ ...pack, rules: { ...DEFAULT_RULES, mode: 'provinces', ...rules } }, proj, terrain, seed);
const ais = (g: ReturnType<typeof board>) => g.factions.filter((f) => f.type === 'AI_NATION');
const homes = (g: ReturnType<typeof board>) => ais(g).map((f) => g.provinces!.provinces.find((p) => p.owner === f.id)!);
const seats = (n: number) => Array.from({ length: n }, () => ({ ruler: '' }));
const profile = (ruler: string) => ({ ...DEFAULT_NATION, ruler, doctrine: 'expansion' });

describe('ruler registry', () => {
  it('has about twenty rulers with unique ids, names and clear colours', () => {
    const all = rulerRegistry.list();
    expect(all.length).toBeGreaterThanOrEqual(20);
    for (const key of ['id', 'name', 'color'] as const) expect(new Set(all.map((r) => r[key])).size).toBe(all.length);
    const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    for (const r of all) {
      expect(r.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(r.name.length).toBeLessThanOrEqual(18);
      expect(r.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(TEMPERS[r.temper]).toBeDefined();
      // Saturated: not white, grey or beige.
      expect(Math.max(...rgb(r.color)) - Math.min(...rgb(r.color))).toBeGreaterThanOrEqual(60);
      for (const o of all) if (o !== r) expect(Math.hypot(...rgb(r.color).map((v, i) => v - rgb(o.color)[i])), `${r.id} ${o.id}`).toBeGreaterThan(60);
    }
  });
});

describe('province rules', () => {
  const norm = (r: unknown) => normalizeRules({ ...DEFAULT_RULES, ...(r as Partial<Rules>) });

  it('fill in the defaults', () => {
    expect(norm({})).toMatchObject({ rulers: seats(5), roundSeconds: 30, startTroops: 5, garrison: 'normal' });
    expect(norm({ rulers: [] }).rulers).toEqual([]);
  });

  it('clamp and clean hostile input without throwing', () => {
    expect(norm({ roundSeconds: 1, startTroops: 1e9, garrison: 'toString' })).toMatchObject({ roundSeconds: 10, startTroops: 20, garrison: 'normal' });
    expect(norm({ roundSeconds: NaN, startTroops: '9', garrison: 7, rulers: 'all' })).toMatchObject({ roundSeconds: 30, startTroops: 5, rulers: seats(5) });
    expect(norm({ rulers: [null, 4, { ruler: 'nobody', temper: 'toString' }, { ruler: 'saladin', temper: 'fierce' }, { ruler: 'saladin' }, { ruler: {} }] }).rulers).toEqual([
      { ruler: '' },
      { ruler: '' },
      { ruler: '' },
      { ruler: 'saladin', temper: 'fierce' },
      { ruler: '' },
      { ruler: '' },
    ]);
    expect(norm({ rulers: new Array(1e6).fill(null) }).rulers).toHaveLength(MAX_SEATS);
  });
});

describe('seats', () => {
  it('places rulers instead of the nations of the map, random ones without repeats', () => {
    const g = board({ rulers: [{ ruler: '' }, { ruler: 'saladin', temper: 'fierce' }, ...seats(8)] });
    expect(ais(g)).toHaveLength(10);
    expect(g.factions).toHaveLength(11);
    expect(new Set(ais(g).map((f) => f.ruler!.id)).size).toBe(10);
    const saladin = ais(g)[1];
    const def = rulerRegistry.get('saladin')!;
    expect(saladin).toMatchObject({ name: 'Saladin', nation: null, flag: null, ruler: { id: 'saladin', color: def.color, temper: 'fierce' }, aggression: TEMPERS.fierce.aggression });
    expect(ais(board())).toHaveLength(5);
    expect(ais(createGame({ ...pack, opponents: { nations: 9, tribes: 9 }, rules: { ...DEFAULT_RULES, mode: 'provinces', rulers: [] } }, proj, plains, 1))).toHaveLength(0);
  });

  it('is the same for a seed and differs for another', () => {
    const state = (seed: number) => ais(board({}, seed)).map((f, i, all) => `${f.name}@${homes(board({}, seed))[i].id}/${all.length}`);
    expect(state(3)).toEqual(state(3));
    expect(board({}, 3).hash()).toBe(board({}, 3).hash());
    expect(state(3)).not.toEqual(state(4));
  });

  it('spreads them so that no two are neighbours while there is room', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const taken = homes(board({}, seed));
      for (const p of taken) for (const q of taken) expect(p.neighbors).not.toContain(q.id);
    }
  });

  it('leaves a third of a small board to the players', () => {
    // A 5x5 island: one single province, so nobody is seated and the player still gets it.
    const tiny = plains.map((_, c) => (c % proj.width < 5 && c < 5 * proj.width ? Terrain.PLAINS : Terrain.WATER));
    const g = board({ rulers: seats(15) }, 1, tiny);
    const total = g.provinces!.provinces.length;
    expect(ais(g)).toHaveLength(total - Math.ceil(total / 3));
    expect(g.addFaction({ name: 'Ich', type: 'HUMAN_NATION' }, 0)).not.toBeNull();
    const big = board({ rulers: seats(15) });
    const free = big.provinces!.provinces.filter((p) => p.owner === 0).length;
    expect(free).toBeGreaterThanOrEqual(Math.ceil(big.provinces!.provinces.length / 3));
  });
});

describe('garrison, start troops and round length', () => {
  it('sets the neutral garrisons and the first province', () => {
    const range = (garrison: Rules['garrison']) => {
      const troops = board({ garrison, rulers: [] }).provinces!.provinces.map((p) => p.troops);
      return [Math.min(...troops), Math.max(...troops)];
    };
    expect(range('weak')).toEqual([1, 1]);
    expect(range('normal')).toEqual([1, 3]);
    expect(range('strong')).toEqual([2, 5]);
    const g = board({ startTroops: 12 });
    for (const p of homes(g)) expect(p.troops).toBe(12);
    for (const f of ais(g)) expect(f.reserve).toBe(3);
  });

  it('reinforces after roundSeconds in real time', () => {
    const g = world(60, 40, undefined, 1, { mode: 'provinces', roundSeconds: 10 });
    const f = g.addFaction({ name: 'A', type: 'HUMAN_NATION' }, at(g, 5, 20))!;
    expect(roundTicks(g)).toBe(100);
    run(g, 100);
    expect([f.reserve, g.roundTicksLeft()]).toEqual([3, 100]);
    run(g, 1);
    expect(f.reserve).toBe(6);
  });
});

describe('humans as persons', () => {
  it('go by their ruler name, numbered when taken, and get no doctrine bonus', () => {
    const g = board({ rulers: [{ ruler: 'saladin' }] });
    const join = (x: number) => g.addFaction({ name: 'Meine Nation', type: 'HUMAN_NATION', nation: profile('Saladin') }, at(g, x, 10))!;
    const a = join(10);
    const b = join(100);
    expect([a.name, b.name]).toEqual(['Saladin', 'Saladin 2']);
    // The AI made way: another ruler, whose colour is not the player's either.
    expect(g.factions[1].name).not.toMatch(/Saladin/);
    expect(g.factions[1].ruler).toMatchObject({ temper: 'balanced' });
    expect(rulerRegistry.get(g.factions[1].ruler!.id)).toMatchObject({ name: g.factions[1].name, color: g.factions[1].ruler!.color });
    expect(a.nation!.name).toBe('Meine Nation');
    expect(a.ruler).toBeUndefined();
    expect(Object.values(a.bonus).every((v) => v === 0)).toBe(true);
    // Diplomacy between rulers works without flags or nations.
    expect(execute(g, a.id, { type: 'propose', to: 1, treaty: 'TradeAgreement' })).not.toBe('refused');
  });

  it('keep the nation name and the doctrine outside provinces mode', () => {
    const g = world(40, 20);
    const f = g.addFaction({ name: 'Meine Nation', type: 'HUMAN_NATION', nation: profile('Saladin') }, at(g, 5, 5))!;
    expect(f.name).toBe('Meine Nation');
    expect(f.bonus.growthPct).toBe(10);
  });
});

describe('temper', () => {
  it('makes a fierce ruler strike where a calm one waits', () => {
    const taken = (temper: 'calm' | 'fierce') => {
      const g = board({ rulers: [{ ruler: 'akbar', temper }] });
      run(g, 3000);
      return g.provinces!.provinces.filter((p) => p.owner === 1).length;
    };
    expect(taken('fierce')).toBeGreaterThan(taken('calm'));
  });
});

describe('main game', () => {
  it('is what it was before the rulers', () => {
    const g = createGame(pack, proj, plains, 7);
    run(g, 600);
    // Recorded before the rulers came; again for 1.19.0, whose new rules for ships, missiles and large empires change every game.
    expect([g.hash(), g.factions.length]).toEqual([1900213191, 94]);
  });
});

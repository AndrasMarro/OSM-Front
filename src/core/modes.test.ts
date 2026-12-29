import { describe, expect, it } from 'vitest';
import { execute } from './commands';
import { build } from './buildings';
import { DEFAULT_RULES, normalizeRules, TICKS_PER_SECOND } from './game';
import { at, human, run, world } from './testkit';

describe('normalizeRules', () => {
  it('fills the defaults: ffa, 2 teams, 80 %, 20 minutes', () => {
    expect(normalizeRules(DEFAULT_RULES)).toMatchObject({ mode: 'ffa', teams: 2, victoryPct: 80, minutes: 20, startGold: 0 });
    expect(normalizeRules()).toMatchObject({ mode: 'ffa', victoryPct: 80 });
    expect(world(8, 8).rules.mode).toBe('ffa');
  });
  it('clamps and refuses nonsense', () => {
    const r = normalizeRules({ ...DEFAULT_RULES, mode: 'nope' as never, teams: 9, victoryPct: 10, minutes: 1000 });
    expect(r).toMatchObject({ mode: 'ffa', teams: 4, victoryPct: 50, minutes: 60 });
    expect(normalizeRules({ ...DEFAULT_RULES, teams: NaN, victoryPct: 'x' as never, minutes: 2 })).toMatchObject({ teams: 2, victoryPct: 80, minutes: 5 });
  });
});

describe('result', () => {
  it('ffa: a nation holding the victory share wins, once', () => {
    const g = world(20, 20, undefined, 1, { victoryPct: 60 });
    const a = human(g, 4, 4);
    const b = human(g, 16, 16);
    run(g, 11);
    expect(g.result).toBeNull();
    for (let c = 0; c < 280; c++) if (g.owner[c] !== b.id) g.setOwner(c, a.id);
    run(g, 11);
    expect(g.result).toEqual({ winners: [a.id], reason: 'share' });
    for (let c = 0; c < 400; c++) if (g.owner[c] === a.id) g.setOwner(c, b.id);
    run(g, 11);
    expect(g.result!.winners).toEqual([a.id]); // decided once
  });

  it('ffa: the last nation alive wins; a lone nation does not win by default', () => {
    const g = world(20, 20, undefined, 1, { victoryPct: 100 });
    const a = human(g, 4, 4);
    run(g, 11);
    expect(g.result).toBeNull();
    const b = human(g, 16, 16);
    run(g, 11);
    expect(g.result).toBeNull();
    for (let c = 0; c < 400; c++) if (g.owner[c] === b.id) g.setOwner(c, 0);
    g.buryIfGone(b.id);
    run(g, 11);
    expect(g.result).toEqual({ winners: [a.id], reason: 'last' });
  });

  it('timed: at the limit the nation with the most cells wins', () => {
    const g = world(30, 20, undefined, 1, { mode: 'timed', minutes: 5, victoryPct: 100 });
    const a = human(g, 5, 10);
    const b = human(g, 25, 10);
    for (let c = 0; c < 600; c++) if (g.owner[c] === 0 && c % 30 < 12) g.setOwner(c, b.id);
    expect(b.cells).toBeGreaterThan(a.cells);
    expect(g.timeLeftTicks()).toBe(5 * 60 * TICKS_PER_SECOND);
    run(g, 5 * 60 * TICKS_PER_SECOND - 10);
    expect(g.result).toBeNull();
    run(g, 21);
    expect(g.result).toEqual({ winners: [b.id], reason: 'time' });
    expect(g.timeLeftTicks()).toBe(0);
  });
});

describe('teams', () => {
  const rules = { mode: 'teams' as const, teams: 2 };
  it('split the nations west to east, ally teammates for good and let newcomers join the smallest team', () => {
    const g = world(40, 30, undefined, 1, rules);
    const e = human(g, 35, 15);
    const w = human(g, 5, 15);
    const m = human(g, 25, 15);
    const l = human(g, 15, 15);
    run(g, 1);
    expect([w.team, l.team, m.team, e.team]).toEqual([1, 1, 2, 2]);
    expect(g.diplo.status(g, w.id, l.id)).toBe('Alliance');
    expect(g.diplo.status(g, w.id, m.id)).not.toBe('Alliance');
    const n = human(g, 20, 2);
    run(g, 1);
    expect(n.team).toBe(1);
    expect(human(g, 20, 28).team + 0).toBe(0); // joins on the next step
    run(g, 1);
    expect(g.factions[g.factions.length - 1].team).toBe(2);
  });

  it('cannot attack, shoot or capture each other', () => {
    const g = world(40, 20, undefined, 1, rules);
    const a = human(g, 8, 10);
    const b = human(g, 14, 10);
    const c = human(g, 30, 10);
    run(g, 1);
    expect(a.team).toBe(b.team);
    expect(execute(g, a.id, { type: 'attack', target: b.id, percent: 50 })).toBe('target');
    expect(g.land(a.id, at(g, 14, 10), 5000)).toBe(false);
    g.diplo.hostile(g, a.id, b.id);
    expect(g.diplo.status(g, a.id, b.id)).toBe('Alliance');
    expect(build(g, a.id, 'MissileSilo', at(g, 6, 10))).toBe('ok');
    g.dirty = true;
    expect(execute(g, a.id, { type: 'launch', unit: 'Missile', cell: at(g, 14, 10), percent: 0 })).toBe('target');
    expect(g.attack(c.id, a.id, 50)).toBe(false); // no border yet, but not because of the team
  });

  it('win together when the other team is gone', () => {
    const g = world(40, 30, undefined, 1, { ...rules, victoryPct: 100 });
    const ids = [human(g, 5, 15), human(g, 15, 15), human(g, 25, 15), human(g, 35, 15)].map((f) => f.id);
    run(g, 11);
    expect(g.result).toBeNull();
    for (const id of ids.slice(2)) {
      for (let c = 0; c < g.owner.length; c++) if (g.owner[c] === id) g.setOwner(c, 0);
      g.buryIfGone(id);
    }
    run(g, 11);
    expect(g.result).toEqual({ winners: [ids[0], ids[1]], reason: 'last' });
  });

  it('count their cells together for the victory share', () => {
    const g = world(20, 20, undefined, 1, { ...rules, victoryPct: 60 });
    const a = human(g, 3, 3);
    const b = human(g, 3, 10);
    const c = human(g, 17, 10);
    run(g, 1);
    expect(a.team).toBe(b.team);
    for (let i = 0; i < 400; i++) if (g.owner[i] === 0 && i % 20 < 12) g.setOwner(i, i % 2 ? a.id : b.id);
    run(g, 11);
    expect(g.result).toEqual({ winners: [a.id, b.id], reason: 'share' });
    expect(c.alive).toBe(true);
  });
});

describe('capitals', () => {
  const rules = { mode: 'capitals' as const };
  it('mark the start cell and defend it twice as hard', () => {
    const g = world(40, 20, undefined, 1, rules);
    const a = human(g, 8, 10);
    const b = human(g, 16, 10);
    expect(a.capital).toBe(at(g, 8, 10));
    expect(b.capital).toBe(at(g, 16, 10));
    expect(g.cost(at(g, 17, 10), b.id)).toBeGreaterThan(g.cost(at(g, 21, 10), b.id));
    expect(world(8, 8).factions.length).toBe(1);
    expect(human(world(8, 8), 4, 4).capital).toBe(-1);
  });

  it('falling annexes the whole nation: land, buildings, no units', () => {
    const g = world(40, 20, undefined, 1, rules);
    const a = human(g, 8, 10);
    const b = human(g, 16, 10);
    const c = human(g, 34, 10);
    expect(build(g, b.id, 'City', at(g, 19, 10))).toBe('ok');
    const bCells = b.cells;
    const aCells = a.cells;
    g.setOwner(b.capital, a.id);
    g.step();
    expect(b.alive).toBe(false);
    expect(b.cells).toBe(0);
    expect(a.cells).toBe(aCells + bCells);
    expect(g.buildings.every((x) => x.owner !== b.id)).toBe(true);
    expect(g.events.some((e) => e.type === 'capital' && e.owner === a.id && e.cell === at(g, 16, 10))).toBe(true);
    expect(c.alive).toBe(true);
  });

  it('is lost in battle: a big army floods the capital', () => {
    const g = world(40, 20, undefined, 1, { ...rules, victoryPct: 100 });
    const a = human(g, 8, 10);
    const b = human(g, 16, 10);
    a.troops = 1e6;
    expect(g.attack(a.id, b.id, 100)).toBe(true);
    run(g, 600);
    expect(b.alive).toBe(false);
    expect(g.result).toEqual({ winners: [a.id], reason: 'capital' });
  });
});

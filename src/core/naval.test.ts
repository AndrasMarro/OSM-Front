import { describe, expect, it } from 'vitest';
import { build } from './buildings';
import { execute } from './commands';
import { Terrain } from './terrain';
import { at, human, run, world } from './testkit';
import { launch, planLaunch, seaRoute } from './units';

const { WATER, PLAINS } = Terrain;

/** West coast x<30, sea x 30..49, east coast x>=50. */
/** Runs `ticks` and returns every event seen (the game forgets them after a while). */
const record = (g: ReturnType<typeof world>, ticks: number) => {
  const all: (typeof g.events)[number][] = [];
  for (let i = 0; i < ticks; i++) {
    g.step();
    for (const e of g.events) if (!all.some((o) => o.tick === e.tick && o.type === e.type && o.cell === e.cell)) all.push(e);
  }
  return all;
};

const strait = (w = 80) => world(w, 30, (x) => (x >= 30 && x < 50 ? WATER : PLAINS));

describe('sea routes', () => {
  it('a zigzag strait whose water cells touch only at corners is passable', () => {
    const g = world(40, 20, (x, y) => (Math.abs(x - 20 - (y - 10)) <= 0 || (x >= 20 && y === 10) ? WATER : PLAINS));
    // diagonal line of water from (10,0).. : cells (x = y + 10)
    const diag = world(40, 20, (x, y) => (x === y + 10 ? WATER : PLAINS));
    expect(seaRoute(diag, at(diag, 11, 1), 50, (c) => c === at(diag, 17, 7))).not.toBeNull();
    expect(g.terrain.length).toBe(800);
  });
});

describe('planLaunch', () => {
  it('a target 15 cells inland gets a shore landing, 40 inland gives shore', () => {
    const g = strait(120);
    const a = human(g, 24, 15, 'A');
    build(g, a.id, 'Port', at(g, 29, 15));
    a.troops = 1000;
    const near = planLaunch(g, a.id, 'TransportShip', at(g, 65, 15), 50);
    expect(typeof near).not.toBe('string');
    if (typeof near !== 'string') expect(near.landing % g.width).toBe(50);
    expect(planLaunch(g, a.id, 'TransportShip', at(g, 90, 15), 50)).toBe('shore');
  });

  it('is pure and matches launch', () => {
    const g = strait();
    const a = human(g, 24, 15, 'A');
    human(g, 60, 15, 'B');
    build(g, a.id, 'Port', at(g, 29, 15));
    a.troops = 1000;
    const before = JSON.stringify([a.gold, a.troops, g.units.length, g.nextId]);
    const plan = planLaunch(g, a.id, 'TransportShip', at(g, 50, 15), 50);
    expect(JSON.stringify([a.gold, a.troops, g.units.length, g.nextId])).toBe(before);
    expect(typeof plan).not.toBe('string');
    if (typeof plan === 'string') return;
    expect(launch(g, a.id, 'TransportShip', at(g, 50, 15), 50)).toBe('ok');
    const u = g.units[0];
    expect(u.path).toEqual(plan.path);
    expect(u.to).toBe(plan.to);
    expect(u.troops).toBe(plan.troops);
    expect(a.troops).toBe(1000 - plan.troops);
  });
});

describe('coastal defence', () => {
  it('a coastal fort sinks a passing transport and reports it', () => {
    const g = strait();
    const a = human(g, 24, 15, 'A');
    const b = human(g, 60, 15, 'B');
    build(g, a.id, 'Port', at(g, 29, 15));
    for (let y = 0; y < 30; y++) for (let x = 50; x < 80; x++) g.setOwner(at(g, x, y), b.id);
    expect(build(g, b.id, 'Bunker', at(g, 50, 15))).toBe('ok');
    a.troops = 1000;
    g.diplo.hostile(g, a.id, b.id);
    expect(launch(g, a.id, 'TransportShip', at(g, 50, 15), 50)).toBe('ok');
    const ev = record(g, 300);
    expect(g.units.length).toBe(0);
    const sunk = ev.find((e) => e.type === 'sunk');
    expect(sunk?.from).toBe(at(g, 50, 15));
    expect(sunk?.troops).toBe(500);
  });
});

describe('recall and repair', () => {
  it('recall sails home and the port repairs the hull', () => {
    const g = strait();
    const a = human(g, 24, 15, 'A');
    build(g, a.id, 'Port', at(g, 29, 15));
    expect(launch(g, a.id, 'Warship', at(g, 45, 15))).toBe('ok');
    run(g, 120);
    const w = g.units[0];
    expect(w.x).toBe(45);
    w.hp = 1;
    expect(execute(g, a.id, { type: 'recall', unit: w.id })).toBe('ok');
    expect(execute(g, a.id, { type: 'recall', unit: 999 })).toBe('target');
    run(g, 500);
    expect(w.x).toBeLessThanOrEqual(31);
    expect(w.hp).toBe(4);
  });
});

describe('target changed during the voyage', () => {
  const setup = () => {
    const g = strait();
    const a = human(g, 24, 15, 'A');
    const b = human(g, 60, 15, 'B');
    build(g, a.id, 'Port', at(g, 29, 15));
    a.troops = 1000;
    expect(launch(g, a.id, 'TransportShip', at(g, 50, 15), 50)).toBe('ok');
    return { g, a, b };
  };

  it('merges when the shore became ours', () => {
    const { g, a } = setup();
    g.setOwner(at(g, 50, 15), a.id);
    const ev = record(g, 100);
    expect(g.units.length).toBe(0);
    expect(ev.some((e) => e.type === 'landing')).toBe(true);
    expect(a.troops).toBeGreaterThan(900);
  });

  it('aborts and refunds when the shore went to a pact partner', () => {
    const { g, a, b } = setup();
    g.setOwner(at(g, 50, 15), b.id);
    g.diplo.propose(g, a.id, b.id, 'NonAggressionPact');
    g.diplo.accept(g, b.id, a.id, 'NonAggressionPact');
    expect(g.diplo.status(g, a.id, b.id)).toBe('NonAggressionPact');
    const ev = record(g, 100);
    expect(g.owner[at(g, 50, 15)]).toBe(b.id);
    expect(a.troops).toBeGreaterThan(950);
    expect(ev.find((e) => e.type === 'repelled')?.aborted).toBe(true);
  });
});

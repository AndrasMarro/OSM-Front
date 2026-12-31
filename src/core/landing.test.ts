import { describe, expect, it } from 'vitest';
import { build } from './buildings';
import { Terrain } from './terrain';
import { at, human, run, world, buildPort } from './testkit';
import { launch } from './units';

const { WATER, PLAINS } = Terrain;

const count = (g: ReturnType<typeof world>, id: number, pred: (x: number, y: number) => boolean) => {
  let n = 0;
  for (let i = 0; i < g.owner.length; i++) if (g.owner[i] === id && pred(i % g.width, Math.floor(i / g.width))) n++;
  return n;
};

describe('landings on enemy land', () => {
  it('a naval landing on an enemy coast holds', () => {
    const g = world(80, 30, (x) => (x >= 30 && x < 50 ? WATER : PLAINS));
    const a = human(g, 24, 15, 'A');
    const b = human(g, 55, 15, 'B');
    for (let y = 0; y < 30; y++) for (let x = 50; x < 80; x++) g.setOwner(at(g, x, y), b.id); // the whole far coast is B's
    buildPort(g, a.id, at(g, 29, 15));
    a.troops = 10_000;
    b.troops = 20_000;
    expect(launch(g, a.id, 'TransportShip', at(g, 50, 15), 100)).toBe('ok');
    run(g, 400); // sail, land, then 20 s of ticks
    expect(count(g, a.id, (x) => x >= 50)).toBeGreaterThan(1);
  });

  it('a paratrooper drop deep in enemy land holds', () => {
    const g = world(120, 30);
    const a = human(g, 10, 15, 'A');
    const b = human(g, 100, 15, 'B');
    for (let y = 0; y < 30; y++) for (let x = 60; x < 120; x++) g.setOwner(at(g, x, y), b.id); // drop zone deep in B's land
    expect(build(g, a.id, 'Airfield', at(g, 12, 15))).toBe('ok');
    run(g, 1);
    a.troops = 10_000;
    b.troops = 20_000;
    expect(launch(g, a.id, 'Paratrooper', at(g, 80, 15), 50)).toBe('ok');
    run(g, 300);
    expect(count(g, a.id, (x) => x >= 60)).toBeGreaterThan(1);
  });

  it('a 2x2 enemy island is captured whole', () => {
    const isle = (x: number, y: number) => x >= 50 && x < 52 && y >= 14 && y < 16;
    const g = world(80, 30, (x, y) => (x < 30 || x >= 65 || isle(x, y) ? PLAINS : WATER));
    const a = human(g, 24, 15, 'A');
    const b = human(g, 70, 15, 'B');
    for (const [x, y] of [[50, 14], [51, 14], [50, 15], [51, 15]]) g.setOwner(at(g, x, y), b.id);
    b.troops = 10;
    buildPort(g, a.id, at(g, 29, 15));
    a.troops = 10_000;
    expect(launch(g, a.id, 'TransportShip', at(g, 50, 15), 100)).toBe('ok');
    run(g, 400);
    expect(count(g, a.id, (x) => x >= 50)).toBe(4);
  });

  it('still tidies a lone pocket on a mainland front', () => {
    const g = world(40, 20);
    const a = human(g, 5, 10, 'A');
    const b = human(g, 30, 10, 'B');
    for (let y = 0; y < 20; y++) for (let x = 0; x < 40; x++) g.setOwner(at(g, x, y), x < 20 ? a.id : b.id);
    g.setOwner(at(g, 10, 10), b.id); // B pocket inside A land
    g.setOwner(at(g, 30, 10), a.id); // A pocket inside B land
    g.attacks.push({ attacker: a.id, target: b.id, troops: 1, buckets: Array.from({ length: 32 }, () => []), pending: 0, held: false, idle: 0 });
    (g as unknown as { flipped: number[] }).flipped.push(at(g, 10, 10), at(g, 30, 10));
    run(g, 1);
    expect(g.owner[at(g, 10, 10)]).toBe(a.id);
    expect(g.owner[at(g, 30, 10)]).toBe(b.id);
  });
});

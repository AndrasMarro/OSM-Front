import { describe, expect, it } from 'vitest';
import { build, buildingRegistry, canBuild, price } from './buildings';
import { execute } from './commands';
import { RALLY_RADIUS, type Game } from './game';
import { DEFAULT_NATION, doctrineRegistry, MAX_NAME, sanitizeNation } from './nation';
import { healName, NATION_PRESETS } from './nation-presets';
import { Terrain } from './terrain';
import { at, run, world, buildPort } from './testkit';
import { launch, unitCost, unitRegistry } from './units';

/** A player nation with the given doctrine, rich enough to build anything. */
function nation(g: Game, x: number, y: number, doctrine: string, name = doctrine) {
  const f = g.addFaction({ name, type: 'HUMAN_NATION', nation: sanitizeNation({ name, doctrine }) }, at(g, x, y))!;
  f.gold = 100_000;
  return f;
}

describe('nation profiles', () => {
  it('pass a complete profile through unchanged', () => {
    const profile = {
      name: 'Hansebund',
      ruler: 'Ann',
      primary: '#c81e3a',
      secondary: '#101820',
      flag: { layout: 'diagonal', colors: ['#c81e3a', '#ffffff', '#101820'], emblem: 'gear', emblemColor: '#ffd45e' },
      doctrine: 'fortress',
    };
    expect(sanitizeNation(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
    expect(sanitizeNation(DEFAULT_NATION)).toEqual(DEFAULT_NATION);
  });

  it('repair whatever is missing or malformed', () => {
    for (const junk of [undefined, null, 7, 'nation', [], {}, { flag: 'red' }, { flag: { colors: 'abc' } }]) expect(sanitizeNation(junk)).toEqual(DEFAULT_NATION);
    const n = sanitizeNation({
      name: '  Viel   zu   langer   Name   für   eine   Nation   aus   alten   Zeiten  ',
      ruler: 42,
      primary: '#ABCDEF',
      secondary: 'url(javascript:alert(1))',
      flag: { layout: 'spiral', colors: ['#000000', 'blue'], emblem: 'skull', emblemColor: '#12345' },
      doctrine: 'omnipotence',
    });
    expect(n.name).toBe('Viel zu langer Name für eine Nation aus al');
    expect(n.name.length).toBeLessThanOrEqual(42);
    expect(n.ruler).toBe(DEFAULT_NATION.ruler);
    expect(n.primary).toBe('#abcdef');
    expect(n.secondary).toBe(DEFAULT_NATION.secondary);
    expect(n.flag).toEqual({ ...DEFAULT_NATION.flag, colors: ['#000000', DEFAULT_NATION.flag.colors[1], DEFAULT_NATION.flag.colors[2]] });
    expect(n.doctrine).toBe(DEFAULT_NATION.doctrine);
  });
});

describe('long names', () => {
  it('fit every nation of the library', () => {
    expect(Math.max(...NATION_PRESETS.map((p) => p.name.length))).toBeLessThanOrEqual(MAX_NAME);
  });
  it('get back what the old limit of 20 cut off', () => {
    const flag = { ...DEFAULT_NATION.flag, preset: NATION_PRESETS.find((p) => p.name === 'Heiliges Römisches Reich')!.id };
    expect(healName({ ...DEFAULT_NATION, flag, name: 'Heiliges Römisches R' }).name).toBe('Heiliges Römisches Reich');
    expect(healName({ ...DEFAULT_NATION, flag, name: 'Mein Reich' }).name).toBe('Mein Reich');
  });
});

describe('doctrines', () => {
  it('offers the seven backgrounds, and none of them to AI factions', () => {
    expect(doctrineRegistry.list().map((d) => d.id)).toEqual(['industry', 'navy', 'fortress', 'expansion', 'airpower', 'missile', 'trade']);
    const g = world(60, 30);
    const ai = g.addFaction({ name: 'KI', type: 'AI_NATION' }, at(g, 30, 15))!;
    expect(ai.nation).toBeNull();
    expect(Object.values(ai.bonus).every((v) => v === 0)).toBe(true);
  });

  it('industry: factories earn 15 % more', () => {
    const income = (doctrine: string) => {
      const g = world(40, 40);
      const f = nation(g, 20, 20, doctrine);
      g.step();
      const base = f.income;
      build(g, f.id, 'Factory', at(g, 20, 20));
      g.step();
      return f.income - base;
    };
    expect(income('expansion')).toBeCloseTo(1);
    expect(income('industry')).toBeCloseTo(1.15);
  });

  it('navy: ports and ships are 20 % cheaper, nothing else is', () => {
    const g = world(60, 30, (x) => (x >= 26 ? Terrain.WATER : Terrain.PLAINS));
    const sailor = nation(g, 20, 8, 'navy');
    const farmer = nation(g, 20, 22, 'industry');
    const port = buildingRegistry.get('Port')!;
    const city = buildingRegistry.get('City')!;
    expect(price(g, sailor.id, port)).toBe(360);
    expect(price(g, farmer.id, port)).toBe(450);
    expect(price(g, sailor.id, city)).toBe(price(g, farmer.id, city));
    for (const u of unitRegistry.list()) expect(unitCost(g, sailor.id, u), u.id).toBe(u.domain === 'sea' ? u.cost * 0.8 : u.cost);

    sailor.gold = farmer.gold = 1000;
    expect(buildPort(g, sailor.id, at(g, 25, 8))).toBe('ok');
    expect(buildPort(g, farmer.id, at(g, 25, 22))).toBe('ok');
    expect([sailor.gold, farmer.gold]).toEqual([640, 550]);
    expect(launch(g, sailor.id, 'Warship', at(g, 40, 8))).toBe('ok');
    expect(launch(g, farmer.id, 'Warship', at(g, 40, 22))).toBe('ok');
    expect([sailor.gold, farmer.gold]).toEqual([440, 300]);
  });

  it('fortress: bunkers defend 20 % harder', () => {
    const fortified = (doctrine: string) => {
      const g = world(40, 40);
      const f = nation(g, 20, 20, doctrine);
      const open = g.cost(at(g, 22, 20), f.id);
      build(g, f.id, 'Bunker', at(g, 20, 20));
      g.step();
      return g.cost(at(g, 22, 20), f.id) - open;
    };
    const plain = fortified('industry');
    expect(plain).toBeGreaterThan(20);
    expect(fortified('fortress') / plain).toBeCloseTo(1.2, 1);
  });

  it('expansion: the population grows 10 % faster', () => {
    const g = world(60, 30);
    const settlers = nation(g, 15, 15, 'expansion');
    const others = nation(g, 45, 15, 'industry');
    const start = settlers.troops;
    run(g, 50);
    expect((settlers.troops - start) / (others.troops - start)).toBeCloseTo(1.1, 2);
  });
});

describe('rally point and build check', () => {
  it('makes the land around the rally point costlier to take, while the point is held', () => {
    const g = world(60, 30);
    const a = nation(g, 20, 15, 'industry', 'A');
    const b = nation(g, 40, 15, 'industry', 'B');
    const near = at(g, 17, 15);
    const far = at(g, 25, 15); // ours too, but beyond the radius
    const open = [g.cost(near, a.id), g.cost(far, a.id)];
    expect(execute(g, a.id, { type: 'rally', cell: at(g, 40, 15) })).toBe('place'); // not ours
    expect(execute(g, a.id, { type: 'rally', cell: at(g, 15, 15) })).toBe('ok');
    expect(a.rally).toBe(at(g, 15, 15));
    expect(25 - 15).toBeGreaterThan(RALLY_RADIUS);
    expect(g.cost(near, a.id)).toBeGreaterThan(open[0] * 1.3);
    expect(g.cost(far, a.id)).toBe(open[1]);
    // Once the point itself has fallen, it protects nothing.
    g.setOwner(at(g, 15, 15), b.id);
    expect(g.cost(near, a.id)).toBeLessThanOrEqual(open[0] + 1);
    expect(execute(g, a.id, { type: 'rally', cell: -1 })).toBe('ok');
    expect(a.rally).toBe(-1);
  });

  it('tells in advance whether and why a building can go somewhere, without changing anything', () => {
    const g = world(60, 30, (x) => (x >= 26 ? Terrain.WATER : Terrain.PLAINS));
    const f = nation(g, 20, 15, 'industry');
    const before = [f.gold, g.buildings.length, g.hash()];
    expect(canBuild(g, f.id, 'City', at(g, 20, 15))).toBe('ok');
    expect(canBuild(g, f.id, 'City', at(g, 40, 15))).toBe('place');
    expect(canBuild(g, f.id, 'Port', at(g, 20, 15))).toBe('coast');
    expect(canBuild(g, f.id, 'Port', at(g, 25, 15))).toBe('ok');
    expect([f.gold, g.buildings.length, g.hash()]).toEqual(before);
    build(g, f.id, 'City', at(g, 20, 15));
    expect(canBuild(g, f.id, 'Factory', at(g, 21, 16))).toBe('spacing');
    f.gold = 10;
    expect(canBuild(g, f.id, 'Factory', at(g, 15, 15))).toBe('gold');
  });
});

describe('flag layers', () => {
  it('keeps the second layer, emblem place and size, and leaves them out of older flags', () => {
    const flag = { layout: 'nordic', colors: ['#003399', '#ffcc00', '#ffffff'], overlay: 'canton', overlayColor: '#C8102E', emblem: 'sun', emblemColor: '#ffd45e', emblemPlace: 'canton', emblemSize: 'l' };
    expect(sanitizeNation({ flag }).flag).toMatchObject({ layout: 'nordic', overlay: 'canton', overlayColor: '#c8102e', emblem: 'sun', emblemPlace: 'canton', emblemSize: 'l' });
    const old = sanitizeNation({ flag: { layout: 'triH', colors: ['#000000', '#ffffff', '#ff0000'], emblem: 'star', emblemColor: '#ffffff' } }).flag;
    expect(old).not.toHaveProperty('overlay');
    expect(old).not.toHaveProperty('emblemPlace');
  });
  it('turns unknown values from other players into defaults', () => {
    const f = sanitizeNation({ flag: { layout: 'swastika', overlay: 'skull', overlayColor: 'red', emblem: 'x', emblemPlace: 'moon', emblemSize: 'xxl' } }).flag;
    expect(f).toMatchObject({ layout: DEFAULT_NATION.flag.layout, overlay: 'none', overlayColor: '#12264d', emblem: DEFAULT_NATION.flag.emblem, emblemPlace: 'center', emblemSize: 'm' });
  });
});

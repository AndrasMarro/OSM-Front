import { describe, expect, it } from 'vitest';
import { buildingRegistry, price } from '../core/buildings';
import type { CommandResult } from '../core/commands';
import { DEFAULT_RULES, Game, NEUTRAL } from '../core/game';
import { DEFAULT_NATION, sanitizeNation, type NationProfile } from '../core/nation';
import { Terrain } from '../core/terrain';
import { Lockstep, SPEEDS, type PlayerCommand } from './lockstep';
import type { Handler, Transport } from './transport';

/** An in-memory network: messages are cloned like on a wire and delivered at once. */
function hub() {
  const nodes = new Map<string, Map<string, Handler>>();
  return (id: string): Transport => {
    const handlers = new Map<string, Handler>();
    nodes.set(id, handlers);
    return {
      kind: 'local',
      selfId: id,
      peers: () => [...nodes.keys()].filter((k) => k !== id),
      send: (type, data, to, metadata) => {
        for (const [peer, theirs] of nodes) if (peer !== id && (!to || to === peer)) theirs.get(type)?.(structuredClone(data), id, metadata);
      },
      on: (type, handler) => void handlers.set(type, handler),
      onJoin: () => {},
      onLeave: () => {},
      leave: () => void nodes.delete(id),
    };
  };
}

/** A player's nation with the given name; everything else as given or default. */
const nation = (name: string, rest: Partial<NationProfile> = {}) => sanitizeNation({ name, ...rest });

const W = 90;
const H = 60;
const at = (x: number, y: number) => y * W + x;

/** Every peer builds the same world from the same terrain and seed, AI factions included. */
function newGame(): Game {
  const terrain = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) terrain[y * W + x] = x % 29 === 0 && y % 9 !== 0 ? Terrain.WATER : (x + y) % 13 === 0 ? Terrain.FOREST : Terrain.PLAINS;
  // House rules travel with the game: extra start gold pays for the city below.
  const g = new Game(W, H, terrain, { seed: 11, rules: { ...DEFAULT_RULES, startGold: 500 } });
  for (let i = 0; i < 3; i++) g.addFaction({ name: `N${i}`, type: 'AI_NATION' }, at(15 + i * 30, 45));
  for (let i = 0; i < 4; i++) g.addFaction({ name: `T${i}`, type: 'AI_TRIBE', elite: i === 0 }, at(10 + i * 20, 30));
  return g;
}

function room() {
  const join = hub();
  const net = { host: join('host'), ann: join('ann'), bob: join('bob') };
  const host = new Lockstep(newGame(), net.host);
  const ann = new Lockstep(newGame(), net.ann, 'host');
  const bob = new Lockstep(newGame(), net.bob, 'host');
  const all = [host, ann, bob];
  /** The host closes `n` turns of one tick each; the clients play what arrives. */
  const play = (n: number) => {
    for (let i = 0; i < n; i++) {
      host.turn(1);
      ann.pump(Infinity);
      bob.pump(Infinity);
    }
  };
  return { net, host, ann, bob, all, play };
}

describe('lockstep', () => {
  it('keeps three peers in the same game, tick for tick', () => {
    const { host, ann, bob, all, play } = room();
    host.issue({ type: 'spawn', cell: at(40, 10), nation: nation('Hanna') });
    ann.issue({ type: 'spawn', cell: at(10, 10), nation: nation('Ann') });
    bob.issue({ type: 'spawn', cell: at(75, 10), nation: nation('Bob') });
    host.turn(0); // the world stands still while players pick their start
    ann.pump(Infinity);
    bob.pump(Infinity);
    for (const peer of all) {
      expect(peer.game.tick).toBe(0);
      expect([...peer.players]).toEqual([...host.players]);
      expect(peer.me?.name).toBe(peer === host ? 'Hanna' : peer === ann ? 'Ann' : 'Bob');
    }

    for (let round = 0; round < 12; round++) {
      host.issue({ type: 'attack', target: NEUTRAL, percent: 40 });
      ann.issue({ type: 'attack', target: NEUTRAL, percent: 60 });
      bob.issue({ type: 'build', def: round % 2 ? 'City' : 'Bunker', cell: at(75 + (round % 3) * 3 - 3, 10 + (round % 4) * 3 - 4) });
      if (round === 6) ann.issue({ type: 'propose', to: bob.me!.id, treaty: 'Alliance' });
      if (round === 7) bob.issue({ type: 'accept', from: ann.me!.id, treaty: 'Alliance' });
      play(50);
    }

    expect(host.game.tick).toBe(600);
    for (const peer of [ann, bob]) {
      expect(peer.desynced).toBe(false);
      expect(peer.game.tick).toBe(600);
      expect(peer.game.hash()).toBe(host.game.hash());
      expect(peer.game.owner).toEqual(host.game.owner);
      expect(peer.game.buildings.map((b) => [b.def.id, b.owner, b.cell])).toEqual(host.game.buildings.map((b) => [b.def.id, b.owner, b.cell]));
    }
    // ...and it was a real game: the players grew, built and allied.
    expect(host.me!.cells).toBeGreaterThan(200);
    expect(host.game.buildings.some((b) => b.owner === bob.me!.id)).toBe(true);
    expect(host.game.diplo.allied(ann.me!.id, bob.me!.id)).toBe(true);
  });

  it('gives every peer the same picture of a player-made nation', () => {
    const { host, ann, bob, all, play } = room();
    const custom: NationProfile = {
      name: 'Hansebund',
      ruler: 'Ann die Kühne',
      primary: '#c81e3a',
      secondary: '#101820',
      flag: { layout: 'cross', colors: ['#c81e3a', '#ffffff', '#101820'], emblem: 'anchor', emblemColor: '#ffd45e' },
      doctrine: 'navy',
    };
    ann.issue({ type: 'spawn', cell: at(10, 10), nation: custom });
    // Bob's client sends rubbish: every peer must repair it the same way.
    bob.issue({ type: 'spawn', cell: at(75, 10), nation: { name: '   ', primary: 'red', flag: { layout: 'swirl', colors: [1, 2] }, doctrine: 'cheat', gold: 1e9 } as never });
    host.issue({ type: 'spawn', cell: at(40, 10), nation: undefined as never });
    play(1);
    for (const peer of all) {
      const a = peer.game.factions[ann.me!.id];
      expect(a.name).toBe('Hansebund');
      expect(a.nation).toEqual(custom);
      expect(a.bonus.navalDiscountPct).toBe(20);
      const b = peer.game.factions[bob.me!.id];
      expect(b.nation).toEqual(sanitizeNation({}));
      expect(b.name).toBe('Meine Nation');
      expect(b.gold).toBe(peer.game.factions[ann.me!.id].gold);
      expect(peer.game.factions[host.me!.id].nation).toEqual(sanitizeNation({}));
    }
    // The doctrine is part of the simulation: the same discount, and the same game, on every machine.
    ann.issue({ type: 'build', def: 'City', cell: at(10, 10) });
    ann.issue({ type: 'rally', cell: at(10, 10) });
    play(100);
    for (const peer of all) {
      expect(price(peer.game, ann.me!.id, buildingRegistry.get('Port')!)).toBe(360);
      expect(peer.game.factions[ann.me!.id].rally).toBe(at(10, 10));
      expect(peer.game.buildings.filter((b) => b.owner === ann.me!.id).length).toBe(1);
    }
    for (const peer of [ann, bob]) {
      expect(peer.desynced).toBe(false);
      expect(peer.game.hash()).toBe(host.game.hash());
    }
  });

  it('reports the outcome of a command to the player who gave it, in order', () => {
    const { host, ann, bob, play } = room();
    const seen: Record<string, [string, CommandResult][]> = { host: [], ann: [], bob: [] };
    for (const [name, peer] of Object.entries({ host, ann, bob })) peer.onResult = (cmd, result) => seen[name].push([cmd.type, result]);
    ann.issue({ type: 'attack', target: NEUTRAL, percent: 50 }); // before spawning: nobody to act for
    ann.issue({ type: 'spawn', cell: at(10, 10), nation: nation('Ann') });
    ann.issue({ type: 'spawn', cell: at(50, 10), nation: nation('Ann again') });
    ann.issue({ type: 'build', def: 'Port', cell: at(10, 10) });
    bob.issue({ type: 'spawn', cell: W * H + 5, nation: nation('Bob') }); // off the map
    play(1);
    expect(seen.ann).toEqual([
      ['attack', 'refused'],
      ['spawn', 'ok'],
      ['spawn', 'refused'],
      ['build', 'coast'],
    ]);
    expect(seen.bob).toEqual([['spawn', 'refused']]);
    expect(seen.host).toEqual([]);
    expect(host.players.size).toBe(1);
  });

  it('lets nobody but the host write the timeline, and nobody act for somebody else', () => {
    const { net, host, ann, bob, all, play } = room();
    ann.issue({ type: 'spawn', cell: at(10, 10), nation: nation('Ann') });
    bob.issue({ type: 'spawn', cell: at(75, 10), nation: nation('Bob') });
    play(5);
    // Bob forges a turn that hands him Ann's commands, and floods the host with junk.
    net.bob.send('turn', { n: 5, steps: 3, cmds: [['ann', { type: 'aid', to: bob.me!.id, gold: 300, troopsPct: 100 }]] });
    for (const junk of [null, 7, 'x', [], { type: 'spawn' }, { type: 'attack', target: {}, percent: [] }]) bob.issue(junk as unknown as PlayerCommand);
    for (let i = 0; i < 500; i++) bob.issue({ type: 'attack', target: NEUTRAL, percent: 1 });
    const troops = ann.me!.troops;
    play(20);
    for (const peer of all) {
      expect(peer.desynced).toBe(false);
      expect(peer.game.tick).toBe(25);
      expect(peer.game.hash()).toBe(host.game.hash());
    }
    expect(ann.me!.troops).toBeGreaterThanOrEqual(troops);
    expect(bob.me!.cells).toBeGreaterThan(81); // his own orders still count, the flood beyond the limit does not
  });

  it('notices when a peer has drifted away from the host', () => {
    const { host, ann, bob, play } = room();
    ann.issue({ type: 'spawn', cell: at(10, 10), nation: nation('Ann') });
    play(60);
    expect(ann.desynced).toBe(false);
    ann.me!.troops += 500; // a cheat, or a bug
    play(60);
    expect(ann.desynced).toBe(true);
    expect(ann.game.tick).toBeLessThan(host.game.tick); // it stops rather than play on in a different world
    expect(bob.desynced).toBe(false);
    expect(bob.game.hash()).toBe(host.game.hash());
  });

  it('waits for a missing turn instead of playing on', () => {
    const { net, host, bob, play } = room();
    play(3);
    net.host.send('turn', { n: 7, steps: 1, cmds: [] }, 'bob');
    bob.pump(Infinity);
    expect(bob.desynced).toBe(false);
    expect(bob.game.tick).toBe(3);
    expect(bob.behind).toBe(1);
    expect(host.desynced).toBe(false);
  });

  it('drops turns it already played when the relay replays the log', () => {
    const { net, host, bob } = room();
    const log: unknown[] = [];
    const real = net.host.send;
    net.host.send = (type, data, to, meta) => (type === 'turn' && log.push(structuredClone(data)), real(type, data, to, meta));
    for (let i = 0; i < 20; i++) host.turn(1);
    bob.pump(Infinity);
    expect(bob.game.tick).toBe(20);
    for (const t of [...log]) real('turn', t, 'bob'); // the whole log again
    for (let i = 0; i < 5; i++) host.turn(1);
    bob.pump(Infinity);
    expect(bob.desynced).toBe(false);
    expect(bob.game.tick).toBe(25);
    expect(bob.game.hash()).toBe(host.game.hash());
  });

  it('puts turns that arrive out of order into order, and a fresh client plays the whole log', () => {
    const { net, host, bob } = room();
    const log: unknown[] = [];
    const real = net.host.send;
    net.host.send = (type, data, to, meta) => (type === 'turn' && log.push(structuredClone(data)), real(type, data, to, meta));
    for (let i = 0; i < 30; i++) host.turn(1);
    const late = new Lockstep(newGame(), net.bob, 'host'); // a reloaded page: same peer, no game yet
    for (const t of [...log].reverse()) net.host.send('turn', t, 'bob');
    for (const t of log.slice(0, 5)) net.host.send('turn', t, 'bob'); // and some twice
    late.pump(Infinity);
    expect(late.desynced).toBe(false);
    expect(late.game.tick).toBe(30);
    expect(late.game.hash()).toBe(host.game.hash());
    expect(bob.game.tick).toBe(0);
  });

  it('plays catch-up turns within a time budget per frame', () => {
    const { host, bob } = room();
    for (let i = 0; i < 3000; i++) host.turn(1);
    expect(bob.behind).toBe(3000);
    expect(bob.pump(0)).toBe(true);
    expect(bob.game.tick).toBe(1); // at least one turn per call
    let frames = 1;
    while (bob.behind > 0) (bob.pump(1), frames++);
    expect(frames).toBeGreaterThan(1);
    expect(bob.game.tick).toBe(3000);
    expect(bob.game.hash()).toBe(host.game.hash());
  });

  it('runs a game without a network the same way', () => {
    const solo = new Lockstep(newGame());
    const results: CommandResult[] = [];
    solo.onResult = (_cmd, result) => results.push(result);
    solo.turn(0); // nothing queued: no turn
    solo.issue({ type: 'spawn', cell: at(40, 10), nation: nation('Du') });
    solo.turn(0);
    expect(solo.game.tick).toBe(0);
    solo.issue({ type: 'attack', target: NEUTRAL, percent: 100 });
    for (let i = 0; i < 100; i++) solo.turn(1);
    expect(results).toEqual(['ok', 'ok']);
    expect(solo.game.tick).toBe(100);
    expect(solo.me!.cells).toBeGreaterThan(150);
  });
});

describe('game speed', () => {
  const solo = () => new Lockstep(new Game(20, 20, new Uint8Array(400).fill(1), { seed: 1 }));
  /** Ticks the host's clock hands out over `seconds` of real time, asked every 50 ms like the page does. */
  const ticksIn = (ls: Lockstep, seconds: number) => {
    let ticks = 0;
    for (let ms = 0; ms < seconds * 1000; ms += 50) {
      const steps = ls.due(50);
      ls.turn(steps);
      ticks += steps;
    }
    return ticks;
  };

  it('offers pause, half, normal, double and fourfold speed', () => {
    expect([...SPEEDS]).toEqual([0, 0.5, 1, 2, 4]);
  });

  it.each([
    [0, 0],
    [0.5, 50],
    [1, 100],
    [2, 200],
    [4, 400],
  ])('runs the simulation at %fx: %i ticks in ten seconds', (speed, expected) => {
    const ls = solo();
    expect(ls.setSpeed(speed)).toBe(true);
    ls.turn(0); // the change travels with a turn
    expect(ls.speed).toBe(speed);
    expect(ticksIn(ls, 10)).toBe(expected);
    expect(ls.game.tick).toBe(expected);
  });

  it('starts at normal speed and refuses speeds that are not on the list', () => {
    const ls = solo();
    expect(ls.speed).toBe(1);
    expect(ls.setSpeed(3)).toBe(false);
    expect(ls.setSpeed(-1)).toBe(false);
    ls.turn(0);
    expect(ls.speed).toBe(1);
  });

  it('lets a player pick the start while paused at the beginning, and resumes without a jump', () => {
    const ls = solo();
    ls.setSpeed(0);
    ls.turn(0);
    ls.issue({ type: 'spawn', cell: 210, nation: DEFAULT_NATION });
    expect(ls.turn(ls.due(5000))).toBe(true);
    expect(ls.me).not.toBeNull();
    expect(ls.game.tick).toBe(0);
    ls.setSpeed(1);
    ls.turn(0);
    expect(ls.due(100)).toBe(1); // the five paused seconds are not owed
  });

  it('refuses every move while paused and takes them again after resuming, in the cell war', () => {
    const ls = solo();
    const results: CommandResult[] = [];
    ls.onResult = (_cmd, result) => results.push(result);
    ls.issue({ type: 'spawn', cell: 210, nation: DEFAULT_NATION });
    ls.turn(1);
    ls.setSpeed(0);
    ls.issue({ type: 'attack', target: NEUTRAL, percent: 50 }); // same turn as the pause: the pause comes first
    ls.turn(0);
    ls.issue({ type: 'spawn', cell: 210, nation: DEFAULT_NATION }); // the world has moved: no start either
    ls.issue(null as unknown as PlayerCommand);
    const before = ls.game.hash();
    ls.turn(0);
    expect(ls.game.hash()).toBe(before);
    expect(results).toEqual(['ok', 'paused', 'paused', 'paused']);
    ls.setSpeed(1);
    ls.issue({ type: 'attack', target: NEUTRAL, percent: 50 }); // the resuming turn executes
    ls.turn(0);
    expect(results.at(-1)).toBe('ok');
  });

  it('refuses province moves while paused', () => {
    const ls = new Lockstep(new Game(60, 40, new Uint8Array(2400).fill(Terrain.PLAINS), { seed: 1, rules: { ...DEFAULT_RULES, mode: 'provinces' } }));
    const results: CommandResult[] = [];
    ls.onResult = (_cmd, result) => results.push(result);
    ls.issue({ type: 'spawn', cell: 20 * 60 + 5, nation: DEFAULT_NATION });
    ls.turn(1);
    const own = ls.game.provinces!.provinces.find((p) => p.owner === ls.me!.id)!;
    ls.setSpeed(0);
    ls.turn(0);
    ls.issue({ type: 'place', province: own.id, amount: 2 });
    ls.turn(0);
    expect(own.troops).toBe(5);
    ls.setSpeed(2);
    ls.issue({ type: 'place', province: own.id, amount: 2 });
    ls.turn(0);
    expect(own.troops).toBe(7);
    expect(results).toEqual(['ok', 'paused', 'ok']);
  });

  it('keeps two peers in step over a game in turns', () => {
    const join = hub();
    const net = { host: join('host'), ann: join('ann') };
    const rules = { ...DEFAULT_RULES, mode: 'provinces' as const, turns: true, turnSeconds: 30 };
    const make = () => {
      const g = new Game(60, 40, new Uint8Array(2400).fill(Terrain.PLAINS), { seed: 3, rules });
      g.addFaction({ name: 'KI', type: 'AI_NATION' }, 20 * 60 + 50);
      return g;
    };
    const host = new Lockstep(make(), net.host);
    const ann = new Lockstep(make(), net.ann, 'host');
    const play = (n: number) => {
      for (let i = 0; i < n; i++) {
        host.turn(1);
        ann.pump(Infinity);
      }
    };
    ann.issue({ type: 'spawn', cell: 20 * 60 + 5, nation: nation('Ann') });
    play(1);
    for (let round = 0; round < 6; round++) {
      const own = host.game.provinces!.provinces.find((p) => p.owner === ann.me!.id)!;
      ann.issue({ type: 'place', province: own.id, amount: 100 });
      for (const to of own.neighbors) ann.issue({ type: 'strike', from: own.id, to, amount: 1 });
      ann.issue({ type: 'proceed', end: true });
      play(100);
    }
    expect(host.game.turn!.round).toBeGreaterThan(3);
    expect(ann.desynced).toBe(false);
    expect(ann.game.turn).toEqual(host.game.turn);
    expect(ann.game.hash()).toBe(host.game.hash());
  });

  it('catches up after a stall by no more than one full turn', () => {
    const ls = solo();
    expect(ls.due(60_000)).toBe(10);
  });
});

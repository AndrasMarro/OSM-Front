import { describe, expect, it } from 'vitest';
import { execute } from './commands';
import { AI_STEP_TICKS, DEFAULT_RULES, Game, normalizeRules, type Rules } from './game';
import { reachable, reinforcement, setProvinceOwner, turnOf, turnTicksLeft, type Province } from './provinces';
import { Terrain } from './terrain';
import { at, human, run, world } from './testkit';

const plains = (rules: Partial<Rules> = {}, seed = 1) => world(60, 40, () => Terrain.PLAINS, seed, { mode: 'provinces', turns: true, ...rules });
const pm = (g: Game) => g.provinces!;
const ownedBy = (g: Game, id: number) => pm(g).provinces.filter((p) => p.owner === id);
const neutralNext = (g: Game, p: Province) => p.neighbors.map((m) => pm(g).provinces[m]).find((q) => q.owner === 0)!;
const ai = (g: Game, x: number, y: number, name: string) => g.addFaction({ name, type: 'AI_NATION' }, at(g, x, y))!;

/** Two neutral provinces in a row off `home`, the second not touching it. */
function chain(g: Game, home: Province): [Province, Province] {
  for (const m of home.neighbors) {
    const far = pm(g).provinces[m].neighbors.find((n) => n !== home.id && !home.neighbors.includes(n) && pm(g).provinces[n].owner === 0);
    if (pm(g).provinces[m].owner === 0 && far !== undefined) return [pm(g).provinces[m], pm(g).provinces[far]];
  }
  throw new Error('no chain');
}

/** A human, one tick in: it is their turn. */
function opened(rules: Partial<Rules> = {}) {
  const g = plains(rules);
  const a = human(g, 5, 20, 'A');
  run(g, 1);
  return { g, a, home: ownedBy(g, a.id)[0] };
}

describe('turn rules', () => {
  it('are off unless asked for, and the time limit is clamped', () => {
    expect(normalizeRules(DEFAULT_RULES)).toMatchObject({ turns: false, turnSeconds: 0 });
    const limit = (turnSeconds: number) => normalizeRules({ ...DEFAULT_RULES, turnSeconds }).turnSeconds;
    expect([0, -5, NaN, 1, 90, 1000].map(limit)).toEqual([0, 0, 0, 30, 90, 300]);
  });

  it('have no turn state outside classic mode, where proceed is disabled', () => {
    const g = plains({ turns: false });
    const a = human(g, 5, 20);
    run(g, 5);
    expect(g.turn).toBeNull();
    expect(turnTicksLeft(g)).toBeNull();
    expect(execute(g, a.id, { type: 'proceed', end: true })).toBe('disabled');
    const cells = world(20, 20, () => Terrain.PLAINS, 1, { turns: true });
    const b = human(cells, 5, 5);
    run(cells, 5);
    expect(cells.turn).toBeNull();
    expect(execute(cells, b.id, { type: 'proceed', end: true })).toBe('disabled');
  });
});

describe('exact amounts', () => {
  it('sends what was asked for, at most all but one', () => {
    const g = plains({ turns: false });
    const a = human(g, 5, 20);
    const home = ownedBy(g, a.id)[0];
    const next = neutralNext(g, home);
    setProvinceOwner(g, next, a.id);
    next.troops = 1;
    home.troops = 10;
    expect(execute(g, a.id, { type: 'shift', from: home.id, to: next.id, amount: 3 })).toBe('ok');
    expect([home.troops, next.troops]).toEqual([7, 4]);
    expect(execute(g, a.id, { type: 'shift', from: home.id, to: next.id, amount: 1e9 })).toBe('ok');
    expect([home.troops, next.troops]).toEqual([1, 10]);
    expect(execute(g, a.id, { type: 'shift', from: home.id, to: next.id, amount: 1 })).toBe('troops');
    for (const amount of [0, 1.5, 2e9, NaN, '3', undefined]) {
      expect(execute(g, a.id, { type: 'shift', from: next.id, to: home.id, amount: amount as number })).toBe('refused');
    }
    const target = neutralNext(g, next);
    expect(execute(g, a.id, { type: 'strike', from: next.id, to: target.id, amount: 4 })).toBe('ok');
    expect(g.events.find((e) => e.type === 'battle')!.attack).toBe(4);
  });
});

describe('a turn', () => {
  it('waits for a player, then walks through place, attack and shift', () => {
    const g = plains();
    const bot = ai(g, 50, 20, 'KI');
    run(g, 100);
    expect(g.turn).toBeNull();
    expect(bot.reserve).toBe(3);
    const a = human(g, 5, 20, 'A');
    const home = ownedBy(g, a.id)[0];
    expect(execute(g, a.id, { type: 'place', province: home.id, amount: 1 })).toBe('turn'); // not begun yet
    run(g, 1);
    expect(turnOf(g)).toBe(a);
    expect(g.turn).toEqual({ faction: a.id, phase: 'place', round: 1, endsAt: 0 });
    expect(a.reserve).toBe(3); // no extra income in the first turn

    const next = neutralNext(g, home);
    expect(execute(g, a.id, { type: 'strike', from: home.id, to: next.id, amount: 1 })).toBe('phase');
    expect(execute(g, a.id, { type: 'shift', from: home.id, to: next.id, amount: 1 })).toBe('phase');
    expect(execute(g, a.id, { type: 'place', province: home.id, amount: 2 })).toBe('ok');
    expect(g.turn!.phase).toBe('place');
    expect(execute(g, a.id, { type: 'place', province: home.id, amount: 1 })).toBe('ok');
    expect(g.turn!.phase).toBe('attack');
    expect(execute(g, a.id, { type: 'place', province: home.id, amount: 1 })).toBe('phase');

    home.troops = 100;
    next.troops = 1;
    expect(execute(g, a.id, { type: 'strike', from: home.id, to: next.id, amount: 50 })).toBe('ok');
    expect(next.owner).toBe(a.id);
    expect(execute(g, a.id, { type: 'proceed', end: false })).toBe('ok');
    expect(g.turn!.phase).toBe('shift');
    expect(execute(g, a.id, { type: 'strike', from: home.id, to: next.id, amount: 1 })).toBe('phase');
    expect(execute(g, a.id, { type: 'shift', from: home.id, to: next.id, amount: 5 })).toBe('ok');
    expect(turnOf(g)).toBe(bot);
    expect(g.turn!.round).toBe(2); // the order wrapped to the lower id
  });

  it('shifts to any province connected through own land, in real time to every own one', () => {
    const { g, a, home } = opened();
    const [mid, far] = chain(g, home);
    setProvinceOwner(g, far, a.id);
    expect(reachable(g, a.id, home.id)).toEqual([]);
    setProvinceOwner(g, mid, a.id);
    expect(reachable(g, a.id, home.id).sort()).toEqual([mid.id, far.id].sort());
    expect(reachable(g, a.id + 1, home.id)).toEqual([]);
    execute(g, a.id, { type: 'proceed', end: false });
    execute(g, a.id, { type: 'proceed', end: false });
    home.troops = 10;
    const before = far.troops;
    expect(execute(g, a.id, { type: 'shift', from: home.id, to: far.id, amount: 4 })).toBe('ok');
    expect(far.troops).toBe(before + 4);

    const real = plains({ turns: false });
    const b = human(real, 5, 20);
    const first = ownedBy(real, b.id)[0];
    const [two, three] = chain(real, first);
    for (const p of [two, three]) setProvinceOwner(real, p, b.id);
    // In real time troops march from anywhere to anywhere, even without a way through own land.
    setProvinceOwner(real, two, 0);
    expect(reachable(real, b.id, first.id)).toContain(three.id);
    expect(reachable(real, b.id, first.id)).not.toContain(two.id);
    expect(execute(real, b.id, { type: 'shift', from: first.id, to: three.id, amount: 1 })).toBe('ok');
    expect(execute(real, b.id, { type: 'shift', from: first.id, to: two.id, amount: 1 })).toBe('place');
  });

  it('keeps unplaced reserve, pays the next turn, and refuses the others meanwhile but not their diplomacy', () => {
    const g = plains();
    const a = human(g, 5, 20, 'A');
    const b = human(g, 50, 20, 'B');
    run(g, 1);
    expect(execute(g, b.id, { type: 'place', province: ownedBy(g, b.id)[0].id, amount: 1 })).toBe('turn');
    expect(execute(g, b.id, { type: 'proceed', end: true })).toBe('turn');
    expect(execute(g, b.id, { type: 'embargo', to: a.id, on: true })).toBe('ok');
    expect(execute(g, a.id, { type: 'proceed', end: 1 as never })).toBe('refused');
    expect(execute(g, a.id, { type: 'proceed', end: true })).toBe('ok');
    expect(turnOf(g)).toBe(b);
    run(g, 700); // a player without a limit may take all the time, and no real-time reinforcement comes
    expect([a.reserve, b.reserve]).toEqual([3, 3]);
    execute(g, b.id, { type: 'proceed', end: true });
    expect(g.turn).toMatchObject({ faction: a.id, round: 2, phase: 'place' });
    expect(a.reserve).toBe(3 + reinforcement(g, a.id));
    run(g, 1);
    expect(a.troops).toBe(5 + a.reserve);
  });

  it('ends when its time is up', () => {
    const g = plains({ turnSeconds: 30 });
    const a = human(g, 5, 20, 'A');
    const b = human(g, 50, 20, 'B');
    run(g, 1);
    expect(turnTicksLeft(g)).toBe(300);
    run(g, 299);
    expect(turnOf(g)).toBe(a);
    expect(turnTicksLeft(g)).toBe(1);
    run(g, 1);
    expect(turnOf(g)).toBe(b);
    expect(turnTicksLeft(g)).toBe(300);
  });

  it('takes a late joiner into the order and skips a fallen nation, also the one whose turn it is', () => {
    const { g, a } = opened();
    const b = human(g, 50, 20, 'B');
    const c = human(g, 30, 5, 'C');
    execute(g, a.id, { type: 'proceed', end: true });
    expect(turnOf(g)).toBe(b);
    expect(b.reserve).toBe(3);
    setProvinceOwner(g, ownedBy(g, c.id)[0], a.id);
    expect(c.alive).toBe(false);
    execute(g, b.id, { type: 'proceed', end: true });
    expect(g.turn).toMatchObject({ faction: a.id, round: 2 });
    for (const p of ownedBy(g, a.id)) setProvinceOwner(g, p, b.id);
    run(g, 1);
    expect(turnOf(g)).toBe(b);
  });
});

describe('the AI in turns', () => {
  it('acts one step at a time and leaves a player alone for the first rounds', () => {
    const g = plains();
    const bot = ai(g, 50, 20, 'KI');
    const a = human(g, 5, 20, 'A');
    run(g, 1);
    execute(g, a.id, { type: 'proceed', end: true });
    let strikes = 0;
    while (turnOf(g) === bot) {
      const before = g.events.filter((e) => e.type === 'battle').length;
      run(g, 1);
      const made = g.events.filter((e) => e.type === 'battle').length - before;
      expect(made).toBeLessThanOrEqual(1);
      strikes += made;
      expect(g.tick).toBeLessThan(50 * AI_STEP_TICKS);
    }
    expect(strikes).toBeGreaterThan(0);
  });

  it('plays many rounds among itself without ever stalling, and ends the game', () => {
    const g = plains({ victoryPct: 50 }, 5);
    const bots = [ai(g, 8, 20, 'West'), ai(g, 52, 20, 'Ost'), ai(g, 30, 5, 'Nord')];
    const a = human(g, 30, 35, 'A');
    run(g, 1);
    for (const p of ownedBy(g, a.id)) setProvinceOwner(g, p, 0); // the player falls at once
    let seen = '';
    let since = 0;
    for (let i = 0; i < 100_000 && !g.result; i++) {
      run(g, 1);
      const now = `${g.turn!.faction}/${g.turn!.round}`;
      if (now === seen) expect(++since).toBeLessThanOrEqual(42 * AI_STEP_TICKS);
      else [seen, since] = [now, 0];
    }
    expect(g.result).not.toBeNull();
    expect(g.turn!.round).toBeGreaterThan(3);
    expect(bots.map((b) => b.id)).toContain(g.result!.winners[0]);
    for (const p of pm(g).provinces) for (const c of p.cells) expect(g.owner[c]).toBe(p.owner);
  });
});

describe('desync check', () => {
  it('notices moved troops, reserves and the turn', () => {
    const { g, a, home } = opened();
    const next = neutralNext(g, home);
    const differs = (change: () => void) => {
      const before = g.hash();
      change();
      expect(g.hash()).not.toBe(before);
    };
    differs(() => (home.troops--, next.troops++));
    differs(() => a.reserve++);
    differs(() => (g.turn!.phase = 'attack'));
    differs(() => g.turn!.round++);
  });
});

import { describe, expect, it } from 'vitest';
import { afterStrike, amountOf, boardClick, parseAmount, percentText, regionStatus, roundOdds, stepAmount, strikeOdds, type BoardState, type Tile } from './board';

/** A row 0-1-2-3: two own provinces, one foreign, one free. */
const tiles = (): Tile[] => [
  { owner: 1, troops: 7, neighbors: [1] },
  { owner: 1, troops: 4, neighbors: [0, 2] },
  { owner: 2, troops: 3, neighbors: [1, 3] },
  { owner: 0, troops: 1, neighbors: [2] },
];
const state = (over: Partial<BoardState> = {}): BoardState => {
  const t = over.tiles ?? tiles();
  return { tiles: t, me: 1, selected: -1, moving: false, reserve: 0, phase: null, myTurn: false, hostile: () => true, reachable: (from) => [0, 1].filter((n) => n !== from), amount: 'all', ...over };
};

describe('amount', () => {
  it('resolves the choice against what is possible', () => {
    expect([amountOf('one', 6), amountOf('half', 7), amountOf('all', 6), amountOf(4, 2), amountOf('all', 0)]).toEqual([1, 4, 6, 2, 0]);
    expect([parseAmount('half'), parseAmount('5'), parseAmount('-1'), parseAmount(null)]).toEqual(['half', 5, 'all', 'all']);
    expect([stepAmount('all', -1, 6), stepAmount('all', 5, 6), stepAmount('one', -5, 6), stepAmount('all', 1, 0)]).toEqual([5, 6, 1, 1]);
  });
});

describe('board click', () => {
  it('selects an own province even when it neighbours the selected one', () => {
    expect(boardClick(state({ selected: 0, reserve: 3 }), 1)).toEqual({ selected: 1, moving: false, target: -1 });
  });
  it('puts reserve on the selected province; without one, or while moving, it stays selected', () => {
    expect(boardClick(state({ selected: 0, reserve: 3, amount: 2 }), 0).order).toEqual({ type: 'place', province: 0, amount: 2 });
    expect(boardClick(state({ selected: 0 }), 0)).toEqual({ selected: 0, moving: false, target: -1 });
    expect(boardClick(state({ selected: 0, reserve: 6, moving: true }), 0)).toEqual({ selected: 0, moving: false, target: -1 });
  });
  it('places at once in the classic place step', () => {
    expect(boardClick(state({ phase: 'place', myTurn: true, reserve: 3 }), 1)).toEqual({ selected: 1, moving: false, target: -1, order: { type: 'place', province: 1, amount: 3 } });
  });
  it('strikes a neighbour of the selected province', () => {
    expect(boardClick(state({ selected: 1 }), 2).order).toEqual({ type: 'strike', from: 1, to: 2, amount: 3 });
  });
  it('marks a target and its best neighbour first, a second click strikes', () => {
    const first = boardClick(state({ selected: 0 }), 2);
    expect(first).toEqual({ selected: 1, moving: false, target: 2 });
    expect(boardClick(state({ selected: first.selected }), 2).order?.type).toBe('strike');
  });
  it('says why nothing can attack', () => {
    expect(boardClick(state(), 3).refusal).toBe('far');
    const weak = tiles();
    weak[1].troops = 1;
    expect(boardClick(state({ tiles: weak }), 2).refusal).toBe('weak');
    expect(boardClick(state({ selected: 1, hostile: () => false }), 2).refusal).toBe('treaty');
    expect(boardClick(state({ phase: 'attack', myTurn: false }), 2).refusal).toBe('turn');
    expect(boardClick(state({ phase: 'place', myTurn: true }), 2).refusal).toBe('place-first');
  });
  it('moves while the action is on, and selects in the classic last step', () => {
    expect(boardClick(state({ selected: 0, moving: true, amount: 'half' }), 1)).toEqual({ selected: 1, moving: false, target: -1, order: { type: 'shift', from: 0, to: 1, amount: 3 } });
    expect(boardClick(state({ phase: 'shift', myTurn: true }), 0)).toEqual({ selected: 0, moving: true, target: -1 });
  });
  it('deselects on water', () => {
    expect(boardClick(state({ selected: 0 }), -1).selected).toBe(-1);
  });
  it('follows a conquest once the attacker cannot go on', () => {
    const t = tiles();
    t[1].troops = 1;
    t[2].owner = 1;
    expect(afterStrike(t, 1, 1, 1, 2)).toBe(2);
    expect(afterStrike(t, 1, 0, 1, 2)).toBe(0);
  });
});

describe('odds', () => {
  it('matches the known dice values', () => {
    expect(strikeOdds(1, 1)).toBeCloseTo(15 / 36, 12);
    const [none, split, both] = roundOdds(3, 2);
    expect(both).toBeCloseTo(2890 / 7776, 12);
    expect(split).toBeCloseTo(2611 / 7776, 12);
    expect(none).toBeCloseTo(2275 / 7776, 12);
  });
  it('covers large armies', () => {
    expect(strikeOdds(200, 200)).toBeGreaterThan(0.5);
    expect(strikeOdds(200, 200)).toBeLessThan(1);
    expect(strikeOdds(3, 0)).toBe(1);
    expect(percentText(strikeOdds(200, 1))).toBe('>99 %');
  });
});

describe('region status', () => {
  it('groups the owners and names the leader', () => {
    expect(regionStatus([2, 0, 1, 2, 2], 1)).toEqual({ holder: 0, leader: 2, count: 3, squares: [2, 2, 2, 1, 0] });
    expect(regionStatus([3, 3], 1).holder).toBe(3);
    expect(regionStatus([0, 0], 1)).toMatchObject({ holder: 0, leader: 0 });
    expect(regionStatus([2, 1], 1).leader).toBe(1);
  });
});

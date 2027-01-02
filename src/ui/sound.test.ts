import { describe, expect, it } from 'vitest';
import { findOnset, pickVariation, play, played, soundFiles, tooSoon, worn, type Sound } from './sound';

// Listing every name in a Record makes the compiler complain when one is added to the type but not here.
const ALL: Record<Sound, true> = {
  click: true, order: true, refuse: true, build: true, attack: true, explosion: true, hit: true, nuke: true,
  intercept: true, landing: true, salvo: true, alarm: true, offer: true, victory: true, defeat: true, battle: true,
  capital: true, conquer: true, sell: true, upgrade: true, reward: true, invite: true, mirv: true, dice: true, place: true,
};

describe('sound', () => {
  it('has a file for every effect and no stray files', () => {
    expect(Object.keys(soundFiles).sort()).toEqual(Object.keys(ALL).sort());
    for (const name of ['explosion', 'hit', 'salvo', 'battle', 'dice', 'place', 'build'] as Sound[]) {
      expect(soundFiles[name]!.length, name).toBeGreaterThan(1);
    }
  });

  it('can be used without an AudioContext', () => {
    play('click');
    play('click');
    expect(played).toEqual(['click']);
  });

  it('keeps a gap between two of the same', () => {
    expect(tooSoon('hit', undefined, 0)).toBe(false);
    expect(tooSoon('click', 1000, 1069)).toBe(true);
    expect(tooSoon('click', 1000, 1070)).toBe(false);
    expect(tooSoon('salvo', 1000, 1800)).toBe(true);
  });

  it('grows quieter with every repetition, but stays audible', () => {
    expect([0, 1, 2, 30].map(worn)).toEqual([1, 0.8, 0.8 ** 2, 0.33]);
  });

  it('never picks the same variation twice in a row', () => {
    for (const count of [2, 3]) {
      for (let previous = 0; previous < count; previous++) {
        const seen = new Set([0, 0.34, 0.5, 0.67, 0.999].map((r) => pickVariation(count, previous, r)));
        expect(seen.has(previous)).toBe(false);
        expect(seen.size).toBe(count - 1);
      }
    }
    expect(pickVariation(1, 0, 0.9)).toBe(0);
  });

  it('finds where the sound starts', () => {
    const data = new Float32Array(1000);
    data[500] = -0.2;
    expect(findOnset(data, 1000)).toBeCloseTo(0.499);
    expect(findOnset(new Float32Array(10), 1000)).toBe(0);
  });
});

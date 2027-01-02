import { beforeEach, describe, expect, it } from 'vitest';
import { actionName, actionOf, bind, checkedKeys, KEY_GROUPS, keyName, keysChanged, onKeys, resetKeys } from './keys';

describe('key bindings', () => {
  beforeEach(resetKeys);

  it('gives every action a name, a place in the list and a key of its own', () => {
    const actions = KEY_GROUPS.flatMap((g) => g.actions);
    expect(new Set(actions).size).toBe(actions.length);
    expect(actions.sort()).toEqual(Object.keys(checkedKeys(null)).sort());
    for (const a of actions) expect([actionName(a).length > 1, actionOf({ key: checkedKeys(null)[a] })]).toEqual([true, a]);
  });

  it('finds the action in either case, and the arrows and the second speed keys besides', () => {
    expect(['V', 'v', ' ', 'Enter', 'ArrowUp', '.', 'Escape', 'z'].map((key) => actionOf({ key }))).toEqual(['move', 'move', 'pause', 'next', 'up', 'faster', undefined, undefined]);
  });

  it('swaps with the action that had the key, and tells whoever listens', () => {
    let told = 0;
    const stop = onKeys(() => told++);
    expect(bind('move', 'G')).toEqual({ swapped: undefined });
    expect([keyName('move'), actionOf({ key: 'v' }), keysChanged()]).toEqual(['G', undefined, true]);
    expect(bind('move', 'e')).toEqual({ swapped: 'more' });
    expect([keyName('move'), keyName('more')]).toEqual(['E', 'G']);
    // A second speed key may be taken; the speed keeps its first.
    bind('help', '.');
    expect([actionOf({ key: '.' }), actionOf({ key: '+' })]).toEqual(['help', 'faster']);
    stop();
    resetKeys();
    expect([told, keyName('move'), keysChanged()]).toEqual([3, 'V', false]);
  });

  it('refuses keys that are needed elsewhere', () => {
    for (const key of ['Escape', 'Tab', 'F5', 'ArrowUp', 'Shift', 'Dead']) expect(bind('move', key)).toBe(false);
    expect(keyName('move')).toBe('V');
  });

  it('survives broken storage', () => {
    const plain = checkedKeys(null);
    for (const raw of ['x', 3, [], { move: 5 }, { move: 'F5' }, { nothing: 'g' }, { move: 'q', help: 'q' }, { __proto__: 'g' }]) expect(checkedKeys(raw)).toEqual(plain);
    expect(checkedKeys({ move: 'g' })).toEqual({ ...plain, move: 'g' });
    // J was free when this was stored; now it has a meaning of its own.
    expect(checkedKeys({ move: 'j' })).toEqual({ ...plain, move: 'j', goals: 'v' });
  });
});

import { describe, expect, it, vi } from 'vitest';
import { isRoom } from './account';
import { meetsPeerToPeer, P2P_PREFIX, persist } from './transport';

describe('the way into a room', () => {
  it('is written in its code', () => {
    expect(meetsPeerToPeer('0i6l90')).toBe(false);
    expect(meetsPeerToPeer(`${P2P_PREFIX}0i6l90`)).toBe(true);
    expect(isRoom(`${P2P_PREFIX}0i6l90`)).toBe(true);
  });

  it('is tried again after failures, until the patience is over', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const third = persist(async () => {
      if (++calls < 3) throw new Error('name not resolved');
      return 'in';
    }, 10_000);
    await vi.runAllTimersAsync();
    expect(await third).toBe('in');
    calls = 0;
    const never = persist(async () => {
      calls++;
      throw new Error('name not resolved');
    }, 10_000).catch((e: Error) => e.message);
    await vi.runAllTimersAsync();
    expect(await never).toBe('name not resolved');
    expect(calls).toBeGreaterThan(4);
    vi.useRealTimers();
  });
});

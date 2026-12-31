import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';

/** The page's own script (index.html): it runs before the game and catches what would stop it from starting. */
const code = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';

function page(storage: () => unknown, { gl = true, menu = 0 } = {}) {
  const part = () => ({ hidden: true, textContent: '' });
  const parts: Record<string, ReturnType<typeof part>> = { '#start-error': part(), '#start-error .no-gl': part(), '#start-error .other': part(), '#start-error pre': part(), '#map-loading': { ...part(), hidden: false } };
  const win = Object.defineProperty({} as Record<string, Storage>, 'localStorage', { get: storage, configurable: true });
  Object.defineProperty(win, 'sessionStorage', { get: storage, configurable: true });
  let fail: (e: unknown) => void = () => {};
  const doc = { getElementById: () => ({ childElementCount: menu }), querySelector: (s: string) => parts[s], createElement: () => ({ addEventListener: () => {}, getContext: () => (gl ? {} : null) }) };
  new Function('window', 'document', 'addEventListener', code)(win, doc, (_: string, f: typeof fail) => (fail = f));
  return { win, parts, fail: (e: unknown) => fail(e) };
}

describe('start of the page', () => {
  it('gives the game a storage for this visit when the browser blocks it, and leaves a working one alone', () => {
    const { win } = page(() => { throw new Error('The operation is insecure.'); });
    expect(win.localStorage.getItem('a')).toBeNull();
    win.localStorage.setItem('a', 1 as unknown as string);
    expect(win.localStorage.getItem('a')).toBe('1');
    expect(win.sessionStorage.getItem('a')).toBeNull();
    win.localStorage.removeItem('a');
    expect(win.localStorage.getItem('a')).toBeNull();
    const own = { length: 0 };
    expect(page(() => own).win.localStorage).toBe(own);
  });

  it('says why the game cannot start, and stays silent once the menu is up', () => {
    const noGl = page(() => ({ length: 0 }), { gl: false });
    noGl.fail({ message: 'WebGL2 is required' });
    expect(noGl.parts['#start-error'].hidden).toBe(false);
    expect(noGl.parts['#map-loading'].hidden).toBe(true);
    expect([noGl.parts['#start-error .no-gl'].hidden, noGl.parts['#start-error .other'].hidden]).toEqual([false, true]);
    expect(noGl.parts['#start-error pre'].textContent).toContain('WebGL2 is required');

    const lost = page(() => ({ length: 0 }));
    lost.fail({ target: { src: 'https://x/assets/index.js' } });
    expect([lost.parts['#start-error .no-gl'].hidden, lost.parts['#start-error .other'].hidden]).toEqual([true, false]);
    expect(lost.parts['#start-error pre'].textContent).toContain('index.js');

    const running = page(() => ({ length: 0 }), { menu: 6 });
    running.fail({ message: 'later' });
    expect(running.parts['#start-error'].hidden).toBe(true);
  });
});

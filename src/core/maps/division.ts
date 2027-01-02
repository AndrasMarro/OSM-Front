/**
 * A board cut ahead of time along real borders (scripts/build-boards.mjs): which province every cell belongs to, water
 * included, so that a coast drawn a little differently still finds its province. Plain data: the host sends it along.
 */
export interface Division {
  width: number;
  height: number;
  /** Name and region of every province. */
  provinces: [name: string, region: number][];
  regions: string[];
  /** Ways over the sea beyond those between near coasts. */
  sea?: [number, number][];
  /** The cells row by row, as runs: a digit for the province, then the length in base 32, lowest digits first. */
  cells: string;
}

/** 64 digits: a province is one of them; of a length, the upper 32 say that more follows. */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export const MAX_PROVINCES = DIGITS.length;

export function encodeCells(cells: ArrayLike<number>): string {
  let out = '';
  for (let i = 0; i < cells.length; ) {
    const id = cells[i];
    let run = 0;
    while (i < cells.length && cells[i] === id) (i++, run++);
    out += DIGITS[id];
    for (; run >= 32; run = Math.floor(run / 32)) out += DIGITS[32 + (run % 32)];
    out += DIGITS[run];
  }
  return out;
}

/** The province per cell, or null if `d` is not a board for a grid of this size. It may come from another player. */
export function decodeDivision(d: unknown, width: number, height: number): Int32Array | null {
  const { provinces, regions, cells, sea = [], ...grid } = (d ?? {}) as Division;
  const name = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 60;
  if (grid.width !== width || grid.height !== height || typeof cells !== 'string' || !Array.isArray(provinces) || !Array.isArray(regions)) return null;
  if (provinces.length < 1 || provinces.length > MAX_PROVINCES || !regions.every(name)) return null;
  if (!provinces.every((p) => Array.isArray(p) && name(p[0]) && Number.isInteger(p[1]) && p[1] >= 0 && p[1] < regions.length)) return null;
  if (!Array.isArray(sea) || !sea.every((l) => Array.isArray(l) && l.length === 2 && l.every((p) => Number.isInteger(p) && p >= 0 && p < provinces.length))) return null;
  const out = new Int32Array(width * height);
  let at = 0;
  for (let i = 0; i < cells.length; ) {
    const id = DIGITS.indexOf(cells[i++]);
    let run = 0;
    for (let unit = 1, more = true; more; unit *= 32) {
      const digit = i < cells.length ? DIGITS.indexOf(cells[i++]) : -1;
      if (digit < 0 || unit > 2 ** 25) return null;
      run += (digit % 32) * unit;
      more = digit >= 32;
    }
    if (id < 0 || id >= provinces.length || at + run > out.length) return null;
    out.fill(id, at, (at += run));
  }
  return at === out.length ? out : null;
}

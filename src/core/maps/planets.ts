import { Terrain as T } from '../terrain';
import { mulberry32 } from '../rng';
import { noise } from './synth';

/**
 * Procedural Mars and Moon terrain on an equirectangular grid (x: lon -180..180, row 0 = lat +90).
 * Pure function of (kind, size, seed); only + - * / and sqrt, no trig, so every client gets the same grid.
 */
import type { BBox } from './types';

/** Dummy rectangle every non-Earth map is laid onto; at grid width 768 the height is about 495. */
export const FANTASY_BBOX: BBox = [-90, -50, 90, 50];

export type PlanetKind = 'mars' | 'moon';
export interface PlanetSite {
  name: string;
  lon: number;
  lat: number;
  kind: 'nation' | 'tribe' | 'eliteTribe';
}

const n = (name: string, lon: number, lat: number): PlanetSite => ({ name, lon, lat, kind: 'nation' });
const t = (name: string, lon: number, lat: number): PlanetSite => ({ name, lon, lat, kind: 'tribe' });
const e = (name: string, lon: number, lat: number): PlanetSite => ({ name, lon, lat, kind: 'eliteTribe' });

// Positions are baked to inland cells of the 768x495 grid (coasts ignore the seed); generatePlanet still forces land under a site.
export const PLANET_SITES: Record<PlanetKind, PlanetSite[]> = {
  mars: [
    n('Tharsis', -111.8, 8.7),
    n('Elysium', 143.2, 10.5),
    n('Arabia', 30.7, 12.7),
    n('Noachis', -1.2, -49.1),
    n('Syrtis Major', 67.7, 8.0),
    n('Terra Cimmeria', 149.3, -35.3),
    n('Terra Sirenum', -149.8, -39.6),
    n('Meridiani', 0.2, -2.5),
    n('Chryse', -44.3, 22.5),
    n('Amazonis', -152.6, 18.2),
    n('Promethei', 101.0, -70.2),
    n('Aeolis', 151.2, -5.1),
    n('Tempe', -61.2, 35.6),
    n('Hesperia', 109.9, -19.6),
    e('Gale', 137.1, -4.0),
    e('Jezero', 66.3, 9.8),
    t('Holden', -34.0, -26.5),
    t('Gusev', 175.1, -14.9),
    t('Eberswalde', -32.6, -24.0),
    t('Nili Fossae', 59.3, 26.2),
    t('Mawrth', -26.0, 16.0),
    t('Huygens', 55.1, -14.2),
  ],
  moon: [
    n('Tycho', -11.0, -42.5),
    n('Kopernikus', -19.9, 10.2),
    n('Kepler', -32.1, 4.0),
    n('Aristarchus', -75.7, 51.3),
    n('Plato', -5.4, 61.5),
    n('Clavius', -12.9, -58.2),
    n('Fra Mauro', -16.6, -4.7),
    n('Descartes', 16.6, -11.3),
    n('Grimaldi', -81.3, -10.5),
    n('Langrenus', 64.9, -9.5),
    n('Petavius', 61.2, -24.7),
    n('Taurus-Littrow', 40.5, 26.9),
    e('Shackleton', 0, -89.5),
    e('Hadley', -3.5, 8.0),
    t('Ziolkowski', 129.1, -20.0),
    t('Apollo', -148.4, -33.8),
    t('Korolew', -156.8, -3.6),
    t('Mendelejew', 140.9, 5.8),
    t('Hertzsprung', -129.6, 1.8),
    t('Orientale', -94.9, -18.5),
  ],
};

export function planetToCell(lon: number, lat: number, width: number, height: number): number {
  const x = Math.min(width - 1, Math.max(0, Math.floor(((lon + 180) / 360) * width)));
  const y = Math.min(height - 1, Math.max(0, Math.floor(((90 - lat) / 180) * height)));
  return y * width + x;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (v: number) => v * v * (3 - 2 * v);
/** cos of degrees by Taylor series (no Math.cos in the engine); floored so poles never divide by zero. */
function cosd(deg: number): number {
  const x = deg * 0.017453292519943295;
  const x2 = x * x;
  return Math.max(0.05, 1 - x2 / 2 + (x2 * x2) / 24 - (x2 * x2 * x2) / 720);
}

type Cb = (i: number, t: number, x: number, y: number) => void;

/** Calls cb for every cell within angular radius R degrees of (lon, lat); t = distance / R in [0, 1). Wraps in longitude. */
function disc(w: number, h: number, lon: number, lat: number, R: number, cb: Cb): void {
  const dl = 360 / w;
  const dp = 180 / h;
  const c = cosd(lat);
  const y0 = Math.max(0, Math.floor((90 - lat - R) / dp));
  const y1 = Math.min(h - 1, Math.ceil((90 - lat + R) / dp));
  const rx = R / c / dl;
  const cx = (lon + 180) / dl;
  let x0 = Math.floor(cx - rx);
  let x1 = Math.ceil(cx + rx);
  if (x1 - x0 >= w) {
    x0 = 0;
    x1 = w - 1;
  }
  for (let y = y0; y <= y1; y++) {
    const dy = 90 - (y + 0.5) * dp - lat;
    for (let xx = x0; xx <= x1; xx++) {
      let dlon = (xx + 0.5) * dl - 180 - lon;
      if (dlon > 180) dlon -= 360;
      else if (dlon < -180) dlon += 360;
      const dx = dlon * c;
      const tt = Math.sqrt(dx * dx + dy * dy) / R;
      if (tt < 1) cb(y * w + (((xx % w) + w) % w), tt, ((xx % w) + w) % w, y);
    }
  }
}

interface Ctx {
  w: number;
  h: number;
  g: Uint8Array;
  rng: () => number;
  ox: number;
  oy: number;
}
const lonOf = (x: number, w: number) => ((x + 0.5) * 360) / w - 180;
const latOf = (y: number, h: number) => 90 - ((y + 0.5) * 180) / h;
/** Value noise; features of 9 degrees and more ignore the seed, so the coast stays put and sites stay on land. */
const nz = (c: Ctx, lon: number, lat: number, s: number) => (s >= 9 ? noise(lon / s, lat / s) : noise(lon / s + c.ox, lat / s + c.oy));

/** Power-law (N(>R) ~ R^-2) impact craters: MOUNTAIN rim, PLAINS floor, sometimes a lake. */
function craters(
  c: Ctx,
  count: number,
  rmin: number,
  rmax: number,
  lakeP: number,
  accept: (lon: number, lat: number, x: number, y: number) => boolean,
): void {
  const { w, h, g, rng } = c;
  for (let k = 0; k < count; k++) {
    const lon = rng() * 360 - 180;
    const lat = latFromU(rng());
    const R = Math.min(rmax, rmin / Math.sqrt(1 - rng() * 0.999));
    const lake = rng() < lakeP && R >= 2.5;
    const ci = planetToCell(lon, lat, w, h);
    if (g[ci] === T.WATER || !accept(lon, lat, ci % w, (ci / w) | 0)) continue;
    crater(c, lon, lat, R, lake, false);
  }
}
/** Latitude with density ~ uniform in sin(lat) is overkill on a map that is shown flat: uniform in lat keeps polar craters visible. */
const latFromU = (u: number) => u * 150 - 75;

function crater(c: Ctx, lon: number, lat: number, R: number, lake: boolean, force: boolean): void {
  const { w, h, g } = c;
  const rimw = Math.min(0.5, Math.max(0.16, 1.3 / (R / (180 / h))));
  const polar = Math.abs(lat) > 80;
  disc(w, h, lon, lat, R, (i, tt) => {
    if (g[i] === T.WATER && !force) return;
    if (tt > 1 - rimw) g[i] = T.MOUNTAIN;
    else g[i] = lake && tt < 0.6 ? T.WATER : polar ? T.ICE : T.PLAINS;
  });
}

/** Paints RAIL along a line in degrees, only onto PLAINS/FOREST. */
function rail(c: Ctx, lon0: number, lat0: number, lon1: number, lat1: number): void {
  const { w, h, g } = c;
  const x0 = ((lon0 + 180) / 360) * w;
  const y0 = ((90 - lat0) / 180) * h;
  const dx = ((lon1 + 180) / 360) * w - x0;
  const dy = ((90 - lat1) / 180) * h - y0;
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
  for (let s = 0; s <= steps; s++) {
    const x = Math.floor(x0 + (dx * s) / steps);
    const y = Math.floor(y0 + (dy * s) / steps);
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = y * w + x;
    if (g[i] === T.PLAINS || g[i] === T.FOREST) g[i] = T.RAIL;
  }
}

function rubble(c: Ctx, thr: number, ok: (i: number) => boolean): void {
  const { w, h, g } = c;
  for (let y = 0; y < h; y++) {
    const lat = latOf(y, h);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (g[i] !== T.PLAINS || !ok(i)) continue;
      const lon = lonOf(x, w);
      if (nz(c, lon, lat, 6) * 0.6 + nz(c, lon + 77, lat, 2.2) * 0.4 > thr) g[i] = T.FOREST;
    }
  }
}

function polarCap(c: Ctx, base: number, jitter: number): void {
  const { w, h, g } = c;
  for (let y = 0; y < h; y++) {
    const a = Math.abs(latOf(y, h));
    if (a < base - jitter) continue;
    for (let x = 0; x < w; x++) {
      if (a > base + (nz(c, lonOf(x, w), latOf(y, h), 7) - 0.5) * 2 * jitter) g[y * w + x] = T.ICE;
    }
  }
}

// ---------------------------------------------------------------- Mars

function mars(c: Ctx): void {
  const { w, h, g, rng } = c;
  const e = new Float32Array(w * h);
  // undulating dichotomy boundary, lat ~0..40N
  const bnd = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const lon = lonOf(x, w);
    bnd[x] = 16 + 30 * ((nz(c, lon, 5, 45) + 0.5 * nz(c, lon, 9, 16)) / 1.5 - 0.5);
  }
  for (let y = 0; y < h; y++) {
    const lat = latOf(y, h);
    for (let x = 0; x < w; x++) {
      const lon = lonOf(x, w);
      const k = smooth(clamp((lat - bnd[x]) / 14 + 0.5, 0, 1));
      const nn = nz(c, lon, lat, 9) * 0.65 + nz(c, lon + 31, lat, 3.2) * 0.35 - 0.5;
      const cont = nz(c, lon + 400, lat, 32) - 0.5;
      e[y * w + x] = 0.2 * (1 - k) - 0.2 * k + nn * (0.5 + 0.5 * k) + cont * (0.3 + 0.3 * k);
    }
  }
  const bump = (lon: number, lat: number, R: number, amp: number) =>
    disc(w, h, lon, lat, R, (i, tt) => (e[i] += amp * (1 - tt * tt) * (1 - tt * tt)));
  bump(-110, 0, 30, 0.6); // Tharsis
  bump(147, 25, 16, 0.45); // Elysium
  bump(110, 47, 25, -0.25); // Utopia, deepest part of the northern ocean
  const basins: [number, number, number, number, boolean][] = [
    [70, -42, 20, 0.95, true], // Hellas
    [-42, -50, 10, 0.9, true], // Argyre
    [88, 13, 9, 0.7, false], // Isidis, open to the ocean
  ];
  const warp = (lon: number, lat: number, tt: number, R: number) => tt * 1.3 + (nz(c, lon + 900, lat, R / 3) - 0.5) * 0.3;
  for (const [lon, lat, R, depth] of basins)
    disc(w, h, lon, lat, R * 1.3, (i, tt, x, y) => {
      const q = warp(lonOf(x, w), latOf(y, h), tt, R);
      if (q < 1) e[i] -= depth * (1 - q * q);
    });
  for (let i = 0; i < w * h; i++) g[i] = e[i] > 0 ? T.PLAINS : T.WATER;
  // high ground: volcanic peaks in the highlands
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (g[i] !== T.PLAINS) continue;
      if (e[i] > 0.85) g[i] = T.MOUNTAIN;
    }
  }
  rubble(c, 0.6, (i) => e[i] > 0.1);
  for (const [lon, lat, R, , rim] of basins)
    if (rim)
      disc(w, h, lon, lat, R * 1.3, (i, tt, x, y) => {
        const q = warp(lonOf(x, w), latOf(y, h), tt, R);
        if (q >= 0.88 && q < 1 && g[i] !== T.WATER) g[i] = T.MOUNTAIN;
      });
  // craters: many in the highlands, few in the north
  craters(c, 520, 1.1, 9, 0.3, (_lon, lat, x) => lat < bnd[x] || rng() < 0.08);
  // Valles Marineris: long narrow sea with walls
  const dp = 180 / h;
  for (let x = 0; x < w; x++) {
    const lon = lonOf(x, w);
    if (lon < -100 || lon > -40) continue;
    const yc = (90 - (-8 + ((lon + 100) / 60) * -4 + (nz(c, lon, 0, 6) - 0.5) * 1.2)) / dp;
    const hw = 1 + nz(c, lon, 50, 4) * 0.8;
    for (let y = Math.floor(yc - hw - 2); y <= Math.ceil(yc + hw + 2); y++) {
      if (y < 0 || y >= h) continue;
      const d = Math.abs(y + 0.5 - yc);
      if (d <= hw) g[y * w + x] = T.WATER;
      else if (d <= hw + 1.2 && g[y * w + x] !== T.WATER) g[y * w + x] = T.MOUNTAIN;
    }
  }
  const volcanoes: [number, number, number][] = [
    [-134, 18, 4.5], // Olympus Mons
    [-104, 11, 3],
    [-113, 1, 3],
    [-121, -9, 3.2],
    [147, 25, 3.5], // Elysium Mons
  ];
  for (const [lon, lat, R] of volcanoes) disc(w, h, lon, lat, R, (i) => (g[i] = T.MOUNTAIN));
  // lava tubes radiate from Tharsis
  for (let k = 0; k < 6; k++) rail(c, -110, 3, -110 + (rng() * 2 - 1) * 100, -50 + rng() * 70);
  polarCap(c, 78, 2.5);
}

// ---------------------------------------------------------------- Moon

const MARIA: [number, number, number][] = [
  [-57, 18, 20], // Procellarum, built from several blobs
  [-65, -3, 11],
  [-48, 34, 9],
  [-72, 30, 8],
  [-16, 33, 18], // Imbrium
  [17, 28, 11], // Serenitatis
  [31, 8, 12], // Tranquillitatis
  [59, 17, 7], // Crisium
  [51, -8, 9], // Fecunditatis
  [35, -15, 5], // Nectaris
  [-17, -21, 10], // Nubium
  [-39, -24, 6], // Humorum
  [147, 27, 5], // Moscoviense
];

function moon(c: Ctx): void {
  const { w, h, g, rng } = c;
  const K = 1.5;
  const m = new Float32Array(w * h).fill(-1);
  const sea = (lon: number, lat: number, r: number) =>
    disc(w, h, lon, lat, r * K * 1.4, (i, tt) => {
      const v = 1 - tt * 1.4;
      if (v > m[i]) m[i] = v;
    });
  for (const [lon, lat, r] of MARIA) sea(lon, lat, r);
  for (let l = -52; l <= 38; l += 5) sea(l, 56 + (nz(c, l, 3, 9) - 0.5) * 5, 3.2); // Mare Frigoris band
  for (let y = 0; y < h; y++) {
    const lat = latOf(y, h);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (m[i] < -0.5) {
        g[i] = T.PLAINS;
        continue;
      }
      const lon = lonOf(x, w);
      const v = m[i] + (nz(c, lon, lat, 2.5) - 0.5) * 0.3 + (nz(c, lon + 50, lat, 9) - 0.5) * 0.4;
      g[i] = v > 0 ? T.WATER : T.PLAINS;
    }
  }
  rubble(c, 0.6, () => true);
  // South Pole-Aitken: dry basin inside a mountain rim
  disc(w, h, 180, -53, 27, (i, tt, x, y) => {
    if (tt < 0.8) g[i] = T.PLAINS;
    else if (tt < 1 && nz(c, lonOf(x, w), latOf(y, h), 3) > 0.3) g[i] = T.MOUNTAIN;
  });
  craters(c, 1500, 0.9, 5, 0.1, () => true);
  crater(c, -11, -43, 3.4, false, true); // Tycho
  crater(c, -20, 10, 3.6, false, true); // Copernicus
  // sinuous rilles
  for (let k = 0; k < 6; k++) {
    let lon = rng() * 360 - 180;
    let lat = rng() * 100 - 50;
    let hx = rng() - 0.5;
    let hy = rng() - 0.5;
    const len = 40 + ((rng() * 50) | 0);
    for (let s = 0; s < len; s++) {
      const cv = (nz(c, lon, lat, 3) - 0.5) * 0.4;
      const nh = hx - cv * hy;
      hy += cv * hx;
      hx = nh;
      const l = Math.sqrt(hx * hx + hy * hy) || 1;
      hx /= l;
      hy /= l;
      const nlon = lon + hx * (360 / w);
      const nlat = lat + hy * (180 / h);
      rail(c, lon, lat, nlon, nlat);
      lon = nlon;
      lat = nlat;
    }
  }
  // ice in polar craters and shadows
  for (let y = 0; y < h; y++) {
    const lat = latOf(y, h);
    const a = Math.abs(lat);
    if (a <= 80) continue;
    for (let x = 0; x < w; x++) if (nz(c, lonOf(x, w), lat, 4) > 0.5 - (a - 80) * 0.04) g[y * w + x] = T.ICE;
  }
}

// ---------------------------------------------------------------- entry

export function generatePlanet(kind: PlanetKind, width: number, height: number, seed: number): Uint8Array {
  const rng = mulberry32((seed ^ (kind === 'mars' ? 0x4d415253 : 0x4d4f4f4e)) >>> 0);
  const c: Ctx = { w: width, h: height, g: new Uint8Array(width * height), rng, ox: rng() * 1000, oy: rng() * 1000 };
  if (kind === 'mars') mars(c);
  else moon(c);
  for (const s of PLANET_SITES[kind]) {
    const i = planetToCell(s.lon, s.lat, width, height);
    if (c.g[i] === T.WATER) c.g[i] = T.PLAINS;
    if (s.kind !== 'nation') continue;
    const x = i % width;
    for (const j of [i, x + 1 < width ? i + 1 : i, i + width < c.g.length ? i + width : i]) if (c.g[j] !== T.WATER) c.g[j] = T.URBAN;
  }
  return c.g;
}

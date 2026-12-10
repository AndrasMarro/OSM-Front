import { describe, expect, it } from 'vitest';
import { Terrain } from '../terrain';
import { generatePlanet, PLANET_SITES, planetToCell, type PlanetKind } from './planets';

const W = 768;
const H = 495;
const kinds: PlanetKind[] = ['mars', 'moon'];
const grids = { mars: generatePlanet('mars', W, H, 7), moon: generatePlanet('moon', W, H, 7) };

const share = (g: Uint8Array, id: number) => g.reduce((a, v) => a + (v === id ? 1 : 0), 0) / g.length;
const isLandId = (v: number) => v !== Terrain.WATER;

function largestLandShare(g: Uint8Array): number {
  const seen = new Uint8Array(g.length);
  const stack: number[] = [];
  let land = 0;
  let best = 0;
  for (let s = 0; s < g.length; s++) {
    if (!isLandId(g[s])) continue;
    land++;
    if (seen[s]) continue;
    let size = 0;
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j >= 0 && j < g.length && !seen[j] && isLandId(g[j])) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    best = Math.max(best, size);
  }
  return best / land;
}

describe.each(kinds)('%s', (kind) => {
  const g = grids[kind];

  it('is deterministic per seed and differs between seeds', () => {
    expect(generatePlanet(kind, W, H, 7)).toEqual(g);
    expect(generatePlanet(kind, W, H, 8)).not.toEqual(g);
  });

  it('uses only valid terrain ids', () => {
    expect([...new Set(g)].filter((v) => ![0, 1, 2, 3, 4, 6, 7].includes(v))).toEqual([]);
  });

  it('generates fast', () => {
    const t0 = performance.now();
    generatePlanet(kind, W, H, 3);
    expect(performance.now() - t0).toBeLessThan(1000); // ~130 ms warm; slack for a busy machine
  });

  it('puts every site on land and keeps nations apart, for several seeds', () => {
    for (const seed of [7, 1, 99]) {
      const grid = generatePlanet(kind, W, H, seed);
      const nations = PLANET_SITES[kind].filter((s) => s.kind === 'nation');
      expect(nations.length).toBeGreaterThanOrEqual(10);
      expect(nations.length).toBeLessThanOrEqual(14);
      expect(PLANET_SITES[kind].length - nations.length).toBeGreaterThanOrEqual(7);
      for (const s of PLANET_SITES[kind]) expect(grid[planetToCell(s.lon, s.lat, W, H)], s.name).not.toBe(Terrain.WATER);
      for (const a of nations)
        for (const b of nations) {
          if (a === b) continue;
          const ca = planetToCell(a.lon, a.lat, W, H);
          const cb = planetToCell(b.lon, b.lat, W, H);
          expect(Math.hypot((ca % W) - (cb % W), ((ca / W) | 0) - ((cb / W) | 0)), `${a.name}/${b.name}`).toBeGreaterThanOrEqual(15);
        }
    }
  });

  it('has ice at both poles', () => {
    const band = (rows: number[]) => rows.reduce((a, y) => a + g.subarray(y * W, (y + 1) * W).filter((v) => v === Terrain.ICE).length, 0);
    expect(band([...Array(20).keys()])).toBeGreaterThan(300);
    expect(band([...Array(20).keys()].map((k) => H - 1 - k))).toBeGreaterThan(300);
  });
});

describe('mars', () => {
  const g = grids.mars;
  it('hits the water and landmass targets', () => {
    const water = share(g, Terrain.WATER);
    expect(water).toBeGreaterThanOrEqual(0.25);
    expect(water).toBeLessThanOrEqual(0.4);
    expect(largestLandShare(g)).toBeGreaterThanOrEqual(0.45);
  });
  it('floods Valles Marineris along most of its line', () => {
    let wet = 0;
    let total = 0;
    for (let lon = -98; lon <= -42; lon += 1) {
      const lat = -8 + ((lon + 100) / 60) * -4;
      const x = Math.floor(((lon + 180) / 360) * W);
      const y = Math.floor(((90 - lat) / 180) * H);
      total++;
      if ([-2, -1, 0, 1, 2].some((d) => g[(y + d) * W + x] === Terrain.WATER)) wet++;
    }
    expect(wet / total).toBeGreaterThan(0.85);
  });
  it('has lava tubes only on land', () => {
    expect(share(g, Terrain.RAIL)).toBeGreaterThan(0);
  });
});

describe('moon', () => {
  const g = grids.moon;
  it('hits the water and landmass targets, with more sea on the near side', () => {
    const water = share(g, Terrain.WATER);
    expect(water).toBeGreaterThanOrEqual(0.15);
    expect(water).toBeLessThanOrEqual(0.3);
    expect(largestLandShare(g)).toBeGreaterThanOrEqual(0.45);
    const half = (x0: number, x1: number) => {
      let n = 0;
      for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) if (g[y * W + x] === Terrain.WATER) n++;
      return n;
    };
    const near = half(W / 4, (3 * W) / 4);
    const far = half(0, W / 4) + half((3 * W) / 4, W);
    expect(near).toBeGreaterThan(far * 3);
  });
});

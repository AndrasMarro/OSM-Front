/**
 * Pure rasterisers that turn projected map geometry into grid cells.
 * Coordinates are fractional grid units; rings and lines are flat [x0, y0, x1, y1, ...].
 */

/** Calls `put(index)` for every cell whose centre lies inside the polygon (even-odd rule, so holes work). */
export function fillPolygon(rings: number[][], width: number, height: number, put: (cell: number) => void): void {
  // Per row, the x positions where polygon edges cross the row's centre line.
  const rows = new Map<number, number[]>();
  for (const ring of rings) {
    const n = ring.length;
    for (let i = 0; i < n; i += 2) {
      let x0 = ring[i];
      let y0 = ring[i + 1];
      let x1 = ring[(i + 2) % n];
      let y1 = ring[(i + 3) % n];
      if (y0 === y1) continue;
      if (y0 > y1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
      // Half-open [y0, y1): a vertex shared by two edges counts exactly once.
      const first = Math.max(0, Math.ceil(y0 - 0.5));
      const last = Math.min(height - 1, Math.ceil(y1 - 0.5) - 1);
      const slope = (x1 - x0) / (y1 - y0);
      for (let r = first; r <= last; r++) {
        let xs = rows.get(r);
        if (!xs) rows.set(r, (xs = []));
        xs.push(x0 + (r + 0.5 - y0) * slope);
      }
    }
  }
  for (const [r, xs] of rows) {
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const first = Math.max(0, Math.ceil(xs[i] - 0.5));
      const last = Math.min(width - 1, Math.ceil(xs[i + 1] - 0.5) - 1);
      for (let x = first; x <= last; x++) put(r * width + x);
    }
  }
}

/**
 * Calls `put(index)` along a polyline. Steps one axis at a time, so the cells
 * are 4-connected: a road stays walkable for a front that only moves up/down/left/right.
 */
export function drawLine(line: number[], width: number, height: number, put: (cell: number) => void): void {
  const plot = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < width && y < height) put(y * width + x);
  };
  for (let i = 0; i + 3 < line.length; i += 2) {
    let x = Math.floor(line[i]);
    let y = Math.floor(line[i + 1]);
    const x1 = Math.floor(line[i + 2]);
    const y1 = Math.floor(line[i + 3]);
    const dx = Math.abs(x1 - x);
    const dy = Math.abs(y1 - y);
    const sx = x < x1 ? 1 : -1;
    const sy = y < y1 ? 1 : -1;
    let err = 0;
    for (let step = dx + dy; step > 0; step--) {
      plot(x, y);
      if (Math.abs(err + dy) < Math.abs(err - dx)) {
        x += sx;
        err += dy;
      } else {
        y += sy;
        err -= dx;
      }
    }
    plot(x, y);
  }
}

const ringArea = (ring: number[]): number => {
  let a = 0;
  for (let i = 0; i < ring.length; i += 2) a += ring[i] * ring[(i + 3) % ring.length] - ring[(i + 2) % ring.length] * ring[i + 1];
  return a;
};

/**
 * Centres of the holes of a polygon that fit in `maxSize` x `maxSize` cells. In water polygons these are islands.
 * A hole winds the other way round than the first ring (the exterior).
 */
export function smallHoles(rings: number[][], maxSize: number): [number, number][] {
  const out: [number, number][] = [];
  if (rings.length < 2) return out;
  const outer = ringArea(rings[0]) > 0;
  for (const ring of rings) {
    const area = ringArea(ring);
    if (area === 0 || area > 0 === outer || ring.length < 6) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, sx = 0, sy = 0;
    for (let i = 0; i < ring.length; i += 2) {
      x0 = Math.min(x0, ring[i]);
      x1 = Math.max(x1, ring[i]);
      y0 = Math.min(y0, ring[i + 1]);
      y1 = Math.max(y1, ring[i + 1]);
      sx += ring[i];
      sy += ring[i + 1];
    }
    if (x1 - x0 <= maxSize && y1 - y0 <= maxSize) out.push([sx / (ring.length / 2), sy / (ring.length / 2)]);
  }
  return out;
}

/** Puts `land` back on the cell of every spot that lies in the grid and is water; returns how many. */
export function restoreIslands(terrain: Uint8Array, width: number, height: number, spots: [number, number][], land: number, water = 0): number {
  let n = 0;
  for (const [sx, sy] of spots) {
    const x = Math.floor(sx);
    const y = Math.floor(sy);
    if (x < 0 || y < 0 || x >= width || y >= height || terrain[y * width + x] !== water) continue;
    terrain[y * width + x] = land;
    n++;
  }
  return n;
}

/** Water of fewer cells than this is a speck. */
const MIN_WATER = 24;
/** A river stays if the grid holds a piece of it in one, this share of the shorter side of the map long. */
const MIN_RIVER = 0.25;

/**
 * Turns water that only dots the land back into what was there before (`dry`): ponds, and rivers too narrow for the
 * grid, of which nothing is left but a row of specks. What belongs to a lake or the sea (`still`) stays, mouths
 * included, and so does a river that runs through. Returns the number of cells that became land.
 */
export function clearSpecks(terrain: Uint8Array, dry: Uint8Array, still: (cell: number) => boolean, width: number, height: number, water = 0): number {
  const seen = new Uint8Array(terrain.length);
  const queue: number[] = [];
  let cleared = 0;
  for (let start = 0; start < terrain.length; start++) {
    if (seen[start] || terrain[start] !== water) continue;
    queue.length = 0;
    queue.push(start);
    seen[start] = 1;
    let calm = false;
    let x0 = width, x1 = 0, y0 = height, y1 = 0;
    for (const cell of queue) {
      const x = cell % width, y = (cell - x) / width;
      calm ||= still(cell);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const n = ny * width + nx;
          if (!seen[n] && terrain[n] === water) ((seen[n] = 1), queue.push(n));
        }
      }
    }
    if (queue.length >= MIN_WATER && (calm || Math.max(x1 - x0, y1 - y0) >= Math.min(width, height) * MIN_RIVER)) continue;
    for (const cell of queue) terrain[cell] = dry[cell];
    cleared += queue.length;
  }
  return cleared;
}

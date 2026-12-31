import { peaceful } from './faction';
import type { Game } from './game';
import { isLand } from './terrain';

/** Land masses of at most this many cells are islets: they follow the coast next to them. */
export const ISLET_CELLS = 30;
/** How near (cells, Chebyshev) that coast has to be. */
export const ISLET_REACH = 12;
/** Land masses of at most this many cells are small islands: a landing on free or tribal ground takes them in one go. */
export const SMALL_ISLAND_CELLS = 250;

interface Islet {
  cells: number[];
  /** Nearest cell of a bigger land mass. */
  anchor: number;
  /** Who held the anchor when it last belonged to anybody. */
  last: number;
}

/** The land masses of a map, flooded once: terrain never changes. */
export class Islands {
  /** Per land cell the number of its mass (4-connected, as fronts move); 0 off land. */
  private readonly massOf: Int32Array;
  private readonly size: number[] = [0];
  readonly islets: Islet[] = [];

  constructor(width: number, height: number, terrain: Uint8Array) {
    const n = terrain.length;
    const massOf = (this.massOf = new Int32Array(n));
    const queue = new Int32Array(n);
    const small: number[][] = [];
    for (let start = 0; start < n; start++) {
      if (massOf[start] || !isLand(terrain[start])) continue;
      const id = this.size.length;
      let tail = 0;
      const visit = (c: number) => {
        if (!massOf[c] && isLand(terrain[c])) ((massOf[c] = id), (queue[tail++] = c));
      };
      visit(start);
      for (let head = 0; head < tail; head++) {
        const c = queue[head];
        const x = c % width;
        if (x > 0) visit(c - 1);
        if (x < width - 1) visit(c + 1);
        if (c >= width) visit(c - width);
        if (c < n - width) visit(c + width);
      }
      this.size.push(tail);
      if (tail <= ISLET_CELLS) small.push(Array.from(queue.subarray(0, tail)));
    }
    if (small.length === 0) return;

    // One flood outwards from every bigger coast, ISLET_REACH rings wide, remembering where each cell was reached from.
    const from = new Int32Array(n).fill(-1);
    let tail = 0;
    const around = (c: number, fn: (m: number) => void) => {
      const x = c % width;
      const y = (c - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height) fn(c + dy * width + dx);
      }
    };
    for (let c = 0; c < n; c++) {
      if (!massOf[c] || this.size[massOf[c]] <= ISLET_CELLS) continue;
      let coast = false;
      around(c, (m) => (coast ||= !isLand(terrain[m])));
      if (coast) ((from[c] = c), (queue[tail++] = c));
    }
    const rings = new Uint8Array(n);
    for (let head = 0; head < tail; head++) {
      const c = queue[head];
      if (rings[c] >= ISLET_REACH) continue;
      around(c, (m) => {
        if (from[m] < 0) ((from[m] = from[c]), (rings[m] = rings[c] + 1), (queue[tail++] = m));
      });
    }
    for (const cells of small) {
      let near = -1;
      for (const c of cells) if (from[c] >= 0 && (near < 0 || rings[c] < rings[near])) near = c;
      if (near >= 0) this.islets.push({ cells, anchor: from[near], last: 0 });
    }
  }

  isSmall(cell: number): boolean {
    return this.size[this.massOf[cell]] <= SMALL_ISLAND_CELLS;
  }

  /** Once per second: an islet goes where its coast went, unless somebody else holds or uses it. */
  follow(g: Game): void {
    for (const islet of this.islets) {
      const to = g.owner[islet.anchor];
      const prev = islet.last;
      if (!to || to === prev || peaceful(g.factions[to])) continue;
      islet.last = to;
      const kept = islet.cells.some((c) => {
        const o = g.owner[c];
        return (o && (o !== prev || g.factions[o].type === 'AI_TRIBE')) || g.buildingAt.has(c) || g.beachheads.some((b) => b.cell === c) || g.factions.some((f) => f.alive && f.capital === c);
      });
      if (kept) continue;
      for (const c of islet.cells) g.setOwner(c, to);
      g.buryIfGone(prev);
    }
  }
}

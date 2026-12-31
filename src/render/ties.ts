import type { Game } from '../core/game';

/** Ties shorter than this many cells are not drawn: skerries hugging their coast need no line. */
const GAP = 5;

/**
 * Lines from a province's small islands to the rest of it, as pairs of cells. A province's 4-connected pieces are
 * ordered by size; every piece but the first is tied to the nearest cell of an earlier one, so the ties form a tree
 * that ends at the main part.
 */
export function islandTies(game: Game): [from: number, to: number][] {
  const { cellProvince: cp, provinces } = game.provinces!;
  const w = game.width;
  const seen = new Uint8Array(cp.length);
  const ties: [number, number][] = [];
  const dist2 = (c: number, x: number, y: number) => ((c % w) - x) ** 2 + (Math.floor(c / w) - y) ** 2;
  const nearest = (cells: ArrayLike<number> & Iterable<number>, x: number, y: number) => {
    let best = cells[0];
    let min = Infinity;
    for (const c of cells) {
      const d = dist2(c, x, y);
      if (d < min) [best, min] = [c, d];
    }
    return best;
  };

  // No closures in the flood: it visits every land cell of the board.
  const queue = new Int32Array(cp.length);
  const beach = new Int32Array(cp.length);

  for (const p of provinces) {
    const id = p.id;
    const pieces: { from: number; to: number; first: number }[] = [];
    let coasts = 0;
    let end = 0;
    for (const start of p.cells) {
      if (seen[start]) continue;
      const piece = { from: end, to: 0, first: start };
      seen[start] = 1;
      queue[end++] = start;
      for (let i = piece.from; i < end; i++) {
        const c = queue[i];
        const x = c % w;
        if (c < piece.first) piece.first = c;
        let coast = false;
        for (let d = 0; d < 4; d++) {
          // Left, right, up, down; -1 = off the board.
          const n = d === 0 ? (x > 0 ? c - 1 : -1) : d === 1 ? (x < w - 1 ? c + 1 : -1) : d === 2 ? c - w : c + w;
          if (n < 0 || n >= cp.length) continue;
          if (cp[n] !== id) coast = true;
          else if (!seen[n]) (seen[n] = 1), (queue[end++] = n);
        }
        if (coast) beach[coasts++] = c;
      }
      piece.to = end;
      pieces.push(piece);
    }
    if (pieces.length < 2) continue;
    pieces.sort((a, b) => b.to - b.from - (a.to - a.from) || a.first - b.first);

    // Only coast cells can be the nearest one over water.
    const shore = new Set(beach.subarray(0, coasts));
    const earlier: number[] = [];
    for (const piece of pieces) {
      const cells = queue.subarray(piece.from, piece.to);
      if (earlier.length) {
        let x = 0;
        let y = 0;
        for (const c of cells) (x += c % w), (y += Math.floor(c / w));
        const middle = nearest(cells, x / cells.length, y / cells.length);
        const to = nearest(earlier, middle % w, Math.floor(middle / w));
        const from = nearest(cells.filter((c) => shore.has(c)), to % w, Math.floor(to / w));
        if (dist2(from, to % w, Math.floor(to / w)) > GAP * GAP) ties.push([from, to]);
      }
      for (const c of cells) if (shore.has(c)) earlier.push(c);
    }
  }
  return ties;
}

/** A connected piece of a faction's land: its box in cells (inclusive), one of its own cells at the middle, its size. */
export interface Piece {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  centre: number;
  cells: number;
}

/** The largest 4-connected piece of `f`'s land. Scans only the faction's (grow-only) bounding box. */
export function largestPiece(owner: ArrayLike<number>, width: number, f: { id: number; minX: number; minY: number; maxX: number; maxY: number }): Piece | null {
  const bw = f.maxX - f.minX + 1;
  const bh = f.maxY - f.minY + 1;
  if (bw <= 0 || bh <= 0) return null;
  const seen = new Uint8Array(bw * bh);
  const queue = new Int32Array(bw * bh);
  let best: Piece | null = null;
  let bestCells = new Int32Array(0);
  const cellOf = (i: number) => (f.minY + Math.floor(i / bw)) * width + f.minX + (i % bw);
  const visit = (i: number, len: number): number => {
    if (seen[i] || owner[cellOf(i)] !== f.id) return len;
    seen[i] = 1;
    queue[len] = i;
    return len + 1;
  };
  for (let start = 0; start < seen.length; start++) {
    let len = visit(start, 0);
    if (!len) continue;
    let minX = bw, minY = bh, maxX = 0, maxY = 0;
    for (let head = 0; head < len; head++) {
      const i = queue[head];
      const x = i % bw, y = (i - x) / bw;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0) len = visit(i - 1, len);
      if (x < bw - 1) len = visit(i + 1, len);
      if (y > 0) len = visit(i - bw, len);
      if (y < bh - 1) len = visit(i + bw, len);
    }
    if (best && len <= best.cells) continue;
    best = { minX: f.minX + minX, minY: f.minY + minY, maxX: f.minX + maxX, maxY: f.minY + maxY, centre: -1, cells: len };
    bestCells = queue.slice(0, len);
  }
  if (!best) return null;
  // The piece's cell nearest to its mean: unlike the mean itself it surely belongs to the faction.
  let sx = 0, sy = 0;
  for (const i of bestCells) {
    sx += i % bw;
    sy += Math.floor(i / bw);
  }
  const mx = sx / best.cells, my = sy / best.cells;
  let near = Infinity;
  for (const i of bestCells) {
    const d = ((i % bw) - mx) ** 2 + (Math.floor(i / bw) - my) ** 2;
    if (d < near) {
      near = d;
      best.centre = cellOf(i);
    }
  }
  return best;
}

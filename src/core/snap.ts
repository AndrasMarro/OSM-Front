import { isLand } from './terrain';

/** The cell itself if it is land, else the nearest land cell within `radius` cells (Euclidean, ties: lowest index); -1 if none. */
export function nearestLand(terrain: Uint8Array, width: number, height: number, cell: number, radius: number): number {
  if (cell < 0 || cell >= width * height) return -1;
  if (isLand(terrain[cell])) return cell;
  const cx = cell % width;
  const cy = (cell - cx) / width;
  let best = -1;
  let bestD = radius * radius + 1;
  for (let y = Math.max(0, cy - radius); y <= Math.min(height - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(width - 1, cx + radius); x++) {
      const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < bestD && isLand(terrain[y * width + x])) {
        bestD = d;
        best = y * width + x;
      }
    }
  }
  return best;
}

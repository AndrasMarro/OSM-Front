/** Sizes on screen that follow the zoom; `cellPx` is the width of one grid cell in CSS pixels. */

/** Below this many pixels per cell the map is seen from so far away that buildings shrink to dots. */
export const DOT_BELOW_CELL_PX = 1.6;

/**
 * Diameter of a building's badge, 0 = a dot. Buildings stand at least 4 cells apart, so it stays under that and
 * neighbours never overlap. Even numbers, so that zooming does not make a new picture for every pixel.
 */
export const badgeSize = (cellPx: number): number => (cellPx < DOT_BELOW_CELL_PX ? 0 : Math.min(34, 2 * Math.floor((4 * cellPx - 1) / 2)));

/** Length of a ship or aircraft: full size close up, a small mark on a map seen as a whole. */
export const craftSize = (cellPx: number): number => Math.max(11, Math.min(30, 8 + 3.5 * cellPx));

/** Length of a MIRV carrier. */
export const carrierSize = (cellPx: number): number => Math.max(14, Math.min(30, cellPx * 5));

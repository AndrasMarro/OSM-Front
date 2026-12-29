/**
 * Equal Earth projection (Savric, Patterson, Jenny 2018): areas keep their true proportions.
 *
 * An atlas map is laid out like the Mars and Moon packs: a dummy rectangle near the equator whose
 * grid stays linear in Web Mercator. The Equal Earth picture fills that rectangle, so every real
 * coordinate (spawn, city, coastline) is turned into a "fake" one on the rectangle, and back.
 * Used when packs and games are set up and for drawing, never inside the simulation step.
 */
import { worldX, worldY } from './projection';
import type { BBox } from './types';

const A1 = 1.340264;
const A2 = -0.081106;
const A3 = 0.000893;
const A4 = 0.003796;
const M = Math.sqrt(3) / 2;
const RAD = Math.PI / 180;

const yOf = (t: number) => t * (A1 + A2 * t * t + t ** 6 * (A3 + A4 * t * t));
const slope = (t: number) => A1 + 3 * A2 * t * t + t ** 6 * (7 * A3 + 9 * A4 * t * t);
/** Half width (the equator at 180 degrees) and half height (the pole line) of the projection. */
const XMAX = Math.PI / (M * A1);
const YMAX = yOf(Math.asin(M));

/** Degrees to the plane, both axes scaled to -1..1; y points north. */
export function equalEarth(lng: number, lat: number): [u: number, v: number] {
  const t = Math.asin(M * Math.sin(lat * RAD));
  return [(lng * RAD * Math.cos(t)) / (M * slope(t)) / XMAX, yOf(t) / YMAX];
}

/** Back to degrees (Newton); null outside the outline of the globe. */
export function equalEarthInverse(u: number, v: number): [lng: number, lat: number] | null {
  if (Math.abs(v) > 1) return null;
  const y = v * YMAX;
  let t = y / A1;
  for (let i = 0; i < 12; i++) t -= (yOf(t) - y) / slope(t);
  const lng = (u * XMAX * M * slope(t)) / Math.cos(t) / RAD;
  const lat = Math.asin(Math.max(-1, Math.min(1, Math.sin(t) / M))) / RAD;
  return Math.abs(lng) > 180 ? null : [lng, lat];
}

/** The rectangle of an atlas pack: 180 degrees wide, as high as the Equal Earth aspect (2.05:1) asks for in Mercator. */
export const ATLAS_BBOX: BBox = [-90, -40.07865, 90, 40.07865];
const HALF_X = (worldX(ATLAS_BBOX[2]) - worldX(ATLAS_BBOX[0])) / 2;
const HALF_Y = (worldY(ATLAS_BBOX[1]) - worldY(ATLAS_BBOX[3])) / 2;
/** Rounded, so that a last-bit difference between JS engines cannot move a spawn into another cell. */
const round = (v: number) => Math.round(v * 1e5) / 1e5;

/** A real coordinate as the coordinate that shows it on an atlas map. */
export function toAtlas(lng: number, lat: number): [lng: number, lat: number] {
  const [u, v] = equalEarth(lng, lat);
  const wy = 0.5 - v * HALF_Y;
  return [round(u * HALF_X * 360), round((Math.atan(Math.exp((0.5 - wy) * 2 * Math.PI)) * 360) / Math.PI - 90)];
}

/** The real coordinate shown at an atlas coordinate; null outside the outline of the globe. */
export function fromAtlas(lng: number, lat: number): [lng: number, lat: number] | null {
  return equalEarthInverse((worldX(lng) - 0.5) / HALF_X, (0.5 - worldY(lat)) / HALF_Y);
}

/** A ring or line of real coordinates on the atlas. Long edges are subdivided first, since they curve there. */
export function atlasLine(line: number[][], step = 2): [number, number][] {
  const out: [number, number][] = [];
  line.forEach(([x, y], i) => {
    if (i) {
      const [px, py] = line[i - 1];
      const n = Math.ceil(Math.max(Math.abs(x - px), Math.abs(y - py)) / step);
      for (let k = 1; k < n; k++) out.push(toAtlas(px + ((x - px) * k) / n, py + ((y - py) * k) / n));
    }
    out.push(toAtlas(x, y));
  });
  return out;
}

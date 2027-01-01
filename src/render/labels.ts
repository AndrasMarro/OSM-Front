import type { Map as MapLibreMap } from 'maplibre-gl';
import { peaceful, type Faction } from '../core/faction';
import type { Game } from '../core/game';
import type { GridProjection } from '../core/maps/projection';
import { lang, tn } from '../i18n';
import { factionFlag, flagImage } from './flag';

/** A number with the language's decimal sign: a comma in German, a point in English. */
export const decimal = (n: number, digits = 1): string => (lang === 'de' ? n.toFixed(digits).replace('.', ',') : n.toFixed(digits));
/** Share of the land in percent; small empires get a second decimal so they can be told apart. */
export const landShare = (cells: number, land: number): string => {
  const share = (100 * cells) / land;
  return decimal(share, share < 1 ? 2 : 1);
};

/** Compact troop count: 950, 12,3k, 1,2M. */
export function formatTroops(n: number): string {
  if (n >= 1e6) return `${decimal(n / 1e6)}M`;
  if (n >= 1e4) return `${decimal(n / 1e3)}k`;
  return `${Math.floor(n)}`;
}

/** Icon per faction kind: player, AI nation, elite tribe, standard tribe. */
export function factionIcon(f: Faction): string {
  if (f.type === 'HUMAN_NATION') return '♚';
  if (f.type === 'AI_NATION') return '★';
  return f.elite ? '▲' : '△';
}

const sizes = new WeakMap<HTMLCanvasElement, { w: number; h: number }>();
/** The canvas's size in CSS pixels, read once per resize: asking the element in every frame can force a layout. */
export function sizeOf(canvas: HTMLCanvasElement): { w: number; h: number } {
  let size = sizes.get(canvas);
  if (!size) {
    const s = { w: canvas.clientWidth, h: canvas.clientHeight };
    sizes.set(canvas, (size = s));
    new ResizeObserver(() => {
      s.w = canvas.clientWidth;
      s.h = canvas.clientHeight;
    }).observe(canvas);
  }
  return size;
}

/** Starts a frame of the map's 2D canvas: sized to the screen, scaled, empty. */
export function clearLabels(ctx: CanvasRenderingContext2D): void {
  const canvas = ctx.canvas;
  const { w, h } = sizeOf(canvas);
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
}

/** A line of outlined text, rendered once and then only copied: outlining and measuring text in every frame was slow. */
interface Line {
  canvas: HTMLCanvasElement;
  text: string;
  size: number;
  dpr: number;
  webFonts: boolean;
  /** Size in CSS pixels. */
  w: number;
  h: number;
}
const ruler = document.createElement('canvas').getContext('2d')!;
function line(old: Line | null, text: string, size: number, dpr: number, font: string, color: string): Line {
  const webFonts = document.fonts.status === 'loaded';
  if (old && old.text === text && old.size === size && old.dpr === dpr && old.webFonts === webFonts) return old;
  const canvas = old?.canvas ?? document.createElement('canvas');
  const c = canvas.getContext('2d')!;
  // Measured on one shared canvas: it keeps the font it has parsed.
  if (ruler.font !== font) ruler.font = font;
  // Solid and wide: names lie on top of badges and units.
  const outline = Math.max(3.5, size / 3.5);
  const w = Math.ceil(ruler.measureText(text).width + outline * 2);
  const h = Math.ceil(size * 1.4 + outline);
  canvas.width = Math.ceil(w * dpr);
  canvas.height = Math.ceil(h * dpr);
  c.scale(dpr, dpr);
  c.font = font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = outline;
  c.strokeStyle = '#0b0f15';
  c.fillStyle = color;
  c.strokeText(text, w / 2, h / 2);
  c.fillText(text, w / 2, h / 2);
  return { canvas, text, size, dpr, webFonts, w: canvas.width / dpr, h: canvas.height / dpr };
}
const names = new WeakMap<Faction, { name: Line | null; count: Line | null; shown: boolean }>();
/** Boxes of the names placed in this frame: x0, y0, x1, y1 each. */
const placed: number[] = [];
/** Whether a text around this point would lie under a name, as they stood in the last frame. */
export function underName(x: number, y: number, halfWidth: number, halfHeight: number): boolean {
  for (let i = 0; i < placed.length; i += 4) if (x + halfWidth > placed[i] && x - halfWidth < placed[i + 2] && y + halfHeight > placed[i + 1] && y - halfHeight < placed[i + 3]) return true;
  return false;
}
const order: Faction[] = [];
/** The player first, then by size; a name on show has a head start, so that two equals do not take turns. */
const rank = (f: Faction, me: Faction | null) => (f === me ? Infinity : f.cells * (names.get(f)?.shown ? 1.25 : 1));

/**
 * Draws name and troop count over every territory big enough to hold them, the biggest first: a name that would cover
 * another one waits until the map is closer. With `playersOnly` just the players' (the start marks name the rest).
 * Peaceful tribes are many: named only when large, and counted only under the pointer (`hover`, a cell) or next to the player (`me`).
 */
export function drawLabels(ctx: CanvasRenderingContext2D, map: MapLibreMap, game: Game, proj: GridProjection, playersOnly = false, hover = -1, me: Faction | null = null): void {
  if (game.provinces) return; // the troop badges of the province layer take the place of the names
  const { w: width, h: height } = sizeOf(ctx.canvas);
  const dpr = window.devicePixelRatio || 1;
  // The grid is linear on screen (see drawOverlay).
  const from = map.project(proj.lngLat(0, 0));
  const to = map.project(proj.lngLat(game.width, game.height));
  const kx = (to.x - from.x) / game.width;
  const ky = (to.y - from.y) / game.height;
  /** Whole device pixels, so the copied text stays sharp. */
  const snap = (v: number) => Math.round(v * dpr) / dpr;

  placed.length = order.length = 0;
  for (const f of game.factions) if (f.alive) order.push(f);
  order.sort((a, b) => rank(b, me) - rank(a, me) || a.id - b.id);
  for (const f of order) {
    if (!f.alive || f.cells === 0 || (playersOnly && f.type !== 'HUMAN_NATION')) continue;
    const span = Math.sqrt(f.cells) * kx;
    const tribe = f.type === 'AI_TRIBE';
    const quiet = peaceful(f);
    if (span < (quiet ? 70 : tribe ? 44 : 30) && f.type !== 'HUMAN_NATION') continue;
    const px = from.x + (f.sumX / f.cells + 0.5) * kx;
    const py = from.y + (f.sumY / f.cells + 0.5) * ky;
    if (px < -100 || py < -50 || px > width + 100 || py > height + 50) continue;

    // In steps, so that zooming does not render every name anew in every frame.
    const size = 3 * Math.round(Math.max(12, Math.min(tribe ? 15 : 24, span * (tribe ? 0.14 : 0.2))) / 3);
    const color = tribe ? '#efe6cf' : '#ffffff';
    const counted = !quiet || (hover >= 0 && game.owner[hover] === f.id) || !!me?.neighbors.includes(f.id);
    let cached = names.get(f);
    if (!cached) names.set(f, (cached = { name: null, count: null, shown: false }));
    // A nation with a flag flies it in front of its name; everybody else has the icon of their kind.
    const flag = factionFlag(f);
    const bare = tribe ? tn(f.name) : tn(f.name).toUpperCase();
    const name = (cached.name = line(cached.name, flag ? bare : `${factionIcon(f)} ${bare}`, size, dpr, `${tribe ? '600' : '700'} ${size * 1.1}px 'Barlow Condensed', sans-serif`, color));
    const y = py - (counted ? size * 0.575 : 0);
    const flagW = flag ? size * 1.5 : 0;
    const x = px + (flag ? (flagW + size * 0.3) / 2 : 0);
    const x0 = x - name.w / 2 - flagW;
    const y0 = y - size * 0.6;
    const x1 = x + name.w / 2;
    const y1 = py + size * (counted ? 1.1 : 0.6);
    cached.shown = !underName((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2);
    if (!cached.shown) continue;
    placed.push(x0, y0, x1, y1);
    ctx.drawImage(name.canvas, snap(x - name.w / 2), snap(y - name.h / 2), name.w, name.h);
    if (flag) ctx.drawImage(flagImage(flag).canvas, snap(x - name.w / 2 - flagW - size * 0.2), snap(y - size / 2), flagW, size);
    if (!counted) continue;
    const count = (cached.count = line(cached.count, formatTroops(f.troops), size, dpr, `600 ${Math.max(12, size * 0.85)}px Barlow, sans-serif`, color));
    ctx.drawImage(count.canvas, snap(px - count.w / 2), snap(py + size * 0.575 - count.h / 2), count.w, count.h);
  }
}

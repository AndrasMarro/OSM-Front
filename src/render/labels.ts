import type { Map as MapLibreMap } from 'maplibre-gl';
import { peaceful, type Faction } from '../core/faction';
import type { Game } from '../core/game';
import type { GridProjection } from '../core/maps/projection';
import { factionFlag, flagImage } from './flag';

/** A number with a German decimal comma. */
export const decimal = (n: number, digits = 1): string => n.toFixed(digits).replace('.', ',');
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

/**
 * Draws name and troop count over every territory big enough to hold them; with `playersOnly` just the players' (the start marks name the rest).
 * Peaceful tribes are many: named only when large, and counted only under the pointer (`hover`, a cell) or next to the player (`me`).
 */
export function drawLabels(ctx: CanvasRenderingContext2D, map: MapLibreMap, game: Game, proj: GridProjection, playersOnly = false, hover = -1, me: Faction | null = null): void {
  const canvas = ctx.canvas;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(canvas.clientWidth * dpr) || canvas.height !== Math.round(canvas.clientHeight * dpr)) {
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgb(0 0 0 / 80%)';
  if (game.provinces) return; // the troop badges of the province layer take the place of the names

  const cellPx = (map.project(proj.lngLat(proj.width, 0)).x - map.project(proj.lngLat(0, 0)).x) / proj.width;
  for (const f of game.factions) {
    if (!f.alive || f.cells === 0 || (playersOnly && f.type !== 'HUMAN_NATION')) continue;
    const span = Math.sqrt(f.cells) * cellPx;
    const tribe = f.type === 'AI_TRIBE';
    const quiet = peaceful(f);
    if (span < (quiet ? 70 : tribe ? 44 : 30) && f.type !== 'HUMAN_NATION') continue;
    const counted = !quiet || (hover >= 0 && game.owner[hover] === f.id) || !!me?.neighbors.includes(f.id);
    const p = map.project(proj.lngLat(f.sumX / f.cells + 0.5, f.sumY / f.cells + 0.5));
    if (p.x < -100 || p.y < -50 || p.x > canvas.clientWidth + 100 || p.y > canvas.clientHeight + 50) continue;

    const size = Math.max(12, Math.min(tribe ? 15 : 24, span * (tribe ? 0.14 : 0.2)));
    ctx.lineWidth = size / 4;
    ctx.fillStyle = tribe ? '#efe6cf' : '#ffffff';
    const flag = factionFlag(f);
    // A nation with a flag flies it in front of its name; everybody else has the icon of their kind.
    const name = tribe ? f.name : f.name.toUpperCase();
    const lines: [string, string][] = [
      [`${tribe ? '600' : '700'} ${size * 1.1}px 'Barlow Condensed', sans-serif`, flag ? name : `${factionIcon(f)} ${name}`],
    ];
    if (counted) lines.push([`600 ${Math.max(12, size * 0.85)}px Barlow, sans-serif`, formatTroops(f.troops)]);
    lines.forEach(([font, text], i) => {
      ctx.font = font;
      let x = p.x;
      const y = p.y + (i - (lines.length - 1) / 2) * size * 1.15;
      if (i === 0 && flag) {
        const flagW = size * 1.5;
        x += (flagW + size * 0.3) / 2;
        ctx.drawImage(flagImage(flag).canvas, x - ctx.measureText(text).width / 2 - flagW - size * 0.3, y - size / 2, flagW, size);
      }
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    });
  }
}

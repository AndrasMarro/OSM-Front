import type { Faction } from '../core/faction';
import type { Game } from '../core/game';
import { factionColor, type RGB } from '../render/territory';
import type { GameEnd } from './store.svelte';

/** How each nation's share of the land went, for the chart on the end screen. */
export interface ShareHistory {
  /** Ticks between two samples; sample `i` is the state at tick `i * step`. */
  step: number;
  /** Number of samples taken; every series has this length. */
  length: number;
  /** Shares in percent by faction id. */
  series: Map<number, number[]>;
}

const FIRST_STEP = 50;
const MAX_SAMPLES = 300;
/** Ground luminance is about 0.012: from here on a line stands out at 3:1 and more. */
const MIN_LUMINANCE = 0.18;

export const newShareHistory = (): ShareHistory => ({ step: FIRST_STEP, length: 0, series: new Map() });

/** Share of the land in percent of every living nation (tribes do not count). */
function shares(game: Game): Map<number, number> {
  const pm = game.provinces;
  const held = new Map<number, number>();
  if (pm) for (const p of pm.provinces) held.set(p.owner, (held.get(p.owner) ?? 0) + 1);
  const total = (pm ? pm.provinces.length : game.landCells) || 1;
  const out = new Map<number, number>();
  for (const f of game.factions) if (f.id && f.alive && f.type !== 'AI_TRIBE') out.set(f.id, (100 * (pm ? (held.get(f.id) ?? 0) : f.cells)) / total);
  return out;
}

/** Call as often as you like: it samples only when the next step is due. Memory stays bounded. */
export function recordShares(history: ShareHistory, game: Game): void {
  if (game.tick < history.length * history.step) return;
  const now = shares(game);
  while (game.tick >= history.length * history.step) {
    for (const id of now.keys()) if (!history.series.has(id)) history.series.set(id, new Array<number>(history.length).fill(0));
    for (const [id, points] of history.series) points.push(now.get(id) ?? 0);
    history.length++;
    if (history.length > MAX_SAMPLES) {
      for (const [id, points] of history.series)
        history.series.set(
          id,
          points.filter((_, i) => i % 2 === 0),
        );
      history.length = Math.ceil(history.length / 2);
      history.step *= 2;
    }
  }
}

/** The colour as a chart line: lightened towards white until it can be read on the dark ground. */
function lineColor(f: Faction): string {
  let rgb: RGB = factionColor(f);
  const linear = (v: number) => (v <= 10 ? v / 3294 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  while (0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]) < MIN_LUMINANCE) rgb = rgb.map((v) => Math.round(v + (255 - v) * 0.15)) as RGB;
  return `rgb(${rgb.join(' ')})`;
}

/** The player and the five nations that were ever largest, ending with how things stand now. */
export function topShares(history: ShareHistory, meId: number, game: Game): GameEnd['history'] {
  const now = shares(game);
  // The game may have ended between two samples: the last state belongs on the chart.
  const late = game.tick > (history.length - 1) * history.step;
  const all = [...history.series].map(([id, points]) => ({ id, points: late ? [...points, now.get(id) ?? 0] : points.slice() }));
  const peak = (s: { points: number[] }) => s.points.reduce((a, b) => Math.max(a, b), 0);
  const others = all.filter((s) => s.id !== meId).sort((a, b) => peak(b) - peak(a) || a.id - b.id);
  return [...all.filter((s) => s.id === meId), ...others.slice(0, 5)].map(({ id, points }) => {
    const f = game.factions[id];
    return { name: f.name, color: lineColor(f), mine: id === meId, points };
  });
}

import type { MapTheme } from '../core/maps/types';
import { t, tn } from '../i18n';

/** Look of a world: name in the player's language, space colour behind the map, and one colour and one name per terrain id (Terrain enum order). */
export interface ThemeStyle {
  label: string;
  space: string;
  palette: string[];
  names: string[];
}

const EARTH_NAMES = [tn('Wasser'), tn('Ebene'), tn('Stadt'), tn('Wald'), tn('Gebirge'), tn('Autobahn'), tn('Schiene'), tn('Eis'), tn('Außerhalb der Karte')];
const EARTH_PALETTE = ['#9cc3e6', '#cfd9b0', '#b7b0a6', '#7fa56a', '#8d8478', '#e0c27a', '#6e6a66', '#f2f7fb', '#0b0f15'];

export const THEMES: Record<MapTheme, ThemeStyle> = {
  earth: { label: tn('Erde'), space: '#0b0f15', palette: EARTH_PALETTE, names: EARTH_NAMES },
  plain: { label: t('Einfach'), space: '#0b0f15', palette: EARTH_PALETTE, names: EARTH_NAMES },
  // Its own ground is drawn by atlas.ts from the country outlines; grids and names are the Earth's.
  atlas: { label: 'Atlas', space: '#0b0f15', palette: EARTH_PALETTE, names: EARTH_NAMES },
  mars: {
    label: 'Mars',
    space: '#0a0608',
    palette: ['#1d4f86', '#b4623a', '#d8d0c4', '#8a4a2e', '#d9a05b', '#e8c27a', '#4b2a22', '#e6f0fa', '#0a0608'],
    names: [tn('Meer'), tn('Regolith'), tn('Kuppelsiedlung'), tn('Geröllfeld'), tn('Vulkan/Kraterrand'), tn('Trasse'), tn('Lavaröhre'), tn('Polkappe'), tn('Außerhalb der Karte')],
  },
  moon: {
    label: tn('Mond'),
    space: '#05060a',
    palette: ['#1e2c4c', '#9a9a9c', '#d8dbe0', '#74767a', '#c4c4c6', '#e2dccb', '#4c4d52', '#dfeaf5', '#05060a'],
    names: [tn('Mare'), tn('Hochland'), tn('Mondbasis'), tn('Trümmerfeld'), tn('Kraterrand'), tn('Trasse'), tn('Lavarille'), tn('Eiskrater'), tn('Außerhalb der Karte')],
  },
};

export const themeOf = (pack: { theme?: MapTheme } | null | undefined): ThemeStyle => THEMES[pack?.theme ?? 'earth'];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Vertical order for the cheap relief: water < ice < plains (also urban, roads) < forest < mountain. */
const RANK = [0, 2, 2, 3, 4, 2, 2, 1, 0];

/**
 * Paints a terrain grid with a theme palette: per-cell hash noise of about +-6 % brightness
 * and a relief shade from the height rank of the NW and SE neighbours. `hash` is passed in to keep this file free of core imports.
 */
export function paintGround(canvas: HTMLCanvasElement | OffscreenCanvas, terrain: Uint8Array, w: number, h: number, theme: ThemeStyle, hash: (x: number, y: number) => number, relief = true): void {
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const img = ctx.createImageData(w, h);
  const pal = theme.palette.map(rgb);
  const rank = (x: number, y: number, own: number) => (x < 0 || y < 0 || x >= w || y >= h ? own : RANK[terrain[y * w + x]] ?? 0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const t = terrain[i];
      const c = pal[t] ?? pal[0];
      const own = RANK[t] ?? 0;
      let k = 1 + (hash(x, y) - 0.5) * 0.12;
      if (relief) k += (rank(x + 1, y + 1, own) - rank(x - 1, y - 1, own)) * -0.035;
      for (let j = 0; j < 3; j++) img.data[i * 4 + j] = Math.max(0, Math.min(255, c[j] * k));
      img.data[i * 4 + 3] = t === 8 ? 0 : 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

import type { MapPackDefinition } from '../core/maps/types';

const STORAGE_KEY = 'osm-front:maps';
/** An imported file larger than this is not a map pack. */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

/** The maps made or imported in this browser. */
export function stored(): MapPackDefinition[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Remembers these maps in this browser (replacing the list). */
export function store(packs: MapPackDefinition[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(packs));
  } catch {
    // Storage full or disabled: the map still works until the page is closed.
  }
}

/** Terrain as a PNG data URL, one pixel per cell, red channel = terrain id (what the 'mask' terrain source reads). */
export function encodeMask(terrain: Uint8Array, width: number, height: number): string {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < terrain.length; i++) {
    image.data[i * 4] = terrain[i]; // red channel = terrain id
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}

/** The pack as a file the player can keep, share and import again. The terrain travels inside it as a PNG mask. */
export function exportPack(pack: MapPackDefinition, terrain: Uint8Array, width: number, height: number): void {
  const full: MapPackDefinition = { ...pack, grid: { width }, terrain: { type: 'mask', url: encodeMask(terrain, width, height) } };
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([JSON.stringify(full)], { type: 'application/json' })),
    download: `${pack.id}.osmfront.json`,
  });
  link.click();
  URL.revokeObjectURL(link.href);
}

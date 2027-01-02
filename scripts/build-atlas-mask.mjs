/**
 * Bakes the terrain mask of the map "Welt (echte Größen)": the grid of the ordinary world map, resampled
 * cell by cell into the Equal Earth projection, one grey pixel per cell (value = terrain id).
 * Run once, with the dev server up (it loads OSM and elevation tiles in the browser):
 *   npm run dev -- --port 5175
 *   NODE_PATH=$(npm root -g) node scripts/build-atlas-mask.mjs http://localhost:5175
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { crc32, deflateSync } from 'node:zlib';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5173';
const out = new URL('../src/assets/maps/world-equal-earth.png', import.meta.url);

const browser = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {});
const page = await (await browser.newContext({ ignoreHTTPSErrors: false })).newPage();
await page.goto(url);
const { width, height, base64 } = await page.evaluate(async () => {
  const load = (path) => import(/* @vite-ignore */ path);
  const { loadTerrain } = await load('/src/osm/terrain.ts');
  const { GridProjection } = await load('/src/core/maps/projection.ts');
  const { mapRegistry } = await load('/src/core/maps/registry.ts');
  const { ATLAS_BBOX, fromAtlas, toAtlas } = await load('/src/core/maps/equal-earth.ts');
  const { Terrain } = await load('/src/core/terrain.ts');

  // The World map itself ends at 74 degrees south.
  const world = { ...mapRegistry.get('World'), bbox: [-180, -85, 180, 85] };
  const source = new GridProjection(world.bbox, 1600);
  const terrain = await loadTerrain(world, source);
  const proj = new GridProjection(ATLAS_BBOX, mapRegistry.get('WorldEqualArea').grid.width);
  const { width: w, height: h } = proj;
  const grid = new Uint8Array(w * h).fill(Terrain.OUT_OF_BOUNDS);
  const line = (t) => t === Terrain.HIGHWAY || t === Terrain.RAIL;
  const water = (t) => t === Terrain.WATER;
  for (let i = 0; i < grid.length; i++) {
    const at = fromAtlas(...proj.lngLat((i % w) + 0.5, Math.floor(i / w) + 0.5));
    if (!at) continue;
    const [lng, lat] = at;
    if (lat < -85) grid[i] = Terrain.ICE;
    else if (lat > 85) grid[i] = Terrain.WATER;
    else {
      const t = terrain[source.cellAt(lng, lat)] ?? Terrain.WATER;
      // Roads and rails are one cell wide: sampled they would break into dots. They are set below instead.
      grid[i] = line(t) ? Terrain.PLAINS : t;
    }
  }
  for (let i = 0; i < terrain.length; i++) {
    const t = terrain[i];
    if (water(t)) continue;
    const cell = proj.cellAt(...toAtlas(...source.lngLat((i % source.width) + 0.5, Math.floor(i / source.width) + 0.5)));
    if (cell < 0 || grid[cell] === Terrain.OUT_OF_BOUNDS) continue;
    if (line(t)) grid[cell] = t;
    else if (water(grid[cell])) {
      // An island smaller than a cell of the new grid would vanish: it keeps one.
      const x = cell % w;
      const around = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1].map((d) => cell + d).filter((n) => n >= 0 && n < grid.length && Math.abs((n % w) - x) < 2);
      if (around.every((n) => water(grid[n]) || grid[n] === Terrain.OUT_OF_BOUNDS)) grid[cell] = t;
    }
  }
  let binary = '';
  for (let i = 0; i < grid.length; i += 8192) binary += String.fromCharCode(...grid.subarray(i, i + 8192));
  return { width: w, height: h, base64: btoa(binary) };
});
await browser.close();

/** A grey 8-bit PNG without any colour chunk, so the browser hands the values back unchanged. */
function png(grid, w, h) {
  const rows = Buffer.alloc((w + 1) * h); // filter byte 0 per row: the values repeat, deflate does the rest
  for (let y = 0; y < h; y++) grid.copy(rows, y * (w + 1) + 1, y * w, (y + 1) * w);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const frame = Buffer.alloc(8);
    frame.writeUInt32BE(data.length, 0);
    frame.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header.set([8, 0, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const file = png(Buffer.from(base64, 'base64'), width, height);
writeFileSync(out, file);
console.log(`${out.pathname}: ${width}x${height}, ${(file.length / 1024).toFixed(0)} KB`);

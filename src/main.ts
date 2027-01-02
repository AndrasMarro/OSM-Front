import { Map as MapLibreMap, MercatorCoordinate, setWorkerUrl, type LngLat, type CanvasSource, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { buildingRegistry, canBuild, canUpgrade, CITY_TIERS, linkedCity, MAX_LEVEL, price, sellValue, upgradeCost, type Building, type BuildingDefinition, type OrderResult } from './core/buildings';
import type { CommandResult } from './core/commands';
import type { DiplomaticStatus, Treaty } from './core/diplomacy';
import { peaceful, tribeWorth, type Faction } from './core/faction';
import { MAX_NAME, sanitizeNation, type NationProfile } from './core/nation';
import { healName } from './core/nation-presets';
import { CAPITAL_RADIUS, MIN_START_CELLS, DIFFICULTY, NEUTRAL, RETREAT_LOSS_PCT, TICKS_PER_SECOND, type Difficulty, type Game, type GameEvent, type RealCity } from './core/game';
import { hostileTo, reachable, reinforcement, roundTicks, syncTroops, turnTicksLeft } from './core/provinces';
import { afterStrike, amountOf, boardClick, draggable, dropOrder, forecast, movesByItself, parseAmount, percentText, regionStatus, RESERVE, stepAmount, type Amount, type BoardOrder, type BoardState, type Refusal } from './ui/board';
import { nearestLand } from './core/snap';
import { CAPITALS, REAL_CITIES } from './core/maps/cities';
import { toAtlas } from './core/maps/equal-earth';
import { GridProjection, worldX, worldY } from './core/maps/projection';
import { mapRegistry, validateMapPack } from './core/maps/registry';
import type { BBox, MapPackDefinition } from './core/maps/types';
import { createGame, nameProvinces } from './core/setup';
import { isLand, Terrain } from './core/terrain';
import { etaTicks, mirvWarheads, planLaunch, sellUnitValue, unitCost, unitRegistry, type LaunchPlan, type UnitDefinition } from './core/units';
import * as account from './net/account';
import type { GameRow } from './net/account';
import { Lobby } from './net/lobby';
import { Lockstep, SPEEDS, TICK_MS, type PlayerCommand } from './net/lockstep';
import { localTransport, meetsPeerToPeer, P2P_PREFIX, persist, relayTransport, trysteroTransport, type Transport } from './net/transport';
import { aroundBox, borderLines, dimLand, ownLand } from './osm/countries';
import { lang, locale, t, tn, translatePage } from './i18n';
import { loadEnglishPlaces } from './i18n/places';
import { loadDivision, loadPlaces } from './osm/places';
import { loadTerrain } from './osm/terrain';
import { factionFlag, flagElement, flagImage } from './render/flag';
import { CITY_COLOR, showStarts } from './render/starts';
import { buildingIconUrl, unitIconUrl } from './render/icons';
import { fadeRegionLabels, paintLabels, PAPER_SEA, staffMap } from './render/basemap';
import { clearLabels, decimal, drawLabels, factionIcon, formatTroops, landShare } from './render/labels';
import { largestPiece } from './render/largest-piece';
import { addGold, addPing, addShot, addSink, drawOverlay, frontOf, stillness, type Ghost } from './render/overlay';
import { addFlash, clearFlashes, drawModes, geometryOf, NEUTRAL_COLOR, regionInk, type ModeView } from './render/modes';
import { factionColor, paletteStamp, TerritoryPainter } from './render/territory';
import { onVision, setVision, vision, type Vision } from './render/vision';
import { TerritoryLayer } from './render/territory-layer';
import { previewCanvas } from './render/preview';
import { paintGround, themeOf } from './render/themes';
import { showAtlas } from './render/atlas';
import { generatePlanet } from './core/maps/planets';
import { hash } from './core/maps/synth';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { setCursor, type CursorKind } from './ui/cursors';
import { flushSync, mount } from 'svelte';
import App from './ui/App.svelte';
import Fronts from './ui/components/Fronts.svelte';
import { icon } from './ui/icons';
import { actionOf, keyName, onKeys, TARGET_UNITS } from './ui/keys';
import { exportPack, store as storeMaps, stored as storedMaps } from './ui/custom-maps';
import { actions, boardIdentity, boardRules, checkedProvinces, checkedSettings, currentDifficulty, currentMapId, currentRules, defaultRules, isOldDefault, mainRules, mergeOptions, optionsFor, PLAYER_COLORS, ruleFields, reportGame, shownThrows, storeNation, storeOptions, storeProvinces, storeRules, THROW_MS, trackGame, ui, withOptions, type GameEnd, type GameKind, type DiplomacyView, type FrontView, type OfferView } from './ui/store.svelte';
import { gameFacts } from './ui/achievements';
import { questProgress } from './ui/quests';
import { Radial, type RadialItem, type RadialSpec } from './ui/radial';
import { DEFAULT_MUSIC, getMusic, getTrack, getVolume, isTrack, nowPlaying, play, played, setMusic, setTrack, setVolume, type Sound } from './ui/sound';
import { TRACK_CHOICES } from './ui/tracks';
import { newShareHistory, recordShares, topShares, type ShareHistory } from './ui/history';
import { Tutorial } from './ui/tutorial';

const BASEMAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const LAYER = 'territory';
/** The player wins by holding this share of all land. */
/** In multiplayer the world starts moving once everybody has picked a start, or after this long. */
const SPAWN_WAIT_MS = 30_000;
const STATUS_LABEL: Record<DiplomaticStatus, string> = { War: t('Krieg'), Neutral: t('Neutral'), NonAggressionPact: t('Nichtangriffspakt'), Alliance: t('Bündnis') };
const TREATY_LABEL: Record<Treaty, string> = { NonAggressionPact: t('Nichtangriffspakt'), Alliance: t('Bündnis'), TradeAgreement: t('Handelsabkommen') };
/** Why an order was refused. */
const REFUSAL: Record<Exclude<OrderResult, 'ok'>, string> = {
  gold: t('Nicht genug Gold.'),
  place: t('Das geht nur auf deinem eigenen Gebiet.'),
  spacing: t('Zu nah am nächsten Gebäude.'),
  coast: t('Dieses Gebäude muss direkt am Wasser stehen.'),
  base: t('Dafür fehlt das passende Gebäude.'),
  range: t('Außer Reichweite, oder es gibt keinen Seeweg dorthin.'),
  target: t('Das ist kein gültiges Ziel.'),
  shore: t('Kein erreichbares Ufer in der Nähe des Ziels.'),
  troops: t('Dafür hast du keine Truppen übrig.'),
  reload: t('Das Raketensilo lädt nach.'),
  arming: t('Noch im Bau – gleich einsatzbereit.'),
  level: t('Das Gebäude hat schon die höchste Stufe.'),
  disabled: t('In diesem Spiel ausgeschaltet.'),
};
/** The same reasons, short enough to hang on the cursor while placing a building. */
const BUILD_HINT: Partial<Record<OrderResult, string>> = { place: t('Nicht dein Gebiet'), spacing: t('Zu nah am nächsten Gebäude'), coast: t('Kein Küstenfeld'), gold: t('Zu wenig Gold'), level: t('Höchste Stufe erreicht'), disabled: t('In diesem Spiel aus') };
/** Gold in one gift. */
const GOLD_GIFT = 100;
/** Units that get a key of their own (after the buildings) to aim them straight at the map. */

interface Session {
  pack: MapPackDefinition;
  proj: GridProjection;
  game: Game;
  lockstep: Lockstep;
  painter: TerritoryPainter;
  over: boolean;
  /** What the end screen has shown: nothing yet, this player's fall, or the final result. */
  ending: 'none' | 'fallen' | 'decided';
  /** The speed to resume when the end screen paused the game, else 0. */
  endSpeed: number;
  shares: ShareHistory;
  /** Factions the player has conquered. */
  conquered: Set<number>;
  /** What the player has sent out in this game, for the achievements. */
  sent: Set<'mirv' | 'landing'>;
  /** Newest unit id seen, to notice a MIRV starting. */
  seenUnit: number;
  /** False while players are still picking their starting areas. */
  running: boolean;
  startedAt: number;
  /** Cell the context menu is open for, or -1. */
  selected: number;
  /** Id of the warship picked for re-stationing, or -1. */
  ship: number;
  /** Factions the player is known to be at war with, to announce new wars once. */
  wars: Set<number>;
  /** What the offers panel currently shows, to rebuild it only on change. */
  offers: string;
  /** What to tell the player about each of their commands still on its way through the host. */
  feedback: ((result: CommandResult) => string)[];
  /** Events already heard. Not by tick: a command in a paused game emits at a tick that does not move on. */
  heard: WeakSet<GameEvent>;
  /** The most land the player ever held, for the summary at the end. */
  peakCells: number;
  difficulty: Difficulty;
  /** Provinces mode: the selected province, or -1; and the one under the pointer. */
  province: number;
  hoverProvince: number;
  /** Provinces mode: the move action is on; a foreign province marked for a second click (or -1); the region outlined from its panel (or -1). */
  moving: boolean;
  target: number;
  hoverRegion: number;
  /** Classic mode: the turn and step last seen, to notice their changes. */
  turnSeen: string;
  stepSeen: string;
  /** The team toast has been shown. */
  teamNoted: boolean;
  /** Peaceful and elite tribes the player attacked: what they were worth then, or -1 once somebody else joined in. For the loot shown at the end. */
  prey: Map<number, number>;
  /** The player's latest conquests, merged into one message while they come within a second of each other. */
  spoils: { at: number; count: number; gold: number; prizeOnly: boolean; nation: boolean };
  /** Gold and tick at the last look, to notice gold that is not income. */
  goldSeen: { gold: number; tick: number };
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hud = $('hud');
const banner = $('banner');
const toastEl = $('toast');
const strength = $<HTMLInputElement>('strength');
const labels = $<HTMLCanvasElement>('labels').getContext('2d')!;

/** The dark around the world (and behind planet maps without a colour of their own). */
const SPACE = '#0b0f15';
/** Width of the menu panel over the left of the map; 0 in a game and where it covers almost everything. */
let menuLeft = 0;
/** The menu covers the left side: the map is fitted into what stays visible, unless it covers almost all, as on phones. */
const menuWidth = (): number => {
  const right = document.querySelector('.setup .panel, .title-screen .column')?.getBoundingClientRect().right ?? 0;
  return right < innerWidth * 0.7 ? right : 0;
};
const mapBox = document.getElementById('map')!;
let zoomRange: [min: number, max: number] = [0, 22];
/** The zoom at which a box just fits into a view of this size. */
const fitZoom = ([w, s, e, n]: BBox, width: number, height: number) =>
  Math.log2(Math.min(width / (worldX(e) - worldX(w)), height / (worldY(Math.max(-85, s)) - worldY(Math.min(85, n)))) / 512);
let zoomFor = (): void => {};
/** In a game the camera may look beyond the map, so that nothing at its edge is stuck under the HUD. */
let inGame = false;
/** In a game, this share of the view can always be filled from beyond a world edge: 40 % of it still shows the map. */
const EDGE = 0.1;
/**
 * In a game, zooming out ends where the whole map shows with room for the HUD around it. In the menu it ends a little
 * beyond the map itself, and where the world would get smaller than the view.
 */
function limitZoom(pack: MapPackDefinition, max: number, playing: boolean): void {
  zoomFor = () => limitZoom(pack, max, playing);
  inGame = playing;
  const { clientWidth, clientHeight } = mapBox;
  const free = clientWidth - menuLeft;
  if (playing) {
    const whole = fitZoom(pack.bbox, clientWidth - Math.min(640, clientWidth * 0.4), clientHeight - Math.min(260, clientHeight * 0.35));
    // Below 0 on small screens: a world map is 512 px wide at zoom 0.
    const pad = session?.game.provinces ? gamePadding(session.game) : null;
    const board = pad ? fitZoom(pack.bbox, clientWidth - pad.left - pad.right, clientHeight - pad.top - pad.bottom) : whole;
    zoomRange = [Math.max(-2, Math.min(max, whole, board)), max];
  } else {
    // The menu shows a world map whole.
    const world = fitZoom([-180, -85, 180, 85], free - 80, clientHeight - 80);
    zoomRange = [Math.max(0, world, Math.min(max, fitZoom(pack.bbox, free - 80, clientHeight - 80) - 0.7)), max];
  }
  map.setMinZoom(zoomRange[0]);
  map.setMaxZoom(max);
}
/** The cells the land of the map lies between: x and y of the first, x and y after the last. */
function landBox({ terrain, width }: Game): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, 0, 0];
  terrain.forEach((t, c) => {
    if (!isLand(t)) return;
    const x = c % width, y = Math.floor(c / width);
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x + 1);
    box[3] = Math.max(box[3], y + 1);
  });
  return box;
}
/** What the panels cover of the map when a game begins. The board of the province game lies between them, whole. */
function gamePadding(game: Game): { top: number; left: number; right: number; bottom: number } {
  // Room at the bottom for the hotkey bar.
  if (!game.provinces) return { top: 20, left: 20, right: 20, bottom: 90 };
  if (innerWidth <= 720) return { top: game.rules.turns ? 300 : 180, left: 8, right: 8, bottom: 220 };
  const [left, right] = innerWidth >= 1200 ? [330, 410] : [20, 20]; // the lists of regions and rulers
  return { top: tutorial ? 270 : game.rules.turns ? 215 : 70, left, right, bottom: 190 };
}
/**
 * Keeps the camera on the world. In a game each world edge can be brought up to 40 % into the view. In the menu, along each axis the world covers everything visible, or - zoomed out
 * further - sits centred in it. Visible is what the menu panel leaves free.
 */
function onWorld(lngLat: LngLat, wanted: number): { center: LngLat; zoom: number } {
  const { clientWidth: w, clientHeight: h } = mapBox;
  // This replaces MapLibre's own limits, so the zoom range has to be kept here too.
  const zoom = Math.max(zoomRange[0], Math.min(zoomRange[1], wanted));
  const size = 512 * 2 ** zoom;
  // `lo` and `hi` are the centres at which a world edge meets the edge of the view; crossed: the world is smaller.
  const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  const at = MercatorCoordinate.fromLngLat(lngLat);
  const x = inGame ? clamp(at.x, (EDGE * w) / size, 1 - (EDGE * w) / size) : clamp(at.x, (w / 2 - menuLeft) / size, 1 - w / 2 / size);
  const y = inGame ? clamp(at.y, (EDGE * h) / size, 1 - (EDGE * h) / size) : clamp(at.y, h / 2 / size, 1 - h / 2 / size);
  return { center: new MercatorCoordinate(x, y).toLngLat(), zoom };
}
translatePage(); // index.html stands in German; first, so that a failed start is said in the player's language too
// MapLibre looks for its worker next to its own module, which no longer exists once bundled.
setWorkerUrl(workerUrl);
const map = new MapLibreMap({
  container: 'map',
  center: [10, 30],
  zoom: 1.5,
  dragRotate: false,
  // A press that moves less than this many pixels is a click; anything more pans the map.
  clickTolerance: 5,
  pitchWithRotate: false,
  touchPitch: false,
  attributionControl: { compact: true },
  // One world only: zoomed far out, MapLibre would otherwise repeat it side by side.
  renderWorldCopies: false,
  transformConstrain: onWorld,
});
// Chrome manages colours and Firefox on Windows does not: on a wide-gamut screen the same map looked washed out in Chrome.
if (matchMedia('(color-gamut: p3)').matches) {
  const gl = map.getCanvas().getContext('webgl2');
  if (gl && 'drawingBufferColorSpace' in gl) gl.drawingBufferColorSpace = 'display-p3';
}
map.on('resize', () => {
  // In the menu the selected map stays framed beside the panel - unless the player frames or draws a map of their own.
  if (ui.menu && !ui.picking && ui.editor === null) return frameSelected();
  if (ui.menu) menuLeft = menuWidth();
  zoomFor();
});
map.touchZoomRotate.disableRotation();
// The keyboard moves the camera through our own handler (WASD and arrows, smoothly), and a fast
// series of attack clicks must never zoom the map.
map.keyboard.disable();
map.doubleClickZoom.disable();
/** Ids of the basemap's own layers, hidden on worlds without an Earth basemap. */
let baseLayers: string[] = [];
const mapReady = new Promise<void>((resolve) =>
  map.once('style.load', () => {
    baseLayers = map.getStyle().layers.map((l) => l.id).filter((id) => id !== 'space');
    resolve();
  }),
);
map.setStyle(BASEMAP_STYLE, { transformStyle: (_, style) => staffMap(style, SPACE) });
map.once('load', () => {
  // The compact credits start folded; a tap on the "i" opens them.
  const credits = map.getContainer().querySelector('.maplibregl-ctrl-attrib');
  credits?.classList.remove('maplibregl-compact-show');
  credits?.removeAttribute('open');
});
/** The first picture stays covered until it is complete: no single tiles, no borders popping in, no flight across the world. */
let mapShown = false;
function showMap(): void {
  mapShown = true;
  document.body.classList.add('map-shown');
}
setTimeout(showMap, 6000); // a slow connection: a map in pieces is better than none
const terrainNames = () => themeOf(session?.pack).names;
/** Is the province game on the table? */
const isBoard = () => !!session?.game.provinces;
const themed = (pack: MapPackDefinition | null | undefined) => (pack?.theme ?? 'earth') !== 'earth';

/** Terrain of the planet packs for the menu preview, generated once per pack id. */
const menuTerrain = new Map<string, Uint8Array>();
let groundKey = '';
/**
 * Earth maps show the OSM basemap; other themes hide it (and the borders) behind a space colour and a
 * ground picture painted once from the terrain grid. `terrain` is the game's own grid; the menu generates its own.
 * The province game lies on paper: its board covers all land, so no ground shows at all.
 */
async function applyTheme(pack: MapPackDefinition | null, terrain?: Uint8Array): Promise<void> {
  await mapReady;
  const board = isBoard();
  const off = board || themed(pack);
  for (const id of baseLayers) map.setLayoutProperty(id, 'visibility', off ? 'none' : 'visible');
  map.setLayoutProperty('space', 'visibility', off ? 'visible' : 'none');
  if (off) map.setPaintProperty('space', 'background-color', board ? PAPER_SEA : themeOf(pack).space);
  const key = off ? `${pack!.id}:${terrain ? 'game' : 'menu'}:${pack!.terrain.type === 'mask' ? pack!.terrain.url.length : ''}` : '';
  if (key !== groundKey || terrain) {
    groundKey = key;
    if (map.getLayer('ground')) map.removeLayer('ground');
    if (map.getSource('ground')) map.removeSource('ground');
  }
  const atlas = showAtlas(map, board ? null : pack); // adds the atlas ground, or hides it
  if (board || pack?.theme === 'atlas') return atlas.then(() => paintLabels(map)); // the atlas brings its own labels, late
  if (!off || map.getSource('ground')) return;
  let grid = terrain;
  if (!grid && pack!.terrain.type === 'planet') {
    const proj = new GridProjection(pack!.bbox, pack!.grid.width);
    grid = menuTerrain.get(pack!.id) ?? generatePlanet(pack!.terrain.planet, proj.width, proj.height, pack!.terrain.seed);
    menuTerrain.set(pack!.id, grid);
  }
  if (!grid && pack!.terrain.type === 'mask') {
    // An edited map keeps its id, so the cache is keyed by the mask too.
    const cacheKey = key;
    grid = menuTerrain.get(cacheKey) ?? (await loadTerrain(pack!, new GridProjection(pack!.bbox, pack!.grid.width)).catch(() => undefined));
    if (grid) menuTerrain.set(cacheKey, grid);
    if (groundKey !== key || map.getSource('ground')) return; // another map was picked meanwhile
  }
  if (!grid) return;
  const proj = new GridProjection(pack!.bbox, pack!.grid.width);
  const canvas = document.createElement('canvas');
  paintGround(canvas, grid, proj.width, proj.height, themeOf(pack), hash);
  const [west, south, east, north] = pack!.bbox;
  map.addSource('ground', {
    type: 'canvas',
    canvas,
    animate: false,
    coordinates: [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ],
  });
  const above = map.getLayer(LAYER) ? LAYER : map.getLayer('outside') ? 'outside' : map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  map.addLayer({ id: 'ground', type: 'raster', source: 'ground', paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, above);
}

/**
 * Real country borders as glowing lines: every border faintly, the outer line of the map's own
 * countries brightly. Strong behind the menu, subdued during a game.
 */
const BORDER_LAYERS = ['borders-all', 'borders-glow', 'borders-pack', 'borders-edge'];
const OUTSIDE_LAYERS = ['outside', 'outside-land', 'outside-water', ...BORDER_LAYERS];
/** Land that is not part of the map. Opaque: overlapping layers show no seam, and nothing of the ground shines through. */
const OUTSIDE = '#647c7a';
let bordersFor: string | null | undefined;
let outsideFor: string | undefined;
async function showBorders(pack: MapPackDefinition | null, subdued: boolean): Promise<void> {
  await mapReady;
  if (isBoard() || themed(pack)) {
    for (const id of OUTSIDE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    return;
  }
  for (const id of OUTSIDE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
  try {
    // Every map has its own box edge (and maybe outline), so the lines are per map.
    const key = pack?.id ?? null;
    if (!map.getSource('borders')) {
      const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
      map.addSource('borders', { type: 'geojson', data: empty });
      map.addSource('outside', { type: 'geojson', data: empty });
      const before = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
      // Land that is not part of the map, dimmed evenly along real outlines: no dark rectangle around the grid.
      map.addLayer({ id: 'outside', type: 'fill', source: 'outside', paint: { 'fill-color': OUTSIDE } }, before);
      // The sea is never dimmed: the basemap's water again on top of the dimming.
      const water = map.getStyle().layers.find((l) => l.type === 'fill' && l['source-layer'] === 'water');
      if (water && water.type === 'fill') map.addLayer({ ...water, id: 'outside-water' }, before);
      map.addLayer({ id: 'borders-all', type: 'line', source: 'borders', filter: ['==', ['get', 'kind'], 'all'], paint: { 'line-color': '#8a7a5c', 'line-width': 0.8 } }, before);
      map.addLayer({ id: 'borders-glow', type: 'line', source: 'borders', filter: ['==', ['get', 'kind'], 'pack'], paint: { 'line-color': '#f7f1de', 'line-width': 7, 'line-blur': 6 } }, before);
      map.addLayer({ id: 'borders-pack', type: 'line', source: 'borders', filter: ['==', ['get', 'kind'], 'pack'], paint: { 'line-color': '#f7f1de', 'line-width': 1.6 } }, before);
      // Where the map's box cuts through land: dashed, so the edge reads as an edge.
      map.addLayer({ id: 'borders-edge', type: 'line', source: 'borders', filter: ['==', ['get', 'kind'], 'edge'], paint: { 'line-color': '#f7f1de', 'line-width': 1.6, 'line-dasharray': [2, 2] } }, before);
    }
    if (bordersFor !== key) {
      bordersFor = key;
      const data = await borderLines(pack);
      if (bordersFor === key) map.getSource<GeoJSONSource>('borders')?.setData(data);
    }
    if (outsideFor !== pack?.id) {
      outsideFor = pack?.id;
      const land = pack && (await dimLand(pack, OUTSIDE));
      if (outsideFor !== pack?.id) return; // another map was picked meanwhile
      map.getSource<GeoJSONSource>('outside')?.setData({ type: 'FeatureCollection', features: pack ? [aroundBox(pack.bbox)] : [] });
      if (map.getLayer('outside-land')) map.removeLayer('outside-land');
      if (map.getSource('outside-land')) map.removeSource('outside-land');
      if (land) {
        const [w, s, e, n] = pack.bbox;
        map.addSource('outside-land', { type: 'canvas', canvas: land, animate: false, coordinates: [[w, n], [e, n], [e, s], [w, s]] });
        map.addLayer({ id: 'outside-land', type: 'raster', source: 'outside-land', paint: { 'raster-fade-duration': 0 } }, map.getLayer('outside-water') ? 'outside-water' : 'borders-all');
      }
    }
    const opacity = subdued ? [0.5, 0.18, 0.75, 0.65] : [0.7, 0.28, 0.9, 0.85];
    map.setPaintProperty('borders-glow', 'line-width', subdued ? 6 : 9);
    map.setPaintProperty('borders-pack', 'line-width', subdued ? 1.6 : 2.4);
    map.setPaintProperty('borders-edge', 'line-width', subdued ? 1.4 : 2);
    // Close up in a game the coarse outline would run beside the real coast, so it fades out; the dimmed land still shows the edge.
    const near = zoomRange[0] + 1;
    BORDER_LAYERS.forEach((id, i) => map.setPaintProperty(id, 'line-opacity', subdued && (id === 'borders-glow' || id === 'borders-pack') ? ['interpolate', ['linear'], ['zoom'], near, opacity[i], near + 1, 0] : opacity[i]));
  } catch (err) {
    console.warn('country borders unavailable', err);
  }
}

let session: Session | null = null;
/** The multiplayer room, if the player is in one. */
let lobby: Lobby | null = null;
/** Id of the room in the address bar, also while the connection to it is still being made. */
let room: string | null = null;
/** Bumped on every map change so a slow terrain download cannot start a stale game. */
let generation = 0;
/** The peer whose game this session plays (null: our own or none). A repeated 'start' from it is ignored. */
let gameHost: string | null = null;
/** Connection note for the banner ('' while the connection is fine); it wins over the game's own messages. */
let netNote = '';

const me = () => session?.lockstep.me ?? null;

/** A click on water next to land counts as a click on the land: within 2 cells or about 12 screen px. */
function snapToLand(cell: number): number {
  if (!session || cell < 0) return cell;
  const { game, proj } = session;
  const a = map.project(proj.lngLat(0, 0));
  const b = map.project(proj.lngLat(1, 0));
  const px = Math.max(0.01, Math.abs(b.x - a.x));
  const land = nearestLand(game.terrain, game.width, game.height, cell, Math.max(2, Math.ceil(12 / px)));
  return land < 0 ? cell : land;
}

// --- sound, help and the end of a game -------------------------------------------

/** What a successful order sounds like, by kind; anything else gets the plain confirmation. */
const ORDER_SOUND: Partial<Record<PlayerCommand['type'], Sound>> = { build: 'build', attack: 'attack', spawn: 'build', upgrade: 'upgrade', sell: 'sell', sellUnit: 'sell', place: 'place', shift: 'place' };
const EVENT_SOUND: Record<GameEvent['type'], Sound> = { explosion: 'explosion', nuke: 'nuke', intercept: 'intercept', landing: 'landing', repelled: 'hit', hit: 'hit', sunk: 'explosion', captured: 'offer', battle: 'battle', capital: 'capital', conquest: 'conquer' };

const volumeSlider = $<HTMLInputElement>('volume');
/** The volume before muting, to come back to. */
let unmuted = getVolume() || 0.6;
function showVolume(): void {
  volumeSlider.value = `${Math.round(getVolume() * 100)}`;
  $('volume-value').textContent = getVolume() === 0 ? t('aus') : t('{n} %', { n: volumeSlider.value });
  musicSlider.value = `${Math.round(getMusic() * 100)}`;
  $('music-value').textContent = getMusic() === 0 ? t('aus') : t('{n} %', { n: musicSlider.value });
  trackSelect.value = getTrack();
}
const musicSlider = $<HTMLInputElement>('music');
const trackSelect = $<HTMLSelectElement>('track');
trackSelect.append(...TRACK_CHOICES.map(({ id, name }) => new Option(name, id)));
/** Volume, music and piece belong to the person: shown in the game menu and the settings, kept with the account. */
actions.soundChanged = () => {
  if (getVolume() > 0) unmuted = getVolume();
  showVolume();
  saveSettings();
};
musicSlider.addEventListener('input', () => {
  setMusic(Number(musicSlider.value) / 100);
  actions.soundChanged();
});
trackSelect.addEventListener('change', () => {
  setTrack(isTrack(trackSelect.value) ? trackSelect.value : 'mix');
  actions.soundChanged();
});
volumeSlider.addEventListener('input', () => {
  setVolume(Number(volumeSlider.value) / 100);
  actions.soundChanged();
  play('click');
});
showVolume();

/** Which supply lines the map draws; a display preference of this player, so it is not part of a room's settings. */
type SupplyMode = 'all' | 'own' | 'off';
const SUPPLY_KEY = 'osm-front:supply-lines';
const DEFAULT_VOLUME = 0.6;
let supplyMode: SupplyMode = 'all';
try {
  const stored = localStorage.getItem(SUPPLY_KEY);
  if (stored === 'all' || stored === 'own' || stored === 'off') supplyMode = stored;
} catch {
  // Storage disabled: the default.
}
function setSupplyMode(mode: SupplyMode, save = true): void {
  supplyMode = mode;
  for (const b of document.querySelectorAll<HTMLElement>('#supply-mode button')) b.setAttribute('aria-pressed', `${b.dataset.mode === mode}`);
  if (!save) return;
  dirty = true;
  try {
    localStorage.setItem(SUPPLY_KEY, mode);
  } catch {
    // Storage full: the choice holds for this visit.
  }
  saveSettings();
}
for (const b of document.querySelectorAll<HTMLElement>('#supply-mode button')) b.addEventListener('click', () => setSupplyMode(b.dataset.mode as SupplyMode));
setSupplyMode(supplyMode, false);
/** Small FPS / frame / simulation / paint readout in the corner; a display preference, off by default. */
const PERF_KEY = 'osm-front:perf';
const perfEl = $('perf');
let perfOn = false;
try {
  perfOn = localStorage.getItem(PERF_KEY) === '1';
} catch {
  // Storage disabled: off.
}
const perfAcc = { frames: 0, frameMs: 0, sim: 0, simMs: 0, paint: 0, paintMs: 0, since: 0 };
function setPerf(on: boolean, save = true): void {
  perfOn = on;
  $('perf-toggle').setAttribute('aria-pressed', `${on}`);
  perfEl.hidden = !on;
  Object.assign(perfAcc, { frames: 0, frameMs: 0, sim: 0, simMs: 0, paint: 0, paintMs: 0, since: 0 });
  if (!save) return;
  try {
    localStorage.setItem(PERF_KEY, on ? '1' : '0');
  } catch {
    // Storage full: the choice holds for this visit.
  }
}
$('perf-toggle').addEventListener('click', () => setPerf(!perfOn));
setPerf(perfOn, false);
/** Called once per frame with the frame's timestamp: refreshes the readout twice a second. */
function perfFrame(now: number, dt: number): void {
  const a = perfAcc;
  a.frames++;
  a.frameMs += dt;
  if (now - a.since < 500) return;
  if (a.since > 0) {
    const text = `${Math.round((1000 * a.frames) / a.frameMs)} FPS · Frame ${decimal(a.frameMs / a.frames)} ms · Sim ${decimal(a.simMs / Math.max(1, a.sim), 2)} ms · ${t('Malen')} ${decimal(a.paintMs / Math.max(1, a.paint), 2)} ms`;
    if (perfEl.textContent !== text) perfEl.textContent = text;
  }
  Object.assign(a, { frames: 0, frameMs: 0, sim: 0, simMs: 0, paint: 0, paintMs: 0, since: now });
}
$('settings-reset').addEventListener('click', () => {
  setPerf(false);
  setVolume(DEFAULT_VOLUME);
  unmuted = DEFAULT_VOLUME;
  setMusic(DEFAULT_MUSIC);
  setTrack('mix');
  actions.soundChanged();
  setSupplyMode('all');
  setAmount('all');
  setVision('normal');
  play('click');
});

const visionSelect = $<HTMLSelectElement>('vision');
visionSelect.value = vision();
visionSelect.addEventListener('change', () => setVision(visionSelect.value as Vision));
// Effective at once, mid-game too: everything that holds on to faction or region colours is drawn again.
onVision(() => {
  visionSelect.value = vision();
  dirty = true;
  previewKey = '';
  if (session && picking) markGameStarts(session);
  else if (ui.menu) void markStarts(startCount);
});

const help = $<HTMLDialogElement>('help');
$('help-open').addEventListener('click', () => help.showModal());
/** The game is decided for this player: say so, with what they achieved. */
function resultText(game: Game): string {
  const r = game.result!;
  const first = game.factions[r.winners[0]];
  const names = r.winners.map((id) => tn(game.factions[id].name)).join(', ');
  const teams = game.rules.mode === 'teams';
  const who = teams ? `Team ${first.team} (${names})` : tn(first?.name ?? '?');
  const vars = { who, names, team: first?.team ?? 0, pct: game.rules.victoryPct };
  switch (r.reason) {
    case 'share':
      if (game.provinces) return teams ? t('{who} beherrschen {pct} % der Provinzen. Team {team} gewinnt.', vars) : t('{who} beherrscht {pct} % der Provinzen.', vars);
      return teams ? t('{who} beherrschen {pct} % der Karte. Team {team} gewinnt.', vars) : t('{who} beherrscht {pct} % der Karte.', vars);
    case 'last':
      if (!teams) return t('{who} ist als Letzter übrig.', vars);
      return r.winners.length > 1 ? t('Team {team} gewinnt: {names} sind als Letzte übrig.', vars) : t('Team {team} gewinnt: {names} ist als Letzte übrig.', vars);
    case 'capital':
      return teams ? t('{who} haben alle Hauptstädte erobert.', vars) : t('{who} hat alle Hauptstädte erobert.', vars);
    case 'time':
      return teams ? t('Die Zeit ist um – {who} haben das größte Reich.', vars) : t('Die Zeit ist um – {who} hat das größte Reich.', vars);
  }
}

/** The game as it is recorded - and, while it runs, as the quests and achievements see it. */
function gameRow(s: Session, won: boolean): GameRow {
  const { game } = s;
  return {
    map: s.pack.id, difficulty: s.difficulty, won, multiplayer: lobby !== null,
    seconds: Math.floor(game.tick / TICKS_PER_SECOND),
    peak_share: Math.min(100, Math.round((1000 * s.peakCells) / world(game)) / 10),
    mode: game.provinces ? 'provinces' : 'main',
    conquered: [...s.conquered].filter((id) => game.factions[id].type !== 'AI_TRIBE').length,
    facts: gameFacts(s.pack, !!game.provinces && !!game.rules.turns, s.sent),
  };
}

function endGame(s: Session, won: boolean, mine: Faction): void {
  const { game } = s;
  // Out earlier in a room: the screen comes once more with the final result, but the game counts only once.
  const again = s.ending === 'fallen';
  s.ending = game.result ? 'decided' : 'fallen';
  s.over = true;
  radial.close();
  setMode(null);
  if (!again) play(won ? 'victory' : 'defeat');
  // Alone the game stands still at once; a room only when the game is decided, and only its host can stop it.
  const paused = !lobby || !!game.result;
  if (paused && s.lockstep.host && !s.endSpeed) {
    s.endSpeed = s.lockstep.speed;
    s.lockstep.setSpeed(0);
  }
  const own = realm(game, mine);
  const powers = game.factions.filter((f) => f.alive && f.type !== 'AI_TRIBE').sort((a, b) => realm(game, b) - realm(game, a));
  const rank = powers.filter((f) => realm(game, f) > own).length + 1;
  const row = gameRow(s, won);
  const { seconds, peak_share: peakPct } = row;
  const pm = game.provinces;
  const stats: GameEnd['stats'] = [
    { icon: 'timer', label: t('Spielzeit'), value: `${Math.floor(seconds / 60)}:${`${seconds % 60}`.padStart(2, '0')}`, unit: 'min' },
    pm ? { icon: 'public', label: t('Meiste Provinzen'), value: `${s.peakCells}/${world(game)}` } : { icon: 'public', label: t('Größtes Reich'), value: peakPct, unit: '%' },
    { icon: 'swords', label: pm ? t('Besiegte Herrscher') : t('Eroberte Gegner'), value: s.conquered.size },
    pm
      ? { icon: 'map', label: t('Großregionen'), value: pm.regions.filter((r) => r.provinces.every((id) => pm.provinces[id].owner === mine.id)).length }
      : { icon: 'location_city', label: t('Gebäude'), value: game.buildings.filter((b) => b.owner === mine.id).length },
    ...(mine.alive ? [{ icon: 'trophy', label: t('Rang'), value: rank }] : []),
    ...(won ? [] : [{ icon: 'crown', label: pm ? t('Stärkster Herrscher') : t('Stärkste Macht'), value: powers[0] ? tn(powers[0].name) : '–' }]),
  ];
  if (!again)
    void reportGame(tutorial ? null : { ...row, rank: mine.alive ? rank : null });
  trackGame(null);
  ui.end = {
    won,
    kind: pm ? 'provinces' : 'main',
    text: game.result
      ? `${resultText(game)}${mine.alive || won ? '' : ` ${pm ? t('Du warst schon besiegt.') : t('Dein Reich {name} war schon gefallen.', { name: tn(mine.name) })}`}`
      : pm ? t('Du bist besiegt: Dir ist keine Provinz geblieben.') : t('Das Reich {name} ist gefallen.', { name: tn(mine.name) }),
    nation: { name: tn(mine.name), flag: factionFlag(mine) ?? nation.flag, color: `rgb(${factionColor(mine).join(' ')})` },
    stats,
    history: topShares(s.shares, mine.id, game),
    seconds,
    paused,
    // In a room nobody restarts a game that is still being played, not even a fallen host.
    control: s.lockstep.host && (!lobby || game.result) ? 'player' : 'guest',
  };
  showBanner('');
}

// --- small UI helpers --------------------------------------------------------

let toastTimer = 0;
function toast(text: string): void {
  if (!text) return;
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastEl.hidden = true), 3000);
}

function showBanner(text: string): void {
  if (banner.textContent !== text) banner.textContent = text;
  banner.hidden = !text;
}

const flagOf = (f: Faction) => {
  const flag = factionFlag(f);
  return flag ? flagImage(flag).url : undefined;
};
const kindLabel = (f: Faction) =>
  f.type === 'HUMAN_NATION' ? t('Spieler') : f.type === 'AI_NATION' ? t('KI-Nation') : f.elite ? t('Elite-Stamm') : t('Stamm');

const PAUSED = t('Das Spiel ist pausiert.');
const paused = () => session?.lockstep.speed === 0;

/** Sends one of the player's orders on its way; `say` turns its outcome into a message once it has been executed. */
function order(cmd: PlayerCommand, say: (result: CommandResult) => string): void {
  if (!session) return;
  // A paused game takes no orders; picking where to start is none while the world has not moved yet.
  if (paused() && !(cmd.type === 'spawn' && session.game.tick === 0)) {
    if (cmd.type === 'spawn') spawning = false;
    play('refuse');
    return toast(PAUSED);
  }
  session.feedback.push(say);
  session.lockstep.issue(cmd);
}

// --- map selection -------------------------------------------------------------

/** "Zum Hauptmenü": the title screen, or the room's setup while still in a multiplayer room. */
function toTitle(): void {
  showMenu();
  if (!lobby) ui.screen = 'title';
}

function showMenu(): void {
  generation++;
  netNote = '';
  gameHost = null;
  if (session && lobby?.isHost) void lobby.net.send('end', 1);
  ui.end = null;
  lobby?.net.on('turn', () => {}); // a game we left no longer listens
  session = null;
  tutorial = null;
  renderGuide();
  ui.busy = false;
  if (map.getLayer(LAYER)) map.removeLayer(LAYER);
  if (map.getSource(LAYER)) map.removeSource(LAYER);
  void mapReady.then(() => fadeRegionLabels(map, false));
  ui.fronts = [];
  ui.battle = null;
  hud.hidden = true;
  $('hover').textContent = '';
  $('hotbar').hidden = $('troops').hidden = $('speed').hidden = $('ranking').hidden = $('game-menu').hidden = true;
  $<HTMLDetailsElement>('game-menu').open = false;
  $('alarms').replaceChildren();
  alarmButtons.clear();
  underFire.clear();
  radial.close();
  setMode(null);
  labels.canvas.width = 0; // clears the labels; clearLabels resizes it again
  showBanner('');
  ui.status = '';
  ui.offers = [];
  ui.busy = false;
  picking = false;
  ui.menu = true;
  flyToSelected();
}

/**
 * Starts a game on a finished terrain grid. Runs for the host, for a player
 * alone and for a client alike; the game and its lockstep exist before the
 * first await, so no turn sent right after the start can be missed.
 */
async function begin(pack: MapPackDefinition, terrain: Uint8Array, seed: number, difficulty: Difficulty, hostId?: string): Promise<void> {
  const mine = ++generation;
  ui.end = null;
  const proj = new GridProjection(pack.bbox, pack.grid.width);
  const game = createGame(pack, proj, terrain, seed, difficulty);
  if (game.provinces) void Promise.all([loadPlaces(), lang === 'en' ? loadEnglishPlaces() : null]).then(([places]) => {
    if (!places) return;
    nameProvinces(game, pack, proj, places);
    dirty = true; // the lists show the names even while the game stands still
  });
  const lockstep = new Lockstep(game, lobby?.net ?? null, hostId);
  const painter = new TerritoryPainter(proj.width, proj.height);
  const s: Session = { pack, proj, game, lockstep, painter, over: false, ending: 'none', endSpeed: 0, shares: newShareHistory(), conquered: new Set(), sent: new Set(), seenUnit: -1, running: false, startedAt: performance.now(), selected: -1, ship: -1, wars: new Set(), offers: '', feedback: [], heard: new WeakSet(), peakCells: 0, difficulty, province: -1, hoverProvince: -1, moving: false, target: -1, hoverRegion: -1, turnSeen: '', stepSeen: '', teamNoted: false, prey: new Map(), spoils: { at: -Infinity, count: 0, gold: 0, prizeOnly: false, nation: false }, goldSeen: { gold: Infinity, tick: 0 } };
  lockstep.onResult = (cmd, result) => {
    const said = s.feedback.shift()?.(result) ?? '';
    toast(result === 'paused' ? PAUSED : said);
    // Called before the turn's ticks run: the tribe still has what the attack meets.
    if (result === 'ok' && cmd.type === 'attack' && game.factions[cmd.target]?.type === 'AI_TRIBE' && !s.prey.has(cmd.target)) s.prey.set(cmd.target, tribeWorth(game, game.factions[cmd.target]));
    watchTutorial(s, cmd, result);
    // The free-land shortcut fires on every click there; its refusals are not worth a buzz.
    // One attack after the other: the war cry now and then, a click for the rest.
    if (result === 'ok' || result === 'pending') play(ORDER_SOUND[cmd.type] ?? 'order') || (cmd.type === 'attack' && play('order', 0.5));
    else if (!(cmd.type === 'attack' && cmd.target === NEUTRAL)) play('refuse');
  };
  if (map.getLayer(LAYER)) map.removeLayer(LAYER);
  if (map.getSource(LAYER)) map.removeSource(LAYER);
  session = s;
  // The camera is the game's from here on: a cut still on its way is dropped, and the menu frames anew.
  framed = null;
  endCut();
  still.width = 0; // no picture is held during a game
  painter.paint(game);
  clearFlashes();
  fillHelpMode(game);

  await mapReady;
  await applyTheme(pack, terrain);
  if (mine !== generation) return;
  fadeRegionLabels(map, true);
  const [west, south, east, north] = pack.bbox;
  // Below the basemap's labels, so place names stay readable on top of territories.
  // The border lines stay on top of the territories.
  const above = map.getLayer(BORDER_LAYERS[0]) ? BORDER_LAYERS[0] : map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  // The board is printed, not laid over a map.
  const opacity = game.provinces ? 1 : 0.85;
  const addRaster = (): void => {
    if (map.getLayer(LAYER)) map.removeLayer(LAYER);
    if (map.getSource(LAYER)) map.removeSource(LAYER);
    painter.useCanvas(true);
    painter.paint(game);
    map.addSource(LAYER, {
      type: 'canvas',
      canvas: painter.canvas,
      animate: false,
      coordinates: [
        [west, north],
        [east, north],
        [east, south],
        [west, south],
      ],
    });
    map.addLayer({ id: LAYER, type: 'raster', source: LAYER, paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0, 'raster-opacity': opacity } }, above);
  };
  // Smooth WebGL layer; the old raster path stays as the fallback when WebGL2 or the shader is missing.
  if (map.getCanvas().getContext('webgl2') && localStorage.getItem('osm-front:raster-territory') !== '1') {
    painter.useCanvas(false);
    painter.paint(game);
    map.addLayer(new TerritoryLayer(LAYER, painter, pack.bbox, opacity, () => {
      if (mine === generation && session === s) addRaster();
    }), above);
  } else addRaster();
  void showBorders(pack, true);
  menuLeft = 0;
  limitZoom(pack, pack.zoom.max, true);
  if (tutorial || game.provinces) showStarts(map, []);
  else markGameStarts(s);
  // The board's own land: what has sunk needs no room.
  const land = game.provinces && landBox(game);
  map.fitBounds(land ? [...proj.lngLat(land[0], land[3]), ...proj.lngLat(land[2], land[1])] : [west, south, east, north], { padding: gamePadding(game), duration: 0 });

  showMap();
  ui.busy = false;
  ui.board = !!game.provinces;
  // On a phone or tablet the lists would cover half the board: folded there.
  if (game.provinces) $<HTMLDetailsElement>('regions').open = $<HTMLDetailsElement>('ranking').open = innerWidth >= 1200;
  showPreview(null);
  ui.menu = false;
  ui.progress = undefined;
  ui.status = '';
  ui.dialog = null;
  hud.hidden = false;
  dirty = true;
  // Whoever has started a game no longer needs the tutorial pointed out.
  localStorage.setItem('osm-front:seen-help', '1');
  ui.suggestTutorial = false;
  if (tutorial) prepareTutorial(s);
  renderGuide();
}

/** The pack as a game starts it: no AI nation bears a player's name (two "Schweiz"). */
function withoutPlayers(chosen: MapPackDefinition): MapPackDefinition {
  const names = new Set([nation.name, ...[...(lobby?.roster.values() ?? [])].map((p) => p.nation.name)]);
  return { ...chosen, spawns: chosen.spawns.filter((s) => s.kind !== 'nation' || !names.has(s.name)) };
}

/** Everything `loadTerrain` depends on (the nations are its rail hubs). */
const terrainKey = (p: MapPackDefinition): string => JSON.stringify([p.bbox, p.grid, p.terrain, p.countries, p.area, p.spawns.filter((s) => s.kind === 'nation').map((s) => s.lngLat)]);

/** The terrain loaded last (or on its way): the setup's preview loads it, the start of the game takes it over. */
let terrainCache: { key: string; job: Promise<Uint8Array>; progress: (done: number, total: number) => void } | null = null;
function terrainFor(pack: MapPackDefinition, progress: (done: number, total: number) => void = () => {}): Promise<Uint8Array> {
  const key = terrainKey(pack);
  if (terrainCache?.key === key) terrainCache.progress = progress;
  else {
    const entry = { key, progress, job: null! as Promise<Uint8Array> };
    entry.job = loadTerrain(pack, new GridProjection(pack.bbox, pack.grid.width), (done, total) => entry.progress(done, total));
    // A failed load is tried again next time.
    entry.job.catch(() => terrainCache === entry && (terrainCache = null));
    terrainCache = entry;
  }
  return terrainCache.job;
}

/** The province preview shown or on its way ('' = none). */
let previewKey = '';
let previewTimer = 0;
const PREVIEW = 'province-preview';
/** Under the preview: the land that is not on the board, the sunken islands above all, in the grey of the lands around. */
const OFF_BOARD = 'province-off-board';
/**
 * The province game's setup shows the real provinces of the selected map; null takes them away. They follow from the
 * map and its division alone (no seed, no option), so this is the board the game will be played on.
 */
function showPreview(chosen: MapPackDefinition | null): void {
  const pack = chosen && withoutPlayers(chosen);
  const key = pack ? `${pack.id}:${terrainKey(pack)}` : '';
  if (key === previewKey) return;
  previewKey = key;
  clearTimeout(previewTimer);
  for (const id of [PREVIEW, OFF_BOARD]) {
    if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(id)) map.removeSource(id);
  }
  for (const id of BORDER_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', map.getLayoutProperty('outside', 'visibility') ?? 'visible');
  if (!pack) return;
  previewTimer = window.setTimeout(async () => {
    try {
      // Between the heavy steps the browser gets to paint and to handle input.
      const breathe = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      const [terrain, division] = await Promise.all([terrainFor(pack), loadDivision(pack.id)]);
      await breathe();
      if (key !== previewKey) return; // another map, or no setup any more
      const proj = new GridProjection(pack.bbox, pack.grid.width);
      const board = createGame({ ...pack, division, opponents: { nations: 0, tribes: 0 }, rules: ruleFields({ ...defaultRules(), mode: 'provinces', rulers: [] }) }, proj, terrain, 0);
      void loadPlaces(); // the board's names, ready by the time the game starts
      if (lang === 'en') void loadEnglishPlaces();
      await breathe();
      if (key !== previewKey) return;
      geometryOf(board); // the lines, in a piece of their own
      await breathe();
      if (key !== previewKey) return;
      const [west, south, east, north] = pack.bbox;
      // Drawn for the size the map has on screen now.
      const cellPx = (map.project([east, north]).x - map.project([west, north]).x) / proj.width;
      const limit = Math.min(4096, map.getCanvas().getContext('webgl2')?.getParameter(WebGL2RenderingContext.MAX_TEXTURE_SIZE) ?? 4096);
      map.addSource(PREVIEW, { type: 'canvas', canvas: previewCanvas(board, cellPx, window.devicePixelRatio || 1, limit), animate: false, coordinates: [[west, north], [east, north], [east, south], [west, south]] });
      // Below the place names and the nations' start marks.
      map.addLayer({ id: PREVIEW, type: 'raster', source: PREVIEW, paint: { 'raster-fade-duration': 0, 'raster-opacity': 0, 'raster-opacity-transition': { duration: stillness.matches ? 0 : 350 } } }, map.getStyle().layers.find((l) => l.type === 'symbol' || l.id.startsWith('start-'))?.id);
      const rest = !!map.getLayer('outside-water') && map.getLayoutProperty('outside', 'visibility') !== 'none';
      if (rest) {
        map.addSource(OFF_BOARD, { type: 'geojson', data: { type: 'Polygon', coordinates: [[[west, north], [west, south], [east, south], [east, north], [west, north]]] } });
        map.addLayer({ id: OFF_BOARD, type: 'fill', source: OFF_BOARD, paint: { 'fill-color': OUTSIDE, 'fill-antialias': false, 'fill-opacity': 0, 'fill-opacity-transition': { duration: stillness.matches ? 0 : 350 } } }, 'outside-water');
      }
      // It fades in once MapLibre has taken the layer up.
      map.once('render', () => {
        if (key !== previewKey || !map.getLayer(PREVIEW)) return;
        map.setPaintProperty(PREVIEW, 'raster-opacity', rest ? 1 : 0.85);
        if (!rest) return;
        map.setPaintProperty(OFF_BOARD, 'fill-opacity', 1);
        for (const id of BORDER_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      });
    } catch (err) {
      console.warn('province preview unavailable', err);
      if (key === previewKey) previewKey = '';
    }
  }, 350); // after the panel's cross-fade (style.css `unveil`)
}

/** Loads a map's terrain and starts the game - for everybody in the room, if there is one. */
async function startMap(chosen: MapPackDefinition, level: Difficulty = currentDifficulty()): Promise<void> {
  // Filtered here, before the pack goes to the peers.
  const pack = withoutPlayers(chosen);
  const mine = ++generation;
  const board = pack.rules?.mode === 'provinces' ? loadDivision(pack.id) : undefined;
  ui.busy = true;
  ui.status = t('Lade Terrain für {name} …', { name: tn(pack.name) });
  ui.progress = null; // indeterminate until the first tile is in
  try {
    const terrain = await terrainFor(pack, (done, total) => mine === generation && (ui.progress = done / total));
    pack.division = await board;
    if (mine !== generation) return;
    const seed = (Math.random() * 2 ** 32) >>> 0;
    // Everybody plays on the host's grid: no peer derives terrain of its own that could differ.
    // A mask inside the pack would only be dead weight on the wire.
    if (lobby) {
      await lobby.net.send('start', { pack: { ...pack, terrain: { type: 'osm' } }, seed, difficulty: level });
      await lobby.net.send('grid', terrain);
    }
    if (mine !== generation) return;
    await begin(pack, terrain, seed, level);
  } catch (err) {
    if (mine !== generation) return;
    console.error(err);
    ui.progress = undefined;
    ui.status = t('Terrain konnte nicht geladen werden ({error}). Bitte erneut versuchen.', { error: `${err instanceof Error ? err.message : err}` });
    ui.busy = false;
    tutorial = null;
  }
}

// --- start screen: nation card, map tiles, launch buttons ---------------------------

const PRESET_IDS = new Set(mapRegistry.list().map((p) => p.id));
const selectedPack = () => mapRegistry.get(currentMapId());

/** Puts the selected map into the part of the screen the menu panel leaves free. */
function frameSelected(): void {
  const pack = selectedPack();
  if (!pack || !ui.menu) return zoomFor();
  const [w, s, e, n] = pack.bbox;
  flushSync(); // the panel must be in the document to be measured
  menuLeft = menuWidth();
  limitZoom(pack, 22, false);
  map.fitBounds([w, s, e, n], { padding: { top: 40, bottom: 40, right: 40, left: menuLeft + 40 }, duration: 0 });
}

/** The map the menu shows (null: none, the camera was elsewhere). */
let framed: string | null = null;
/** The old map's last picture, over the new map until that one is complete; below MapLibre's own controls. */
const still = document.createElement('canvas');
still.id = 'map-still';
map.getCanvasContainer().after(still);
let cutTimer = 0;
/** Counts the cuts: what an earlier one still waits for is ignored. */
let cuts = 0;
/** The longest the old picture stays: a slow line shows the new map as far as it has come. */
const CUT_MAX_MS = 2500;
function endCut(): void {
  cuts++;
  clearTimeout(cutTimer);
  document.body.classList.remove('map-cut');
}
/** Keeps what the screen shows right now - in the middle of a cross-fade the mix of both maps, so that nothing jumps. */
function holdPicture(): void {
  const live = map.getCanvas();
  let shown = Number(getComputedStyle(still).opacity);
  if (still.width !== live.width || still.height !== live.height) {
    still.width = live.width;
    still.height = live.height;
    shown = 0;
  }
  map.redraw(); // WebGL's picture can only be read right after a frame
  const ink = still.getContext('2d', { colorSpace: map.getCanvas().getContext('webgl2')?.drawingBufferColorSpace })!;
  ink.globalAlpha = 1 - shown;
  ink.drawImage(live, 0, 0);
}
/** Calls back once the map's picture of this pack is complete (`idle`), or as soon as only its names still fade in (`render`). */
function whenDrawn(pack: MapPackDefinition, event: 'idle' | 'render', done: () => void): void {
  void Promise.all([applyTheme(pack), showBorders(pack, false)]).then(() => {
    const check = () => {
      if (!map.loaded()) return;
      map.off(event, check);
      done();
    };
    map.on(event, check);
    map.triggerRepaint(); // both events only follow a frame
  });
}

/**
 * Shows the selected map behind the menu. The same map stays as it is; for another one the old picture stays up while
 * the map jumps beneath it, and then fades into the complete new one. No flight: the new map's zoom limits would tear
 * the old view apart.
 */
function flyToSelected(): void {
  const pack = selectedPack();
  if (!pack || !ui.menu) return;
  const key = `${pack.id}:${pack.theme}:${terrainKey(pack)}`;
  if (key === framed) return;
  framed = key;
  if (!mapShown) {
    frameSelected();
    return whenDrawn(pack, 'idle', showMap);
  }
  holdPicture();
  endCut();
  const cut = cuts;
  document.body.classList.add('map-cut');
  frameSelected();
  const reveal = () => cut === cuts && endCut();
  cutTimer = window.setTimeout(reveal, CUT_MAX_MS);
  whenDrawn(pack, 'render', reveal);
}

let startCount = 0;

/** In the setup: where the nations of the selected map start (`count` of them, 0 clears the marks), and its capitals. */
async function markStarts(count: number): Promise<void> {
  startCount = count;
  const pack = selectedPack();
  // The province game's setup shows its board and no start marks: its seats are drawn when the game begins.
  const own = pack && count && ui.game !== 'provinces' ? await ownLand(pack) : () => false;
  await mapReady;
  if (!ui.menu || pack !== selectedPack()) return; // a game started, or another map was picked meanwhile
  const board = ui.game === 'provinces';
  showPreview(board && ui.screen === 'setup' && !ui.picking && pack ? pack : null);
  if (board || !pack || !count) return showStarts(map, []);
  const theme = pack.theme ?? 'earth';
  const capitals = (theme === 'earth' || theme === 'atlas') ? REAL_CITIES.filter(([name, lng, lat]) => CAPITALS.has(name) && own(lng, lat)) : [];
  showStarts(map, [
    // The player's own nation does not play against itself.
    ...pack.spawns.filter((s) => s.kind === 'nation' && s.name !== nation.name).slice(0, count).map((s) => ({ lngLat: s.lngLat, name: s.name, kind: 'nation' as const, weight: s.strength ?? 1, color: '#b0402f' })),
    ...capitals.map(([name, lng, lat, , tier]) => ({ lngLat: theme === 'atlas' ? toAtlas(lng, lat) : ([lng, lat] as [number, number]), name, kind: 'capital' as const, weight: 4 - tier, color: '#7a6a45' })),
  ]);
}

/** While the player picks a start: the other nations as they stand on the map, and the real cities with their bonus (capitals named). */
function markGameStarts({ game, proj }: Session): void {
  const at = (cell: number) => proj.lngLat((cell % game.width) + 0.5, Math.floor(cell / game.width) + 0.5);
  const nations = game.factions.filter((f) => f.alive && f.type === 'AI_NATION' && f.cells > 0);
  const weakest = Math.min(...nations.map((f) => f.troops));
  showStarts(map, [
    ...nations.map((f) => ({ lngLat: proj.lngLat(f.sumX / f.cells + 0.5, f.sumY / f.cells + 0.5), name: f.name, kind: 'nation' as const, weight: Math.min(4, f.troops / weakest), color: `rgb(${factionColor(f).join(',')})` })),
    ...game.cities.flatMap((c) => (CAPITALS.has(c.name) ? (['city', 'capital'] as const) : (['city'] as const)).map((kind) => ({ lngLat: at(c.cell), name: c.name, kind, weight: 4 - c.tier, color: CITY_COLOR }))),
  ]);
  picking = true;
}
/** The marks above are on the map, and the territories carry no names yet. */
let picking = false;

function selectMap(id: string): void {
  if (!mapRegistry.get(id)) return;
  if (ui.game === 'provinces') {
    if (isGuest()) return; // the host's board is on show
    ui.prov.map = id;
    storeProvinces(ui.prov);
  } else {
    ui.mapId = id;
    localStorage.setItem('osm-front:map', id);
  }
  saveSettings();
  publishSettings();
  flyToSelected();
}

/** Makes a custom map selectable. `created`: the player just made or imported it here, so it is kept and picked. */
function addMap(pack: MapPackDefinition, created: boolean): boolean {
  const errors = validateMapPack(pack);
  if (errors.length) {
    ui.status = t('Karte nicht nutzbar: {error}.', { error: errors[0] });
    return false;
  }
  mapRegistry.register(pack);
  ui.maps = mapRegistry.list();
  storeMaps([...storedMaps().filter((p) => p?.id !== pack.id), pack]);
  if (created) {
    selectMap(pack.id);
    ui.status = t('„{name}“ steht in deinen Karten.', { name: pack.name });
    if (account.currentProfile())
      void account.saveMap(pack).then((ok) => !ok && (ui.status = t('„{name}“ ist zu groß für dein Konto und bleibt nur in diesem Browser.', { name: pack.name })));
  }
  return true;
}
for (const pack of storedMaps()) if (validateMapPack(pack).length === 0) mapRegistry.register(pack);
ui.maps = mapRegistry.list();
if (!mapRegistry.get(ui.mapId)) ui.mapId = 'Europe';
if (!mapRegistry.get(ui.prov.map)) ui.prov.map = 'Europe';

/** The player's own nation, as made in the editor. It goes out with the spawn command and to the room. */
let nation = sanitizeNation(ui.nation);
function setNation(edited: NationProfile): void {
  nation = edited;
  ui.nation = edited;
  storeNation(edited);
  presentSelf();
  if (account.currentProfile()) account.saveProfile({ nation: edited });
}
/** The player as the chosen game shows them: at the board a ruler's name and colour, else the own nation. */
function asPlayed(): NationProfile {
  if (ui.game !== 'provinces') return nation;
  const { name, color } = boardIdentity();
  return { ...nation, ruler: name, primary: color };
}
/** Tells the room how the player looks now, if that changed. */
function presentSelf(): void {
  const next = asPlayed();
  if (lobby && JSON.stringify(next) !== JSON.stringify(lobby.nation)) lobby.present(next);
}
/**
 * Players with the same colour (two newcomers both play Switzerland) must not look alike on the map: all but the
 * first by peer id take another colour and a number. Every peer knows the roster, so no two pick the same.
 */
function spawnNation(): NationProfile {
  const own = asPlayed();
  if (!lobby) return own;
  const self = lobby.net.selfId;
  const before = [...lobby.roster].filter(([id, p]) => id < self && p.nation.primary === own.primary).length;
  if (!before) return own;
  const free = PLAYER_COLORS.filter((c) => c !== own.primary);
  return { ...own, name: `${own.name} ${before + 1}`.slice(-MAX_NAME), primary: free[(before - 1) % free.length] };
}
// First visit: point at the tutorial.
if (!localStorage.getItem('osm-front:seen-help')) {
  ui.suggestTutorial = true;
}

Object.assign(actions, {
  play: () => {
    const pack = selectedPack();
    if (pack) void startMap(withOptions(pack, optionsFor(pack)));
  },
  tutorial: (kind: GameKind = 'main') => {
    const pack = mapRegistry.get(kind === 'provinces' ? 'Switzerland' : 'Balkans');
    if (!pack) return;
    tutorial = new Tutorial(kind);
    ui.game = kind;
    // The lesson brings its own board; the player's stored province settings stay as they are.
    const calm = ['kleopatra', 'mansa-musa', 'sejong'].map((ruler) => ({ ruler, temper: 'calm' as const }));
    const lesson = kind === 'provinces' ? { ...pack, rules: ruleFields({ ...defaultRules(), mode: 'provinces', rulers: calm }) } : pack;
    void startMap(lesson, 'easy');
  },
  endContinue: () => {
    ui.end = null;
    if (!session?.endSpeed) return;
    session.lockstep.setSpeed(session.endSpeed);
    session.endSpeed = 0;
  },
  endMenu: toTitle,
  endAgain: () => {
    const s = session;
    if (!s) return;
    showMenu(); // leaves the old game properly, for a room's guests too
    void startMap(s.pack, s.difficulty);
  },
  markStarts: (count: number) => void markStarts(count),
  openSetup: () => {
    ui.screen = 'setup';
  },
  chooseGame: (game: GameKind) => {
    if (ui.game === game || isGuest()) return;
    ui.game = game;
    publishSettings();
    presentSelf();
    flyToSelected();
  },
  selectMap,
  setDifficulty: (level: Difficulty) => {
    if (ui.game === 'provinces') {
      ui.prov.difficulty = level;
      storeProvinces(ui.prov);
    } else {
      ui.difficulty = level;
      localStorage.setItem('osm-front:difficulty', level);
    }
    saveSettings();
    publishSettings();
  },
  setNation,
  retreat: (target: number, name: string) =>
    order({ type: 'retreat', target }, (result) => {
      if (result !== 'ok') return t('Dieser Angriff läuft nicht mehr.');
      return target === NEUTRAL ? t('Truppen aus dem freien Land zurückgezogen.') : t('Angriff auf {name} abgebrochen: {pct} % Verlust.', { name, pct: RETREAT_LOSS_PCT });
    }),
  showFront: (target: number) => {
    const s = session;
    const atk = s?.game.attacks.find((a) => a.attacker === me()?.id && a.target === target);
    if (!s || !atk) return;
    const { centre } = frontOf(s.game, atk);
    if (centre >= 0) map.easeTo({ center: s.proj.lngLat((centre % s.game.width) + 0.5, Math.floor(centre / s.game.width) + 0.5), duration: 600 });
  },
  createRoom: async () => {
    const id = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => (b % 36).toString(36)).join('');
    sessionStorage.setItem(hostKey(id), '1');
    room = ui.room = id;
    location.hash = `room=${id}`;
    await enterRoom(id, true);
    return ui.lobby?.players.length ? room : null;
  },
  leaveRoom: async () => {
    lobby?.net.leave();
    await Promise.race([account.announceRoom(null), new Promise((ok) => setTimeout(ok, 1000))]);
    location.href = location.pathname + location.search;
  },
  acceptOffer: (o: OfferView) =>
    order({ type: 'accept', from: o.from, treaty: o.treaty }, (result) => (result === 'ok' ? t('{treaty} mit {name} geschlossen.', { treaty: TREATY_LABEL[o.treaty], name: o.name }) : t('Dieses Angebot gilt nicht mehr.'))),
  viewBox: () => {
    const b = map.getBounds();
    const clamp = (v: number, limit: number) => Math.round(Math.max(-limit, Math.min(limit, v)) * 100) / 100;
    return [clamp(b.getWest(), 180), clamp(b.getSouth(), 85), clamp(b.getEast(), 180), clamp(b.getNorth(), 85)];
  },
  addMap: (pack: MapPackDefinition) => addMap(pack, true),
  clearMaps: async () => {
    storeMaps([]);
    await account.deleteMaps();
    location.reload();
  },
});
mount(App, { target: $('ui') });
flyToSelected();
// The player's own attacks sit in the HUD column, under the hover line.
mount(Fronts, { target: hud });
// The map's credits, banner and toast stay above the dock, whatever its height.
new ResizeObserver(() => {
  const dock = $('hotbar').offsetHeight;
  document.documentElement.style.setProperty('--dock', `${dock ? dock + 16 : 0}px`);
}).observe($('hotbar'));
// On phones the clock and the ranking start below the speed bar and whatever alarms hang from it.
new ResizeObserver(() => document.documentElement.style.setProperty('--top', `${$('top').offsetHeight}px`)).observe($('top'));
for (const el of document.querySelectorAll<HTMLElement>('[data-icon]')) el.innerHTML = icon(el.dataset.icon!);

$('to-menu').addEventListener('click', toTitle);
// The game menu closes after a pick, and when the player clicks anywhere else.
for (const id of ['help-open', 'export-map']) $(id).addEventListener('click', () => ($<HTMLDetailsElement>('game-menu').open = false));
addEventListener('pointerdown', (e) => {
  const gm = $<HTMLDetailsElement>('game-menu');
  if (gm.open && !gm.contains(e.target as Node)) gm.open = false;
});
$('export-map').addEventListener('click', () => {
  // The exported map keeps the AI nations that only made way for this game's players.
  if (session) exportPack({ ...session.pack, spawns: mapRegistry.get(session.pack.id)?.spawns ?? session.pack.spawns }, session.game.terrain, session.proj.width, session.proj.height);
});
// One troop share, two sliders: the one above the hotkey bar and the one on the context menu.
const share = $<HTMLInputElement>('share');
function setStrength(percent: number): void {
  const value = `${Math.max(5, Math.min(100, Math.round(percent / 5) * 5))}`;
  strength.value = share.value = value;
  $('strength-value').textContent = $('share-value').textContent = t('{n} %', { n: value });
  radial.refresh();
  renderHover();
}
for (const slider of [strength, share]) slider.addEventListener('input', () => setStrength(Number(slider.value)));
// The wheel sets the share over the slider, and anywhere with Shift held; otherwise it zooms the map.
addEventListener(
  'wheel',
  (e) => {
    if (!session || ui.menu || !(drag?.on || e.shiftKey || $(isBoard() ? 'amount' : 'troops').contains(e.target as Node))) return;
    e.preventDefault();
    e.stopPropagation();
    const up = (e.deltaY || e.deltaX) < 0 ? 1 : -1;
    if (isBoard()) bumpAmount(drag?.on && e.shiftKey ? 5 * up : up);
    else setStrength(Number(strength.value) + 5 * up);
  },
  { capture: true, passive: false },
);

// --- multiplayer lobby -----------------------------------------------------------

const roomOf = () => /^[\w-]{3,40}$/.exec(new URLSearchParams(location.hash.slice(1)).get('room') ?? '')?.[0] ?? null;
const hostKey = (room: string) => `osm-front:host:${room}`;

function renderLobby(): void {
  if (!lobby) return;
  const host = lobby.hostId;
  const self = lobby.net.selfId;
  const relays = lobby.net.relays?.();
  const via =
    lobby.net.kind === 'server'
      ? relays?.open
        ? t('Verbunden über den OSM-Front-Server.')
        : t('Die Verbindung zum Server ist abgerissen – Raum neu laden.')
      : !relays
        ? ''
        : relays.open > 0
          ? t('Peer-to-Peer, {open} von {total} Vermittlungs-Relays erreichbar.', { open: relays.open, total: relays.total })
          : t('Kein Vermittlungs-Relay ist erreichbar: andere Spieler finden diesen Raum gerade nicht.');
  ui.lobby = {
    players: [{ id: self, nation: lobby.nation, host: self === host, self: true }, ...[...lobby.roster].map(([id, p]) => ({ id, nation: p.nation, host: id === host, self: false }))],
    isHost: lobby.isHost,
    status: lobby.isHost
      ? t('Du bist Host ({n} im Raum): Wähle ein Spiel, richte es ein und starte es für alle.', { n: lobby.roster.size + 1 })
      : host
        ? t('Der Host wählt Karte, Schwierigkeit und Gegner. Es geht los, sobald er startet.')
        : t('Warte auf den Host …'),
    via,
  };
  // The host's hello may still be on its way after a rejoin: only a host that left the transport ends the game.
  if (session && !session.over && !lobby.isHost && !host && gameHost && !lobby.net.peers().includes(gameHost)) {
    session.over = true;
    showBanner(t('Der Host hat das Spiel verlassen.'));
  }
}

/** How long the relay server is asked for: by who opens a room (then it becomes a peer-to-peer one), and by who belongs into one. */
const OPEN_PATIENCE_MS = 12_000;
const JOIN_PATIENCE_MS = 60_000;

/** `fresh`: a room just made up, which nobody else can be in yet. */
async function enterRoom(id: string, fresh = false): Promise<void> {
  room = ui.room = id;
  let net: Transport;
  try {
    // `?net=local` connects the tabs of one browser, for development and tests without relays.
    const params = new URLSearchParams(location.search);
    // The relay server, if this build knows one (or the address bar names one). `?net=p2p` skips the server.
    const relay = params.get('relay') ?? import.meta.env.VITE_RELAY_URL;
    if (params.get('net') === 'local') net = localTransport(id);
    else if (!relay || params.get('net') === 'p2p' || meetsPeerToPeer(id)) net = await trysteroTransport(id);
    else
      net = await persist(() => relayTransport(relay, id), fresh ? OPEN_PATIENCE_MS : JOIN_PATIENCE_MS).catch((err) => {
        // Whoever joins must wait where the others are. An empty room may move - and its new code tells them where to.
        if (!fresh) throw err;
        console.warn('relay server unreachable, opening a peer-to-peer room', err);
        id = P2P_PREFIX + id;
        sessionStorage.setItem(hostKey(id), '1');
        room = ui.room = id;
        history.replaceState(null, '', `#room=${id}`);
        return trysteroTransport(id);
      });
  } catch (err) {
    console.warn('room', err);
    ui.lobby = { players: [], isHost: false, status: t('Der Spielserver ist von hier aus gerade nicht erreichbar.'), via: '' };
    return;
  }
  // Friends see the room once it is known how to get there.
  void account.announceRoom(id);
  net.onStatus = (status) => {
    if (status === 'reconnecting') {
      netNote = t('Verbindung unterbrochen – verbinde neu …');
      showBanner(netNote);
    } else if (status === 'connected') {
      netNote = '';
      showBanner('');
      dirty = true;
    } else if (session) {
      session.over = true;
      showMenu();
      ui.status = t('Die Verbindung zum Server ist verloren gegangen.');
    }
  };
  lobby = new Lobby(net, sessionStorage.getItem(hostKey(id)) === '1', asPlayed());
  lobby.onChange = renderLobby;
  lobby.onSettings = applyHostSettings;
  publishSettings();
  // The host's game arrives as the map and the seed, followed by its terrain grid.
  let announced: { pack: MapPackDefinition; seed: number; difficulty: Difficulty } | null = null;
  // Right after a (re)join the relay replays the host's game before its hello arrives: on a relay the
  // sender of a 'start' is the host (the relay keeps only the host's), so take it when no host is known yet.
  const isHostMsg = (from: string) => from !== net.selfId && !lobby!.isHost && (from === lobby!.hostId || (lobby!.hostId === null && net.kind === 'server'));
  net.on('start', (data, from) => {
    if (!isHostMsg(from) || (session && !session.over && from === gameHost)) return;
    announced = data;
  });
  net.on('grid', (data, from) => {
    const start = announced;
    announced = null;
    if (!isHostMsg(from) || lobby!.isHost || !start) return;
    const terrain = new Uint8Array(data);
    const proj = validateMapPack(start.pack).length ? null : new GridProjection(start.pack.bbox, start.pack.grid.width);
    if (!proj || terrain.length !== proj.width * proj.height || terrain.some((t) => t > Terrain.OUT_OF_BOUNDS) || !Number.isInteger(start.seed)) {
      ui.status = t('Der Host hat eine ungültige Karte gesendet.');
      return;
    }
    gameHost = from;
    void begin(start.pack, terrain, start.seed >>> 0, start.difficulty in DIFFICULTY ? start.difficulty : 'normal', from);
  });
  net.on('end', (_data, from) => {
    if (from === lobby!.hostId && session) {
      showMenu();
      ui.status = t('Der Host hat das Spiel beendet.');
    }
  });
  renderLobby();
}

// Joining from the start page needs no reload; another room than the one we are in is another session.
addEventListener('hashchange', () => {
  const id = roomOf();
  if (id === room) return;
  if (room === null && id && !session) void enterRoom(id);
  else location.reload();
});
if (roomOf()) void enterRoom(roomOf()!);
// Relays connect and drop in the background; keep the lobby's picture of them current.
setInterval(() => {
  if (lobby && ui.menu) renderLobby();
}, 3000);

// --- account: sign-in, synced profile, statistics, leaderboard, friends -----------

/** A guest shows the host's choices; they are not theirs to save. */
const isGuest = () => ui.room !== null && !ui.lobby?.isHost;

/** Difficulty, last map, volume, supply lines, house rules and the opponents per map go with the account. */
function saveSettings(): void {
  const profile = account.currentProfile();
  if (!profile) return;
  const sound = { volume: getVolume(), music: getMusic(), track: getTrack() };
  // A guest shows the host's map and rules, but hears with their own ears.
  if (isGuest()) return account.saveProfile({ settings: { ...profile.settings, ...sound } });
  const rules = ruleFields(ui.rules);
  const settings: account.Settings & { provinces: unknown; amount: Amount } = { amount, difficulty: ui.difficulty, map: ui.mapId, ...sound, supplyLines: supplyMode, rules, opponents: JSON.parse(JSON.stringify(ui.options)), provinces: JSON.parse(JSON.stringify(ui.prov)) };
  account.saveProfile({ settings });
}

/** What the host decided, as the room sees it: plain data for the wire. */
function publishSettings(): void {
  if (!lobby?.isHost) return;
  const pack = selectedPack();
  // The province game's opponents are seats in its rules.
  const o = !pack || ui.game === 'provinces' ? undefined : ui.options[pack.id];
  // The rules' mode tells the guests which of the two games it is.
  lobby.publish({
    map: currentMapId(),
    difficulty: currentDifficulty(),
    rules: ruleFields(currentRules()),
    opponents: o ? { nations: o.nations, tribes: o.tribes } : null,
  });
}

/** The host's settings arrived: show them, in memory only - a guest's own saved choices stay untouched. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untrusted; every field is checked below
function applyHostSettings(data: any): void {
  if (typeof data !== 'object' || data === null) return;
  const pack = typeof data.map === 'string' ? mapRegistry.get(data.map) : undefined;
  if (!pack) return;
  const checked = checkedSettings({ rules: data.rules, opponents: data.opponents ?? undefined });
  if (data.rules && !checked.rules) return;
  if (data.opponents && !checked.opponents) return;
  const level = data.difficulty in DIFFICULTY ? (data.difficulty as Difficulty) : null;
  if (checked.rules?.mode === 'provinces') {
    // What the guest had before the first word of the host: the settings to keep.
    ownProvinces ??= JSON.parse(JSON.stringify(ui.prov)) as typeof ui.prov;
    ui.game = 'provinces';
    ui.prov.map = pack.id;
    if (level) ui.prov.difficulty = level;
    Object.assign(ui.prov, boardRules(checked.rules));
  } else {
    ui.game = 'main';
    ui.mapId = pack.id;
    if (level) ui.difficulty = level;
    if (checked.rules) ui.rules = checked.rules;
    if (checked.opponents) ui.options[pack.id] = checked.opponents;
    else delete ui.options[pack.id];
  }
  presentSelf();
  flyToSelected();
}

actions.settingsChanged = () => {
  saveSettings();
  publishSettings();
  presentSelf();
};

/** A guest's board settings show the host's rules; the browser keeps the guest's own, with whom they now play. */
let ownProvinces: typeof ui.prov | null = null;
addEventListener('pagehide', () => {
  if (ownProvinces) storeProvinces({ ...ownProvinces, me: ui.prov.me });
});

/** The account the profile was last merged with, so each sign-in merges once. */
let synced: string | null = null;
function onAccount(p: account.Profile | null): void {
  ui.accounts = account.accountsEnabled;
  ui.profile = p;
  if (!p) synced = null;
  else if (synced !== p.id) {
    synced = p.id;
    // What the account knows wins; what only this browser knows goes up to the account. The untouched
    // old default counts as nothing known.
    const known = p.nation ? healName(sanitizeNation(p.nation)) : null;
    if (known && !isOldDefault(known)) setNation(known);
    else account.saveProfile({ nation });
    const settings: account.Settings & { provinces?: unknown; amount?: unknown } = p.settings ?? {};
    if (settings.amount !== undefined) setAmount(parseAmount(settings.amount));
    if (settings.provinces && !isGuest()) {
      ui.prov = checkedProvinces(settings.provinces);
      storeProvinces(ui.prov);
    }
    if (settings.difficulty && settings.difficulty in DIFFICULTY && !isGuest()) {
      ui.difficulty = settings.difficulty;
      localStorage.setItem('osm-front:difficulty', ui.difficulty);
    }
    if (typeof settings.volume === 'number') {
      setVolume(settings.volume);
      if (settings.volume > 0) unmuted = settings.volume;
    }
    if (typeof settings.music === 'number') setMusic(settings.music);
    if (isTrack(settings.track)) setTrack(settings.track);
    showVolume();
    if (settings.supplyLines === 'all' || settings.supplyLines === 'own' || settings.supplyLines === 'off') setSupplyMode(settings.supplyLines);
    if (!isGuest()) {
      const checked = checkedSettings({ rules: settings.rules });
      if (checked.rules) {
        ui.rules = mainRules(checked.rules);
        storeRules(mainRules(checked.rules));
      }
      if (settings.opponents && typeof settings.opponents === 'object') {
        for (const [id, o] of Object.entries(settings.opponents)) mergeOptions(ui.options, id, o);
        storeOptions(JSON.parse(JSON.stringify(ui.options)));
      }
    }
    void account.loadMaps().then((packs) => {
      const online = new Set(packs.map((pack) => pack.id));
      for (const pack of packs) if (!mapRegistry.get(pack.id)) addMap(pack, false);
      for (const pack of mapRegistry.list()) if (!PRESET_IDS.has(pack.id) && !online.has(pack.id)) void account.saveMap(pack);
      const main = settings.map && mapRegistry.get(settings.map) && !session && !isGuest() ? settings.map : null;
      if (main && ui.game === 'main') selectMap(main);
      else {
        if (main) ui.mapId = main;
        saveSettings();
      }
    });
    if (room) void account.announceRoom(room);
  }
}
onAccount(null);
void account.initAccount(onAccount).catch((err) => console.warn('accounts unavailable', err));

// --- player input: modes, preview and pointer -----------------------------------

/** What the next click on the map does instead of opening the context menu. */
type Mode = { kind: 'build'; def: BuildingDefinition } | { kind: 'target'; unit: UnitDefinition } | null;
let mode: Mode = null;
/** Cell under the mouse, or -1. */
let hoverCell = -1;
let ghost: Ghost | null = null;
const TURN_REFUSAL = { turn: t('Du bist nicht dran.'), phase: t('Das geht erst in einem anderen Schritt deines Zugs.'), lost: t('Zu spät: Diese Provinz wurde dir gerade abgenommen.') };
const refusal = (result: CommandResult) =>
  result === 'paused' ? PAUSED : result === 'turn' || result === 'phase' || result === 'lost' ? TURN_REFUSAL[result] : result === 'ok' || result === 'pending' || result === 'refused' ? t('Das geht gerade nicht.') : REFUSAL[result];
const distance = (game: Game, a: number, b: number) => Math.max(Math.abs((a % game.width) - (b % game.width)), Math.abs(Math.floor(a / game.width) - Math.floor(b / game.width)));
const basesFor = (game: Game, owner: number, unit: UnitDefinition) => game.buildings.filter((b) => b.owner === owner && b.def.id === unit.base);

/** Why this unit cannot be sent at this cell right now ('' if it can). Sea routes are only known once ordered. */
function launchProblem(game: Game, mine: Faction, unit: UnitDefinition, cell: number): string {
  const bases = basesFor(game, mine.id, unit);
  if (bases.length === 0) return t('Braucht {name}', { name: tn(buildingRegistry.get(unit.base)!.name) });
  const armed = bases.filter((b) => b.armedAt <= game.tick);
  if (armed.length === 0) return t('{name} noch im Bau ({s} s)', { name: tn(bases[0].def.name), s: Math.ceil((Math.min(...bases.map((b) => b.armedAt)) - game.tick) / TICKS_PER_SECOND) });
  if (!armed.some((b) => !b.def.magazine || b.charges > 0)) {
    const ready = Math.min(...armed.map((b) => b.readyAt)) - game.tick;
    return t('Lädt nach ({s} s)', { s: Math.max(1, Math.ceil(ready / TICKS_PER_SECOND)) });
  }
  if (unit.domain !== 'sea') {
    if (game.terrain[cell] === Terrain.WATER || game.owner[cell] === mine.id) return t('Kein gültiges Ziel');
    if (!armed.some((b) => distance(game, b.cell, cell) <= unit.range)) return t('Außer Reichweite');
  }
  return mine.gold < unitCost(game, mine.id, unit) ? t('Zu wenig Gold') : '';
}

/** Why no MIRV can be aimed at this nation ('' if one can): it needs a foreign nation that is no ally. */
function mirvRefusal(game: Game, mine: number, owner: number): string {
  if (owner === NEUTRAL) return t('MIRV braucht eine Nation als Ziel');
  if (owner === mine) return t('Nicht auf dein eigenes Gebiet');
  return game.sameTeam(mine, owner) || game.diplo.status(game, mine, owner) === 'Alliance' ? t('Nicht auf Verbündete') : '';
}

/** The last route preview; the sea search runs once per cell, unit, troop share and second, not once per frame. */
let planKey = '';
let planGame: Game | null = null;
let planResult: ReturnType<typeof planLaunch> = 'target';
function seaPlan(game: Game, unit: UnitDefinition, cell: number): LaunchPlan | Exclude<ReturnType<typeof planLaunch>, object> {
  const key = `${cell}:${unit.id}:${strength.value}:${Math.floor(game.tick / TICKS_PER_SECOND)}`;
  if (key !== planKey || game !== planGame) {
    planKey = key;
    planGame = game;
    planResult = planLaunch(game, me()!.id, unit.id, cell, Number(strength.value));
  }
  return planResult;
}

/** The preview that follows the mouse in build or target mode: what, how far it reaches, and whether it works here. */
/** The player's building on or right next to a cell: badges are bigger than one cell. */
function buildingNear(game: Game, owner: number, cell: number): Building | undefined {
  const at = game.nearest(cell, 1, (c) => game.buildingAt.get(c)?.owner === owner);
  return at < 0 ? undefined : game.buildingAt.get(at);
}

/** What a building does at a level, for previews and the hover line. */
function describe(b: Building | null, def: BuildingDefinition, level: number): string[] {
  const parts: string[] = [];
  const k = 1 + (level - 1) / 2;
  if (def.capacity) parts.push(t('+{n} Bevölkerung', { n: Math.round(def.capacity * k) }));
  if (def.income) parts.push(t('{n} Gold/Tick', { n: decimal(def.income * k) }));
  if (def.fort) parts.push(t('Radius {n}', { n: def.fort.radius + level - 1 }));
  if (def.intercept) parts.push(t('Abfangradius {n}', { n: Math.round((def.intercept.radius * (3 + level)) / 4) }));
  if (def.magazine) parts.push(level === 1 ? t('{n} Schuss je Ladung', { n: level }) : t('{n} Schüsse je Ladung', { n: level }));
  if (def.supply) parts.push(t('versorgt im Umkreis {n}', { n: def.supply.radius + 2 * (level - 1) }));
  if (b && b.supplier >= 0) parts.push(t('versorgt: +{n} %', { n: b.boost }));
  return parts;
}

function updateGhost(): void {
  const mine = me();
  ghost = null;
  // The marks show for as long as a city is being placed, wherever the pointer is.
  cityMarks = session && mine?.alive && mode?.kind === 'build' && mode.def.settles ? freeCities(session.game) : [];
  if (!session || !mine?.alive || !mode || hoverCell < 0 || paused()) return;
  const { game } = session;
  if (mode.kind === 'target' && mode.unit.mirv) {
    // A MIRV is aimed at a whole nation: mark all of it and say what would fall there.
    const unit = mode.unit;
    const owner = game.owner[hoverCell];
    const refused = mirvRefusal(game, mine.id, owner);
    const problem = refused || launchProblem(game, mine, unit, hoverCell);
    const hint = problem || t('{name}: {n} Sprengköpfe – trifft das ganze Land', { name: tn(game.factions[owner].name), n: mirvWarheads(game.factions[owner].cells) });
    ghost = { cell: hoverCell, icon: unit.icon, ok: !problem, hint, rings: [], links: [], nation: refused ? undefined : owner, bare: true };
    return;
  }
  if (mode.kind === 'target') {
    const unit = mode.unit;
    let hint = launchProblem(game, mine, unit, hoverCell);
    let route: Ghost['route'];
    if (unit.domain === 'sea' && !hint) {
      const plan = seaPlan(game, unit, hoverCell);
      if (typeof plan === 'string') hint = REFUSAL[plan];
      else {
        route = { path: plan.path, landing: plan.landing };
        // Ticks to real seconds at the speed the host runs the game at.
        const seconds = Math.ceil(plan.eta / TICKS_PER_SECOND / (session.lockstep.speed || 1));
        hint = [`ETA ${seconds} s`, plan.troops > 0 ? t('{n} Mann', { n: plan.troops.toLocaleString(locale) }) : ''].filter(Boolean).join(' · ');
      }
    }
    const rings = unit.blast ? [{ radius: unit.blast.radius, label: t('Wirkungsradius') }] : unit.guns ? [{ radius: unit.guns.radius, label: t('Geschützreichweite') }] : [];
    ghost = { cell: hoverCell, icon: unit.icon, ok: !hint || !!route, hint, rings, links: [], route };
    return;
  }
  const def = mode.def;
  // On one of the player's own buildings of this kind, the next click upgrades it.
  const own = buildingNear(game, mine.id, hoverCell);
  if (own && own.def === def) {
    const result = canUpgrade(game, mine.id, own.cell);
    const next = Math.min(MAX_LEVEL, own.level + 1);
    const rings: Ghost['rings'] = [];
    if (def.intercept) rings.push({ radius: (def.intercept.radius * (3 + next)) / 4, label: t('Abfangradius Stufe {n}', { n: next }) });
    if (def.fort) rings.push({ radius: def.fort.radius + next - 1, label: t('Verteidigung Stufe {n}', { n: next }) });
    if (def.supply) rings.push({ radius: def.supply.radius + 2 * (next - 1), label: t('Versorgung Stufe {n}', { n: next }) });
    const vars = { level: next, cost: Math.ceil(upgradeCost(own)) };
    const hint = result === 'ok' ? `${t('⬆ Stufe {level}: {cost} Gold', vars)} · ${describe(null, def, next).join(', ')}` : result === 'level' ? t('Höchste Stufe erreicht') : t('⬆ Stufe {level}: zu wenig Gold ({cost})', vars);
    ghost = { cell: own.cell, icon: '⬆', ok: result === 'ok', hint, rings, links: [] };
    return;
  }
  const result = canBuild(game, mine.id, def.id, hoverCell);
  const rings: Ghost['rings'] = [];
  if (def.supply) rings.push({ radius: def.supply.radius, label: t('Versorgt Gebäude: +{n} %', { n: def.supply.pct }) });
  if (def.fort) rings.push({ radius: def.fort.radius, label: t('Verteidigung +{n} %', { n: def.fort.defensePct }) });
  if (def.intercept) rings.push({ radius: def.intercept.radius, label: def.arming ? t('Abfangradius · aktiv nach {s} s', { s: def.arming / TICKS_PER_SECOND }) : t('Abfangradius') });
  // What the units based here would cover.
  for (const u of unitRegistry.list()) {
    if (u.base !== def.id || u.child) continue;
    if (u.intercept) rings.push({ radius: u.intercept.radius, label: t('{name}: Abfangradius', { name: tn(u.name) }) });
    else if (u.domain !== 'sea') rings.push({ radius: u.range, label: t('{name}: Reichweite', { name: tn(u.name) }) });
  }
  let hint = result === 'ok' ? '' : (BUILD_HINT[result] ?? t('Hier nicht möglich'));
  const links: number[] = [];
  if (def.income && def.linkBonusPct && game.owner[hoverCell] === mine.id) {
    const city = linkedCity(game, mine.id, hoverCell);
    if (city >= 0) links.push(city);
    if (result === 'ok') hint = city >= 0 ? t('Anschluss an eine Stadt: +{n} %', { n: def.linkBonusPct }) : t('Ohne Straßen-/Schienenanschluss');
  }
  // A SAM site says so on its ring; a port has none.
  if (def.arming && !def.intercept && result === 'ok') hint = t('aktiv nach {s} s', { s: def.arming / TICKS_PER_SECOND });
  // A city on a real city merges with it.
  cityMarks = def.settles ? freeCities(game) : [];
  const city = def.settles ? game.realCityNear(hoverCell) : null;
  if (city && result === 'ok') hint = t('Standort-Bonus: {name} ({bonus})', { name: tn(city.name), bonus: cityBonus(city) });
  ghost = { cell: hoverCell, icon: def.icon, ok: result === 'ok', hint, rings, links };
}

/** Real cities to mark on the map while a city is being placed. */
let cityMarks: { cell: number; label: string }[] = [];
const cityBonus = (c: RealCity) => {
  const { growthPct, incomePct } = CITY_TIERS[c.tier];
  return incomePct ? t('+{growth} % Wachstum, +{income} % Gold', { growth: growthPct, income: incomePct }) : t('+{growth} % Wachstum', { growth: growthPct });
};
const freeCities = (game: Game) => game.cities.filter((c) => !game.buildings.some((b) => b.city === c)).map((c) => ({ cell: c.cell, label: `${tn(c.name)} +${CITY_TIERS[c.tier].growthPct} %` }));

const canvasEl = map.getCanvas();
function updateCursor(): void {
  let kind: CursorKind = 'default';
  const mine = me();
  if (session && mine?.alive && !paused()) {
    const { game } = session;
    const owner = hoverCell < 0 ? mine.id : game.owner[hoverCell];
    if (mode) kind = mode.kind;
    else if (owner !== NEUTRAL && owner !== mine.id && mine.neighbors.includes(owner)) kind = 'attack';
    else if (owner !== mine.id && game.terrain[hoverCell] !== Terrain.WATER && game.touchesWater(hoverCell) && game.buildings.some((b) => b.owner === mine.id && b.def.coastal)) kind = 'landing';
  }
  setCursor(canvasEl, kind);
  const at = session?.game.provinces && hoverCell >= 0 ? session.game.provinces.cellProvince[hoverCell] : -1;
  document.body.classList.toggle('can-drag', at >= 0 && !!mine?.alive && !paused() && draggable(boardState(session!, mine), at) > 0);
}

function setMode(next: Mode): void {
  if (next) {
    radial.close();
    play('click');
  }
  mode = next;
  refreshHotbar();
  updateGhost();
  updateCursor();
}

// --- hotkey bar -------------------------------------------------------------------

interface Slot {
  /** In keys.ts: the id of the building or unit. */
  action: string;
  mode: NonNullable<Mode>;
  button: HTMLButtonElement;
  price: HTMLElement;
}
const slots: Slot[] = [];
{
  const add = (action: string, slotMode: NonNullable<Mode>, icon: string, german: string, art: string) => {
    const name = tn(german);
    const button = Object.assign(document.createElement('button'), { type: 'button', title: name });
    const price = document.createElement('small');
    const picture = art ? Object.assign(new Image(), { src: art, alt: '', className: 'art' }) : Object.assign(document.createElement('b'), { textContent: icon });
    button.append(document.createElement('kbd'), picture, price);
    const slot: Slot = { action, mode: slotMode, button, price };
    button.addEventListener('click', () => toggleSlot(slot));
    slots.push(slot);
    return button;
  };
  const buildings = buildingRegistry.list().slice(0, 7);
  const units = TARGET_UNITS.map((id) => unitRegistry.get(id)!);
  $('slots').append(
    ...buildings.map((def) => add(def.id, { kind: 'build', def }, def.icon, def.name, buildingIconUrl(def.id))),
    Object.assign(document.createElement('span'), { className: 'gap' }),
    ...units.map((unit) => add(unit.id, { kind: 'target', unit }, unit.icon, unit.name, unitIconUrl(unit.id))),
  );
}
/** Writes the keys wherever one is named: on the buttons, in the help and in the tutorial. */
function showKeys(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-key]')) put(el, keyName(el.dataset.key!));
  for (const { action, button } of slots) {
    put(button.querySelector('kbd')!, keyName(action));
    button.setAttribute('aria-label', t('{name} (Taste {key})', { name: button.title, key: keyName(action) }));
  }
  $('troops').title = t('Truppenanteil ({less} / {more})', { less: keyName('less'), more: keyName('more') });
  for (const [step, action] of [['-1', 'less'], ['1', 'more']]) document.querySelector<HTMLElement>(`#amount [data-step="${step}"]`)!.title = t('{key} (mit Umschalt: 5)', { key: keyName(action) });
  $('turn-next').title = keyName('next');
  $('goals-open').title = `${t('Aufgaben und Erfolge')} (${keyName('goals')})`;
  $('diplomacy-open').title = `${t('Diplomatie')} (${keyName('diplomacy')})`;
  renderGuide();
}
onKeys(showKeys);
queueMicrotask(showKeys); // once all of this file has run
$('keys-open').addEventListener('click', () => {
  $<HTMLDetailsElement>('game-menu').open = false;
  ui.dialog = 'keys';
});
$('goals-open').addEventListener('click', () => (ui.dialog = 'quests'));
$('diplomacy-open').addEventListener('click', openDiplomacy);
const sameMode = (a: Mode, b: Mode) => a !== null && b !== null && (a.kind === 'build' ? b.kind === 'build' && a.def === b.def : b.kind === 'target' && a.unit === b.unit);
const toggleSlot = (slot: Slot) => setMode(sameMode(mode, slot.mode) ? null : slot.mode);

function refreshHotbar(): void {
  const mine = me();
  $('hotbar').hidden = $('troops').hidden = !session || !mine?.alive;
  if (!session || !mine) return;
  for (const slot of slots) {
    const cost = slot.mode.kind === 'build' ? price(session.game, mine.id, slot.mode.def) : unitCost(session.game, mine.id, slot.mode.unit);
    const text = `${Math.ceil(cost)}`;
    if (slot.price.textContent !== text) slot.price.textContent = text;
    slot.button.classList.toggle('poor', mine.gold < cost);
    slot.button.setAttribute('aria-pressed', `${sameMode(mode, slot.mode)}`);
  }
}

addEventListener('keydown', (e) => {
  // In a dialog it only closes the dialog.
  if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('dialog')) {
    if (drag?.on) return endDrag();
    setMode(null);
    if (session) {
      session.ship = -1;
      // The move action is called off first, the selection with the next press.
      if (session.moving) session.moving = false;
      else session.province = -1;
      session.target = -1;
    }
  }
  if (ui.end || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input:not([type=range]), select, textarea, dialog')) return;
  const action = actionOf(e);
  if (action === 'mute') {
    setVolume(getVolume() > 0 ? 0 : unmuted);
    actions.soundChanged();
    toast(getVolume() > 0 ? t('Ton an.') : t('Ton aus.'));
  }
  if (!session || ui.menu) return;
  if (action === 'help') help.showModal();
  if (action === 'goals' && ui.accounts) ui.dialog = 'quests';
  if (!me()?.alive) return;
  if (action === 'diplomacy' && !session.game.provinces) return openDiplomacy();
  const slot = session.game.provinces ? undefined : slots.find((s) => s.action === action);
  if (slot) toggleSlot(slot);
  const step = action === 'less' ? -1 : action === 'more' ? 1 : 0;
  if (step && session.game.provinces) bumpAmount(step * (e.shiftKey ? 5 : 1));
  else if (step) setStrength(Number(strength.value) + step * 10);
  if (session.game.provinces && action === 'move') toggleMove();
});

// --- camera keys: WASD and arrows -----------------------------------------------------

const PAN: Record<string, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
/** Screen pixels per second: the same on every zoom level, so the ground covered follows the zoom. */
const PAN_SPEED = 700;
/** Key held down → where it moves the camera. */
const held = new Map<string, [number, number]>();
addEventListener('keydown', (e) => {
  const pan = PAN[actionOf(e) ?? ''];
  if (!pan || e.ctrlKey || e.metaKey || e.altKey || !session || ui.menu || ui.end || (e.target as HTMLElement).closest?.('input, select, textarea, dialog')) return;
  e.preventDefault();
  held.set(e.key.toLowerCase(), pan);
});
addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
addEventListener('blur', () => held.clear());
let panAt = 0;
/** Moves the camera for the keys held down; called once per frame. */
function panCamera(now: number): void {
  const dt = Math.min(0.1, (now - panAt) / 1000);
  panAt = now;
  if (held.size === 0 || !session || ui.menu || ui.end) return held.clear();
  let dx = 0;
  let dy = 0;
  for (const [x, y] of held.values()) {
    dx += x;
    dy += y;
  }
  if (dx || dy) map.panBy([dx * PAN_SPEED * dt, dy * PAN_SPEED * dt], { animate: false });
}

// --- game speed -------------------------------------------------------------------------

const SPEED_LABEL: Record<number, string> = { 0: t('Pause'), 0.5: `${decimal(0.5)}x`, 1: '1x', 2: '2x', 4: '4x' };
const speedButtons = SPEEDS.map((speed) => {
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: SPEED_LABEL[speed] });
  button.dataset.speed = `${speed}`;
  if (speed === 0) button.innerHTML = icon('pause');
  button.setAttribute('aria-label', speed === 0 ? t('Pause') : t('Geschwindigkeit {speed}', { speed: SPEED_LABEL[speed] }));
  button.addEventListener('click', () => {
    setSpeed(speed);
    button.blur(); // the space bar pauses the game, not this button again
  });
  return button;
});
$('speed').append(...speedButtons);
/** The speed to come back to from a pause. */
let resumeSpeed = 1;
/** Only the host of a game sets its speed; in a game of one that is the player. */
function setSpeed(speed: number): void {
  const ls = session?.lockstep;
  if (!ls) return;
  if (!ls.host) return toast(t('Nur der Host kann das Spieltempo ändern.'));
  if (speed !== 0) resumeSpeed = speed;
  if (ls.setSpeed(speed)) play('click');
}
let pausedShown = false;
function refreshSpeed(): void {
  const ls = session?.lockstep;
  $('speed').hidden = $('game-menu').hidden = !ls || ui.menu;
  $('goals-open').hidden = !ls || ui.menu || !ui.accounts;
  $('diplomacy-open').hidden = !ls || ui.menu || !me()?.alive;
  if (!ls) return;
  const done = (ui.quests?.quests ?? []).filter((q) => !q.claimed && questProgress(q, ui.live) >= q.goal).length;
  const badge = $('goals-open').querySelector<HTMLElement>('.badge')!;
  badge.hidden = !done;
  put(badge, `${done}`);
  if (paused() !== pausedShown) {
    pausedShown = paused();
    updateGhost();
    updateCursor();
  }
  for (const b of speedButtons) {
    const pressed = `${Number(b.dataset.speed) === ls.speed}`;
    if (b.getAttribute('aria-pressed') !== pressed) b.setAttribute('aria-pressed', pressed);
    if (b.disabled !== !ls.host) b.disabled = !ls.host;
  }
  const title = ls.host ? t('{pause}: Pause · {faster} / {slower} : schneller / langsamer', { pause: keyName('pause'), faster: keyName('faster'), slower: keyName('slower') }) : t('Der Host bestimmt das Spieltempo.');
  if ($('speed').title !== title) $('speed').title = title;
}
addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement;
  const action = actionOf(e);
  // A focused button takes the space bar for itself; everything else is ours.
  if (!session || ui.menu || ui.end || e.ctrlKey || e.metaKey || e.altKey || target.closest?.('input:not([type=range]), select, textarea, dialog') || (e.key === ' ' && target.closest?.('button'))) return;
  const speed = session.lockstep.speed;
  const i = SPEEDS.indexOf(speed as (typeof SPEEDS)[number]);
  if (action === 'pause') {
    e.preventDefault();
    setSpeed(speed === 0 ? resumeSpeed : 0);
  } else if (action === 'faster') setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, i + 1)]);
  else if (action === 'slower') setSpeed(SPEEDS[Math.max(1, i - 1)]);
});
// Right click or a long press: out of build or target mode - or the context menu, where the pointer is.
function contextAt(x: number, y: number): void {
  if (session?.game.provinces) {
    session.province = session.target = -1;
    session.moving = false;
    return;
  }
  if (mode) return setMode(null);
  if (!session || !me()?.alive) return;
  const { lng, lat } = map.unproject([x, y]);
  const cell = session.proj.cellAt(lng, lat);
  if (cell >= 0) openMenu(cell, x, y);
}
/** A finger held still on the map. `used`: this press has opened the menu, so its click does nothing. */
const press = { timer: 0, used: false, x: 0, y: 0, fingers: new Set<number>() };
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP = 10;
map.getCanvasContainer().addEventListener('pointerdown', (e) => {
  press.used = false;
  clearTimeout(press.timer);
  if (e.pointerType !== 'touch') return;
  press.fingers.add(e.pointerId);
  if (press.fingers.size > 1) return;
  press.x = e.clientX;
  press.y = e.clientY;
  press.timer = window.setTimeout(() => {
    press.used = true;
    map.dragPan.disable(); // a wobbling finger must not move the map and close the menu
    const box = map.getContainer().getBoundingClientRect();
    contextAt(press.x - box.left, press.y - box.top);
  }, LONG_PRESS_MS);
});
addEventListener('pointermove', (e) => {
  if (press.fingers.has(e.pointerId) && Math.hypot(e.clientX - press.x, e.clientY - press.y) > LONG_PRESS_SLOP) clearTimeout(press.timer);
});
for (const type of ['pointerup', 'pointercancel'] as const)
  addEventListener(type, (e) => {
    if (!press.fingers.delete(e.pointerId)) return;
    clearTimeout(press.timer);
    map.dragPan.enable();
  });
map.on('contextmenu', (e) => {
  e.originalEvent.preventDefault();
  if (drag?.on) return endDrag();
  if (press.used) return; // the long press got there first
  // Some browsers report the long press themselves, before our timer does.
  clearTimeout(press.timer);
  if (press.fingers.size) press.used = true;
  contextAt(e.point.x, e.point.y);
});
// The middle button drags the map like the left one.
{
  const el = map.getCanvasContainer();
  let grab: { x: number; y: number } | null = null;
  el.addEventListener('mousedown', (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    grab = { x: e.clientX, y: e.clientY };
  });
  addEventListener('mousemove', (e) => {
    if (!grab) return;
    map.panBy([grab.x - e.clientX, grab.y - e.clientY], { animate: false });
    grab = { x: e.clientX, y: e.clientY };
  });
  addEventListener('mouseup', () => (grab = null));
}

// --- left click: act at once ---------------------------------------------------------

let spawning = false;
/** One of the player's warships at sea within two cells of `cell`. */
const ownWarshipAt = (game: Game, owner: number, cell: number) => {
  const cx = cell % game.width;
  const cy = Math.floor(cell / game.width);
  return game.units.find((u) => u.owner === owner && u.def.guns && u.path && u.hp > 0 && Math.abs(u.x - cx) <= 2 && Math.abs(u.y - cy) <= 2);
};

map.on('click', (e) => {
  // The click that closes the context menu does nothing else.
  if (!session || radial.justDismissed || press.used) return;
  const s = session;
  const { game, proj } = s;
  const { lng, lat } = e.lngLat;
  let cell = proj.cellAt(lng, lat);
  if (cell < 0) {
    if (game.provinces && me()?.alive) provinceClick(s, me()!, cell);
    return;
  }
  const rawCell = cell;

  const mine = me();
  if (!mine || mode?.kind !== 'target' || mode.unit.carriesTroops) cell = snapToLand(cell); // missiles and warships may aim at water
  if (!mine) {
    if (spawning) return;
    spawning = true;
    order({ type: 'spawn', cell, nation: spawnNation() }, (result) => {
      spawning = false;
      if (result === 'ok') return game.rules.turns ? t('Du bist am Brett. Ist dein Zug, ziehst du Truppen aus der Reserve auf deine Provinz.') : game.provinces ? t('Zieh Truppen aus der Reserve auf deine Provinz und von dort auf einen Nachbarn: So greifst du an.') : t('Linksklick auf Nachbarland greift an, Rechtsklick öffnet das Menü.');
      // Free land right here, but too little of it: say so instead of "no land".
      const free = game.nearest(cell, 2, (c) => game.isFreeLand(c));
      return free >= 0 && game.freeRegion(free, MIN_START_CELLS).length < MIN_START_CELLS
        ? t('Diese Insel ist zu klein für ein Startgebiet (mindestens {n} Felder).', { n: MIN_START_CELLS })
        : t('Hier ist kein freies Land für ein Startgebiet.');
    });
    return;
  }
  if (!mine.alive) return;
  if (game.provinces) return provinceClick(s, mine, rawCell);
  if (!mode) {
    // A warship is picked by a click on it; the next click on water re-stations it.
    const ship = ownWarshipAt(game, mine.id, rawCell);
    if (ship) {
      s.ship = ship.id;
      return toast(t('Kriegsschiff gewählt – Wasser anklicken setzt das neue Patrouillengebiet.'));
    }
    const picked = s.ship >= 0 && game.units.some((u) => u.id === s.ship && u.hp > 0);
    if (picked && game.terrain[rawCell] === Terrain.WATER) {
      return order({ type: 'moveWarship', unit: s.ship, cell: rawCell }, (result) =>
        result === 'ok' ? t('Kriegsschiff verlegt: neues Patrouillengebiet.') : result === 'range' ? t('Kein Seeweg dorthin.') : result === 'target' ? t('Nur Wasser als Ziel.') : refusal(result),
      );
    }
    s.ship = -1;
  }
  if (mode?.kind === 'build') {
    const def = mode.def;
    const own = buildingNear(game, mine.id, cell);
    if (own && own.def === def) return order({ type: 'upgrade', cell: own.cell }, (result) => (result === 'ok' ? t('{name} auf Stufe {level} ausgebaut.', { name: tn(def.name), level: own.level }) : refusal(result)));
    return order({ type: 'build', def: def.id, cell }, (result) => {
      const city = s.game.buildingAt.get(cell)?.city;
      return result !== 'ok' ? refusal(result) : city ? `${tn(city.name)} (${tn(CITY_TIERS[city.tier].label)}): ${cityBonus(city)}.` : t('{name} gebaut.', { name: tn(def.name) });
    });
  }
  if (mode?.kind === 'target') {
    const unit = mode.unit;
    // An ally is not bombed by a slip of the finger: like a ground attack, that takes the context menu.
    const refused = unit.mirv ? mirvRefusal(game, mine.id, game.owner[cell]) : '';
    if (refused) {
      play('refuse');
      return toast(`${refused}.`);
    }
    return order({ type: 'launch', unit: unit.id, cell, percent: Number(strength.value) }, (result) => (result === 'ok' ? t('{name}: Befehl erteilt.', { name: tn(unit.name) }) : refusal(result)));
  }
  const owner = game.owner[cell];
  if (owner === mine.id) {
    // Own land: nothing to attack. A building there is picked out.
    const b = buildingNear(game, mine.id, cell);
    s.selected = b ? b.cell : -1;
    if (b) {
      const effects = describe(b, b.def, b.level);
      const info = `${tn(b.def.name)} · ${t('Stufe {level}', { level: b.level })} · ${t('{hp}/{max} Treffer', { hp: b.hp, max: b.def.hp + b.level - 1 })}${effects.length ? ` · ${effects.join(', ')}` : ''}`;
      toast(t('{info} – Rechtsklick zum Ausbauen oder Verkaufen', { info }));
    }
    return;
  }
  s.selected = -1;
  if (!isLand(game.terrain[cell])) return;
  const f = game.factions[owner];
  const percent = Number(strength.value);
  if (owner === NEUTRAL) return order({ type: 'attack', target: NEUTRAL, percent }, (result) => (result === 'ok' ? t('Vorstoß in freies Land mit {percent} % deiner Truppen.', { percent }) : ''));
  // A treaty is not broken by a slip of the finger: that takes the context menu.
  const treaty = game.diplo.status(game, mine.id, owner);
  if (treaty === 'Alliance' || treaty === 'NonAggressionPact') {
    play('refuse');
    return toast(t('Mit {name} gilt: {status}. Ein Angriff geht nur über das Rechtsklick-Menü.', { name: tn(f.name), status: STATUS_LABEL[treaty] }));
  }
  order({ type: 'attack', target: owner, percent }, (result) =>
    result === 'ok' ? t('Angriff auf {name} mit {percent} % deiner Truppen.', { name: tn(f.name), percent }) : t('Das Ziel grenzt nicht an dein Gebiet – Rechtsklick für Schiffe, Luftwaffe und Raketen.'),
  );
});

map.on('mousemove', (e) => {
  if (!session) return;
  const { lng, lat } = e.lngLat;
  const cell = session.proj.cellAt(lng, lat);
  if (session.game.provinces) session.hoverProvince = cell >= 0 ? session.game.provinces.cellProvince[cell] : -1;
  if (cell !== hoverCell) {
    hoverCell = cell;
    updateGhost();
    updateCursor();
  }
  renderHover();
});
/** Pact or alliance: a click there does not attack. */
const hasTreaty = (game: Game, a: number, b: number) => ['NonAggressionPact', 'Alliance'].includes(game.diplo.status(game, a, b));
/** The line under the clock: what is under the pointer, and what an attack there would cost. */
function renderHover(): void {
  if (!session) return;
  const { game } = session;
  const cell = hoverCell;
  const mine = me();
  if (game.provinces) return renderTile(game, cell, mine);
  if (cell < 0) return put($('hover'), ' ');
  const f = game.factions[game.owner[cell]];
  const land = isLand(game.terrain[cell]);
  const name = f === mine ? t('Dein Reich') : f.nation ? t('{ruler} von {name}', { ruler: tn(f.nation.ruler), name: tn(f.name) }) : `${factionIcon(f)} ${tn(f.name)}`;
  const who = f.id === NEUTRAL ? (land ? `${t('Freies Land')} · ` : '') : `${name} (${kindLabel(f)}) · ${t('{n} Truppen', { n: formatTroops(f.troops) })} · `;
  const b = game.buildingAt.get(cell);
  let text = `${who}${tn(terrainNames()[game.terrain[cell]])}${b ? ` · ${b.city ? `${tn(b.city.name)} (${tn(CITY_TIERS[b.city.tier].label)})` : tn(b.def.name)} ${t('Stufe {level}', { level: b.level })}${b.armedAt > game.tick ? ` (${t('aktiv in {s} s', { s: Math.ceil((b.armedAt - game.tick) / TICKS_PER_SECOND) })})` : ''}${b.supplier >= 0 ? ` · ${t('versorgt')}` : ''}` : ''}${game.fallout[cell] > game.tick ? ` · ${t('verstrahlt')}` : ''}`;
  if (mine?.alive && land && f !== mine && (f.id === NEUTRAL ? mine.bordersNeutral : mine.neighbors.includes(f.id) && !hasTreaty(game, mine.id, f.id))) {
    const cost = game.cost(cell, f.id, mine.troops, mine.cells);
    const cells = Math.floor((mine.troops * Number(strength.value)) / 100 / cost);
    text += ` · ${t('etwa {cost} Mann je Feld, reicht für ~{cells} Felder', { cost: Math.round(cost).toLocaleString(locale), cells: cells.toLocaleString(locale) })}`;
  }
  if (f.id !== NEUTRAL && peaceful(f)) text += ` · ${t('bringt ~{n} Gold', { n: Math.round(tribeWorth(game, f)).toLocaleString(locale) })}`;
  if (mine && f.team > 0) text += ` · Team ${f.team}`;
  const crown = game.factions.find((c) => c.alive && c.capital >= 0 && Math.abs((c.capital % game.width) - (cell % game.width)) <= CAPITAL_RADIUS && Math.abs(Math.floor(c.capital / game.width) - Math.floor(cell / game.width)) <= CAPITAL_RADIUS);
  if (crown) text += ` · ${t('Hauptstadt von {name}', { name: tn(crown.name) })}`;
  put($('hover'), text);
}
map.on('mouseout', () => {
  hoverCell = -1;
  if (session) session.hoverProvince = -1;
  updateGhost();
  if (session?.game.provinces) renderHover();
});


// --- provinces mode: click to place, strike and shift ------------------------------------

const PROVINCE_REFUSAL: Partial<Record<CommandResult, string>> = {
  troops: t('Zu wenige Truppen.'),
  target: t('Nicht erreichbar oder verbündet.'),
  place: t('Dort kannst du keine Truppen setzen.'),
  disabled: t('Das geht in diesem Spielmodus nicht.'),
  ...TURN_REFUSAL,
};
const provinceSay = (ok: string) => (result: CommandResult) => (result === 'ok' ? ok : result === 'pending' ? '' : (PROVINCE_REFUSAL[result] ?? t('Das geht gerade nicht.')));
/** Why a click on a foreign province did nothing. */
const CLICK_REFUSAL: Record<Refusal, string> = {
  turn: TURN_REFUSAL.turn,
  'place-first': t('Setze erst deine Truppen, dann geht es ans Angreifen.'),
  'not-attacking': t('Angreifen geht in diesem Zug nicht mehr.'),
  treaty: t('Mit diesem Reich hast du ein Abkommen – kein Angriff.'),
  weak: t('Dafür braucht eine Nachbarprovinz mindestens 2 Truppen.'),
  far: t('Diese Provinz grenzt nicht an dein Gebiet.'),
};

/** How many troops an order takes: a display-side choice of this player, saved like the other preferences. */
const AMOUNT_KEY = 'osm-front:amount';
let amount: Amount = 'all';
try {
  amount = parseAmount(localStorage.getItem(AMOUNT_KEY));
} catch {
  // Storage disabled: the default.
}
function setAmount(next: Amount): void {
  amount = next;
  try {
    localStorage.setItem(AMOUNT_KEY, `${next}`);
  } catch {
    // Storage full: the choice holds for this visit.
  }
  saveSettings();
}

/** The board as the click rules see it. */
function boardState(s: Session, mine: Faction): BoardState {
  const { game } = s;
  return {
    tiles: game.provinces!.provinces,
    me: mine.id,
    selected: s.province,
    moving: s.moving,
    reserve: Math.floor(mine.reserve),
    phase: game.rules.turns ? (game.turn?.phase ?? 'place') : null,
    myTurn: game.turn?.faction === mine.id,
    hostile: (owner) => hostileTo(game, mine.id, owner),
    reachable: (from) => reachable(game, mine.id, from),
    amount,
  };
}

/** A click on the map in provinces mode: `boardClick` says what it means, here it is carried out. */
function provinceClick(s: Session, mine: Faction, cell: number): void {
  const pm = s.game.provinces!;
  let id = cell < 0 ? -1 : pm.cellProvince[cell];
  if (id < 0 && cell >= 0) id = pm.cellProvince[snapToLand(cell)] ?? -1;
  const click = boardClick(boardState(s, mine), id);
  const cmd = click.order;
  if (paused() && (cmd || click.target >= 0)) {
    if (pm.provinces[id].owner === mine.id) s.province = id;
    play('refuse');
    return toast(PAUSED);
  }
  if (!cmd && !click.refusal && click.selected !== s.province) play('click');
  s.province = click.selected;
  s.moving = click.moving;
  s.target = click.target;
  if (click.refusal) {
    play('refuse');
    return toast(CLICK_REFUSAL[click.refusal]);
  }
  if (cmd) carryOut(s, mine, cmd);
}

/** Sends a province order off and says what came of it. */
function carryOut(s: Session, mine: Faction, cmd: BoardOrder): void {
  const pm = s.game.provinces!;
  if (cmd.type === 'place') order(cmd, provinceSay(t('{n} Truppen in {province} gesetzt.', { n: cmd.amount, province: tn(pm.provinces[cmd.province].name) })));
  else if (cmd.type === 'shift') order(cmd, provinceSay(t('{n} Truppen von {from} nach {to} verlegt.', { n: cmd.amount, from: tn(pm.provinces[cmd.from].name), to: tn(pm.provinces[cmd.to].name) })));
  else
    order(cmd, (result) => {
      if (result === 'ok') s.province = afterStrike(pm.provinces, mine.id, s.province, cmd.from, cmd.to);
      return provinceSay('')(result);
    });
}

/** What an attack on province `at` would send and its chance, or null if clicking there does not lead to one. */
function attackPreview(state: BoardState, at: number): { from: number; amount: number; now: boolean; text: string } | null {
  const tile = state.tiles[at];
  if (!tile || tile.owner === state.me) return null;
  const click = boardClick(state, at);
  const now = click.order?.type === 'strike';
  const from = click.order?.type === 'strike' ? click.order.from : click.target >= 0 ? click.selected : -1;
  if (from < 0) return null;
  const sent = amountOf(state.amount, state.tiles[from].troops - 1);
  return { from, amount: sent, now, text: battleText(sent, tile.troops) };
}
/** What to expect of an attack: the chance to take the province at once, and the men both sides are likely to lose. */
function battleText(sent: number, troops: number): string {
  const { chance, cost, kills } = forecast(sent, troops);
  return t('{sent} gegen {troops} · Siegchance {chance} · Verluste etwa {cost} : {kills}', { sent, troops, chance: percentText(chance), cost: Math.round(cost), kills: Math.round(kills) });
}

/** The box under the clock. Always the same lines, whatever is under the pointer: what stands below must not move. */
function renderTile(game: Game, cell: number, mine: Faction | null): void {
  const pm = game.provinces!;
  const p = pm.provinces[pm.cellProvince[cell]];
  const box = $('tile');
  const [name, troops, who, region, bonus] = box.children as HTMLCollectionOf<HTMLElement>;
  box.classList.toggle('idle', !p);
  if (!p) {
    put(name, t('Provinz'));
    put(who, t('Zeig auf eine Provinz der Karte.'));
    for (const el of [troops, region, bonus]) put(el, '');
    return;
  }
  const owner = p.owner === NEUTRAL ? t('Neutral') : p.owner === mine?.id ? t('Deine Provinz') : tn(game.factions[p.owner].name);
  const team = p.owner !== NEUTRAL && game.factions[p.owner].team > 0 ? ` (Team ${game.factions[p.owner].team})` : '';
  const r = pm.regions[p.region];
  const held = r.provinces.filter((id) => pm.provinces[id].owner === p.owner && p.owner !== NEUTRAL).length;
  put(name, tn(p.name));
  put(troops, p.troops === 1 ? t('{n} Truppe', { n: p.troops }) : t('{n} Truppen', { n: p.troops }));
  put(who, `${owner}${team}`);
  box.style.setProperty('--tint', `rgb(${(p.owner === NEUTRAL ? NEUTRAL_COLOR : factionColor(game.factions[p.owner])).join(' ')})`);
  put(region, tn(r.name));
  put(bonus, t('{held}/{total} · Bonus +{bonus}', { held, total: r.provinces.length, bonus: r.bonus }));
}

/** The most an order can take as things stand: what the number field and the quick choices count against. */
function amountMax(state: BoardState): number {
  const sel = state.tiles[state.selected];
  const spare = sel?.owner === state.me ? sel.troops - 1 : 0;
  return state.phase === 'place' || (!state.moving && spare < 1) ? state.reserve : spare;
}
function bumpAmount(delta: number): void {
  const s = session;
  const mine = me();
  if (!s || !mine) return;
  const state = boardState(s, mine);
  if (drag?.on) drag.n = stepAmount(drag.n, delta, draggable(state, drag.from));
  else setAmount(stepAmount(amount, delta, amountMax(state)));
}
for (const b of document.querySelectorAll<HTMLButtonElement>('#amount button')) {
  b.addEventListener('click', () => {
    if (b.dataset.step) bumpAmount(Number(b.dataset.step));
    else setAmount(parseAmount(b.dataset.amount));
    b.blur(); // Enter and the space bar stay with the game
  });
}
const amountInput = $<HTMLInputElement>('amount-value');
amountInput.addEventListener('change', () => {
  const n = Math.floor(Number(amountInput.value));
  if (n >= 1) setAmount(parseAmount(n));
  amountInput.blur();
});

function toggleMove(): void {
  const s = session;
  const mine = me();
  if (!s || !mine?.alive) return;
  if (paused()) return toast(PAUSED);
  if (s.moving) {
    s.moving = false;
    return;
  }
  const state = boardState(s, mine);
  if (state.phase && !state.myTurn) return toast(TURN_REFUSAL.turn);
  if (state.phase && state.phase !== 'shift') return toast(t('Verschieben geht im letzten Schritt deines Zugs.'));
  const sel = state.tiles[s.province];
  if (!sel || sel.owner !== mine.id) return toast(t('Wähle zuerst eine eigene Provinz.'));
  if (sel.troops < 2 || state.reachable(s.province).length === 0) return toast(t('Von hier kann nichts verschoben werden.'));
  s.moving = true;
  s.target = -1;
  play('click');
}
$('move').addEventListener('click', () => {
  toggleMove();
  $('move').blur();
});

// Dragging troops: from the reserve or an own province onto the province they are to go to. What happens there follows
// from whose it is. On every other part of the map a drag moves the map as ever.
interface Drag {
  from: number;
  /** Troops taken along: the chosen number, changed by the wheel for this drag only. */
  n: number;
  pointer: number;
  x0: number;
  y0: number;
  /** The pointer, in the window. */
  x: number;
  y: number;
  /** It has left the spot: until then it may still be a click. */
  on: boolean;
}
let drag: Drag | null = null;
/** How far a mouse or a finger moves before a press becomes a drag: from there on the map no longer takes it for a click. */
const DRAG_SLOP = { mouse: 3, touch: 9 };
/** A province's number catches the arrow from this near, in pixels: small ones are hard to hit. */
const SNAP_PX = 26;
/** Near the edge of the window the map follows the drag. */
const EDGE_PX = 34;
const EDGE_SPEED = 9;

function endDrag(): void {
  if (!drag) return;
  drag = null;
  map.dragPan.enable();
  document.body.classList.remove('dragging');
}
function startDrag(e: PointerEvent, from: number): boolean {
  const s = session;
  const mine = me();
  if (!s || !mine?.alive || s.over || ui.menu || e.button !== 0 || e.altKey) return false;
  const most = draggable(boardState(s, mine), from);
  if (most < 1) return false;
  drag = { from, n: amountOf(amount, most), pointer: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, on: false };
  return true;
}
/** The province under the pointer of a drag, or the near one whose number it almost touches; -1 over the panels. */
function dragTarget(s: Session, state: BoardState): number {
  const { from, x, y } = drag!;
  if (!map.getContainer().contains(document.elementFromPoint(x, y))) return -1;
  const box = map.getContainer().getBoundingClientRect();
  const { lng, lat } = map.unproject([x - box.left, y - box.top]);
  const cell = s.proj.cellAt(lng, lat);
  const pm = s.game.provinces!;
  const under = cell >= 0 ? pm.cellProvince[cell] : -1;
  if (under >= 0 && dropOrder(state, from, under, 1)) return under;
  let best = under;
  let near = SNAP_PX;
  for (const p of pm.provinces) {
    const at = map.project(s.proj.lngLat((p.label % s.proj.width) + 0.5, Math.floor(p.label / s.proj.width) + 0.5));
    const d = Math.hypot(at.x - (x - box.left), at.y - (y - box.top));
    if (d < near && dropOrder(state, from, p.id, 1)) ((near = d), (best = p.id));
  }
  return best;
}
map.getCanvasContainer().addEventListener('pointerdown', (e) => {
  if (drag) return endDrag(); // a second finger: the map zooms
  if (!session?.game.provinces || press.fingers.size > 1) return;
  const box = map.getContainer().getBoundingClientRect();
  const { lng, lat } = map.unproject([e.clientX - box.left, e.clientY - box.top]);
  const cell = session.proj.cellAt(lng, lat);
  if (cell >= 0 && startDrag(e, session.game.provinces.cellProvince[cell])) map.dragPan.disable();
});
document.querySelector<HTMLElement>('#hotbar .stat.reserve')!.addEventListener('pointerdown', (e) => {
  if (session?.game.provinces && startDrag(e, RESERVE)) e.preventDefault();
});
addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  drag.x = e.clientX;
  drag.y = e.clientY;
  if (drag.on || Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < DRAG_SLOP[e.pointerType === 'touch' ? 'touch' : 'mouse']) return;
  if (press.used) return endDrag(); // held still before: the context menu is open
  clearTimeout(press.timer);
  if (paused()) {
    endDrag();
    play('refuse');
    return toast(PAUSED);
  }
  drag.on = press.used = true; // the map takes no click from this press
  session!.moving = false;
  session!.target = -1;
  if (drag.from >= 0) session!.province = drag.from;
  document.body.classList.add('dragging');
  play('click');
});
addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  const s = session;
  const mine = me();
  if (drag.on && s && mine?.alive) {
    const state = boardState(s, mine);
    const cmd = dropOrder(state, drag.from, dragTarget(s, state), drag.n);
    if (cmd) carryOut(s, mine, cmd);
  }
  endDrag();
});
addEventListener('pointercancel', (e) => drag?.pointer === e.pointerId && endDrag());
addEventListener('blur', endDrag);

/** Once per frame while troops are dragged: the arrow, its note, and the map that follows at the edges. */
function dragFrame(s: Session, state: BoardState): ModeView['drag'] {
  if (!drag?.on) return undefined;
  const most = draggable(state, drag.from);
  if (most < 1 || paused()) return void endDrag(); // the province was lost meanwhile, or the turn is over
  drag.n = Math.min(drag.n, most);
  const box = map.getContainer().getBoundingClientRect();
  const to = dragTarget(s, state);
  if (to >= 0 || map.getContainer().contains(document.elementFromPoint(drag.x, drag.y))) {
    const push = (v: number, size: number) => (v < EDGE_PX ? -1 : v > size - EDGE_PX ? 1 : 0) * EDGE_SPEED;
    const [dx, dy] = [push(drag.x, innerWidth), push(drag.y, innerHeight)];
    if (dx || dy) map.panBy([dx, dy], { animate: false });
  }
  const cmd = dropOrder(state, drag.from, to, drag.n);
  const pm = s.game.provinces!.provinces;
  let from: number | { x: number; y: number } = drag.from;
  if (from === RESERVE) {
    const r = document.querySelector('#hotbar .stat.reserve .piece')!.getBoundingClientRect();
    from = { x: r.left + r.width / 2 - box.left, y: r.top - box.top };
  }
  const foreign = to >= 0 && to !== drag.from && !cmd;
  return {
    from,
    at: { x: drag.x - box.left, y: drag.y - box.top },
    to: cmd ? to : -1,
    strike: cmd?.type === 'strike',
    amount: drag.n,
    text: cmd?.type === 'strike' ? battleText(drag.n, pm[to].troops) : cmd ? `${drag.n} → ${tn(pm[to].name)}` : foreign ? (state.phase === 'attack' && pm[to].owner === state.me ? t('Verschieben kommt nach dem Angreifen') : t('{n} · hierhin geht es nicht', { n: drag.n })) : `${drag.n}`,
  };
}

/** The sentence in the bar: what the next click does. */
function nextClick(s: Session, state: BoardState): string {
  const pm = s.game.provinces!.provinces;
  if (paused()) return PAUSED;
  if (state.phase && !state.myTurn) return t('{name} ist am Zug.', { name: tn(s.game.factions[s.game.turn?.faction ?? 0].name) });
  const ends = state.phase === 'shift' ? ` – ${t('beendet deinen Zug')}` : '';
  if (drag?.on) return `${matchMedia('(pointer: coarse)').matches ? t('Loslassen schickt {n} los', { n: drag.n }) : t('Loslassen schickt {n} los · Mausrad ändert die Zahl · Esc bricht ab', { n: drag.n })}${ends}`;
  const sel = pm[state.selected]?.owner === state.me ? pm[state.selected] : null;
  const at = s.hoverProvince;
  if (pm[at]) {
    const attack = attackPreview(state, at);
    if (attack) {
      const from = pm[attack.from];
      const vars = { from: tn(from.name), to: tn(pm[at].name), n: attack.amount, of: from.troops };
      return attack.now ? t('{from}: mit {n} von {of} {to} angreifen', vars) : t('{to} anklicken: {from} greift beim zweiten Klick mit {n} von {of} an', vars);
    }
    const cmd = boardClick(state, at).order;
    if (cmd?.type === 'place') return cmd.amount === 1 ? t('{n} Truppe in {province} setzen', { n: cmd.amount, province: tn(pm[at].name) }) : t('{n} Truppen in {province} setzen', { n: cmd.amount, province: tn(pm[at].name) });
    if (cmd?.type === 'shift') return `${t('{from}: {n} von {of} nach {to} verschieben', { from: tn(pm[cmd.from].name), n: cmd.amount, of: pm[cmd.from].troops, to: tn(pm[at].name) })}${ends}`;
  }
  const spare = sel ? amountOf(state.amount, sel.troops - 1) : 0;
  const placed = amountOf(state.amount, state.reserve);
  const name = sel ? tn(sel.name) : '';
  if (state.moving && sel) return `${t('{name}: {n} von {of} verschieben, grün markierte Provinz anklicken', { name, n: spare, of: sel.troops })}${ends}`;
  if (state.phase === 'place') return t('Reserve auf eine eigene Provinz ziehen oder sie anklicken: {n} setzen', { n: placed });
  if (state.phase === 'shift') return t('Truppen von einer eigenen Provinz auf eine andere ziehen – das beendet den Zug');
  if (sel && spare) return `${t('{name}: mit {n} von {of} angreifen', { name, n: spare, of: sel.troops })}${placed && !state.phase ? ` · ${t('nochmal anklicken: {n} setzen', { n: placed })}` : ''}`;
  if (sel) return placed ? t('{name}: nochmal anklicken setzt {n}', { name, n: placed }) : t('{name}: zum Angreifen braucht es 2 Truppen', { name });
  return state.phase === 'attack' ? t('Truppen von einer eigenen Provinz auf einen Nachbarn ziehen') : t('Zieh Reserve oder Truppen auf das Ziel');
}

/** Once per frame: keeps selection and turn in step with the game, writes the bar and the turn banner, and says what to mark. */
function boardFrame(s: Session, mine: Faction | null): Partial<ModeView> {
  const { game } = s;
  if (!game.provinces) return {};
  const pm = game.provinces.provinces;
  const view: Partial<ModeView> = { hoverRegion: s.hoverRegion };
  if (!mine?.alive || s.over) {
    $('turn').hidden = true;
    return view;
  }
  if (s.province >= 0 && pm[s.province].owner !== mine.id) s.province = s.target = -1;
  if (s.target >= 0 && (s.province < 0 || pm[s.target].owner === mine.id)) s.target = -1;
  const now = game.turn;
  if (now) {
    const step = `${now.faction}:${now.round}:${now.phase}`;
    if (step !== s.stepSeen) {
      s.stepSeen = step;
      s.target = -1;
      s.moving = movesByItself(boardState(s, mine), s.province);
    }
    const turn = `${now.faction}:${now.round}`;
    if (turn !== s.turnSeen) {
      s.turnSeen = turn;
      if (now.faction === mine.id) {
        play('offer');
        toast(t('Du bist dran – Runde {n}.', { n: now.round }));
      }
    }
  }
  const sel = pm[s.province];
  if (s.moving && (!sel || sel.troops < 2 || (now && now.phase !== 'shift'))) s.moving = false;
  const state = boardState(s, mine);
  const still = paused();

  renderTurn(game, mine, still);
  if (document.activeElement !== amountInput) {
    const value = `${amountOf(amount, amountMax(state)) || (typeof amount === 'number' ? amount : 0)}`;
    if (amountInput.value !== value) amountInput.value = value;
  }
  for (const b of amountChoices) setPressed(b, b.dataset.amount === `${amount}`);
  const move = $<HTMLButtonElement>('move');
  setPressed(move, s.moving);
  const cannot = still || !sel || sel.troops < 2 || (!!state.phase && !(state.myTurn && state.phase === 'shift'));
  if (move.disabled !== cannot) move.disabled = cannot;
  put($('next'), nextClick(s, state));

  if (still) return view;
  view.drag = dragFrame(s, state);
  if (view.drag) {
    const { to, strike } = view.drag;
    if (drag!.from === RESERVE) view.move = state.tiles.flatMap((p, id) => (p.owner === mine.id ? [id] : []));
    else if (state.phase === 'shift') view.move = state.reachable(drag!.from);
    else if (to >= 0 && !strike) view.move = [to];
    if (drag!.from >= 0) view.attack = state.tiles[drag!.from].neighbors.filter((n) => dropOrder(state, drag!.from, n, 1)?.type === 'strike');
    return view;
  }
  if (s.moving) view.move = state.reachable(s.province);
  else if (sel && sel.troops > 1 && (!state.phase || (state.myTurn && state.phase === 'attack'))) view.attack = sel.neighbors.filter((n) => pm[n].owner !== mine.id && state.hostile(pm[n].owner));
  view.target = s.target;
  const at = pm[s.hoverProvince] && pm[s.hoverProvince].owner !== mine.id ? s.hoverProvince : s.target;
  const attack = attackPreview(state, at);
  if (attack) view.tag = { province: at, text: attack.text };
  return view;
}
const amountChoices = [...document.querySelectorAll<HTMLElement>('#amount [data-amount]')];
function setPressed(b: HTMLElement, on: boolean): void {
  if (b.getAttribute('aria-pressed') !== `${on}`) b.setAttribute('aria-pressed', `${on}`);
}

/** The tint of what is coming at the player. */
const alarmColor = () => (vision() === 'normal' ? '#ff8a7a' : '#ffc266');

/** The classic game's banner: whose turn it is, its step, the time left and the way on. */
function renderTurn(game: Game, mine: Faction, still: boolean): void {
  const turn = game.turn;
  const box = $('turn');
  if (box.hidden !== !turn) box.hidden = !turn;
  if (!turn) return;
  const own = turn.faction === mine.id;
  const f = game.factions[turn.faction];
  const color = `rgb(${factionColor(f).join(' ')})`;
  if (box.style.getPropertyValue('--tint') !== color) box.style.setProperty('--tint', color);
  box.classList.toggle('own', own);
  put($('turn-name'), own ? t('Du bist dran') : t('{name} ist am Zug', { name: tn(f.name) }));
  put($('turn-round'), t('Runde {n}', { n: turn.round }));
  const left = turnTicksLeft(game);
  const seconds = left === null ? 0 : Math.ceil(left / TICKS_PER_SECOND);
  put($('turn-time'), left === null ? '' : `${Math.floor(seconds / 60)}:${`${seconds % 60}`.padStart(2, '0')}`);
  $('turn-time').classList.toggle('low', left !== null && seconds < 10);
  for (const li of $('turn-steps').children as HTMLCollectionOf<HTMLElement>) {
    const on = li.dataset.phase === turn.phase ? 'step' : 'false';
    if (li.getAttribute('aria-current') !== on) li.setAttribute('aria-current', on);
  }
  const next = $<HTMLButtonElement>('turn-next');
  const end = $<HTMLButtonElement>('turn-end');
  put(next, turn.phase === 'place' ? t('Weiter: Angreifen') : turn.phase === 'attack' ? t('Weiter: Verschieben') : t('Zug beenden'));
  if ($('turn-acts').hidden !== !own) $('turn-acts').hidden = !own;
  if (end.hidden !== (turn.phase === 'shift')) end.hidden = turn.phase === 'shift';
  if (next.disabled !== still) next.disabled = end.disabled = still;
}
for (const [id, end] of [['turn-next', false], ['turn-end', true]] as const) {
  $(id).addEventListener('click', () => {
    order({ type: 'proceed', end }, provinceSay(''));
    $(id).blur();
  });
}
addEventListener('keydown', (e) => {
  if (actionOf(e) !== 'next' || e.repeat || !session || ui.menu || ui.end || e.ctrlKey || e.metaKey || e.altKey) return;
  if ((e.target as HTMLElement).closest?.('input, select, textarea, dialog, button, summary, a')) return;
  if (!$('turn').hidden && !$('turn-acts').hidden) $('turn-next').click();
});

/** The mode's own paragraph in the help dialog (the mode never changes during a game). */
function fillHelpMode(game: Game): void {
  const text: Record<string, string> = {
    ffa: t('Jeder gegen jeden: Wer zuerst das Siegziel an Landfläche hält oder als Letzter übrig bleibt, gewinnt.'),
    teams: t('Teams: Teamkollegen sind dauerhaft verbündet und nicht angreifbar. Das Team, das das Siegziel erreicht oder als einziges übrig bleibt, gewinnt gemeinsam.'),
    capitals: t('Hauptstadt: Jede Nation hat eine Hauptstadt (Krone). Wer sie verliert, verliert sein ganzes Reich. Wer alle fremden Hauptstädte erobert, gewinnt.'),
    timed: t('Zeitlimit: Die Uhr oben links läuft rückwärts. Wenn sie abläuft, gewinnt das größte Reich – oder früher, wer das Siegziel erreicht.'),
  };
  const el = $('help-mode');
  el.replaceChildren(
    ...(game.rules.mode === 'ffa' || game.provinces ? [] : [Object.assign(document.createElement('dt'), { textContent: t('Spielmodus') }), Object.assign(document.createElement('dd'), { textContent: text[game.rules.mode] })]),
  );
}

// --- context menu at the click: build wheel, target selection, diplomacy -------------

const radial = new Radial($('radial'));
radial.onClose = () => {
  if (session) session.selected = -1;
};
map.on('movestart', () => radial.close());
/** Owner of the cell the menu was opened for; when the cell changes hands the menu is stale. */
let menuOwner = -1;

function openMenu(cell: number, x: number, y: number): void {
  const s = session;
  const mine = s?.lockstep.me;
  if (!s || !mine) return;
  const { game } = s;
  const d = game.diplo;
  const owner = game.owner[cell];
  const water = game.terrain[cell] === Terrain.WATER;
  const f = game.factions[owner];
  const percent = () => Number(strength.value);
  const gold = (cost: number) => t('{n} Gold', { n: Math.ceil(cost) });

  const unitItem = (unit: UnitDefinition, aim = unit.carriesTroops ? snapToLand(cell) : cell): RadialItem => ({
    icon: unit.icon,
    art: unitIconUrl(unit.id),
    label: tn(unit.name),
    hint: () => [gold(unitCost(game, mine.id, unit)), unit.carriesTroops ? t('{percent} % Truppen', { percent: percent() }) : '', launchProblem(game, mine, unit, aim)].filter(Boolean).join(' · '),
    enabled: () => !launchProblem(game, mine, unit, aim),
    run: () =>
      order({ type: 'launch', unit: unit.id, cell: aim, percent: percent() }, (result) => {
        if (result === 'range' && unit.trade) return t('Kein fremder Hafen ist über See erreichbar.');
        return result === 'ok' ? t('{name}: Befehl erteilt.', { name: tn(unit.name) }) : refusal(result);
      }),
  });

  const target = owner === mine.id ? buildingNear(game, mine.id, cell) : undefined;
  const upgradeItem = (b: Building): RadialItem => ({
    icon: 'upgrade',
    label: b.level >= MAX_LEVEL ? t('{name}: höchste Stufe', { name: tn(b.def.name) }) : t('{name} ausbauen (Stufe {level})', { name: tn(b.def.name), level: b.level + 1 }),
    hint: () => (b.level >= MAX_LEVEL ? describe(b, b.def, b.level).join('\n') : `${gold(upgradeCost(b))}\n${describe(null, b.def, b.level + 1).join('\n')}`),
    enabled: () => canUpgrade(game, mine.id, b.cell) === 'ok',
    run: () => order({ type: 'upgrade', cell: b.cell }, (result) => (result === 'ok' ? t('{name} auf Stufe {level} ausgebaut.', { name: tn(b.def.name), level: b.level }) : refusal(result))),
  });
  const sellItem = (value: number, what: string, cmd: PlayerCommand, at: () => number, lost = ''): RadialItem => ({
    icon: 'paid',
    label: t('Verkaufen'),
    hint: () => `+${t('{n} Gold', { n: Math.floor(value) })}${lost}`,
    run: () => {
      const cell = at();
      order(cmd, (result) => {
        if (result !== 'ok') return refusal(result);
        addGold(cell, `+${formatTroops(Math.floor(value))}`);
        return t('{name} verkauft: +{n} Gold.', { name: tn(what), n: Math.floor(value) });
      });
    },
  });
  let spec: RadialSpec;
  if (owner === mine.id) {
    spec = {
      title: target ? `${tn(target.def.name)} · ${t('Stufe {level}', { level: target.level })}` : t('Dein Gebiet'),
      info: () => (target ? describe(target, target.def, target.level).join('\n') : `${tn(terrainNames()[game.terrain[cell]])}${game.touchesWater(cell) ? ` · ${t('Küste')}` : ''}`),
      items: [
        // Nothing can be built this close to a building, so it offers only what concerns it.
        ...(target ? [] : buildingRegistry.list()).map((def): RadialItem => {
          const problem = () => canBuild(game, mine.id, def.id, cell);
          return {
            icon: def.icon,
            art: buildingIconUrl(def.id),
            label: tn(def.name),
            hint: () => [gold(price(game, mine.id, def)), problem() === 'ok' ? '' : BUILD_HINT[problem()]].filter(Boolean).join(' · '),
            enabled: () => problem() === 'ok',
            run: () => order({ type: 'build', def: def.id, cell }, (result) => (result === 'ok' ? t('{name} gebaut.', { name: tn(def.name) }) : refusal(result))),
          };
        }),
        // The building under the pointer can be upgraded from here.
        ...(target
          ? [upgradeItem(target), sellItem(sellValue(game, mine.id, target), target.def.name, { type: 'sell', cell: target.cell }, () => target.cell, target.city ? `\n${t('Der Stadt-Bonus von {name} geht verloren', { name: tn(target.city.name) })}` : '')]
          : []),
        {
          icon: 'flag',
          label: t('Sammelpunkt'),
          hint: () => t('Truppen sammeln: +50 % Verteidigung im Umkreis'),
          run: () => order({ type: 'rally', cell }, (result) => (result === 'ok' ? t('Sammelpunkt gesetzt.') : refusal(result))),
        },
        // Units that need no target: they stay at their base or find their own route.
        ...unitRegistry.list().filter((u) => u.intercept && !u.auto).map((u) => unitItem(u)),
      ],
    };
  } else {
    const diplomacy = (): RadialSpec => {
      const treaty = (kind: Treaty, icon: string): RadialItem => ({
        icon,
        label: t('{treaty} anbieten', { treaty: TREATY_LABEL[kind] }),
        enabled: () => f.alive && (kind === 'TradeAgreement' ? !d.trading(mine.id, owner) && !d.embargoed(mine.id, owner) : d.status(game, mine.id, owner) !== kind),
        run: () =>
          order({ type: 'propose', to: owner, treaty: kind }, (result) =>
            result === 'ok' ? t('{name} nimmt an: {treaty}.', { name: tn(f.name), treaty: TREATY_LABEL[kind] }) : result === 'pending' ? t('Angebot an {name} gesendet: {treaty}.', { name: tn(f.name), treaty: TREATY_LABEL[kind] }) : t('{name} lehnt ab.', { name: tn(f.name) }),
          ),
      });
      return {
        title: tn(f.name),
        image: flagOf(f),
        slider: true,
        info: () => {
          const pact = d.pactLeft(game, mine.id, owner);
          const extras = [pact > 0 ? t('noch {s} s', { s: Math.ceil(pact / TICKS_PER_SECOND) }) : '', d.trading(mine.id, owner) ? t('Handel') : '', d.embargoed(mine.id, owner) ? t('Embargo') : ''].filter(Boolean);
          return `${t('Beziehung {n}', { n: d.relation(mine.id, owner) })}\n${STATUS_LABEL[d.status(game, mine.id, owner)]}${extras.length ? ` (${extras.join(', ')})` : ''}`;
        },
        items: [
          treaty('NonAggressionPact', 'shield_with_heart'),
          treaty('Alliance', 'handshake'),
          treaty('TradeAgreement', 'balance'),
          {
            icon: 'paid',
            label: t('{n} Gold senden', { n: GOLD_GIFT }),
            enabled: () => f.alive && mine.gold >= GOLD_GIFT,
            run: () => order({ type: 'aid', to: owner, gold: GOLD_GIFT, troopsPct: 0 }, (result) => (result === 'ok' ? t('{n} Gold an {name} gesendet.', { n: GOLD_GIFT, name: tn(f.name) }) : refusal(result))),
          },
          {
            icon: 'volunteer_activism',
            label: t('Truppen senden'),
            hint: () => t('{percent} % deiner Truppen', { percent: percent() }),
            enabled: () => f.alive,
            run: () => order({ type: 'aid', to: owner, gold: 0, troopsPct: percent() }, (result) => (result === 'ok' ? t('Truppen an {name} gesendet.', { name: tn(f.name) }) : refusal(result))),
          },
          {
            icon: 'do_not_disturb_on',
            label: d.embargoed(mine.id, owner) ? t('Embargo aufheben') : t('Embargo verhängen'),
            run: () => {
              const on = !d.embargoed(mine.id, owner);
              order({ type: 'embargo', to: owner, on }, () => (on ? t('Embargo gegen {name}: der Handel ruht.', { name: tn(f.name) }) : t('Embargo gegen {name} aufgehoben.', { name: tn(f.name) })));
            },
          },
          { icon: 'undo', label: t('Zurück'), stays: true, run: () => radial.open(x, y, spec) },
        ],
      };
    };
    const items: RadialItem[] = [];
    if (!water) {
      items.push({
        icon: 'swords',
        label: t('Bodenangriff'),
        hint: () => (d.allied(mine.id, owner) ? t('Bricht das Bündnis!') : t('{percent} % Truppen', { percent: percent() })),
        enabled: () => (owner === NEUTRAL ? mine.bordersNeutral : mine.neighbors.includes(owner)),
        run: () => {
          const sent = percent();
          order({ type: 'attack', target: owner, percent: sent }, (result) =>
            result !== 'ok' ? t('Das Ziel grenzt nicht an dein Gebiet – nutze Schiffe oder Fallschirmjäger.') : owner === NEUTRAL ? t('Angriff auf freies Land mit {percent} % deiner Truppen.', { percent: sent }) : t('Angriff auf {name} mit {percent} % deiner Truppen.', { name: tn(f.name), percent: sent }),
          );
        },
      });
    }
    // One of the player's warships under the pointer can be sent home.
    if (water) {
      const ship = ownWarshipAt(game, mine.id, cell);
      if (ship) {
        items.push({
          icon: 'anchor',
          label: t('Zum Hafen zurück'),
          hint: () => t('Kurs auf den nächsten eigenen Hafen, dort wird repariert'),
          enabled: () => game.units.some((u) => u.id === ship.id && u.hp > 0),
          run: () => order({ type: 'recall', unit: ship.id }, (result) => (result === 'ok' ? t('Kriegsschiff läuft zum Hafen zurück.') : refusal(result))),
        });
        // The ship keeps sailing while the menu is open: the gold rises where it is at the click.
        items.push(sellItem(sellUnitValue(game, mine.id, ship), ship.def.name, { type: 'sellUnit', unit: ship.id }, () => Math.floor(ship.y) * game.width + Math.floor(ship.x)));
      }
    }
    // Open water is a destination for ships only: a patrol, or an invasion of the nearest shore.
    for (const unit of unitRegistry.list()) if (!unit.intercept && !unit.auto && !unit.child && (!water || unit.domain === 'sea')) items.push(unitItem(unit));
    if (owner !== NEUTRAL) items.push({ icon: 'mail', label: t('Diplomatie'), hint: () => t('Handel, Bündnis, Hilfe'), stays: true, run: () => radial.open(x, y, diplomacy()) });
    spec = {
      title: water ? t('Gewässer') : owner === NEUTRAL ? t('Freies Land') : tn(f.name),
      image: flagOf(f),
      slider: true,
      info: () => (owner === NEUTRAL ? tn(terrainNames()[game.terrain[cell]]) : `${kindLabel(f)}\n${t('{n} Truppen', { n: formatTroops(f.troops) })}`),
      items,
    };
  }
  radial.open(x, y, spec);
  play('click');
  s.selected = cell;
  menuOwner = owner;
}

/** Keeps the open menu honest: availability changes with every tick, and a conquered cell needs another menu. */
function refreshMenu(): void {
  if (!session || !radial.isOpen) return;
  if (!me()?.alive || session.game.owner[session.selected] !== menuOwner) radial.close();
  else radial.refresh();
}

// --- tutorial: a guided first game ---------------------------------------------------

/** The guided game in progress, if this one is it. */
let tutorial: Tutorial | null = null;
/** Where the guide points on the map right now. */
let tutorialHint: { cell: number; radius: number } | null = null;
/** Gold the pupil gets, so that no step has to wait for the treasury. */
const TUTORIAL_GOLD = 2000;
/** A good place to start on the tutorial map: the Dalmatian coast. */
const TUTORIAL_START: [number, number] = [16.6, 43.6];

/** Reserve the pupil of the province game has at least when a step begins. */
const TUTORIAL_RESERVE = 10;

/** Points the guide of the province game at the province its step is about. */
function boardHint(game: Game, mine: Faction | null): void {
  const list = game.provinces!.provinces;
  const step = tutorial?.step.id;
  let at: (typeof list)[number] | undefined;
  if (step === 'spawn') {
    // Many free neighbours, and no AI nation next door.
    const room = (p: (typeof list)[number]) => p.neighbors.reduce((n, m) => n + (list[m].owner === NEUTRAL ? 1 : -10), 0);
    at = list.filter((p) => p.owner === NEUTRAL).sort((a, b) => room(b) - room(a))[0];
  } else if (mine && step && step !== 'done') {
    const own = list.filter((p) => p.owner === mine.id);
    const near = own.flatMap((p) => p.neighbors.map((m) => list[m]));
    const weakest = near.filter((p) => p.owner === NEUTRAL).sort((a, b) => a.troops - b.troops)[0];
    at = step === 'place' ? own[0] : step === 'shift' ? (near.find((p) => p.owner === mine.id) ?? weakest) : weakest;
  }
  tutorialHint = at ? { cell: at.label, radius: 6 } : null;
}

/** Marks a stretch of free coast (or a free province) as the recommended start. */
function prepareTutorial(s: Session): void {
  const { game, proj } = s;
  if (game.provinces) return boardHint(game, null); // the whole board stays in view
  const cell = game.nearest(Math.max(0, proj.cellAt(...TUTORIAL_START)), 40, (c) => game.isFreeLand(c) && game.touchesWater(c));
  tutorialHint = cell < 0 ? null : { cell, radius: 6 };
  // Close enough to see single cells: the whole map would make the first nation a speck.
  if (cell >= 0) map.easeTo({ center: proj.lngLat((cell % game.width) + 0.5, Math.floor(cell / game.width) + 0.5), zoom: Math.min(s.pack.zoom.max, 7.5), duration: 1200 });
}

/**
 * Moves the guide on when one of the player's orders completes its step. The tutorial is a game
 * of one, so it may set the stage directly: gold for the lessons and a weak tribe next door.
 */
function watchTutorial(s: Session, cmd: PlayerCommand, result: CommandResult): void {
  const moved = tutorial?.observe(cmd, result);
  if (!tutorial) return;
  const { game } = s;
  const mine = s.lockstep.me;
  if (game.provinces) {
    // A game of one: the lesson may hand out troops, so that no step has to wait for reinforcements.
    if (moved && mine && !tutorial.finished) {
      mine.reserve = Math.max(mine.reserve, TUTORIAL_RESERVE);
      syncTroops(game);
      dirty = true;
    }
    boardHint(game, mine); // after every order: a battle moves the front
  }
  if (!moved) return;
  if (!game.provinces) tutorialHint = null;
  if (tutorial.step.id === 'attack' && mine && cmd.type === 'spawn') {
    mine.gold += TUTORIAL_GOLD;
    const w = game.width;
    const far = (c: number) => Math.max(Math.abs((c % w) - (cmd.cell % w)), Math.abs(Math.floor(c / w) - Math.floor(cmd.cell / w)));
    // Just outside the new nation's own disc, so that the two touch.
    let tribe: Faction | null = null;
    for (let d = 5; d <= 14 && !tribe; d++) {
      const spot = game.nearest(cmd.cell, 20, (c) => far(c) === d && game.isFreeLand(c));
      // Stored in German like every name of the game (escaped: it is no sentence of the interface); shown through tn().
      if (spot >= 0) tribe = game.addFaction({ name: '\u00dcbungsstamm', type: 'AI_TRIBE' }, spot, 0);
    }
    if (tribe) tutorialHint = { cell: Math.round(tribe.sumY / tribe.cells) * w + Math.round(tribe.sumX / tribe.cells), radius: 5 };
  }
  play(tutorial.finished ? 'victory' : 'offer');
  renderGuide();
}

function renderGuide(): void {
  const guide = $('guide');
  guide.hidden = !tutorial || !session;
  if (!tutorial) {
    tutorialHint = null;
    return;
  }
  const step = tutorial.step;
  guide.classList.toggle('finished', tutorial.finished);
  $('guide-progress').textContent = t('Schritt {n}/{total}', { n: tutorial.index + 1, total: tutorial.steps.length });
  $('guide-title').textContent = step.title;
  // The step texts are our own; `**bold**` and `key` marks become elements, everything else stays text.
  $('guide-text').replaceChildren(
    ...step.text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part) =>
      part.startsWith('**') ? Object.assign(document.createElement('b'), { textContent: part.slice(2, -2) }) : part.startsWith('`') ? Object.assign(document.createElement('kbd'), { textContent: part.slice(1, -1).replace(/^\{(\w+)\}$/, (_, action: string) => keyName(action)) }) : part,
    ),
  );
  $('guide-button').textContent = tutorial.finished ? t('Freies Spiel starten') : t('Tutorial überspringen');
}
// Either way the game goes on as a free one.
$('guide-button').addEventListener('click', () => {
  tutorial = null;
  renderGuide();
  toast(t('Freies Spiel – viel Erfolg!'));
});

// --- alarms: who is coming for the player, and from where ---------------------------

const alarmButtons = new Map<string, HTMLButtonElement>();
const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
/** Alarms shown at once; more than that is noise. */
const MAX_ALARMS = 4;

/** A threat as the alarm shows it: what is coming, from whom, how many, and how long until it hits. */
interface Threat {
  key: string;
  cell: number;
  icon: string;
  title: string;
  from: string;
  troops: number;
  /** Seconds until it arrives, or -1 for a front that is already moving. */
  eta: number;
  /** MIRV: warheads already falling. */
  heads?: number;
}

function renderAlarms(game: Game, mine: Faction): void {
  // Quiet times: nothing to scan, nothing to build.
  if (alarmButtons.size === 0 && (!mine.alive || (game.attacks.length === 0 && game.units.length === 0))) return;
  const threats: Threat[] = [];
  const name = (id: number) => tn(game.factions[id].name);
  // Nothing threatens the fallen.
  for (const atk of mine.alive ? game.attacks : []) {
    if (atk.target !== mine.id) continue;
    const { centre } = frontOf(game, atk);
    if (centre >= 0) threats.push({ key: `attack${atk.attacker}`, cell: centre, icon: '', title: t('Angriff'), from: name(atk.attacker), troops: atk.troops, eta: -1 });
  }
  // A MIRV and all its warheads are one alarm: who, how many, and when the first one lands.
  const mirvs = new Map<number, Threat>();
  for (const u of mine.alive ? game.units : []) {
    if (u.targetOwner !== mine.id || u.owner === mine.id) continue;
    if (u.def.mirv || u.def.id === 'Warhead') {
      const eta = Math.ceil(etaTicks(u) / TICKS_PER_SECOND);
      let threat = mirvs.get(u.owner);
      if (!threat) {
        threat = { key: `mirv${u.owner}`, cell: u.to, icon: unitIconUrl('MIRV', alarmColor()), title: 'MIRV', from: name(u.owner), troops: 0, eta, heads: 0 };
        mirvs.set(u.owner, threat);
        threats.push(threat);
      }
      if (u.def.id === 'Warhead') threat.heads!++;
      threat.eta = Math.min(threat.eta, eta);
      continue;
    }
    const title = u.def.blast
      ? u.def.domain === 'missile'
        ? u.def.blast.neutralize
          ? t('Atomalarm')
          : t('Rakete')
        : t('Luftangriff')
      : u.def.carriesTroops
        ? u.path
          ? t('Landung')
          : t('Luftlandung')
        : t('Kriegsschiff');
    threats.push({ key: `unit${u.id}`, cell: u.to, icon: unitIconUrl(u.def.id, alarmColor()), title, from: name(u.owner), troops: u.troops, eta: Math.ceil(etaTicks(u) / TICKS_PER_SECOND) });
  }
  // One of the player's ships being shot at.
  for (const u of mine.alive ? game.units : []) {
    const at = underFire.get(u.id);
    if (u.owner !== mine.id || at === undefined) continue;
    if (game.tick - at > FIRE_ALARM_TICKS || u.hp <= 0) underFire.delete(u.id);
    else threats.push({ key: `fire${u.id}`, cell: Math.floor(u.y) * game.width + Math.floor(u.x), icon: unitIconUrl(u.def.id, alarmColor()), title: t('Schiff unter Beschuss'), from: '', troops: u.troops, eta: -1 });
  }
  // The most urgent first.
  threats.sort((a, b) => (a.eta < 0 ? 0 : a.eta) - (b.eta < 0 ? 0 : b.eta));
  threats.length = Math.min(threats.length, MAX_ALARMS);

  const box = $('alarms');
  const { clientWidth, clientHeight } = map.getContainer();
  const seen = new Set<string>();
  const set = (el: Element, text: string) => {
    if (el.textContent !== text) el.textContent = text;
  };
  for (const threat of threats) {
    seen.add(threat.key);
    let button = alarmButtons.get(threat.key);
    if (!button) {
      button = Object.assign(document.createElement('button'), { type: 'button' });
      const art = threat.icon ? Object.assign(new Image(), { src: threat.icon, alt: '' }) : Object.assign(document.createElement('span'), { className: 'art', textContent: '⚔' });
      button.append(art, Object.assign(document.createElement('b'), { className: 'eta' }), Object.assign(document.createElement('span'), { className: 'what' }), Object.assign(document.createElement('span'), { className: 'arrow' }));
      // The click jumps to wherever the threat is by then.
      button.addEventListener('click', (e) => {
        const cell = Number((e.currentTarget as HTMLElement).dataset.cell);
        if (session) map.easeTo({ center: session.proj.lngLat((cell % game.width) + 0.5, Math.floor(cell / game.width) + 0.5), duration: 300 });
      });
      alarmButtons.set(threat.key, button);
      box.append(button);
      play('alarm');
    }
    // Which way to look: an arrow towards the threat, or a mark if it is already in view.
    const p = map.project(session!.proj.lngLat((threat.cell % game.width) + 0.5, Math.floor(threat.cell / game.width) + 0.5));
    const inView = p.x >= 0 && p.y >= 0 && p.x <= clientWidth && p.y <= clientHeight;
    const [, eta, what, arrow] = button.children;
    set(eta, threat.eta < 0 ? t('jetzt') : `${threat.eta} s`);
    const title = threat.from ? t('{what} von {name}', { what: threat.title, name: threat.from }) : threat.title;
    set(what, `${title}${threat.troops > 0 ? ` · ${t('{n} Mann', { n: Math.round(threat.troops).toLocaleString(locale) })}` : ''}${threat.heads ? ` · ${t('{n} Sprengköpfe', { n: threat.heads })}` : ''}`);
    set(arrow, inView ? '◎' : ARROWS[(Math.round(Math.atan2(p.y - clientHeight / 2, p.x - clientWidth / 2) / (Math.PI / 4)) + 8) % 8]);
    button.classList.toggle('soon', threat.eta >= 0 && threat.eta <= 10);
    button.dataset.cell = `${threat.cell}`;
  }
  for (const [key, button] of alarmButtons) {
    if (seen.has(key)) continue;
    button.remove();
    alarmButtons.delete(key);
  }
}

// --- HUD and game loop ---------------------------------------------------------

/** What each treaty means for the player, said in one line on the offer card. */
/** Passes the offers waiting for the player to the offer cards; only when they change, and the clock every second. */
function renderOffers(game: Game, mine: Faction): void {
  const offers = game.diplo.offersTo(game, mine.id);
  const signature = offers.map((o) => `${o.from}:${o.treaty}:${o.until}`).join();
  if (session && signature !== session.offers) {
    if (offers.length > session.offers.split(',').filter(Boolean).length) play('offer');
    session.offers = signature;
    ui.offers = offers.map((o) => {
      const from = game.factions[o.from];
      return { key: `${o.from}:${o.treaty}`, from: o.from, treaty: o.treaty, name: tn(from.name), flag: factionFlag(from), icon: factionIcon(from), until: o.until };
    });
  }
  if (game.tick - ui.tick >= TICKS_PER_SECOND || game.tick < ui.tick) ui.tick = game.tick;
}

/** What a nation last said to the player, and until which tick it is shown. */
const replies = new Map<number, { text: string; until: number }>();
function answer(id: number, text: string): string {
  replies.set(id, { text, until: (session?.game.tick ?? 0) + 6 * TICKS_PER_SECOND });
  return text;
}
function openDiplomacy(): void {
  const mine = me();
  if (!session || !mine?.alive) return;
  replies.clear();
  ui.diplomacy = [];
  renderDiplomacy(session.game, mine);
  ui.dialog = 'diplomacy';
}
/** The nations for the diplomacy window: treaties first, then the neighbours, then the rest; by size as it was when the window opened, so that no row moves under the pointer. */
function renderDiplomacy(game: Game, mine: Faction): void {
  const d = game.diplo;
  const nations = game.factions.filter((f) => f.alive && f !== mine && f.id !== NEUTRAL && !peaceful(f) && !game.sameTeam(f.id, mine.id) && (f.type !== 'AI_TRIBE' || mine.neighbors.includes(f.id)));
  const place = new Map(ui.diplomacy.map((r, i) => [r.id, i]));
  ui.diplomacy = nations
    .sort((a, b) => (place.get(a.id) ?? 1e6) - (place.get(b.id) ?? 1e6) || b.cells - a.cells || a.id - b.id)
    .map((f): DiplomacyView => {
      const status = d.status(game, mine.id, f.id);
      const pact = d.pactLeft(game, mine.id, f.id);
      const has = { Alliance: d.allied(mine.id, f.id), NonAggressionPact: status === 'NonAggressionPact' || status === 'Alliance', TradeAgreement: d.trading(mine.id, f.id) };
      const kinds = Object.keys(has) as Treaty[];
      const reply = replies.get(f.id);
      return {
        id: f.id,
        name: tn(f.name),
        flag: factionFlag(f),
        icon: factionIcon(f),
        group: kinds.some((k) => has[k]) ? 'treaty' : mine.neighbors.includes(f.id) ? 'near' : 'far',
        status: [STATUS_LABEL[status] + (status === 'NonAggressionPact' && pact > 0 ? ` (${t('noch {s} s', { s: Math.ceil(pact / TICKS_PER_SECOND) })})` : ''), t('Beziehung {n}', { n: d.relation(mine.id, f.id) }), t('{n} Truppen', { n: formatTroops(f.troops) })].join(' · '),
        reply: reply && reply.until > game.tick ? reply.text : '',
        has,
        would: f.type === 'HUMAN_NATION' ? {} : Object.fromEntries(kinds.map((k) => [k, !has[k] && d.acceptance(game, mine.id, f.id, k) >= 0 && !(k === 'TradeAgreement' && d.embargoed(mine.id, f.id))])),
        gift: mine.gold >= GOLD_GIFT,
      };
    });
}
actions.propose = (to, treaty) => {
  const name = tn(session?.game.factions[to]?.name ?? '');
  order({ type: 'propose', to, treaty }, (result) =>
    answer(to, result === 'ok' ? t('{name} nimmt an: {treaty}.', { name, treaty: TREATY_LABEL[treaty] }) : result === 'pending' ? t('Angebot an {name} gesendet: {treaty}.', { name, treaty: TREATY_LABEL[treaty] }) : t('{name} lehnt ab.', { name })),
  );
};
actions.gift = (to) => order({ type: 'aid', to, gold: GOLD_GIFT, troopsPct: 0 }, (result) => answer(to, result === 'ok' ? t('{n} Gold an {name} gesendet.', { n: GOLD_GIFT, name: tn(session?.game.factions[to]?.name ?? '') }) : refusal(result)));

/** The player's running attacks for the panel on the left; handed over only when something shown changes. */
function renderFronts(game: Game, mine: Faction): void {
  const fronts: FrontView[] = [];
  for (const atk of mine.alive ? game.attacks : []) {
    if (atk.attacker !== mine.id) continue;
    const f = atk.target === NEUTRAL ? null : game.factions[atk.target];
    fronts.push({ target: atk.target, name: f ? tn(f.name) : t('Freies Land'), flag: f ? factionFlag(f) : null, icon: f ? factionIcon(f) : '', troops: formatTroops(atk.troops) });
  }
  const key = (list: FrontView[]) => list.map((f) => `${f.target}:${f.name}:${f.troops}`).join();
  if (key(fronts) !== key(ui.fronts)) ui.fronts = fronts;
}

/** Writes a text only when it changed, so the browser has nothing to re-layout. */
const put = (el: HTMLElement, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};
/** A short glow on the gold number when more came in than income explains: loot, trade, gifts. */
function flashGold(game: Game, mine: Faction): void {
  if (!session) return;
  const seen = session.goldSeen;
  const income = (mine.income * game.rules.incomePct * (game.tick - seen.tick)) / 100;
  if (mine.gold - seen.gold - income > 1) $('v-gold').animate([{ color: '#fff', textShadow: '0 0 10px #f2c14e' }, {}], { duration: 500, easing: 'ease-out' });
  seen.gold = mine.gold;
  seen.tick = game.tick;
}
/** What a faction holds, in the game's own measure: provinces on the board, else cells. And all there is of it. */
const realm = (game: Game, f: Faction): number => (game.provinces ? game.provinces.provinces.reduce((n, p) => n + +(p.owner === f.id), 0) : f.cells);
const world = (game: Game): number => game.provinces?.provinces.length ?? game.landCells;

/** The board's Großregionen: one row each, its bonus as a badge, a bar with a field per province in its owner's colour. Kept in place while the game runs. */
let regionRows: { game: Game; rows: HTMLButtonElement[]; shown: string[]; order: string } | null = null;
function renderRegions(game: Game, mine: Faction | null): void {
  const pm = game.provinces;
  if (!pm) return;
  const el = (tag: string, className: string) => Object.assign(document.createElement(tag), { className });
  if (regionRows?.game !== game) {
    const rows = pm.regions.map((r) => {
      const row = Object.assign(document.createElement('button'), { type: 'button' });
      row.dataset.region = `${r.id}`;
      row.append(el('b', ''), el('span', 'name'), el('span', 'bar'), el('small', ''));
      return row;
    });
    regionRows = { game, rows, shown: [], order: '' };
    $('region-list').replaceChildren();
  }
  const css = (owner: number) => `rgb(${(owner === NEUTRAL ? NEUTRAL_COLOR : factionColor(game.factions[owner])).join(' ')})`;
  const me = mine?.id ?? -1;
  let bonus = 0;
  const involved: number[] = [];
  const others: number[] = [];
  pm.regions.forEach((r, i) => {
    const owners = r.provinces.map((id) => pm.provinces[id].owner);
    const { holder, leader, count, squares } = regionStatus(owners, me);
    (owners.includes(me) ? involved : others).push(i);
    if (holder === me) bonus += r.bonus;
    const who = leader ? tn(game.factions[leader].name) : '';
    const lead = { name: who, count, total: r.provinces.length };
    const status = holder ? (holder === me ? t('gehört dir') : t('gehört {name}', lead)) : !leader ? t('frei') : leader === me ? t('Du führst {count}/{total}', lead) : t('{name} führt {count}/{total}', lead);
    // In the row, next to the bar that says the same: as short as it gets.
    const short = holder === me || !leader ? status : holder ? who : `${count}/${r.provinces.length} ${leader === me ? t('Du') : who}`;
    const ink = `rgb(${regionInk(r.id).join(' ')})`;
    const key = `${r.name}|${status}|${ink}|${squares.map(css).join()}`;
    if (regionRows!.shown[i] === key) return;
    regionRows!.shown[i] = key;
    const row = regionRows!.rows[i];
    const [plus, name, bar, held] = row.children as HTMLCollectionOf<HTMLElement>;
    name.textContent = tn(r.name);
    bar.replaceChildren(
      ...squares.map((o) => {
        const field = el('i', o === me ? 'own' : o === NEUTRAL ? 'free' : '');
        if (o !== NEUTRAL) field.style.background = css(o);
        return field;
      }),
    );
    plus.textContent = `+${r.bonus}`;
    held.textContent = short;
    row.classList.toggle('whole', !!holder);
    row.classList.toggle('mine', holder === me);
    row.style.setProperty('--holder', holder ? css(holder) : 'transparent');
    row.style.setProperty('--region', ink);
    row.title = t('{name}: {status} · Bonus +{bonus} je Runde – Klick fliegt hin', { name: tn(r.name), status, bonus: r.bonus });
  });
  put($('region-boni').lastElementChild as HTMLElement, t('+{n} je Runde', { n: bonus }));
  $('region-boni').classList.toggle('some', bonus > 0);
  // Rows move only when a region joins or leaves those one has provinces in.
  const order = `${involved.join()}|${others.join()}`;
  if (order !== regionRows.order) {
    regionRows.order = order;
    regionRows.rows.forEach((row, i) => row.classList.toggle('in', involved.includes(i)));
    $('region-list').append(...[...involved, ...others].map((i) => regionRows!.rows[i]));
  }
}
const regionOf = (e: Event) => Number((e.target as HTMLElement).closest<HTMLElement>('[data-region]')?.dataset.region ?? -1);
for (const [type, over] of [['pointerover', true], ['focusin', true], ['pointerout', false], ['focusout', false]] as const) {
  $('region-list').addEventListener(type, (e) => {
    if (session) session.hoverRegion = over ? regionOf(e) : -1;
  });
}
$('region-list').addEventListener('click', (e) => {
  const pm = session?.game.provinces;
  const region = pm?.regions[Number((e.target as HTMLElement).closest<HTMLElement>('[data-region]')?.dataset.region)];
  if (!session || !pm || !region) return;
  const { proj, game } = session;
  const spots = region.provinces.map((id) => proj.lngLat((pm.provinces[id].label % game.width) + 0.5, Math.floor(pm.provinces[id].label / game.width) + 0.5));
  const lng = spots.map((s) => s[0]);
  const lat = spots.map((s) => s[1]);
  map.fitBounds([Math.min(...lng), Math.min(...lat), Math.max(...lng), Math.max(...lat)], { padding: Math.min(innerWidth, innerHeight) / 4, duration: 1000 });
});

/** Fills the dock's resource tiles: gold with income, troops with growth and a fill bar, and the land share. */
function renderVitals(game: Game, mine: Faction, share: string): void {
  const pm = game.provinces;
  if (pm) {
    const left = game.roundTicksLeft();
    const reserve = Math.floor(mine.reserve);
    put($('v-reserve'), `${reserve}`);
    const stat = $('v-reserve').closest<HTMLElement>('.stat')!;
    stat.classList.toggle('ready', reserve > 0);
    stat.style.setProperty('--tint', `rgb(${factionColor(mine).join(' ')})`);
    const { turns } = game.rules;
    put($('v-round'), turns ? t('+{n} im nächsten Zug', { n: reinforcement(game, mine.id) }) : t('+{n} in {s} s', { n: reinforcement(game, mine.id), s: Math.ceil(left / TICKS_PER_SECOND) }));
    const fill = $('v-round-fill');
    fill.parentElement!.hidden = !!turns;
    fill.style.width = `${100 - (100 * left) / roundTicks(game)}%`;
    const title = `${t('Reserve: Truppen, die du in eigenen Provinzen setzen kannst.')} ${turns ? t('Zu Beginn jedes deiner Züge kommt Verstärkung.') : t('Jede Runde kommt Verstärkung.')}`;
    if (stat.title !== title) stat.title = title;
    put($('v-troops'), formatTroops(mine.troops - reserve));
    put($('v-growth'), t('auf dem Brett'));
    put($('v-land'), t('{n} von {total}', { n: realm(game, mine), total: pm.provinces.length }));
    put($('v-cells'), t('Provinzen · Ziel {n}', { n: Math.ceil((pm.provinces.length * game.rules.victoryPct) / 100) }));
    return;
  }
  const max = game.maxTroops(mine);
  const signed = (n: number) => `${n >= 0 ? '+' : '−'}${formatTroops(Math.abs(n))}/s`;
  put($('v-gold'), Math.floor(mine.gold).toLocaleString(locale));
  flashGold(game, mine);
  put($('v-income'), `+${decimal(mine.income * TICKS_PER_SECOND)}/s`);
  put($('v-troops'), `${formatTroops(mine.troops)} / ${formatTroops(max)}`);
  put($('v-growth'), signed(game.growthOf(mine) * TICKS_PER_SECOND));
  const fill = `${Math.min(100, (100 * mine.troops) / Math.max(1, max)).toFixed(0)}%`;
  if ($('v-fill').style.width !== fill) $('v-fill').style.width = fill;
  put($('v-land'), t('{n} %', { n: share }));
  put($('v-cells'), t('{n} Zellen', { n: mine.cells.toLocaleString(locale) }));
}

function renderHud(): void {
  if (!session) return;
  const { game } = session;
  const mine = me();
  const stats = $('stats');
  if (mine) {
    const share = landShare(mine.cells, game.landCells);
    session.peakCells = Math.max(session.peakCells, realm(game, mine));
    const seconds = Math.floor(game.tick / TICKS_PER_SECOND);
    if (!tutorial && !session.over && ui.accounts && ui.live?.seconds !== seconds) trackGame(gameRow(session, false));
    const d = game.diplo;
    const names = (ids: number[]) => {
      const alive = ids.map((id) => game.factions[id]).filter((f) => f.alive);
      return alive.length === 0 ? '' : alive.slice(0, 3).map((f) => tn(f.name)).join(', ') + (alive.length > 3 ? ` +${alive.length - 3}` : '');
    };
    // Peaceful tribes never fight back: taking one is no war worth announcing or listing.
    const enemies = d.enemies(game, mine.id).filter((id) => !peaceful(game.factions[id]));
    for (const id of enemies) if (!session.wars.has(id)) toast(t('Krieg mit {name}!', { name: tn(game.factions[id].name) }));
    session.wars = new Set(enemies);
    const traitor = mine.traitorUntil - game.tick;
    const relations = [
      [t('Bündnis'), names(d.allies(mine.id))],
      [t('Pakt'), names(d.pactPartners(game, mine.id))],
      [t('Handel'), names(d.tradePartners(mine.id))],
      [t('Krieg'), names(enemies)],
      [t('Verräter-Malus'), traitor > 0 ? t('noch {s} s (−30 % Verteidigung)', { s: Math.ceil(traitor / TICKS_PER_SECOND) }) : ''],
    ].filter(([, value]) => value);
    renderVitals(game, mine, share);
    const left = game.timeLeftTicks();
    const clockSeconds = left === null ? seconds : Math.ceil(left / TICKS_PER_SECOND);
    const time = `${Math.floor(clockSeconds / 60)}:${`${clockSeconds % 60}`.padStart(2, '0')}`;
    const clockText = left === null ? time : t('Noch {time}', { time });
    if (mine.team > 0 && !session.teamNoted) {
      session.teamNoted = true;
      toast(t('Du spielst in Team {n}.', { n: mine.team }));
    }
    const diplo = Object.assign(document.createElement('span'), { className: 'diplo', textContent: relations.map(([label, value]) => `${label}: ${value}`).join(' · ') || t('Noch kein Krieg') });
    diplo.title = diplo.textContent;
    stats.replaceChildren(
      Object.assign(document.createElement('span'), { className: left !== null && left < 600 ? 'clock low' : 'clock', textContent: clockText }),
      ...(relations.length || game.provinces ? [diplo] : []),
    );
    renderOffers(game, mine);
    if (ui.dialog === 'diplomacy') renderDiplomacy(game, mine);
    renderFronts(game, mine);
    renderAlarms(game, mine);
  } else stats.textContent = t('{name}: {n} Fraktionen warten.', { name: tn(session.pack.name), n: game.factions.filter((f) => f.alive).length });

  if (hoverCell >= 0) renderHover(); // troops and costs move while the pointer rests
  // The ranking is rebuilt twice a second: often enough to follow, rarely enough to stay cheap. Other colours
  // (colour vision mode) show at once: in a pause no tick comes.
  if (game.tick % 5 === 0 || listStamp !== paletteStamp() || !$('leaderboard').hasChildNodes()) {
    listStamp = paletteStamp();
    renderLeaderboard(game, mine);
    renderRegions(game, mine);
  }

  // Out earlier, and now the room's game is decided: the final screen, once.
  if (lobby && mine && game.result && session.ending === 'fallen') endGame(session, mine.alive && game.result.winners.includes(mine.id), mine);
  if (session.over) return;
  // A turn or two in flight is normal play; only a real backlog (about a second) is worth a banner.
  const behind = session.lockstep.behind;
  if (session.lockstep.desynced) {
    session.over = true;
    showBanner(t('Die Synchronisation mit dem Host ist verloren gegangen – für dich ist dieses Spiel vorbei.'));
  } else if (netNote || behind > 10) showBanner(netNote || t('Hole auf … ({n} Züge)', { n: behind.toLocaleString(locale) }));
  else if (!mine) showBanner(tutorial ? '' : game.provinces ? t('Wähle deine erste Provinz.') : `${t('Wähle dein Startgebiet: Klicke auf freies Land.')}${picking && game.cities.length ? ` ${t('Gelbe Punkte sind echte Städte mit Bonus.')}` : ''}`);
  else if (!mine.alive) endGame(session, false, mine);
  else if (game.result) endGame(session, game.result.winners.includes(mine.id), mine);
  else showBanner(session.lockstep.speed === 0 ? t('Pausiert – Befehle gehen erst wieder, wenn das Spiel weiterläuft.') : game.tick === 0 && lobby ? t('Warte auf die Mitspieler – gleich geht es los.') : '');
}

const RANK_ALL_KEY = 'osm-front:rank-all';
let rankAll = false;
try {
  rankAll = localStorage.getItem(RANK_ALL_KEY) === '1';
} catch {
  /* private mode: the toggle just does not persist */
}
const syncRankToggle = (): void => {
  const b = $('rank-more');
  b.textContent = rankAll ? t('Weniger') : t('Alle anzeigen');
  b.setAttribute('aria-expanded', `${rankAll}`);
  $('leaderboard').classList.toggle('all', rankAll);
};
syncRankToggle();
$('rank-more').addEventListener('click', () => {
  rankAll = !rankAll;
  try {
    localStorage.setItem(RANK_ALL_KEY, rankAll ? '1' : '0');
  } catch {
    /* ignore */
  }
  syncRankToggle();
  if (session) renderLeaderboard(session.game, me());
});
/** Shares under a tenth of a percent would read 0.0 %. */
/** Land share for the leaderboard; a sliver of land reads "<0,01 %", never "0,00 %". */
const formatShare = (cells: number, land: number): string => (cells > 0 && (100 * cells) / land < 0.01 ? `<${t('{n} %', { n: decimal(0.01, 2) })}` : t('{n} %', { n: landShare(cells, land) }));

/** Teams mode: one chip per team with its share of the land. */
function renderTeamSummary(game: Game, mine: Faction | null): void {
  const el = $('team-summary');
  el.hidden = game.rules.mode !== 'teams';
  if (el.hidden) return;
  const cells = new Map<number, number>();
  for (const f of game.factions) if (f.team > 0) cells.set(f.team, (cells.get(f.team) ?? 0) + realm(game, f));
  const total = world(game);
  el.replaceChildren(
    ...[...cells].sort((a, b) => a[0] - b[0]).map(([team, c]) => {
      const chip = Object.assign(document.createElement('span'), { className: `chip t${team}${mine?.team === team ? ' mine' : ''}`, textContent: `Team ${team} · ${formatShare(c, total)}` });
      return chip;
    }),
  );
}

/** The palette the lists were last drawn with. */
let listStamp = 0;
/** What the list shows now: rebuilding it, with its flags, is only worth it when that changes. */
let rankShown = '';
function renderLeaderboard(game: Game, mine: Faction | null): void {
  $('ranking').hidden = false;
  const board = $('leaderboard');
  const scroll = board.scrollTop;
  const size = new Map(game.factions.map((f) => [f, realm(game, f)]));
  const bySize = game.factions.filter((f) => f.alive).sort((a, b) => size.get(b)! - size.get(a)! || a.id - b.id);
  // Tribes are not ranked; the expanded list shows the elite ones after the nations.
  const ranked = bySize.filter((f) => f.type !== 'AI_TRIBE');
  const listed = rankAll ? [...ranked, ...bySize.filter((f) => f.type === 'AI_TRIBE' && f.elite)] : ranked;
  const leader = size.get(bySize.find((f) => !peaceful(f))!) || 1;
  const el = (tag: string, className: string, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  // Collapsed: the top five, and every player below them (yourself, fellow humans) with their true rank.
  // Expanded: every living nation, then the elite tribes.
  const rows = listed.map((f, i) => [f, i] as const).filter(([f, i]) => i < 5 || f.type === 'HUMAN_NATION' || rankAll);
  const shownShare = (f: Faction) => (game.provinces ? `${size.get(f)}` : formatShare(f.cells, game.landCells));
  const width = (f: Faction) => Math.round(Math.max(4, Math.min(100, (100 * size.get(f)!) / leader)));
  /** The mark of a treaty with the player. */
  const treaty = (f: Faction) => (game.provinces || !mine || f === mine ? '' : game.diplo.allied(mine.id, f.id) ? 'handshake' : game.diplo.status(game, mine.id, f.id) === 'NonAggressionPact' ? 'shield_with_heart' : '');
  const content = `${generation}:${paletteStamp()}:${mine?.id}:${rows.map(([f, i]) => `${f.id},${treaty(f)},${i},${f.name},${f.team},${shownShare(f)},${width(f)},${formatTroops(f.troops)},${formatTroops(f.gold)}`).join(';')}`;
  renderTeamSummary(game, mine);
  if (content === rankShown) return;
  rankShown = content;
  board.replaceChildren(
    ...rows.map(([f, i]) => {
      const row = Object.assign(document.createElement('button'), { type: 'button', className: f === mine ? 'me' : '' });
      row.dataset.faction = `${f.id}`;
      const share = shownShare(f);
      const flag = factionFlag(f);
      const bar = el('i', 'bar');
      // Bars are relative to the leader, so that a race at 0.3 % still shows who is ahead.
      bar.style.width = `${width(f)}%`;
      bar.style.background = `rgb(${factionColor(f).join(' ')})`;
      const land = el('span', 'land', share);
      land.prepend(bar);
      const name = el('span', 'name', tn(f.name));
      if (f.team > 0) name.prepend(el('b', `team t${f.team}`, `${f.team}`));
      if (treaty(f)) {
        const mark = el('span', 'treaty');
        mark.innerHTML = icon(treaty(f));
        mark.title = treaty(f) === 'handshake' ? t('Bündnis') : t('Nichtangriffspakt');
        name.append(mark);
      }
      // Rulers at the board go by their colour.
      const token = el('i', 'token');
      token.style.background = `rgb(${factionColor(f).join(' ')})`;
      row.append(el('span', 'rank', i < ranked.length ? `${i + 1}` : ''), game.provinces ? token : flag ? flagElement(flag) : el('span', 'flag icon', factionIcon(f)), name, land, el('span', 'troops', formatTroops(f.troops)));
      const vars = { name: tn(f.name), share, troops: formatTroops(f.troops), gold: Math.floor(f.gold) };
      row.title = game.provinces ? t('{name}: {share} Provinzen · {troops} Truppen – Klick fliegt hin', vars) : t('{name}: {share} der Landfläche · {troops} Truppen · {gold} Gold – Klick fliegt hin', vars);
      return row;
    }),
  );
  board.scrollTop = scroll;
}
// A click on a row flies to that faction's land.
// Offers sit directly under the ranking, whatever its height.
new ResizeObserver(() => {
  const r = $('ranking');
  document.documentElement.style.setProperty('--rank-bottom', `${r.hidden ? 12 : Math.ceil(r.getBoundingClientRect().bottom)}px`);
}).observe($('ranking'));
/** Room around a place flown to, so that it does not end up under a panel. */
function hudPadding(): { top: number; right: number; bottom: number; left: number } {
  const box = (id: string) => {
    const r = $(id).getBoundingClientRect();
    return r.width && r.height ? r : null;
  };
  const gap = 40;
  let left = (box('stats')?.right ?? 0) + gap;
  let right = innerWidth - (box('ranking')?.left ?? innerWidth) + gap;
  let top = (box('speed')?.bottom ?? 0) + gap;
  let bottom = innerHeight - (box('hotbar')?.top ?? innerHeight) + gap;
  // On a phone the panels leave hardly any room between them: then the whole screen has to do.
  if (left + right > innerWidth * 0.7) left = right = gap;
  if (top + bottom > innerHeight * 0.7) top = bottom = gap;
  return { top, right, bottom, left };
}
$('leaderboard').addEventListener('click', (e) => {
  const id = Number((e.target as HTMLElement).closest<HTMLElement>('[data-faction]')?.dataset.faction);
  const f = session?.game.factions[id];
  if (!session || !f?.alive || f.cells === 0) return;
  const { game, proj, pack } = session;
  // The largest piece: a mean over all the land would point into the sea between an empire's parts.
  const piece = largestPiece(game.owner, game.width, f);
  if (!piece) return;
  const [west, north] = proj.lngLat(piece.minX, piece.minY);
  const [east, south] = proj.lngLat(piece.maxX + 1, piece.maxY + 1);
  map.fitBounds([west, south, east, north], { padding: hudPadding(), maxZoom: pack.zoom.max, duration: 1200 });
  addPing(piece.centre, piece.cells, 1200);
});

/** When each of the player's ships last came under fire. */
const underFire = new Map<number, number>();
const FIRE_ALARM_TICKS = 50;

/** The player took the last cell of a faction: one message for all within a second, and the loot rising from the spot. */
function celebrate(s: Session, cell: number, id: number, prize: number): void {
  const f = s.game.factions[id];
  const start = s.prey.get(id) ?? -1;
  s.prey.delete(id);
  s.conquered.add(id);
  // With the tribe's worth at the start of the attack the whole loot is known; otherwise only the last part is certain.
  const gold = Math.max(prize, start);
  if (gold > 0) addGold(cell, `+${formatTroops(Math.round(gold))}`);
  const now = performance.now();
  const sp = s.spoils;
  if (now - sp.at > 1000) Object.assign(sp, { count: 0, gold: 0, prizeOnly: false, nation: false });
  sp.at = now;
  sp.count++;
  sp.gold += gold;
  sp.prizeOnly ||= start < 0 && prize > 0;
  sp.nation ||= f.type !== 'AI_TRIBE';
  const name = tn(f.name);
  const who = sp.count > 1 ? (sp.nation ? t('{n} Gegner erobert', { n: sp.count }) : t('{n} Stämme erobert', { n: sp.count })) : f.type === 'AI_TRIBE' ? t('{name} erobert', { name }) : t('{name} besiegt', { name });
  const loot = Math.round(sp.gold).toLocaleString(locale);
  toast(sp.gold > 0 ? `${who} · ${sp.prizeOnly ? t('+{n} Gold Prämie', { n: loot }) : `+${t('{n} Gold', { n: loot })}`}` : who);
}

/** Counts the battles shown, so that each gets a fresh tray. */
let battleId = 0;

/** Heard in full by everybody who sees it, whoever is hit. */
const LOUD = new Set<GameEvent['type']>(['nuke', 'capital']);
/** Other people's wars out of sight make no sound at all. */
const hear = (name: Sound, loudness: number, pan: number) => loudness > 0 && play(name, loudness, pan);

/** Plays what happened in the world since the last look: loud if it is on screen, faint if it concerns the player elsewhere. */
function hearEvents(s: Session): void {
  const { game, proj } = s;
  // A MIRV starting, anybody's, is heard once. Unit ids only grow.
  let newestUnit = s.seenUnit;
  let mirv = false;
  for (const u of game.units) {
    if (u.id <= s.seenUnit) continue;
    newestUnit = Math.max(newestUnit, u.id);
    mirv ||= !!u.def.mirv;
    if (u.owner === me()?.id && (u.def.mirv || u.def.id === 'TransportShip')) s.sent.add(u.def.mirv ? 'mirv' : 'landing');
  }
  s.seenUnit = newestUnit;
  if (mirv) play('mirv');
  // Nothing new since the last look (the usual case): no work, no allocation.
  const newest = game.events[game.events.length - 1];
  if (!newest || s.heard.has(newest)) return;
  const { clientWidth, clientHeight } = map.getContainer();
  const mineId = me()?.id ?? -1;
  const screen = (cell: number) => map.project(proj.lngLat((cell % game.width) + 0.5, Math.floor(cell / game.width) + 0.5));
  const onScreen = (cell: number) => {
    const p = screen(cell);
    return p.x >= 0 && p.y >= 0 && p.x <= clientWidth && p.y <= clientHeight;
  };
  /** Left or right of the view, as far as the sound leans. */
  const panOf = (cell: number) => Math.max(-1, Math.min(1, (screen(cell).x / clientWidth) * 2 - 1)) * 0.8;
  for (const e of game.events) {
    if (s.heard.has(e)) continue;
    s.heard.add(e);
    const inView = onScreen(e.cell);
    const aborted = e.type === 'repelled' && e.aborted;
    if (e.type === 'capital') {
      const fallen = game.factions.find((f) => !f.alive && f.capital === e.cell);
      toast(t('Die Hauptstadt von {fallen} ist gefallen – {winner} übernimmt das Reich.', { fallen: tn(fallen?.name ?? '?'), winner: tn(game.factions[e.owner ?? 0]?.name ?? '?') }));
    }
    if (e.type === 'battle' && game.provinces) {
      const to = game.provinces.provinces[game.provinces.cellProvince[e.cell]];
      // As this battle ended - by now another one may have changed the province again.
      const flipped = e.left === 0;
      const lost = Math.max(0, (e.attack ?? 0) - (e.troops ?? 0));
      const mineAttack = e.owner === mineId;
      // The board reports no conquest: the player's throw that took an enemy's last province.
      if (mineAttack && flipped && e.against && !game.factions[e.against].alive) s.conquered.add(e.against);
      // Only the player's battles are thrown on the table; the map tells the outcome when the dice lie still.
      if ((mineAttack || e.against === mineId) && to && e.rolls) {
        const name = tn(game.factions[e.owner ?? 0].name);
        const vars = { name, province: tn(to.name), lost, moved: e.troops ?? 0, left: e.left ?? 0 };
        const outcome = mineAttack
          ? flipped ? t('{province} erobert – {lost} verloren, {moved} rücken ein.', vars) : t('Abgewehrt – {lost} verloren, {left} Verteidiger stehen noch.', vars)
          : flipped ? t('{province} ist an {name} gefallen.', vars) : t('{province} gehalten – noch {left} Truppen.', vars);
        const good = mineAttack === flipped;
        const css = (id: number) => `rgb(${(id === NEUTRAL ? NEUTRAL_COLOR : factionColor(game.factions[id])).join(' ')})`;
        if (mineAttack || !ui.battle?.own)
          ui.battle = { id: ++battleId, title: mineAttack ? t('Angriff auf {province}', vars) : t('{name} greift {province} an', vars), rolls: e.rolls, attack: e.attack ?? 0, defense: e.defense ?? 0, colors: [css(e.owner ?? 0), css(e.against ?? NEUTRAL)], outcome, good, own: mineAttack };
        setTimeout(() => {
          if (session !== s) return;
          addFlash(e.cell, flipped ? (mineAttack ? t('Erobert!') : t('Verloren!')) : mineAttack ? t('Abgewehrt') : t('Gehalten!'), vision() === 'normal' ? (good ? '22 122 62' : '190 36 22') : good ? '20 80 180' : '40 10 30');
          if (mineAttack && flipped) play('conquer');
        }, THROW_MS * shownThrows(e.rolls));
      }
    }
    // Conquests by others are silent; the player's own are heard in full wherever they are.
    const own = e.type === 'conquest' && e.owner === mineId;
    const concerns = e.owner === mineId || e.against === mineId;
    if (own && e.loser !== undefined) celebrate(s, e.cell, e.loser, e.gold ?? 0);
    // A nuclear blast is heard everywhere.
    if (!aborted && (e.type !== 'conquest' || own)) hear(EVENT_SOUND[e.type], e.type === 'battle' && !concerns ? 0.15 : own || (inView && (concerns || LOUD.has(e.type))) ? 1 : inView ? 0.5 : e.type === 'nuke' ? 0.6 : concerns ? 0.3 : 0, e.type === 'capital' || own ? 0 : panOf(e.cell));
    if ((e.type === 'hit' || e.type === 'sunk') && e.from !== undefined) {
      addShot(e.from, e.cell);
      if (inView || onScreen(e.from)) hear('salvo', concerns ? 1 : 0.4, panOf(e.from));
    }
    if (e.type === 'sunk') addSink(e.cell);
    if ((e.type === 'hit' || e.type === 'sunk') && mineId >= 0) {
      const near = (x: number, y: number) => Math.abs(x - (e.cell % game.width)) <= 2 && Math.abs(y - Math.floor(e.cell / game.width)) <= 2;
      for (const u of game.units) if (u.owner === mineId && u.hp > 0 && u.def.domain === 'sea' && near(u.x, u.y)) underFire.set(u.id, game.tick);
      if (e.type === 'sunk' && e.troops !== undefined && e.owner === mineId) {
        toast(t('Truppentransporter versenkt – {n} Mann verloren', { n: e.troops.toLocaleString(locale) }));
      }
    }
    if (e.type === 'repelled' && e.owner === mineId) {
      if (aborted) {
        const holder = game.factions[game.owner[e.cell]];
        const pact = game.diplo.status(game, mineId, holder.id) === 'Alliance' ? t('Bündnis') : t('Pakt');
        toast(t('Landung abgebrochen: Küste gehört jetzt {name} ({pact}) – Truppen kehren zurück', { name: tn(holder.name), pact }));
      } else if (e.attack !== undefined) toast(t('Landung abgewehrt: {attack} Mann gegen {defense} Verteidiger', { attack: e.attack.toLocaleString(locale), defense: e.defense?.toLocaleString(locale) ?? '' }));
    }
  }
}

/** The HUD texts change slowly; this often is enough. */
const HUD_MS = 200;
let uploadPending = false;
let hudPending = false;
let lastHud = 0;

function upload(): void {
  uploadPending = false;
  // A paused canvas source re-reads its canvas exactly once per play/pause pair.
  const source = map.getSource<CanvasSource>(LAYER);
  if (source) {
    source.play();
    source.pause();
  } else map.triggerRepaint(); // the custom layer uploads the painter's dirty box while rendering
}

function repaint(s: Session): void {
  const t0 = perfOn ? performance.now() : 0;
  // The fronts first: they name the player, whose colour a colour vision mode hands out before all others.
  if (s.painter.setFronts(s.game, s.lockstep.me?.id ?? -1)) uploadPending = true;
  if (s.painter.paint(s.game)) uploadPending = true;
  if (perfOn) {
    perfAcc.paint++;
    perfAcc.paintMs += performance.now() - t0;
  }
  hudPending = true;
  // Somebody else on the player's prey: who got how much of the loot can no longer be told.
  if (s.prey.size) for (const a of s.game.attacks) if (s.prey.has(a.target) && a.attacker !== s.lockstep.me?.id) s.prey.set(a.target, -1);
  recordShares(s.shares, s.game);
  hearEvents(s);
  refreshMenu();
  refreshHotbar();
  updateGhost();
  updateCursor();
}

let last = performance.now();
/** Set when the game moved; the next frame repaints. */
let dirty = false;

/** Moves the game on: the host (or a player alone) closes turns by the clock, a client plays what the host sent. */
function advance(): void {
  const now = performance.now();
  const elapsed = now - last;
  last = now;
  const s = session;
  if (!s) return;
  const ls = s.lockstep;
  const t0 = perfOn ? performance.now() : 0;
  try {
    advanceTurns(s, ls, now, elapsed);
  } finally {
    if (perfOn) {
      perfAcc.sim++;
      perfAcc.simMs += performance.now() - t0;
    }
  }
}

/** One clock tick of `advance`: the turns of this peer, whose cost the performance readout counts as simulation. */
function advanceTurns(s: Session, ls: Lockstep, now: number, elapsed: number): void {
  if (!ls.host) {
    if (ls.pump() || ls.desynced) dirty = true;
    return;
  }
  if (!s.running) {
    // The world stands still while starting areas are picked; only those commands go out.
    if (ls.turn(0)) dirty = true;
    const waiting = [ls.selfId, ...(lobby?.net.peers() ?? [])].some((peer) => !ls.players.has(peer));
    s.running = ls.players.size > 0 && (!waiting || now - s.startedAt > SPAWN_WAIT_MS);
    return;
  }
  // The ticks due at the host's speed go out as one turn; while paused only orders and speed changes do.
  if (ls.turn(ls.due(elapsed))) dirty = true;
}
// The clock lives in a worker: timers and animation frames of a background tab are throttled,
// and a host who switches tabs must not freeze the game for everybody.
const clock = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
// While the tab is visible the animation frame drives the clock instead, so the ticks come evenly spaced.
clock.onmessage = () => document.hidden && advance();

let lastFrame = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!document.hidden) advance();
  if (perfOn) perfFrame(now, now - lastFrame);
  lastFrame = now;
  if (!session || ui.menu) return;
  panCamera(now);
  refreshSpeed(); // a pause changes no cell, so this cannot wait for a repaint
  if (dirty) {
    dirty = false;
    repaint(session);
  }
  // Conquered cells appear gradually over the tick instead of in one jump; every frame with news goes to the GPU.
  const { lockstep } = session;
  session.painter.tickMs = lockstep.speed > 0 ? TICK_MS / lockstep.speed : TICK_MS;
  session.painter.setAim(ghost?.nation ?? 0);
  if (session.painter.advance(session.game)) uploadPending = true;
  if (uploadPending) upload();
  if (hudPending && now - lastHud >= HUD_MS) {
    hudPending = false;
    lastHud = now;
    renderHud();
  }
  if (picking && me()) {
    picking = false;
    showStarts(map, []);
  }
  // Bottom to top: badges and units, then names and troop numbers, then what must stay above everything.
  clearLabels(labels);
  const above = drawOverlay(labels, map, session.game, session.proj, { me: me()?.id ?? -1, selected: session.selected, ghost, hint: tutorialHint, cities: cityMarks, hover: hoverCell, supply: supplyMode, ship: session.ship, alpha: lockstep.alpha }, now);
  drawLabels(labels, map, session.game, session.proj, picking, hoverCell, me());
  const marks = boardFrame(session, me());
  drawModes(labels, map, session.game, session.proj, { ...marks, me: me()?.id ?? -1, province: session.province, hoverProvince: marks.drag ? marks.drag.to : session.hoverProvince }, now);
  above();
}
requestAnimationFrame(frame);

// Handle for the browser console and automated browser tests.
Object.assign(window, { osmFront: { map, mapRegistry, session: () => session && { ...session, me: me() }, lobby: () => lobby, mode: () => mode, ghost: () => ghost, cityMarks: () => cityMarks, sounds: played, music: nowPlaying, tutorial: () => tutorial && { index: tutorial.index, step: tutorial.step.id, hint: tutorialHint } } });

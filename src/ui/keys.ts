import { buildingRegistry } from '../core/buildings';
import { unitRegistry } from '../core/units';
import { t, tn } from '../i18n';

/**
 * The keys of the game, each of which the player may change: one key per action, one action per key. A key is
 * `KeyboardEvent.key` in lower case. Only what differs from the defaults is stored, in this browser.
 */
const KEY = 'osm-front:keys';
const UNITS = { TransportShip: 't', Warship: 'k', Bomber: '8', Missile: '9', Nuke: '0', MIRV: 'x' };
// prettier-ignore
const DEFAULTS: Record<string, string> = {
  up: 'w', left: 'a', down: 's', right: 'd', less: 'q', more: 'e', pause: ' ', faster: '+', slower: '-', mute: 'm', help: 'h', room: 'r', goals: 'j', move: 'v', next: 'enter', diplomacy: 'b',
  ...Object.fromEntries(buildingRegistry.list().slice(0, 7).map((b, i) => [b.id, `${i + 1}`])),
  ...UNITS,
};
/** Work besides the player's own keys, unless he has given them to something else. */
const ALSO: Record<string, string> = { arrowup: 'up', arrowleft: 'left', arrowdown: 'down', arrowright: 'right', '.': 'faster', ',': 'slower' };

// prettier-ignore
const NAMES: Record<string, string> = {
  up: t('Karte nach oben'), left: t('Karte nach links'), down: t('Karte nach unten'), right: t('Karte nach rechts'), less: t('Weniger Truppen'), more: t('Mehr Truppen'),
  pause: t('Pause'), faster: t('Schneller'), slower: t('Langsamer'), mute: t('Ton an/aus'), help: t('Hilfe'), room: t('Mehrspieler (Startseite)'), goals: t('Aufgaben und Erfolge'), move: t('Truppen verschieben'), next: t('Nächster Schritt im Zug'), diplomacy: t('Diplomatie'),
};
export const actionName = (action: string): string => NAMES[action] ?? tn((buildingRegistry.get(action) ?? unitRegistry.get(action))!.name);

/** As the settings list them. */
export const KEY_GROUPS: { title: string; actions: string[] }[] = [
  { title: t('Beide Spiele'), actions: Object.keys(NAMES).slice(0, 13) },
  { title: t('Provinzen'), actions: ['move', 'next'] },
  { title: t('Feldzug'), actions: ['diplomacy', ...Object.keys(DEFAULTS).filter((a) => !(a in NAMES))] },
];
export const TARGET_UNITS = Object.keys(UNITS);

const usable = (key: unknown): key is string => typeof key === 'string' && (key === 'enter' || [...key].length === 1);

/** Stored keys over the defaults; anything broken or given twice: the defaults. */
export function checkedKeys(raw: unknown): Record<string, string> {
  const own = typeof raw === 'object' && raw !== null ? Object.entries(raw).filter(([action, key]) => Object.hasOwn(DEFAULTS, action) && usable(key)) : [];
  const keys: Record<string, string> = { ...DEFAULTS, ...Object.fromEntries(own) };
  // An action added since then whose key the player had already given away takes the one that became free.
  const chosen = new Set(own.map(([action]) => action));
  for (const [action, key] of own) for (const a of Object.keys(keys)) if (!chosen.has(a) && keys[a] === key) keys[a] = DEFAULTS[action];
  return new Set(Object.values(keys)).size === Object.keys(keys).length ? keys : { ...DEFAULTS };
}

let keys = { ...DEFAULTS };
try {
  keys = checkedKeys(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
} catch {
  // Unreadable or no storage: the defaults.
}
const listeners = new Set<() => void>();
/** Called after every change; returns the way to stop that. */
export function onKeys(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}
function use(next: Record<string, string>): void {
  keys = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(next).filter(([action, key]) => DEFAULTS[action] !== key))));
  } catch {
    // Storage full or disabled: they hold for this visit.
  }
  for (const cb of listeners) cb();
}

/** What a key press means. */
export function actionOf(e: { key: string }): string | undefined {
  const key = e.key.toLowerCase();
  return Object.keys(keys).find((action) => keys[action] === key) ?? ALSO[key];
}
/** The key of an action, as it is written on a keyboard. */
export function keyName(action: string): string {
  const key = keys[action];
  const upper = key.toUpperCase(); // of some letters there is none: it would be two
  return key === ' ' ? t('Leertaste') : key === 'enter' ? 'Enter' : key === '-' ? '−' : upper.length > 1 ? key : upper;
}
/** Gives an action a key. The action that had it takes the old one, so that none is ever without. False: not a key for this. */
export function bind(action: string, pressed: string): { swapped?: string } | false {
  const key = pressed.toLowerCase();
  if (!usable(key)) return false;
  const swapped = Object.keys(keys).find((a) => a !== action && keys[a] === key);
  use({ ...keys, ...(swapped && { [swapped]: keys[action] }), [action]: key });
  return { swapped };
}
export const resetKeys = (): void => use({ ...DEFAULTS });
export const keysChanged = (): boolean => Object.keys(keys).some((action) => keys[action] !== DEFAULTS[action]);

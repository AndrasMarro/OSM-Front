import { sanitizeNation, type Flag } from '../core/nation';

/** The self-made flags, one per slot; kept in this browser and with the account. */
const KEY = 'osm-front:flags';
/** As many as the shop sells at most. */
export const MAX_SLOTS = 8;

/** From storage or the account: untrusted, every flag is checked like one from another player. */
export function checkedFlags(raw: unknown): Flag[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_SLOTS).map((flag) => {
    const { preset: _, ...own } = sanitizeNation({ flag }).flag;
    return own;
  });
}
export function loadFlags(): Flag[] {
  try {
    return checkedFlags(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return [];
  }
}
export function storeFlags(flags: Flag[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(flags));
  } catch {
    // Storage full or disabled: they hold for this visit.
  }
}

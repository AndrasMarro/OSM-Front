/**
 * The shop: profile pictures, colour sets and flag slots. Ids, kinds and prices are also in
 * supabase/schema.sql, which sells them (a test keeps them alike). Nothing here makes a nation stronger.
 */
export type ShopKind = 'avatar' | 'colors' | 'slot';
export interface ShopItem {
  id: string;
  kind: ShopKind;
  name: string;
  price: number;
  /** A colour set's colours. */
  colors?: string[];
  /** Not for sale: it comes with this achievement. */
  achievement?: string;
}

const item = (kind: ShopKind, id: string, name: string, price: number, colors?: string[]): ShopItem => ({ id, kind, name, price, ...(colors && { colors }) });

export const SHOP_ITEMS: ShopItem[] = [
  item('avatar', 'infantry', 'Infanterist', 0),
  item('avatar', 'cannon', 'Kanone', 0),
  item('avatar', 'compass', 'Kompass', 0),
  item('avatar', 'anchor', 'Anker', 50),
  item('avatar', 'dice', 'Würfel', 50),
  item('avatar', 'tower', 'Burgturm', 100),
  item('avatar', 'cavalry', 'Reiter', 100),
  item('avatar', 'tank', 'Panzer', 150),
  item('avatar', 'ship', 'Segelschiff', 150),
  item('avatar', 'viking', 'Wikingerhelm', 250),
  item('avatar', 'roman', 'Römerhelm', 250),
  item('avatar', 'skull', 'Totenkopf', 300),
  item('avatar', 'pyramid', 'Pyramide', 300),
  item('avatar', 'rocket', 'Rakete', 400),
  item('avatar', 'globe', 'Globus', 500),
  item('avatar', 'bismarck', 'Bismarck', 200),
  item('avatar', 'lincoln', 'Lincoln', 250),
  item('avatar', 'victoria', 'Königin Victoria', 300),
  item('avatar', 'genghis', 'Dschingis Khan', 350),
  item('avatar', 'stalin', 'Stalin', 350),
  item('avatar', 'churchill', 'Churchill', 400),
  item('avatar', 'hitler', 'Hitler', 400),
  item('avatar', 'caesar', 'Julius Caesar', 450),
  item('avatar', 'cleopatra', 'Kleopatra', 500),
  item('avatar', 'napoleon', 'Napoleon', 600),
  { ...item('avatar', 'crown', 'Krone', 800), achievement: 'wins-50' },
  { ...item('avatar', 'trophy', 'Pokal', 1200), achievement: 'board-10' },
  { ...item('avatar', 'mushroom', 'Atompilz', 2000), achievement: 'conquered-250' },
  item('colors', 'colors-earth', 'Naturtöne', 150, ['#6b4423', '#8c6239', '#b5651d', '#c2a878', '#7a8450', '#556b2f', '#4a5d4e', '#3b2f2f']),
  item('colors', 'colors-pastel', 'Pastell', 200, ['#f7b5c4', '#ffd6a5', '#fdf3b0', '#c5e8b7', '#b5e2e8', '#b9c9f5', '#d9c2f0', '#e8e2d6']),
  item('colors', 'colors-metal', 'Metalle', 250, ['#d4af37', '#f5d77a', '#b87333', '#8c5a2b', '#c0c0c8', '#e5e7ec', '#71797e', '#3e444a']),
  item('colors', 'colors-neon', 'Neon', 300, ['#ff2d55', '#ff7a00', '#f6ff00', '#39ff14', '#00ffd5', '#00b3ff', '#b026ff', '#ff2bd6']),
  item('colors', 'colors-free', 'Freie Farbwahl', 600),
  item('slot', 'flag-slot-4', 'Flaggenplatz 4', 100),
  item('slot', 'flag-slot-5', 'Flaggenplatz 5', 150),
  item('slot', 'flag-slot-6', 'Flaggenplatz 6', 200),
  item('slot', 'flag-slot-7', 'Flaggenplatz 7', 300),
  item('slot', 'flag-slot-8', 'Flaggenplatz 8', 400),
];
export const shopItem = (id: string): ShopItem | undefined => SHOP_ITEMS.find((i) => i.id === id);
/** What may lie in the welcome chest: what can be bought, except the one picture nobody should be handed unasked. */
export const IN_CHEST = SHOP_ITEMS.filter((i) => i.price > 0 && !i.achievement && i.id !== 'hitler');

/** How rare something is in the chest, where the dearer comes up less often. Always with its name: a colour alone says nothing. */
export const RARITIES = [
  { name: 'Gewöhnlich', upTo: 100, color: '#9fb0b3' },
  { name: 'Selten', upTo: 250, color: '#5fb0ff' },
  { name: 'Episch', upTo: 400, color: '#c79bff' },
  { name: 'Legendär', upTo: Infinity, color: '#f2c14e' },
] as const;
export const rarity = (item: ShopItem) => RARITIES.find((r) => item.price <= r.upTo)!;

/** Territory and border colours everybody has. */
export const FREE_COLORS = ['#c8102e', '#e07a1f', '#f2b600', '#1fa860', '#0f6b3a', '#11a7b8', '#5fb0ff', '#2478ff', '#12264d', '#8d4be0', '#e0559d', '#8b0000', '#ffffff', '#c9d1db', '#6b7785', '#101820'];

/**
 * These doctrines come with an achievement; the others are free. They are not stronger, only different. Who bought one
 * when the shop still had them (`doctrine-<id>`) keeps it.
 */
export const DOCTRINE_KEY: Record<string, string> = { airpower: 'fast-win', missile: 'mirv', trade: 'maps-10' };
/** What the player has unlocked: bought items and earned achievements. */
export interface Owned {
  items: string[];
  achievements: string[];
  /** Nothing is locked: this build or its database has no shop that could open it. */
  all?: boolean;
}
export function owns(id: string, own: Owned): boolean {
  const i = shopItem(id);
  return !!own.all || own.items.includes(id) || (i?.achievement ? own.achievements.includes(i.achievement) : i?.price === 0);
}
export const doctrineOpen = (id: string, own: Owned): boolean => !(id in DOCTRINE_KEY) || !!own.all || own.items.includes(`doctrine-${id}`) || own.achievements.includes(DOCTRINE_KEY[id]);

/** Self-made flags: three slots for everybody, more from the shop. */
export const FREE_SLOTS = 3;
export const flagSlots = (own: Owned): number => FREE_SLOTS + SHOP_ITEMS.filter((i) => i.kind === 'slot' && owns(i.id, own)).length;
/** The next slot on sale; the shop shows one at a time. */
export const nextSlot = (own: Owned): ShopItem | undefined => SHOP_ITEMS.find((i) => i.kind === 'slot' && !owns(i.id, own));

// A glob, not imports: a picture that is missing must not break the build.
const files = import.meta.glob<string>('../assets/avatars/*.webp', { eager: true, query: '?url', import: 'default' });

/** The picture of a shop item, if there is one. */
export const avatarUrl = (id: string | null | undefined): string | undefined => (id ? files[`../assets/avatars/${id}.webp`] : undefined);

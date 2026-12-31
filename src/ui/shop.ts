/** The shop's profile pictures. Ids and prices are also in supabase/schema.sql (a test keeps them alike). */
export interface ShopItem {
  id: string;
  name: string;
  price: number;
}

const item = (id: string, name: string, price: number): ShopItem => ({ id, name, price });

export const SHOP_ITEMS: ShopItem[] = [
  item('infantry', 'Infanterist', 0),
  item('cannon', 'Kanone', 0),
  item('compass', 'Kompass', 0),
  item('anchor', 'Anker', 50),
  item('dice', 'Würfel', 50),
  item('tower', 'Burgturm', 100),
  item('cavalry', 'Reiter', 100),
  item('tank', 'Panzer', 150),
  item('ship', 'Segelschiff', 150),
  item('viking', 'Wikingerhelm', 250),
  item('roman', 'Römerhelm', 250),
  item('skull', 'Totenkopf', 300),
  item('pyramid', 'Pyramide', 300),
  item('rocket', 'Rakete', 400),
  item('globe', 'Globus', 500),
  item('crown', 'Krone', 800),
  item('trophy', 'Pokal', 1200),
  item('mushroom', 'Atompilz', 2000),
];

// A glob, not imports: a picture that is missing must not break the build.
const files = import.meta.glob<string>('../assets/avatars/*.webp', { eager: true, query: '?url', import: 'default' });

/** The picture of a shop item, if there is one. */
export const avatarUrl = (id: string | null | undefined): string | undefined => (id ? files[`../assets/avatars/${id}.webp`] : undefined);

import type { ProvinceMap } from '../provinces';
import { Terrain } from '../terrain';
import type { PlanetKind } from './planets';

/**
 * Names for the board of the province game: provinces are called after their largest town, big regions after the
 * country or the part of a country they cover. Names are for people only: nothing in the simulation depends on them.
 */
export interface PlaceBook {
  countries: string[];
  /** Cantons, states, provinces: name and index of their country. */
  units: [name: string, country: number][];
  /** Points spread over the units; the weight is the land a point stands for. */
  points: [unit: number, lng: number, lat: number, weight: number][];
  /** Largest first. */
  towns: [name: string, lng: number, lat: number][];
  /** Names for regions across borders, each by a point in its middle. */
  areas: [name: string, group: string, continent: string, lng: number, lat: number][];
  /** Few names for much land: one may stand for a province next to its place. */
  sparse?: boolean;
}

/** From this share of its land on, a region is called after a single country. */
const MOSTLY = 0.55;
/** From this share on, a part of a country may name a region of it. */
const LEADING = 0.3;
/** A town in the water (a lake, a coast drawn coarsely) belongs to land this many cells away. */
const SHORE = 2;
const SUFFIX = /(-(Nord|Süd|Ost|West))?( ([IVX]+|\d+))?$/;
const NUMERALS = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
/** "Norddeutschland", but "USA-Nord". */
const sided = (country: string, dir: string) => (country === 'Großbritannien' ? `${dir}england` : /^[A-ZÄÖÜ][a-zäöüß]+$/.test(country) ? dir + country.toLowerCase() : `${country}-${dir}`);

/**
 * Names every province and region of `pm`, each differently. `cellAt` places a coordinate of the book on the grid
 * (-1: off the map), `invent` makes up a name where the book has none at all.
 */
export function nameBoard(pm: ProvinceMap, terrain: Uint8Array, width: number, cellAt: (lng: number, lat: number) => number, book: PlaceBook, invent: () => string): void {
  const { cellProvince: cp, provinces, regions } = pm;
  if (provinces.length === 0) return;
  const provinceAt = (lng: number, lat: number): number => {
    const c = cellAt(lng, lat);
    if (c < 0 || cp[c] >= 0 || terrain[c] !== Terrain.WATER) return c < 0 ? -1 : cp[c];
    let best = -1;
    let far = Infinity;
    for (let dy = -SHORE; dy <= SHORE; dy++)
      for (let dx = -SHORE; dx <= SHORE; dx++) {
        const x = (c % width) + dx;
        const m = c + dy * width + dx;
        if (x < 0 || x >= width || m < 0 || m >= cp.length || cp[m] < 0 || dx * dx + dy * dy >= far) continue;
        far = dx * dx + dy * dy;
        best = cp[m];
      }
    return best;
  };
  const at = (p: number): [number, number] => [provinces[p].label % width, Math.floor(provinces[p].label / width)];
  const side = ([x, y]: [number, number], [ox, oy]: [number, number]) => (Math.abs(x - ox) > Math.abs(y - oy) ? (x < ox ? 'West' : 'Ost') : y < oy ? 'Nord' : 'Süd');
  /** The first name nobody has yet: the wishes in order, then the last one with a point of the compass, then with a numeral. */
  const claim = (used: Set<string>, wishes: string[], from: string): string => {
    const base = wishes[wishes.length - 1].replace(SUFFIX, '');
    let name = [...wishes, ...[from, 'Nord', 'Süd', 'Ost', 'West'].map((d) => `${base}-${d}`), ...NUMERALS.map((n) => `${base} ${n}`)].find((w) => !used.has(w));
    for (let i = 10; !name; i++) if (!used.has(`${base} ${i}`)) name = `${base} ${i}`;
    used.add(name);
    return name;
  };

  // --- provinces: the largest town, else the part of the country, else a neighbour's name with a point of the compass
  const used = new Set<string>();
  const named = new Array<boolean>(provinces.length).fill(false);
  const capital = new Array<string | undefined>(regions.length);
  for (const [name, lng, lat] of book.towns) {
    const p = provinceAt(lng, lat);
    if (p < 0 || named[p] || used.has(name)) continue;
    used.add(name);
    named[p] = true;
    provinces[p].name = name;
    capital[provinces[p].region] ??= name;
  }
  const inProvince = provinces.map(() => new Map<number, number>());
  for (const [unit, lng, lat, weight] of book.points) {
    const p = provinceAt(lng, lat);
    if (p >= 0) inProvince[p].set(unit, (inProvince[p].get(unit) ?? 0) + weight);
  }
  const heaviest = (m: Map<number, number>) => [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([k]) => k);
  for (const p of provinces) {
    if (named[p.id]) continue;
    const free = heaviest(inProvince[p.id]).map((u) => book.units[u][0]).find((n) => !used.has(n));
    if (!free) continue;
    used.add(free);
    named[p.id] = true;
    p.name = free;
  }
  if (book.sparse) {
    const free = book.towns.filter(([name]) => !used.has(name)).map(([name, lng, lat]) => ({ name, c: cellAt(lng, lat) }));
    for (const p of provinces) {
      if (named[p.id] || free.length === 0) continue;
      const [x, y] = at(p.id);
      const far = ({ c }: { c: number }) => (c < 0 ? Infinity : ((c % width) - x) ** 2 + (Math.floor(c / width) - y) ** 2);
      const [{ name }] = free.splice(free.reduce((best, f, i) => (far(f) < far(free[best]) ? i : best), 0), 1);
      used.add(name);
      named[p.id] = true;
      p.name = name;
    }
  }
  if (!named.includes(true)) {
    provinces[0].name = invent();
    used.add(provinces[0].name);
    named[0] = true;
  }
  const nameless = book.towns.length === 0 && book.units.length === 0;
  for (let left = provinces.filter((p) => !named[p.id]); left.length > 0; ) {
    const next = left.find((p) => p.neighbors.some((m) => named[m])) ?? left[0];
    const near = next.neighbors.filter((m) => named[m]);
    if (near.length === 0) near.push(named.indexOf(true));
    const wishes = near.map((m) => `${provinces[m].name.replace(SUFFIX, '')}-${side(at(next.id), at(m))}`);
    next.name = claim(used, nameless ? [invent()] : wishes, side(at(next.id), at(near[near.length - 1])));
    named[next.id] = true;
    left = left.filter((p) => p !== next);
  }

  // --- regions: the country, or where several regions share it, its leading part
  const middle = regions.map((r): [number, number] => {
    const spots = r.provinces.map(at);
    return [spots.reduce((s, [x]) => s + x, 0) / spots.length, spots.reduce((s, [, y]) => s + y, 0) / spots.length];
  });
  const cover = regions.map((r) => {
    const units = new Map<number, number>();
    const countries = new Map<number, number>();
    let total = 0;
    for (const p of r.provinces)
      for (const [unit, w] of inProvince[p]) {
        units.set(unit, (units.get(unit) ?? 0) + w);
        const c = book.units[unit][1];
        countries.set(c, (countries.get(c) ?? 0) + w);
        total += w;
      }
    const top = heaviest(countries);
    return { units, top, total, single: top.length > 0 && countries.get(top[0])! >= MOSTLY * total };
  });
  /** What a region across borders is called: after its continent, the group of areas it holds, or the first of them. */
  const wide = (region: number): string[] => {
    const inside = book.areas.filter(([, , , lng, lat]) => provinces[provinceAt(lng, lat)]?.region === region);
    const kin = (continent: string) => inside.filter((a) => a[2] === continent);
    const groups = (list: PlaceBook['areas'], continent: string) => new Set(list.filter((a) => a[2] === continent).map((a) => a[1])).size;
    inside.sort((a, b) => kin(b[2]).length - kin(a[2]).length);
    return inside.flatMap(([name, group, continent]) => {
      const most = groups(inside, continent) * 2 >= groups(book.areas, continent);
      return [...(most ? [continent] : []), ...(kin(continent).filter((a) => a[1] === group).length > 1 ? [group] : []), name];
    });
  };
  const taken = new Set<string>();
  for (const r of regions) {
    const { units, top, total, single } = cover[r.id];
    if (top.length === 0) {
      r.name = claim(taken, [capital[r.id] ?? provinces[r.provinces[0]]?.name ?? invent()], 'Nord');
      continue;
    }
    if (book.sparse) {
      r.name = claim(taken, top.map((c) => book.countries[c]), side(middle[r.id], [width / 2, terrain.length / width / 2]));
      continue;
    }
    const country = book.countries[top[0]];
    const same = regions.filter((o) => cover[o.id].single && cover[o.id].top[0] === top[0]);
    if (!single) r.name = claim(taken, [...wide(r.id), `${country} und ${book.countries[top[1]]}`], 'Nord');
    else if (same.length === 1) r.name = claim(taken, [country], 'Nord');
    else {
      const parts = heaviest(units).filter((u) => units.get(u)! >= LEADING * total).map((u) => book.units[u][0]);
      const mean = [0, 1].map((k) => same.reduce((s, o) => s + middle[o.id][k], 0) / same.length) as [number, number];
      const compass = side(middle[r.id], mean);
      r.name = claim(taken, [...parts, sided(country, compass), ...(capital[r.id] ? [capital[r.id]!] : []), country], compass);
    }
  }
}

// --- other worlds -----------------------------------------------------------

// Features named by the IAU: [name, longitude (east), latitude]. The large ones name regions, the others provinces.
// prettier-ignore
const FEATURES: Record<PlanetKind, { large: [string, number, number][]; small: [string, number, number][] }> = {
  mars: {
    large: [
      ['Tharsis', -110, 2], ['Arabia', 20, 22], ['Elysium', 145, 22], ['Hellas', 70, -42], ['Argyre', -43, -50], ['Utopia', 110, 45], ['Isidis', 88, 13], ['Syrtis', 69, 8], ['Amazonis', -160, 18], ['Arcadia', -175, 47],
      ['Acidalia', -22, 47], ['Chryse', -40, 27], ['Lunae Planum', -66, 10], ['Solis', -90, -25], ['Noachis', -5, -45], ['Cimmeria', 145, -35], ['Sirenum', -155, -40], ['Tyrrhena', 90, -15], ['Hesperia', 112, -21], ['Promethei', 100, -62],
      ['Aonia', -95, -58], ['Tempe', -70, 38], ['Vastitas Borealis', 30, 68], ['Planum Boreum', 0, 86], ['Planum Australe', 0, -84], ['Meridiani', 0, 0], ['Margaritifer', -25, -5], ['Daedalia', -125, -20], ['Sabaea', 45, 0], ['Xanthe', -48, 2],
    ],
    small: [
      ['Olympus Mons', -134, 18.6], ['Valles Marineris', -65, -12], ['Arsia Mons', -120.5, -8.3], ['Pavonis Mons', -113, 1.5], ['Ascraeus Mons', -104.5, 11.8], ['Alba Mons', -109.6, 40.5], ['Elysium Mons', 147, 25], ['Hecates Tholus', 150, 32],
      ['Apollinaris Mons', 174, -9], ['Hadriacus Mons', 92, -31], ['Tyrrhenus Mons', 106, -21], ['Uranius Mons', -92, 26], ['Tharsis Tholus', -90.7, 13.5], ['Candor Chasma', -71, -6.5], ['Ius Chasma', -84, -7], ['Eos Chasma', -40, -12.5],
      ['Noctis Labyrinthus', -101, -6.9], ['Gale', 137.8, -5.4], ['Jezero', 77.6, 18.4], ['Gusev', 175.5, -14.6], ['Schiaparelli', 16.8, -2.7], ['Huygens', 55.5, -14], ['Cassini', 32, 23.6], ['Antoniadi', 61, 21.3], ['Newton', -158, -40.5],
      ['Copernicus', -169, -49], ['Kepler', 141, -47], ['Herschel', 130, -14.5], ['Galle', -31, -51], ['Lowell', -81.4, -52], ['Lomonossow', -9.3, 65], ['Lyot', 29.3, 50.5], ['Mie', 139.6, 48.2], ['Milankovič', -146.7, 54.5], ['Korolew', 164.5, 72.8],
      ['Holden', -34, -26], ['Becquerel', -8, 21.9], ['Mawrth Vallis', -17, 22.6], ['Ares Vallis', -25, 10], ['Kasei Valles', -65, 24.6], ['Nili Fossae', 76, 22], ['Nili Patera', 67, 9], ['Peneus Patera', 52.5, -57.8], ['Dao Vallis', 88.9, -37.6],
      ['Secchi', 102, -57.7], ['South', 22, -77], ['Charlier', -168, -68], ['Stokes', 171, 55.6], ['Moreux', 44.4, 42], ['Cerulli', 22, 32], ['Protonilus Mensae', 49, 44], ['Nilosyrtis Mensae', 67, 34.8], ['Phlegra Montes', 164, 40],
      ['Erebus Montes', -175, 35.7], ['Acheron Fossae', -135, 38], ['Cerberus Fossae', 166, 11], ['Medusae Fossae', -163, -3.2], ['Gordii Dorsum', -144, 4.5], ['Orcus Patera', -178.6, 14], ['Mangala Valles', -151.6, -11.6], ['Columbus', -166, -29.3],
      ['Terby', 74, -28], ['Millochau', 85, -21.4], ['Flaugergues', 19, -17], ['Dawes', 38, -9], ['Bakhuysen', 15.7, -23], ['Kaiser', 19, -46], ['Proctor', 30.3, -47.6], ['Hellespontus', 42, -44], ['Barnard', 61.6, -61], ['Darwin', -19, -57],
      ['Olympia Undae', -160, 81], ['Chasma Boreale', -47, 83], ['Abalos Undae', -81, 78.5], ['Siton Undae', -43, 75.6], ['Scandia Colles', -135, 66], ['Scandia Tholi', -162, 74], ['Gemini Scopuli', 20, 82], ['Rupes Tenuis', -75, 81.6], ['Escorial', -55, 77],
      ['Louth', 103, 70], ['Kunowsky', -9.7, 57], ['Cydonia', -10, 40], ['Nilokeras', -57, 32], ['Deuteronilus Mensae', 23, 43.6], ['Granicus Valles', 131, 29], ['Hephaestus Fossae', 122, 21], ['Amenthes', 110, 5], ['Libya Montes', 88, 2], ['Zephyria', 155, -1],
      ['Memnonia', -150, -20], ['Chasma Australe', 95, -83], ['Ultimi Scopuli', 162, -75], ['Promethei Rupes', 77, -76], ['Dorsa Argentea', -32, -78], ['Cavi Angusti', -76, -77], ['Parva Planum', -98, -74], ['Argentea Planum', -68, -70], ['Malea Planum', 64, -65],
      ['Sisyphi Montes', -14, -70], ['Burroughs', 117, -72], ['Mitchel', -76, -67.5], ['Lau', -107, -74], ['Phillips', -45, -66], ['Wallace', 111, -53], ['Nereidum Montes', -44, -38], ['Bosporos', -65, -34], ['Claritas Fossae', -104, -31], ['Warrego Valles', -92, -42], ['Nectaris Fossae', -57, -25], ['Hebes Chasma', -76, -1], ['Juventae Chasma', -62, -4], ['Icaria Fossae', -130, -53],
    ],
  },
  moon: {
    large: [
      ['Oceanus Procellarum', -57, 18], ['Mare Imbrium', -16, 33], ['Mare Serenitatis', 18, 28], ['Mare Tranquillitatis', 31, 8.5], ['Mare Crisium', 59, 17], ['Mare Fecunditatis', 51, -8], ['Mare Nectaris', 35, -15], ['Mare Nubium', -17, -21],
      ['Mare Humorum', -39, -24], ['Mare Frigoris', 1, 56], ['Mare Orientale', -93, -19], ['Mare Moscoviense', 148, 27], ['Mare Ingenii', 163, -34], ['Südpol-Aitken', -169, -53], ['Mare Smythii', 87, 1], ['Mare Humboldtianum', 81, 57],
      ['Mare Marginis', 86, 13], ['Mare Australe', 93, -39], ['Mare Cognitum', -23, -10], ['Montes Cordillera', -82, -20], ['Montes Rook', -95, -28],
    ],
    small: [
      ['Tycho', -11, -43], ['Kopernikus', -20, 9.6], ['Kepler', -38, 8], ['Aristarchus', -47.4, 23.7], ['Plato', -9, 52], ['Clavius', -14, -58], ['Archimedes', -4, 30], ['Ptolemaeus', -2, -9], ['Arzachel', -2, -18], ['Grimaldi', -68, -5],
      ['Langrenus', 61, -9], ['Petavius', 60, -25], ['Theophilus', 26, -11], ['Posidonius', 30, 32], ['Gassendi', -40, -17.5], ['Schickard', -55, -44], ['Longomontanus', -22, -50], ['Eratosthenes', -11, 14.5], ['Aristoteles', 17, 50],
      ['Atlas', 44, 47], ['Endymion', 56, 54], ['Cleomedes', 56, 28], ['Macrobius', 46, 21], ['Taruntius', 46.5, 5.6], ['Piccolomini', 32, -30], ['Furnerius', 60, -36], ['Janssen', 41, -45], ['Stöfler', 6, -41], ['Walther', 1, -33],
      ['Hipparchus', 5, -5], ['Riccioli', -74, -3], ['Hevelius', -67, 2], ['Pythagoras', -63, 63], ['Goldschmidt', -3, 73], ['Peary', 33, 88], ['Shackleton', 0, -89], ['Schrödinger', 133, -75], ['Amundsen', 83, -84], ['Newton', -17, -77],
      ['Bailly', -69, -67], ['Ziolkowski', 129, -20], ['Gagarin', 149, -20], ['Korolew', -157, -4], ['Apollo', -152, -36], ['Hertzsprung', -129, 2], ['Mendelejew', 141, 6], ['Daedalus', 179.5, -6], ['Birkhoff', -146, 59], ["D'Alembert", 164, 51],
      ['Campbell', 152, 45], ['Rowland', -163, 57], ['Compton', 104, 55], ['Fabry', 101, 43], ['Lorentz', -95, 33], ['Poincaré', 164, -57], ['Planck', 136, -58], ['Leibnitz', 179, -38], ['Von Kármán', 176, -45], ['Aitken', 173, -17],
      ['Heaviside', 167, -10], ['Pasteur', 105, -12], ['Hilbert', 108, -18], ['Fleming', 109, 15], ['Joliot', 93, 26], ['Landau', -119, 42], ['Fowler', -145, 43], ['Cockcroft', -163, 31], ['Mach', -149, 18], ['Galois', -152, -14],
      ['Oppenheimer', -166, -35], ['Zeeman', -134, -75], ['Mendel', -109, -49], ['Zeppelin', -110, 15], ['Hausen', -88, -65],
    ],
  },
};

/** The features of Mars or the Moon as a place book: every large one stands for itself. */
export function planetBook(planet: PlanetKind): PlaceBook {
  const { large, small } = FEATURES[planet];
  return { countries: large.map(([name]) => name), units: large.map(([name], i) => [name, i]), points: large.map(([, lng, lat], i) => [i, lng, lat, 1]), towns: small, areas: [], sparse: true };
}
/** A made-up world: nothing on it has a name yet. */
export const EMPTY_BOOK: PlaceBook = { countries: [], units: [], points: [], towns: [], areas: [] };

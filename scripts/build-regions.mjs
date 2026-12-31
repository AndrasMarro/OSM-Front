// Builds src/assets/regions/<id>.json (MultiPolygon outlines of historic empires, city areas and regions,
// approximated from today's admin-1 units / US counties).
// Usage: node scripts/build-regions.mjs <ne_admin1.geojson> [<ne_counties.geojson>] [id ...]
// Data: Natural Earth 10m admin-1 (public domain), download from
// https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
// Counties (admin-2, US only, optional): ne_10m_admin_2_counties.geojson from the same repository.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pc from 'polygon-clipping';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'regions');
let MIN_AREA = 0.004; // deg^2, drop smaller rings (per spec: 'city' scale uses 1e-5)
let DEC = 1000; // coordinate rounding (city scale: 10000)
const TOL = 0.04;
const CITY = { minArea: 1e-5, tol: 0.002, step: 0.001, dec: 10000 };
const BOX = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** The Netherlands without their Caribbean islands. */
const EUROPEAN_NL = { c: 'NL', except: ['NL-BQ1', 'NL-BQ2', 'NL-BQ3'] };
/** Enclaves at least this big (deg^2) stay holes (Switzerland inside the Axis); smaller ones are seams between units. */
const MIN_HOLE = 0.5;

const range = (p, a, b, w = 2) => Array.from({ length: b - a + 1 }, (_, i) => `${p}-${String(a + i).padStart(w, '0')}`);
const split = (s) => s.trim().split(/\s+/);
const cc = (p, s) => split(s).map((c) => `${p}-${c}`);

// End of 1942: the eastern front from the Barents Sea to the Caucasus, west of it occupied or held by the Axis.
// prettier-ignore
const FRONT_1942 = [
  [32.4, 72], [32.2, 69.8], [32.1, 69.4], [31.2, 68.9], [30.6, 68.0], [30.2, 67.2], [30.6, 66.5], [31.8, 66.0], [32.3, 65.3], [33.2, 64.4], [34.0, 63.7],
  [34.7, 62.9], [35.4, 62.1], [35.3, 61.0], [34.5, 60.9], [33.5, 60.7], [32.8, 60.5], [31.6, 60.55], [30.9, 60.25], [30.2, 60.2], [29.95, 60.1], [29.4, 60.05],
  [28.9, 59.95], [29.2, 59.8], [29.8, 59.85], [30.3, 59.75], [30.65, 59.73], [31.03, 59.94], [31.4, 59.7], [32.0, 59.45], [31.85, 59.2], [31.7, 59.05],
  [31.3, 58.55], [31.45, 58.05], [32.4, 57.95], [33.1, 57.8], [32.7, 57.45], [31.9, 57.55], [31.2, 57.15], [30.9, 56.7], [30.5, 56.34], [31.2, 55.65],
  [32.2, 55.7], [32.9, 55.85], [33.3, 56.25], [34.35, 56.35], [34.6, 56.15], [34.5, 55.75], [35.05, 55.55], [34.6, 54.9], [34.0, 54.4], [34.35, 54.05],
  [34.7, 53.75], [35.5, 53.65], [36.0, 53.45], [36.65, 53.3], [37.0, 52.85], [37.65, 52.4], [38.2, 52.1], [39.15, 51.72], [39.5, 51.0], [40.1, 50.45],
  [40.55, 49.95], [41.5, 49.75], [42.7, 49.6], [43.05, 49.3], [43.8, 49.15], [44.45, 48.9], [44.65, 48.75], [44.4, 48.45], [43.8, 48.0], [44.25, 47.7],
  [44.5, 46.95], [45.0, 46.3], [44.6, 45.5], [45.0, 44.55], [44.65, 43.75], [44.2, 43.45], [43.6, 43.45], [42.45, 43.35], [41.6, 43.45], [40.6, 43.85],
  [39.6, 44.2], [38.8, 44.4], [37.8, 44.65], [36.5, 44.5], [33, 43], [25, 41], [12, 40], [12, 73],
];

/** A river's centre line from west to east, lengthened by hand at both ends to beyond the unit it cuts. */
function riverLine(name, before, after) {
  const parts = rivers.filter((f) => name.test(f.name ?? '') && f.g).flatMap((f) => (f.g.type === 'LineString' ? [f.g.coordinates] : f.g.coordinates));
  if (!parts.length) {
    // Building other ids needs no rivers file; the specs are all evaluated nevertheless.
    if (only.length && !only.includes('mongol-1279')) return [];
    throw new Error(`river ${name} not found`);
  }
  const line = parts.sort((a, b) => b.length - a.length)[0];
  return [...before, ...(line[0][0] < line.at(-1)[0] ? line : [...line].reverse()), ...after];
}

// spec: countries (iso_a2 or admin name), units (iso_3166_2 or exact name), rules (centroid predicates)
const specs = () => ({
  'austria-hungary-1914': {
    name: 'Austria-Hungary, 1914',
    countries: split('AT HU CZ SK SI HR BA'),
    units: [
      ...split('PL-MA PL-PK UA-46 UA-26 UA-61 UA-77 UA-21'),
      ...cc('RO', 'AB AR BH BN BV CJ CS CV HD HR MM MS SB SJ SM TM SV'),
      ...range('RS', 1, 7),
      ...split('IT-TN IT-BZ IT-TS IT-GO ME-08 ME-10 ME-19 ME-05'),
    ],
  },
  'german-reich-1942': {
    name: 'German Reich with occupied and allied territory, end of 1942',
    countries: [...split('DE AT CZ SK PL LU BE DK EE LV LT BY UA HU RO MD BG MK RS ME AL HR BA SI GR IT SM VA FI AX GG JE'), 'Kosovo'],
    rules: [
      { c: 'FR', except: split('FR-GF FR-MQ FR-GP FR-RE FR-YT') }, // metropolitan
      EUROPEAN_NL,
      { c: 'NO', except: split('NO-21 NO-X01~'), clip: BOX(3, 55, 35, 72) }, // mainland, without Jan Mayen
      // Occupied USSR and East Karelia: everything west of the front; Leningrad itself held out.
      { c: 'RU', except: split('RU-SPE'), clip: FRONT_1942 },
    ],
  },
  'ottoman-1683': {
    name: 'Ottoman Empire, 1683',
    countries: [...split('TR CY GR BG AL MK XK ME RS BA RO MD SY LB IL PS JO IQ EG LY TN'), 'Northern Cyprus'],
    units: split('HR-10 HR-12 HR-14 HR-16 UA-43 UA-40 UA-51 UA-48 UA-65 UA-68 UA-05 SA-02 SA-03 SA-07 SA-11 GE-AJ'),
    rules: [
      { c: 'HU', f: null, except: split('HU-GS HU-GY HU-SN HU-VA HU-SH HU-ZA HU-ZE HU-VE HU-VM HU-KE HU-TB') },
      { c: 'DZ', f: ([, y]) => y > 34 },
    ],
  },
  'japan-1942': {
    name: 'Empire of Japan, 1942',
    countries: split('JP KR KP TW VN LA KH MM MY SG BN ID PH TL SB GU PW FM MH NR HK'),
    units: [
      ...cc('CN', 'HL JL LN NM HE BJ TJ SX SD HA JS SH AH ZJ HB JX HN GD HI'),
      ...split('RU-SAK IN-AN PG-ESW PG-SAN PG-MPM PG-MPL PG-MRL PG-NIK PG-EBR PG-WBK PG-NSB'),
    ],
  },
  'qing-1820': {
    name: 'Qing dynasty, about 1820',
    countries: split('CN TW MN HK MO'),
    units: split('RU-TY RU-AMU RU-YEV RU-PRI'),
  },
  'mongol-1279': {
    name: 'Mongol Empire, 1279',
    countries: split('CN MN KP KR KZ UZ TM KG TJ AF IR IQ AZ AM GE MD UA HK MO'),
    units: [
      ...cc('RO', 'SV BT IS NT BC VS GL VN TL CT'),
      ...split('PK-KP PK-TA BY-HO UA-43 UA-40'),
      // The Golden Horde with its Rus tributaries, the Urals, western Siberia and the Yuan north: whole units.
      ...cc('RU', 'PSK NGR TVE YAR KOS VLA IVA MOW MOS KLU TUL RYA SMO BRY ORL KRS BEL LIP TAM VOR ROS NIZ MO CU ME TA ULY PNZ SAM SAR VGG AST KL KDA AD KC KB SE IN CE DA STA'),
      ...cc('RU', 'VLG KIR UD PER BA ORE CHE KGN SVE TYU KHM OMS NVS TOM KEM ALT AL KK TY IRK BU ZAB AMU YEV PRI'),
    ],
    rules: [
      // Krasnoyarsk and Khabarovsk are too big to take whole: cut along the Podkamennaya Tunguska and the Uda.
      { c: 'RU', only: ['RU-KYA'], clip: [...riverLine(/^Podkamennaya Tunguska$/, [[81, 61.6], [84, 61.2], [86.2, 61.8], [88.3, 61.1]], [[104.5, 59.6], [106, 60.3], [108.6, 59.6], [111, 60.2]]), [111, 40], [81, 40]] },
      { c: 'RU', only: ['RU-KHA'], clip: [...riverLine(/^Uda$/, [[124, 53.4], [126.5, 54.3], [128.6, 53.7]], [[136.8, 55.1], [139.2, 54.7], [142, 55.2]]), [142, 40], [124, 40]] },
      { c: 'RU', only: ['RU-SAK'], clip: BOX(-180, -90, 145, 90) }, // Sakhalin without the Kurils
      { c: 'TR', f: ([x]) => x > 30 },
    ],
  },
  // Russia cut at the Urals along the borders of its units: the parts of the Europe and Asia maps.
  // European Turkey with Istanbul and the Gallipoli peninsula, for the Balkan map.
  thrace: {
    name: 'European Turkey',
    kind: 'region',
    units: split('TR-22 TR-39 TR-59 TR-34'),
    rules: [{ c: 'TR', only: ['TR-17'], clip: [[25.5, 40], [26.2, 40], [26.42, 40.2], [26.75, 40.43], [26.8, 40.7], [25.5, 40.7]] }],
  },
  'russia-europe': {
    name: 'European Russia',
    kind: 'region',
    rules: [{ c: 'RU', f: (_, f) => ['Northwestern', 'Central', 'Volga'].includes(f.region) }],
  },
  'russia-asia': {
    name: 'Asian Russia',
    kind: 'region',
    rules: [{ c: 'RU', f: (_, f) => !['Northwestern', 'Central', 'Volga'].includes(f.region) }],
  },
  'spanish-1790': {
    name: 'Spanish Empire, about 1790',
    countries: split('ES MX GT SV HN NI CR PA CU DO PR CO VE EC PE BO PY CL AR UY TT PH GU GQ'),
    units: cc('US', 'CA NV UT AZ NM TX CO LA FL AR MO IA NE KS OK SD'),
  },
  'portuguese-1820': {
    name: 'Portuguese Empire, about 1820',
    countries: split('PT BR UY AO MZ GW CV ST TL MO'),
    units: split('IN-GA'),
  },
  'french-1930': {
    name: 'French colonial empire, 1930',
    countries: split('FR DZ TN MA MR SN ML GN CI NE BF BJ TD CF CG GA TG CM MG KM DJ SY LB VN LA KH NC PF'),
  },
  'italian-1940': {
    name: 'Italian colonial empire, 1940',
    countries: [...split('IT SM VA AL LY ER ET SO'), 'Somaliland'],
    units: split('HR-18'),
    rules: [
      { c: 'HR', only: ['HR-13'], clip: BOX(15.1, 44.0, 15.4, 44.25) }, // Zadar
      { c: 'GR', only: ['GR-L'], clip: BOX(26.2, 35, 30, 37.6) }, // Dodecanese
    ],
  },
  'dutch-1930': {
    name: 'Dutch colonial empire, 1930',
    countries: split('NL ID SR CW AW SX'),
  },
  'german-empire-1914': {
    name: 'German Empire with colonies, 1914',
    countries: split('DE TG CM TZ RW BI NA WS FM PW MH NR MP'),
    units: [
      ...cc('PL', 'ZP LB DS OP SL PM KP WN WP'),
      ...split('RU-KGD LT-KL FR-57 FR-67 FR-68'),
      ...cc('PG', 'ESW SAN MPM MPL MRL NIK EBR WBK NSB'),
    ],
    rules: [
      { c: 'DK', only: ['DK-83'], clip: BOX(8, 54.7, 10.2, 55.3) }, // North Schleswig
      { c: 'BE', only: ['BE-WLG'], clip: BOX(5.95, 50.15, 6.45, 50.75) }, // Eupen-Malmedy
      { c: 'CN', only: ['CN-SD'], clip: BOX(119.9, 35.9, 120.8, 36.5) }, // Tsingtao
    ],
  },
  'byzantine-555': {
    name: 'Eastern Roman Empire, 555',
    countries: [...split('GR BG MK AL ME BA CY TR SY LB IL PS JO EG TN IT SM VA MT'), 'Kosovo', 'Northern Cyprus'],
    units: [
      ...split('RS-00 RS-07 RS-08 RS-09 RS-10 RS-11 RS-12 RS-13 RS-14 RS-15 RS-16 RS-17 RS-18 RS-19 RS-20 RS-21 RS-22 RS-23 RS-24'),
      ...split('HR-08 HR-09 HR-13 HR-15 HR-17 HR-18 HR-19 RO-CT RO-TL FR-2A FR-2B'),
      ...split('ES-CA ES-MA ES-GR ES-AL ES-MU ES-PM ES-CE'),
    ],
    rules: [
      { c: 'LY', clip: [[9, 34], [9, 30.8], [11, 31.2], [13, 31.6], [15, 31.1], [17, 30.2], [18.8, 29.7], [20.5, 30.3], [22, 29.4], [23.5, 30], [25.5, 29.2], [25.5, 34]] },
      { c: 'DZ', clip: [[-3, 38], [-3, 35.2], [-1, 34.7], [0.5, 35.2], [2.5, 35], [4.5, 35.5], [6, 34.8], [7.5, 35.3], [8.8, 34.7], [9, 38]] },
      { c: 'MA', clip: BOX(-6, 35.1, -5, 36) },
      { c: 'RU', only: ['UA-43', 'UA-40'], clip: [[32, 44], [32, 45.3], [33.4, 45.05], [34.2, 44.85], [35.1, 45.1], [36, 45], [37, 45.3], [37, 44]] }, // southern Crimea
    ],
  },
  'hre-1250': {
    name: 'Holy Roman Empire, about 1250',
    countries: split('DE BE LU CH LI AT CZ SI SM'),
    units: [
      ...split('PL-ZP PL-LB PL-DS HR-18 FR-2A FR-2B'),
      ...split('FR-54 FR-55 FR-57 FR-88 FR-67 FR-68 FR-90 FR-25 FR-39 FR-70 FR-01 FR-38 FR-73 FR-74 FR-26 FR-05 FR-04 FR-06 FR-83 FR-13 FR-84'),
    ],
    rules: [EUROPEAN_NL, { c: 'IT', f: (_, f) => /Piemonte|Aoste|Valle|Lombardia|Veneto|Trentino|Friuli|Liguria|Emilia|Toscana|Umbria|Marche/.test(f.region) }],
  },
  'frankish-814': {
    name: 'Frankish Empire, 814',
    countries: split('BE LU CH LI AT SI SM'),
    units: [
      ...cc('DE', 'NW HE RP SL BW BY NI TH HB'),
      ...split('ES-GI ES-L ES-B HR-18'),
    ],
    rules: [
      { c: 'FR', except: split('FR-GF FR-MQ FR-GP FR-RE FR-YT') },
      EUROPEAN_NL,
      { c: 'IT', f: (_, f) => /Piemonte|Aoste|Valle|Lombardia|Veneto|Trentino|Friuli|Liguria|Emilia|Toscana|Umbria|Marche/.test(f.region) },
    ],
  },
  'umayyad-750': {
    name: 'Umayyad Caliphate, 750',
    countries: split('MA EH DZ TN LY EG IL PS JO SY LB SA YE OM AE QA BH KW IQ IR AM AZ GE TM UZ TJ AF'),
    units: split('PK-SD PK-BA FR-11 FR-34 FR-30 FR-66'),
    rules: [
      { c: 'PT', except: split('PT-20 PT-30') },
      { c: 'ES', except: split('ES-O ES-S ES-C ES-LU ES-OR ES-PO ES-BI ES-SS ES-TF ES-GC') },
      { c: 'TR', clip: [[45.5, 40.4], [43.6, 39.9], [41.5, 40], [40.2, 39], [38.6, 38.4], [37.6, 37.8], [36.3, 38], [35.4, 37.4], [34.6, 37.2], [34.6, 35], [45.5, 35]] },
    ],
  },
  'alexander-323': {
    name: 'Empire of Alexander the Great, 323 BC',
    countries: [...split('GR MK TR SY LB IL PS JO EG CY IQ IR KW AF TM UZ TJ'), 'Northern Cyprus'],
    units: split('PK-SD PK-PB PK-KP PK-BA PK-IS BG-26 BG-09 BG-21 BG-16 BG-24 BG-02 BG-28 BG-01 AM-AV AM-AR'),
    rules: [{ c: 'LY', clip: [[20, 33.5], [20, 30.6], [20.8, 29.9], [22.2, 29.2], [23.6, 29.8], [25.6, 29], [25.6, 33.5]] }], // Cyrenaica
  },
  // Darius I, about 500 BC: of Egypt the Nile valley, delta and Sinai, not the western and eastern deserts.
  'achaemenid-500bc': {
    name: 'Achaemenid Empire, about 500 BC',
    countries: [...split('TR CY SY LB IL PS JO IQ IR AM AZ AF TM TJ'), 'Northern Cyprus'],
    units: split('PK-SD PK-KP PK-TA PK-BA PK-IS GE-SJ GE-KK GE-TB GE-KA BG-02 BG-28 BG-26 BG-09 BG-21 BG-24 BG-16 GR-A GR-B'),
    rules: [
      // The Punjab only up to the Jhelum, Uzbekistan without the Ustyurt plateau.
      { c: 'PK', only: ['PK-PB'], clip: BOX(60, 20, 73, 40) },
      { c: 'UZ', clip: BOX(58.5, 36, 75, 46) },
      { c: 'EG', except: split('EG-MT EG-WAD EG-BA') },
      { c: 'LY', clip: [[20, 33.5], [20, 30.6], [20.8, 29.9], [22.2, 29.2], [23.6, 29.8], [25.6, 29], [25.6, 33.5]] }, // Cyrenaica
    ],
  },
  // Ashoka, about 250 BC: without the Tamil and Kerala kingdoms of the far south and the hills of the north-east.
  'maurya-250bc': {
    name: 'Maurya Empire, about 250 BC',
    countries: split('PK BD'),
    units: [
      ...cc('AF', 'HER FRA NIM HEL KAN ZAB URU GHO BAM GHA PIA PKA KHO NAN KNR NUR LAG KAB PAR KAP LOG WAR'),
      ...split('NP-LU NP-NA NP-JA IR-13'),
    ],
    rules: [{ c: 'IN', except: cc('IN', 'TN KL PY LD AN AR AS NL MN MZ TR ML SK LA') }],
  },
  'russian-empire-1914': {
    name: 'Russian Empire, 1914',
    countries: split('RU FI EE LV LT BY MD GE AM AZ KZ UZ TM KG TJ'),
    units: [...cc('PL', 'MZ LD LU SK PD'), ...split('TR-36 TR-75')],
    rules: [{ c: 'UA', except: split('UA-46 UA-26 UA-61 UA-77 UA-21') }],
  },
  caucasus: {
    name: 'Caucasus',
    kind: 'region',
    countries: split('GE AM AZ'),
    units: split('RU-KDA RU-AD RU-STA RU-KC RU-KB RU-SE RU-IN RU-CE RU-DA'),
  },
  vienna: { name: 'Wien und Umland', kind: 'city', units: split('AT-9 AT-3') },
  berlin: { name: 'Berlin und Brandenburg', kind: 'city', units: split('DE-BE DE-BB') },
  paris: { name: 'Paris und Île-de-France', kind: 'city', units: split('FR-75 FR-92 FR-93 FR-94 FR-95 FR-78 FR-91 FR-77') },
  london: {
    name: 'London und Umland',
    kind: 'city',
    units: cc('GB', 'SRY KEN MDW ESS SOS THR HRT BKM MIK WBK WOK BRC WNM SLG RDG LUT CBF BDF'),
    rules: [{ c: 'GB', f: (_, f) => f.region === 'Greater London' }],
  },
  rome: { name: 'Rom und Latium', kind: 'city', units: split('IT-RM IT-VT IT-RI IT-LT IT-FR') },
  moscow: { name: 'Moskau und Umland', kind: 'city', units: split('RU-MOS RU-MOW') },
  istanbul: { name: 'Istanbul und Umland', kind: 'city', units: split('TR-34 TR-41 TR-77 TR-59') },
  beijing: { name: 'Peking und Tianjin', kind: 'city', units: split('CN-BJ CN-TJ') },
  tokyo: {
    name: 'Tokio',
    kind: 'city',
    units: split('JP-14 JP-11 JP-12'),
    rules: [{ c: 'JP', only: ['JP-13'], clip: BOX(-180, 34.9, 180, 90) }], // drop Izu and Ogasawara
  },
  'new-york': {
    name: 'New York und Umland',
    kind: 'city',
    counties: split('36061 36047 36081 36005 36085 36059 36119 36103 36087 34017 34003 34013 34031 34027 34023 34025 34035 34039 09001'),
  },
});

// ---- geometry helpers
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const ringArea = (r) => {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return Math.abs(a / 2);
};
const centroid = (g) => {
  // bbox centre of the largest polygon
  let best = null, ba = -1;
  for (const p of polysOf(g)) {
    const a = ringArea(p[0]);
    if (a > ba) (ba = a), (best = p[0]);
  }
  const xs = best.map((q) => q[0]), ys = best.map((q) => q[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};
const dpOpen = (pts, tol) => {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  let mi = -1, md = -1;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const d = L === 0 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / L;
    if (d > md) (md = d), (mi = i);
  }
  if (md <= tol) return [a, b];
  return [...dpOpen(pts.slice(0, mi + 1), tol).slice(0, -1), ...dpOpen(pts.slice(mi), tol)];
};
const dpRing = (ring, tol) => {
  const pts = ring.slice(0, -1);
  if (pts.length < 8) return ring;
  let fi = 0, fd = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
    if (d > fd) (fd = d), (fi = i);
  }
  const s = [...dpOpen(pts.slice(0, fi + 1), tol).slice(0, -1), ...dpOpen([...pts.slice(fi), pts[0]], tol)];
  if (s.length < 3) return ring;
  return [...s, s[0]];
};
const round = (r) => {
  const D = DEC;
  const o = [];
  for (const [x, y] of r) {
    const q = [Math.round(x * D) / D, Math.round(y * D) / D];
    const l = o[o.length - 1];
    if (!l || l[0] !== q[0] || l[1] !== q[1]) o.push(q);
  }
  return o;
};
/** Outer rings of at least MIN_AREA and their holes of at least MIN_HOLE, each ring mapped by `f`. */
const tidy = (mp, f) =>
  mp.map((p) => p.map(f)).filter((p) => p[0].length >= 4 && ringArea(p[0]) >= MIN_AREA).map((p) => [p[0], ...p.slice(1).filter((r) => r.length >= 4 && ringArea(r) >= MIN_HOLE)]);

function crossings(rings) {
  const segs = [];
  for (const r of rings) for (let i = 0; i < r.length - 1; i++) segs.push([r[i], r[i + 1]]);
  segs.sort((s, t) => Math.min(s[0][0], s[1][0]) - Math.min(t[0][0], t[1][0]));
  const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  let n = 0;
  for (let i = 0; i < segs.length; i++) {
    const [a, b] = segs[i];
    const hi = Math.max(a[0], b[0]);
    for (let j = i + 1; j < segs.length && Math.min(segs[j][0][0], segs[j][1][0]) <= hi; j++) {
      const [c, d] = segs[j];
      if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) n++;
    }
  }
  return n;
}

// ---- main
const args = process.argv.slice(2);
const src = args.shift();
const cSrc = /\.(geo)?json$/.test(args[0] ?? '') ? args.shift() : null;
const rivSrc = /river/.test(args[0] ?? '') ? args.shift() : null;
const only = args;
if (!src) throw new Error('usage: node scripts/build-regions.mjs <ne_admin1.geojson> [<ne_counties.geojson>] [<ne_rivers.geojson>] [id ...]');
const load = (p) => JSON.parse(fs.readFileSync(p, 'utf8')).features.map((f) => ({ ...f.properties, g: f.geometry }));
const feats = load(src);
const counties = cSrc ? load(cSrc) : [];
const rivers = rivSrc ? load(rivSrc) : [];
const SPECS = specs();
const id2 = (f) => f.iso_3166_2;
fs.mkdirSync(OUT, { recursive: true });

for (const [id, spec] of Object.entries(SPECS)) {
  if (only.length && !only.includes(id)) continue;
  const city = spec.kind === 'city';
  MIN_AREA = city ? CITY.minArea : 0.001;
  const picked = new Map(); // feature -> clip box or null (whole unit); whole wins over clipped
  const add = (f, clip = null) => picked.set(f, picked.has(f) && (picked.get(f) === null || clip) ? picked.get(f) : clip);
  const miss = [];
  const byCountry = (c) => feats.filter((f) => f.iso_a2 === c || f.admin === c);
  for (const c of spec.countries ?? []) {
    const m = byCountry(c);
    if (!m.length) miss.push(c);
    m.forEach((f) => add(f));
  }
  for (const u of spec.units ?? []) {
    const m = feats.filter((f) => id2(f) === u || f.name === u);
    if (!m.length) miss.push(u);
    m.forEach((f) => add(f));
  }
  for (const k of spec.counties ?? []) {
    const m = counties.filter((f) => f.CODE_LOCAL === k);
    if (!m.length) miss.push('county:' + k);
    m.forEach((f) => add(f));
  }
  for (const r of spec.rules ?? []) {
    let n = 0;
    for (const f of byCountry(r.c)) {
      if ((r.except ?? []).includes(id2(f)) || (r.only && !r.only.includes(id2(f)))) continue;
      if (r.f && !r.f(centroid(f.g), f)) continue;
      add(f, r.clip ?? null);
      n++;
    }
    if (!n) miss.push('rule:' + r.c);
  }
  const polys = [];
  for (const [f, clip] of picked) {
    let ps = polysOf(f.g);
    if (clip) ps = ps.flatMap((p) => pc.intersection(p, [[...clip, clip[0]]]));
    polys.push(...ps);
  }
  const whole = pc.union(polys[0], ...polys.slice(1));
  const whole2 = (mp) => pc.union(mp[0], ...mp.slice(1));
  let tol = city ? CITY.tol : TOL;
  let res, json;
  for (;;) {
    DEC = city ? CITY.dec : tol >= 0.06 ? 100 : 1000;
    res = tidy(whole2(tidy(whole2(tidy(whole, (r) => dpRing(r, tol))), round)), (r) => r);
    json = JSON.stringify({
      name: spec.name,
      source:
        spec.kind === 'city'
          ? 'City area from administrative boundaries (city plus outer districts), Natural Earth 10m admin-1 / admin-2 (public domain); built by scripts/build-regions.mjs'
          : spec.kind === 'region'
            ? 'Region outline from administrative units, Natural Earth 10m admin-1 (public domain); built by scripts/build-regions.mjs'
            : "Approximation from today's administrative units (historic extent is approximate), Natural Earth 10m admin-1 (public domain); built by scripts/build-regions.mjs",
      license: 'Public domain (Natural Earth)',
      polygons: res,
    });
    if (json.length < 60000 || tol > 0.3) break;
    // Keep small islands as long as possible: they are own land. Coarser lines first, then drop the tiniest.
    if (!city && tol >= 0.09) MIN_AREA *= 1.3;
    tol += city ? CITY.step : 0.01;
  }
  const rings = res.flat();
  const pts = rings.reduce((s, r) => s + r.length, 0);
  const all = rings.flat();
  const ext = (i) => [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))];
  fs.writeFileSync(path.join(OUT, id + '.json'), json);
  console.log(`${id}: units=${picked.size} polys=${res.length} holes=${rings.length - res.length} pts=${pts} bytes=${json.length} minArea=${MIN_AREA.toFixed(4)} tol=${tol.toFixed(3)} lng=${ext(0)} lat=${ext(1)} crossings=${crossings(rings)}${miss.length ? ' UNMATCHED: ' + miss.join(',') : ''}`);
}

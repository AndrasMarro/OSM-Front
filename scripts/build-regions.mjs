// Builds src/assets/regions/<id>.json (MultiPolygon outlines of historic empires, city areas and regions,
// approximated from today's admin-1 units / US counties).
// Usage: node scripts/build-regions.mjs <ne_admin1.geojson> [<ne_counties.geojson>] [id ...]
// Data: Natural Earth 10m admin-1 (public domain), download from
// https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
// Counties (admin-2, US only, optional): ne_10m_admin_2_counties.geojson from the same repository.
import fs from 'node:fs';
import path from 'node:path';
import pc from 'polygon-clipping';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'src', 'assets', 'regions');
let MIN_AREA = 0.004; // deg^2, drop smaller rings (per spec: 'city' scale uses 1e-5)
let DEC = 1000; // coordinate rounding (city scale: 10000)
const TOL = 0.04;
const CITY = { minArea: 1e-5, tol: 0.002, step: 0.001, dec: 10000 };
const BOX = (x0, y0, x1, y1) => [x0, y0, x1, y1];

const range = (p, a, b, w = 2) => Array.from({ length: b - a + 1 }, (_, i) => `${p}-${String(a + i).padStart(w, '0')}`);
const split = (s) => s.trim().split(/\s+/);
const cc = (p, s) => split(s).map((c) => `${p}-${c}`);

// spec: countries (iso_a2 or admin name), units (iso_3166_2 or exact name), rules (centroid predicates)
const SPECS = {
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
    name: 'German Reich, 1942',
    countries: split('DE AT CZ PL LU BE DK EE LV LT BY RS'), // RS: military administration (Kosovo is a separate country in NE)
    units: [
      ...split('RU-KGD LT-KL UA-46 UA-26 UA-61 UA-43 UA-40'),
      ...split('RU-PSK RU-NGR RU-SMO RU-BRY RU-ORL RU-KRS RU-BEL RU-ROS RU-KDA RU-AD RU-KC RU-KB RU-STA'),
    ],
    rules: [
      { c: 'SI', f: ([x, y]) => y > 46.1 || (x > 15.0 && y > 45.85) },
      { c: 'NL', f: ([, y]) => y > 40 }, // European Netherlands only
      { c: 'NO', clip: BOX(-180, -90, 180, 72) }, // mainland Norway, not Svalbard
      // France without the Italian occupation zone (Nov 1942)
      { c: 'FR', f: ([, y]) => y > 40, except: split('FR-06 FR-2A FR-2B FR-73 FR-74 FR-04 FR-05 FR-83 FR-26 FR-38') }, // metropolitan only
      { c: 'UA', except: split('UA-51 UA-77 UA-21') },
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
    units: [...cc('RO', 'SV BT IS NT BC VS GL VN TL CT'), ...split('PK-KP PK-TA BY-HO')],
    rules: [
      // Europe (lng < 60): band below 64 deg; Asia (60..141): band below 60 deg; Far East (>= 141): out
      {
        c: 'RU',
        f: ([x]) => (x >= 141 ? false : x < 60 ? BOX(-180, -90, 141, 64) : BOX(-180, -90, 141, 60)),
        except: split('RU-KGD RU-KR RU-MUR RU-SAK'),
      },
      { c: 'RU', only: ['RU-SAK'], clip: BOX(-180, -90, 145, 90) }, // Sakhalin without the Kurils
      { c: 'TR', f: ([x]) => x > 30 },
    ],
  },
  caucasus: {
    name: 'Caucasus',
    kind: 'region',
    countries: split('GE AM AZ'),
    units: split('RU-KDA RU-AD RU-STA RU-KC RU-KB RU-SE RU-IN RU-CE RU-DA'),
  },
  vienna: { name: 'Wien', kind: 'city', units: ['AT-9'] },
  berlin: { name: 'Berlin', kind: 'city', units: ['DE-BE'] },
  paris: { name: 'Paris', kind: 'city', units: split('FR-75 FR-92 FR-93 FR-94') },
  london: { name: 'London', kind: 'city', rules: [{ c: 'GB', f: (_, f) => f.region === 'Greater London' }] },
  rome: { name: 'Rom', kind: 'city', units: ['IT-RM'] },
  moscow: { name: 'Moskau', kind: 'city', units: ['RU-MOS'] },
  istanbul: { name: 'Istanbul', kind: 'city', units: ['TR-34'] },
  beijing: { name: 'Peking', kind: 'city', units: ['CN-BJ'] },
  tokyo: {
    name: 'Tokio',
    kind: 'city',
    units: split('JP-14 JP-11 JP-12'),
    rules: [{ c: 'JP', only: ['JP-13'], clip: BOX(-180, 34.9, 180, 90) }], // drop Izu and Ogasawara
  },
  'new-york': {
    name: 'New York',
    kind: 'city',
    counties: split('36061 36047 36081 36005 36085 36059 36119 34017 34003 34013'),
  },
};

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
const outer = (mp) => mp.map((p) => p[0]).filter((r) => r.length >= 4 && ringArea(r) >= MIN_AREA);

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
const only = args;
if (!src) throw new Error('usage: node scripts/build-regions.mjs <ne_admin1.geojson> [<ne_counties.geojson>] [id ...]');
const load = (p) => JSON.parse(fs.readFileSync(p, 'utf8')).features.map((f) => ({ ...f.properties, g: f.geometry }));
const feats = load(src);
const counties = cSrc ? load(cSrc) : [];
const id2 = (f) => f.iso_3166_2;
fs.mkdirSync(OUT, { recursive: true });

for (const [id, spec] of Object.entries(SPECS)) {
  if (only.length && !only.includes(id)) continue;
  const city = spec.kind === 'city';
  MIN_AREA = city ? CITY.minArea : 0.004;
  DEC = city ? CITY.dec : 1000;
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
      const v = r.f ? r.f(centroid(f.g), f) : true;
      if (!v) continue;
      add(f, Array.isArray(v) ? v : r.clip ?? null);
      n++;
    }
    if (!n) miss.push('rule:' + r.c);
  }
  const polys = [];
  for (const [f, clip] of picked) {
    let ps = polysOf(f.g).filter((p) => !p[0].some(([x]) => x < -100)).map((p) => [p[0]]);
    if (clip) {
      const [x0, y0, x1, y1] = clip;
      const box = [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
      ps = ps.flatMap((p) => pc.intersection(p, box).map((q) => [q[0]]));
    }
    polys.push(...ps);
  }
  let tol = city ? CITY.tol : TOL;
  let res, json;
  for (;;) {
    let mp = pc.union(polys[0], ...polys.slice(1));
    mp = mp.map((p) => [dpRing(p[0], tol)]).filter((p) => ringArea(p[0]) >= MIN_AREA);
    mp = pc.union(mp[0], ...mp.slice(1));
    res = mp.map((p) => [round(p[0])]).filter((p) => p[0].length >= 4);
    res = pc.union(res[0], ...res.slice(1)).map((p) => [round(p[0])]);
    res = outer(res).map((r) => [r]);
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
    if (json.length < 60000 || tol > 0.2) break;
    tol += city ? CITY.step : 0.01;
  }
  const rings = res.map((p) => p[0]);
  const pts = rings.reduce((s, r) => s + r.length, 0);
  const all = rings.flat();
  const ext = (i) => [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))];
  fs.writeFileSync(path.join(OUT, id + '.json'), json);
  console.log(`${id}: units=${picked.size} polys=${res.length} pts=${pts} bytes=${json.length} tol=${tol.toFixed(3)} lng=${ext(0)} lat=${ext(1)} crossings=${crossings(rings)}${miss.length ? ' UNMATCHED: ' + miss.join(',') : ''}`);
}

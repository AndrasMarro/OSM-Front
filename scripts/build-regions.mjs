// Builds src/assets/regions/<id>.json (MultiPolygon outlines of historic empires, approximated from
// today's admin-1 units). Usage: node scripts/build-regions.mjs <ne_admin1.geojson> [id ...]
// Data: Natural Earth 10m admin-1 (public domain), download from
// https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
import fs from 'node:fs';
import path from 'node:path';
import pc from 'polygon-clipping';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'src', 'assets', 'regions');
const MIN_AREA = 0.004; // deg^2, drop smaller rings
const TOL = 0.04;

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
    countries: split('DE AT CZ PL LU'),
    units: split('RU-KGD LT-KL UA-46 UA-26 UA-61 FR-67 FR-68 FR-57'),
    rules: [{ c: 'SI', f: ([x, y]) => y > 46.1 || (x > 15.0 && y > 45.85) }],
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
    rules: [
      { c: 'RU', f: ([, y]) => y < 58.5, except: ['RU-KGD'] },
      { c: 'TR', f: ([x]) => x > 30 },
    ],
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
  const o = [];
  for (const [x, y] of r) {
    const q = [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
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
const [src, ...only] = process.argv.slice(2);
if (!src) throw new Error('usage: node scripts/build-regions.mjs <ne_admin1.geojson> [id ...]');
const feats = JSON.parse(fs.readFileSync(src, 'utf8')).features.map((f) => ({ ...f.properties, g: f.geometry }));
const id2 = (f) => f.iso_3166_2;
fs.mkdirSync(OUT, { recursive: true });

for (const [id, spec] of Object.entries(SPECS)) {
  if (only.length && !only.includes(id)) continue;
  const picked = new Set();
  const miss = [];
  const byCountry = (c) => feats.filter((f) => f.iso_a2 === c || f.admin === c);
  for (const c of spec.countries ?? []) {
    const m = byCountry(c);
    if (!m.length) miss.push(c);
    m.forEach((f) => picked.add(f));
  }
  for (const u of spec.units ?? []) {
    const m = feats.filter((f) => id2(f) === u || f.name === u);
    if (!m.length) miss.push(u);
    m.forEach((f) => picked.add(f));
  }
  for (const r of spec.rules ?? []) {
    const m = byCountry(r.c).filter((f) => !(r.except ?? []).includes(id2(f)) && (!r.f || r.f(centroid(f.g))));
    if (!m.length) miss.push('rule:' + r.c);
    m.forEach((f) => picked.add(f));
  }
  const polys = [];
  for (const f of picked) polys.push(...polysOf(f.g).filter((p) => !p[0].some(([x]) => x < -100)).map((p) => [p[0]]));
  let tol = TOL;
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
      source: "Approximation from today's administrative units (historic extent is approximate), Natural Earth 10m admin-1 (public domain); built by scripts/build-regions.mjs",
      license: 'Public domain (Natural Earth)',
      polygons: res,
    });
    if (json.length < 60000 || tol > 0.2) break;
    tol += 0.01;
  }
  const rings = res.map((p) => p[0]);
  const pts = rings.reduce((s, r) => s + r.length, 0);
  const all = rings.flat();
  const ext = (i) => [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))];
  fs.writeFileSync(path.join(OUT, id + '.json'), json);
  console.log(`${id}: units=${picked.size} polys=${res.length} pts=${pts} bytes=${json.length} tol=${tol.toFixed(2)} lng=${ext(0)} lat=${ext(1)} crossings=${crossings(rings)}${miss.length ? ' UNMATCHED: ' + miss.join(',') : ''}`);
}

/**
 * The flag library: pictures for the ids in `src/core/nation-presets.ts`.
 * Today's states come from the `flag-icons` package (MIT); historic empires from Wikimedia Commons
 * (`src/assets/flags/`, public domain or CC BY-SA, see the file pages there). Where Commons has no
 * flag (Carthage) - or a file is missing - a small drawing of our own stands in.
 */
// Every file there is a 3:2 flag: the SVGs from Commons are fitted into 900 x 600 once, when they are added
// (cropped from the hoist side where the emblem sits, or shown whole on a ground), so no flag is ever stretched.
const wikimedia = import.meta.glob<string>('/src/assets/flags/*.{svg,webp}', { query: '?url', import: 'default', eager: true });
/** The Vergina sun is an emblem, not a flag: it goes on royal blue. */
const verginaSun = Object.values(import.meta.glob<string>('/src/assets/flags/h-macedon.svg', { query: '?raw', import: 'default', eager: true }))[0];
// Only the flags the presets use are bundled.
// prettier-ignore
const modern = import.meta.glob<string>(
  '/node_modules/flag-icons/flags/4x3/{de,at,ch,fr,it,gb,us,cn,ru,tr,br,jp,es,pl,ua,se,pt,ie,nl,be,cz,hu,ro,bg,gr,rs,hr,no,fi,dk,by,lt,lv,ee,sk,is,ba,al,mk,me,xk,si,md,in,mn,kz,ir,sa,pk,id,th,kr,kp,iq,af,vn,ph,mm,bd,uz,my,il,sy,np,lk,eg,ng,za,et,cd,dz,ma,ke,tz,ao,sd,ly,ml,gh,mg,sn,ca,mx,ar,co,pe,cl,ve,cu,bo,ec,py,uy,gt,ni,pa,do,gl,au,nz,pg}.svg',
  { query: '?url', import: 'default', eager: true },
);

const GOLD = '#f2c230';
const star = (cx: number, cy: number, r: number, fill: string, extra = '') => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.4 : r;
    return `${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`;
  });
  return `<polygon points="${pts.join(' ')}" fill="${fill}" ${extra}/>`;
};
/** A heraldic eagle, wings spread; `heads` 2 makes it the imperial double eagle. */
const eagle = (cx: number, cy: number, r: number, fill: string, heads = 1) => {
  const body = [0, -0.45, 0.2, -0.2, 0.95, -0.6, 0.8, 0.05, 0.4, 0.2, 0.25, 0.45, 0.4, 0.9, 0, 0.7, -0.4, 0.9, -0.25, 0.45, -0.4, 0.2, -0.8, 0.05, -0.95, -0.6, -0.2, -0.2];
  const pts = (shape: number[], sx = 1) => shape.map((v, i) => (i % 2 ? cy + v * r : cx + v * r * sx).toFixed(2)).join(' ');
  const head = [0.02, -0.3, 0.1, -0.85, 0.42, -0.72, 0.24, -0.62, 0.3, -0.3];
  const headsSvg = heads === 2 ? `<polygon points="${pts(head)}" fill="${fill}"/><polygon points="${pts(head, -1)}" fill="${fill}"/>` : `<polygon points="${pts([-0.14, -0.3, -0.1, -0.85, 0.3, -0.75, 0.1, -0.62, 0.14, -0.3])}" fill="${fill}"/>`;
  return `<polygon points="${pts(body)}" fill="${fill}"/>${headsSvg}`;
};
const bands = (...colors: string[]) => colors.map((c, i) => `<rect y="${(40 * i) / colors.length}" width="60" height="${40 / colors.length + 0.2}" fill="${c}"/>`).join('');
const svg = (body: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40">${body}</svg>`)}`;
/** A small crowned shield with three bands. */
const shield = (x: number, a: string, b: string, c: string) =>
  `<g transform="translate(${x} 13)"><rect x="-4" y="-5" width="8" height="2.2" fill="${GOLD}"/><path d="M-5-2h10v9q0 5-5 7q-5-2-5-7z" fill="${a}" stroke="${GOLD}" stroke-width=".8"/><rect x="-5" y="2.5" width="10" height="4" fill="${b}"/><path d="M-5 6.5h10v.5q0 5-5 7q-5-2-5-7z" fill="${c}"/></g>`;
const rays = (cx: number, cy: number, n: number, inner: number, outer: number, fill: string) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n;
    const len = i % 2 ? outer * 0.72 : outer;
    const p = (ang: number, rad: number) => `${(cx + Math.cos(ang) * rad).toFixed(2)},${(cy + Math.sin(ang) * rad).toFixed(2)}`;
    return `<polygon points="${p(a - 0.13, inner)} ${p(a, len)} ${p(a + 0.13, inner)}" fill="${fill}"/>`;
  }).join('');

const historic: Record<string, string> = {
  // Civil ensign of the Dual Monarchy: Austria's bands at the hoist, Hungary's at the fly, a crowned shield on each.
  'h-austria-hungary': svg(`${bands('#c8102e', '#fff', '#c8102e')}<rect x="30" y="26.6" width="30" height="13.6" fill="#477050"/>${shield(15, '#c8102e', '#fff', '#c8102e')}${shield(45, '#c8102e', '#fff', '#477050')}`),
  // Purple-red with a golden laurel wreath, the eagle and SPQR.
  'h-rome': svg(
    `<rect width="60" height="40" fill="#8b0000"/>${Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * 2 * Math.PI + 0.14;
      if (Math.abs(Math.sin(a) + 1) < 0.05) return '';
      return `<ellipse cx="${(30 + Math.cos(a) * 15).toFixed(2)}" cy="${(20 + Math.sin(a) * 15).toFixed(2)}" rx="2.6" ry="1.1" fill="${GOLD}" transform="rotate(${((a * 180) / Math.PI + 70).toFixed(1)} ${(30 + Math.cos(a) * 15).toFixed(2)} ${(20 + Math.sin(a) * 15).toFixed(2)})"/>`;
    }).join('')}${eagle(30, 15, 8, GOLD)}<text x="30" y="31" font-family="Georgia,serif" font-weight="700" font-size="7.5" text-anchor="middle" fill="${GOLD}">SPQR</text>`,
  ),
  // The Palaiologan banner: a golden cross between four firesteels, the "four Bs".
  'h-byzantium': svg(
    `<rect width="60" height="40" fill="#a3122a"/><rect x="26.5" width="7" height="40" fill="${GOLD}"/><rect y="16.5" width="60" height="7" fill="${GOLD}"/>${[
      [13, 8.5, -1],
      [47, 8.5, 1],
      [13, 31.5, -1],
      [47, 31.5, 1],
    ]
      .map(([x, y, s]) => `<text transform="translate(${x} ${y + 4.6}) scale(${s} 1)" font-family="Georgia,serif" font-weight="700" font-size="13" text-anchor="middle" fill="${GOLD}">B</text>`)
      .join('')}`,
  ),
  'h-german-empire': svg(bands('#000', '#fff', '#dd0000')),
  'h-prussia': svg(`<rect width="60" height="40" fill="#fff"/><rect width="60" height="5" fill="#000"/><rect y="35" width="60" height="5" fill="#000"/>${eagle(30, 21, 11, '#000')}<rect x="27" y="7.5" width="6" height="2" fill="${GOLD}"/>`),
  'h-ottoman': svg(`<rect width="60" height="40" fill="#c8102e"/><circle cx="25" cy="20" r="10" fill="#fff"/><circle cx="28" cy="20" r="8" fill="#c8102e"/>${star(39, 20, 5, '#fff', 'transform="rotate(-18 39 20)"')}`),
  // Red banner, hammer and sickle under a gold-edged star.
  'h-ussr': svg(
    `<rect width="60" height="40" fill="#cc0000"/>${star(12, 6.5, 3, '#cc0000', `stroke="${GOLD}" stroke-width=".8"`)}<path d="M8.5 19.5a6 6 0 1 0 7-7.6a7.6 7.6 0 0 1-5.6 9.2z" fill="${GOLD}"/><g transform="rotate(-45 12 15)"><rect x="11.2" y="11" width="1.6" height="9.5" fill="${GOLD}"/><rect x="9.6" y="9.6" width="5.2" height="2.4" fill="${GOLD}"/></g>`,
  ),
  'h-british-empire': modern['/node_modules/flag-icons/flags/4x3/gb.svg'],
  // The imperial banner: the black double eagle on gold.
  'h-hre': svg(`<rect width="60" height="40" fill="#f7d117"/>${eagle(30, 22, 14, '#000', 2)}<circle cx="24.6" cy="11.5" r="2.2" fill="none" stroke="#c8102e" stroke-width=".7"/><circle cx="35.4" cy="11.5" r="2.2" fill="none" stroke="#c8102e" stroke-width=".7"/>`),
  // The Vergina sun.
  'h-macedon': svg(`<rect width="60" height="40" fill="#1f4fa3"/>${rays(30, 20, 16, 5, 17, GOLD)}<circle cx="30" cy="20" r="5.2" fill="${GOLD}"/><circle cx="30" cy="20" r="3.4" fill="#1f4fa3"/><circle cx="30" cy="20" r="2.4" fill="${GOLD}"/>`),
  // No banner of Carthage survives; this is the sign of Tanit on Tyrian purple.
  'h-carthage': svg(`<rect width="60" height="40" fill="#5b2a86"/><g fill="#f5f0e1"><path d="M30 14l11 19h-22z"/><rect x="17" y="14.5" width="26" height="2.6"/><rect x="17" y="11.5" width="2.6" height="4"/><rect x="40.4" y="11.5" width="2.6" height="4"/><circle cx="30" cy="9.5" r="4.2"/></g><path d="M24 5a6 3 0 0 0 12 0a6 5 0 0 1-12 0z" fill="#f5f0e1"/>`),
  // Flame, sun and moon of the Soyombo on the eternal blue sky.
  'h-mongol': svg(`<rect width="60" height="40" fill="#2a6fb0"/><g fill="${GOLD}"><path d="M30 6q3 4 0 8q-3-4 0-8zM25.5 9q3 3 1.5 6q-3-2-1.5-6zM34.5 9q-3 3-1.5 6q3-2 1.5-6z"/><circle cx="30" cy="20" r="4.6"/><path d="M21 22a9 9 0 0 0 18 0a9 6.5 0 0 1-18 0z"/><rect x="20" y="31" width="20" height="2.4"/></g>`),
  'h-yugoslavia': svg(`${bands('#003893', '#fff', '#de0000')}${star(30, 20, 11, '#de0000', `stroke="${GOLD}" stroke-width="1.2"`)}`),
  // A red Nordic cross on gold.
  'h-kalmar': svg(`<rect width="60" height="40" fill="#f2b600"/><rect x="17" width="7" height="40" fill="#c8102e"/><rect y="16.5" width="60" height="7" fill="#c8102e"/>`),
  // The Jerusalem cross: a golden cross potent between four small crosses, on white.
  'h-jerusalem': svg(
    `<rect width="60" height="40" fill="#fff"/><g fill="${GOLD}"><path d="M27.5 7h5v10.5H43v5H32.5V33h-5V22.5H17v-5h10.5z"/><path d="M25 7h10v2.5H25zM25 30.5h10V33H25zM17 15h2.5v10H17zM40.5 15H43v10h-2.5z"/>${[
      [21, 11],
      [39, 11],
      [21, 29],
      [39, 29],
    ]
      .map(([x, y]) => `<path d="M${x - 0.8} ${y - 3}h1.6v2.2h2.2v1.6h-2.2V${y + 3}h-1.6v-2.2h-2.2v-1.6h2.2z"/>`)
      .join('')}</g>`,
  ),
};

// --- ancient states: standards and emblem colours, drawn here ---------------
const ring = (cx: number, cy: number, r: number, stroke: string, w = 1) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${stroke}" stroke-width="${w}"/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const ankh = (cx: number, cy: number, s: number, fill: string) => `${ring(cx, cy - 4 * s, 3.2 * s, fill, 1.8 * s)}${rect(cx - 0.9 * s, cy - 1 * s, 1.8 * s, 11 * s, fill)}${rect(cx - 4.5 * s, cy + 2 * s, 9 * s, 1.8 * s, fill)}`;
/** A sun disc between two spread wings. */
const wingedDisc = (cx: number, cy: number, s: number, wing: string, disc: string) =>
  `<g fill="${wing}"><path d="M${cx - 3 * s} ${cy}l${-14 * s} ${-3 * s}l${2 * s} ${3 * s}l${-3 * s} ${2 * s}l${3 * s} ${1 * s}l${-1 * s} ${3 * s}l${13 * s} ${-3 * s}z"/><path d="M${cx + 3 * s} ${cy}l${14 * s} ${-3 * s}l${-2 * s} ${3 * s}l${3 * s} ${2 * s}l${-3 * s} ${1 * s}l${1 * s} ${3 * s}l${-13 * s} ${-3 * s}z"/></g><circle cx="${cx}" cy="${cy}" r="${3.4 * s}" fill="${disc}"/>`;
const wiphala = ['#d62828', '#f77f00', '#fcbf49', '#ffffff', '#4caf50', '#1d6fd1', '#7b2d9b'];

Object.assign(historic, {
  'h-egypt': svg(`<rect width="60" height="40" fill="#1e4fa0"/>${rect(0, 0, 60, 3, GOLD)}${rect(0, 37, 60, 3, GOLD)}${wingedDisc(30, 11, 0.8, GOLD, '#c8102e')}${ankh(30, 20, 1.15, GOLD)}`),
  'h-assyria': svg(`<rect width="60" height="40" fill="#7a1f2b"/>${rect(0, 33, 60, 2, GOLD)}${wingedDisc(30, 17, 1.35, GOLD, '#fff3c4')}${ring(30, 17, 6, GOLD, 0.8)}<path d="M26 24l4 9l4-9z" fill="${GOLD}"/>`),
  'h-hittites': svg(`<rect width="60" height="40" fill="#8c2f1b"/>${rays(30, 20, 20, 8, 17, GOLD)}${ring(30, 20, 7.5, GOLD, 1.6)}<circle cx="30" cy="20" r="3.8" fill="${GOLD}"/>`),
  'h-achaemenid': svg(`<rect width="60" height="40" fill="#1b2f6b"/>${ring(30, 20, 16, GOLD, 0.9)}${eagle(30, 21, 11, GOLD)}`),
  'h-han': svg(`<rect width="60" height="40" fill="#c4161c"/>${rect(0, 0, 60, 4, '#1a1a1a')}${rect(0, 36, 60, 4, '#1a1a1a')}<circle cx="30" cy="20" r="9" fill="${GOLD}"/><circle cx="30" cy="20" r="4" fill="#c4161c"/>${rays(30, 20, 12, 10, 14, '#1a1a1a')}`),
  'h-maurya': svg(`<rect width="60" height="40" fill="#d9731a"/>${ring(30, 20, 11, '#1a237e', 1.4)}<circle cx="30" cy="20" r="2" fill="#1a237e"/>${Array.from({ length: 24 }, (_, i) => `<line x1="30" y1="20" x2="${(30 + Math.cos((i * Math.PI) / 12) * 10.5).toFixed(2)}" y2="${(20 + Math.sin((i * Math.PI) / 12) * 10.5).toFixed(2)}" stroke="#1a237e" stroke-width=".5"/>`).join('')}`),
  // The wiphala: seven colours in diagonal bands.
  'h-inca': svg(`<defs><clipPath id="w"><rect width="60" height="40"/></clipPath></defs><g clip-path="url(#w)"><g transform="rotate(-30 30 20)">${wiphala.map((c, i) => rect(-30, -20 + i * 11.5, 120, 11.6, c)).join('')}</g></g>`),
  'h-aztec': svg(`<rect width="60" height="40" fill="#1f9e9a"/><circle cx="30" cy="20" r="13" fill="${GOLD}"/>${rays(30, 20, 16, 13, 18, '#c8102e')}${eagle(30, 21, 10, '#8b2500')}`),
  'h-maya': svg(`<rect width="60" height="40" fill="#2e7d32"/><circle cx="30" cy="9" r="4.5" fill="${GOLD}"/>${[0, 1, 2, 3].map((i) => rect(14 + i * 3, 33 - i * 5, 32 - i * 6, 5, i % 2 ? '#e8d9a8' : GOLD)).join('')}${rect(27, 13, 6, 3, '#c8102e')}`),
  // Mud-brick towers of the Sahel mosques on gold.
  'h-mali': svg(`<rect width="60" height="40" fill="#d9a400"/>${[
    [16, 14],
    [30, 6],
    [44, 14],
  ]
    .map(([x, y]) => `<path d="M${x - 5} 36V${y + 6}l5-${6}l5 6V36z" fill="#7a3b12"/><path d="M${x - 5} ${y + 12}h10M${x - 5} ${y + 20}h10" stroke="#d9a400" stroke-width=".8"/>`)
    .join('')}${rect(0, 36, 60, 4, '#7a3b12')}`),
  'h-aksum': svg(`<rect width="60" height="40" fill="#8b1a1a"/>${rect(26, 8, 8, 28, GOLD)}${rect(24, 34, 12, 3, GOLD)}${rect(28, 12, 4, 3, '#8b1a1a')}${rect(28, 19, 4, 3, '#8b1a1a')}${rect(28, 26, 4, 3, '#8b1a1a')}<circle cx="13" cy="11" r="4" fill="${GOLD}"/><path d="M47 7a5 5 0 1 0 0 8a4 4 0 0 1 0-8z" fill="${GOLD}"/>`),
  // The winged lion of St Mark with the Gospel, on the red of the Serenissima.
  'h-venice': svg(
    `<rect width="60" height="40" fill="#c8102e"/><g fill="${GOLD}"><path d="M14 33V25q0-5 5-6l3-6q2-4 6-3q5 0 6 5l3 2h8q3 0 3 3v14h-4v-8h-4v8h-4v-8h-9v8h-4v-8h-5v8z"/><path d="M26 16q-6-11-14-10q6 2 8 10zM28 15q-2-11-8-12q8 0 11 11z"/><circle cx="29" cy="12" r="5.5" fill="none" stroke="${GOLD}" stroke-width=".7"/></g>${rect(10, 29, 9, 6, '#fff')}${rect(10, 31.5, 9, 0.8, '#c8102e')}`,
  ),
  'h-hanse': svg(bands('#d4181f', '#ffffff')),
  // The tamga of the Jochids on gold.
  'h-golden-horde': svg(`<rect width="60" height="40" fill="#d4a017"/>${ring(30, 14, 6, '#a31515', 2.2)}${rect(28.9, 20, 2.2, 14, '#a31515')}<path d="M20 22q10 6 20 0" fill="none" stroke="#a31515" stroke-width="2.2"/>${rect(19, 8, 2.2, 14, '#a31515')}${rect(38.8, 8, 2.2, 14, '#a31515')}`),
});

// --- fantasy colonies: Mars and Moon ---------------------------------------
const gear = (cx: number, cy: number, r: number, fill: string, hole: string) =>
  `${Array.from({ length: 8 }, (_, i) => `<rect x="${cx - r * 0.18}" y="${cy - r}" width="${r * 0.36}" height="${r * 0.55}" fill="${fill}" transform="rotate(${i * 45} ${cx} ${cy})"/>`).join('')}<circle cx="${cx}" cy="${cy}" r="${r * 0.75}" fill="${fill}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.32}" fill="${hole}"/>`;
const volcano = (cx: number, cy: number, r: number, fill: string, lava: string) =>
  `<path d="M${cx - r} ${cy + r * 0.7}L${cx - r * 0.25} ${cy - r * 0.5}h${r * 0.5}L${cx + r} ${cy + r * 0.7}z" fill="${fill}"/><path d="M${cx - r * 0.25} ${cy - r * 0.5}q${r * 0.25} ${r * 0.3} ${r * 0.5} 0q${r * 0.1} ${-r * 0.5} ${-r * 0.25} ${-r * 0.9}q${-r * 0.35} ${r * 0.4} ${-r * 0.25} ${r * 0.9}z" fill="${lava}"/>`;
const crescent = (cx: number, cy: number, r: number, fill: string, bg: string) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/><circle cx="${cx + r * 0.4}" cy="${cy - r * 0.1}" r="${r * 0.85}" fill="${bg}"/>`;
const crater = (cx: number, cy: number, r: number, fill: string, _bg: string) => `${ring(cx, cy, r, fill, r * 0.2)}<circle cx="${cx - r * 0.2}" cy="${cy + r * 0.15}" r="${r * 0.4}" fill="${fill}"/><circle cx="${cx + r * 0.3}" cy="${cy - r * 0.3}" r="${r * 0.22}" fill="${fill}"/>`;
type Emblem = 'gear' | 'star' | 'volcano' | 'crescent' | 'crater';
/** layout: 0 centre band, 1 vertical thirds, 2 diagonal, 3 canton, 4 border. */
const colony = (layout: number, a: string, b: string, c: string, emblem: Emblem) => {
  const [x, y, r] = layout === 3 ? [15, 11, 7.5] : [30, 20, layout === 0 ? 7 : 9];
  // In a canton the emblem sits on colour b, so it takes the field's colour to stay readable.
  if (layout === 3) c = a;
  const mark = { gear: gear(x, y, r, c, layout === 0 ? b : a), star: star(x, y, r * 1.05, c), volcano: volcano(x, y, r, c, '#ff6a2b'), crescent: crescent(x, y, r, c, layout === 0 ? b : layout === 3 ? b : a), crater: crater(x, y, r, c, a) }[emblem];
  const field = [
    `${rect(0, 0, 60, 40, a)}${rect(0, 13, 60, 14, b)}`,
    `${rect(0, 0, 60, 40, a)}${rect(20, 0, 20, 40, b)}`,
    `${rect(0, 0, 60, 40, a)}<path d="M0 40L60 0V40z" fill="${b}"/>`,
    `${rect(0, 0, 60, 40, a)}${rect(0, 0, 30, 22, b)}`,
    `${rect(0, 0, 60, 40, b)}${rect(4, 4, 52, 32, a)}`,
  ][layout];
  return svg(field + mark);
};
const MARS = { rust: '#b7410e', ochre: '#cc7722', sand: '#e8c39e', white: '#ffffff', dark: '#6b2d0e' };
const MOON = { grey: '#8a8f98', silver: '#c9ced6', navy: '#14213d', blue: '#1d3557', white: '#e8ecf1' };
const { rust, ochre, sand, white, dark } = MARS;
const { grey, silver, navy, blue } = MOON;
Object.assign(historic, {
  'f-tharsis': colony(2, rust, sand, dark, 'volcano'),
  'f-elysium': colony(0, ochre, white, rust, 'volcano'),
  'f-arabia': colony(1, '#d9a066', sand, dark, 'crescent'),
  'f-noachis': colony(4, '#8c3b17', sand, white, 'crater'),
  'f-syrtis-major': colony(0, '#5a2a14', ochre, white, 'gear'),
  'f-terra-cimmeria': colony(3, '#a0522d', white, rust, 'star'),
  'f-terra-sirenum': colony(2, '#c1440e', sand, white, 'star'),
  'f-meridiani': colony(1, ochre, dark, white, 'star'),
  'f-chryse': colony(4, '#e0a050', '#8c3b17', white, 'gear'),
  'f-amazonis': colony(3, '#9c3d1b', sand, white, 'star'),
  'f-promethei': colony(0, '#e8d5c0', rust, white, 'crater'),
  'f-aeolis': colony(1, rust, ochre, white, 'volcano'),
  'f-tempe': colony(2, '#d08a4a', white, dark, 'gear'),
  'f-hesperia': colony(4, '#7a3414', sand, ochre, 'gear'),
  'f-tycho': colony(0, grey, navy, silver, 'crater'),
  'f-kopernikus': colony(1, silver, blue, white, 'crescent'),
  'f-kepler': colony(2, navy, silver, white, 'star'),
  'f-aristarchus': colony(4, '#e8ecf1', navy, navy, 'crater'),
  'f-plato': colony(3, '#4a5568', silver, navy, 'crescent'),
  'f-clavius': colony(0, blue, grey, white, 'crater'),
  'f-fra-mauro': colony(1, grey, white, navy, 'star'),
  'f-descartes': colony(2, silver, navy, white, 'crescent'),
  'f-grimaldi': colony(4, '#2d3748', '#e2e8f0', silver, 'crater'),
  'f-langrenus': colony(3, navy, grey, white, 'crescent'),
  'f-petavius': colony(0, '#a0a7b3', blue, white, 'gear'),
  'f-taurus-littrow': colony(1, blue, silver, white, 'star'),
});

if (verginaSun?.includes('<svg')) {
  const inner = verginaSun.replace(/<\?xml[^>]*>/, '').replace(/<svg\b/, '<svg x="12" y="2" width="36" height="36"');
  historic['h-macedon'] = svg(`<rect width="60" height="40" fill="#1f3f8f"/>${inner}`);
}

/** Where the picture of a library flag is, or undefined for an id the library does not have. */
export const flagUrl = (id: string): string | undefined =>
  (id === 'h-macedon' ? undefined : (wikimedia[`/src/assets/flags/${id}.svg`] ?? wikimedia[`/src/assets/flags/${id}.webp`])) ?? historic[id] ?? modern[`/node_modules/flag-icons/flags/4x3/${id}.svg`];

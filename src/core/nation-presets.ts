import { DEFAULT_NATION, MAX_NAME, type NationProfile } from './nation';

/**
 * A ready-made nation for the editor: a state of today, a historic empire, an ancient state or a fantasy colony.
 * Picking one fills in name, colours, flag and doctrine; everything stays editable.
 * The flag's picture belongs to the renderer (`src/render/flag.ts`); here it is only an id.
 */
export interface NationPreset {
  /** ISO 3166 alpha-2 code for a state, `h-...` for an empire, `f-...` for a colony. Also the id of its flag. */
  id: string;
  name: string;
  category: 'modern' | 'historic' | 'ancient' | 'fantasy';
  /** Territory and border colour. */
  primary: string;
  secondary: string;
  doctrine: string;
}

type Row = [id: string, name: string, primary: string, secondary?: string, doctrine?: string];

// Names match the spawn catalogue of the maps, so AI nations find their flag by name.
// prettier-ignore
const MODERN: Row[] = [
  ['de', 'Deutschland', '#3c3c3c', '#ffce00', 'industry'], ['at', 'Österreich', '#c8102e', '#ffffff', 'fortress'], ['ch', 'Schweiz', '#d52b1e', '#ffffff', 'fortress'],
  ['fr', 'Frankreich', '#0055a4', '#ffffff', 'expansion'], ['it', 'Italien', '#008c45', '#ffffff', 'navy'], ['gb', 'Vereinigtes Königreich', '#012169', '#c8102e', 'navy'],
  ['us', 'USA', '#3c3b6e', '#ffffff', 'airpower'], ['cn', 'China', '#de2910', '#ffde00', 'industry'], ['ru', 'Russland', '#0039a6', '#ffffff', 'missile'],
  ['tr', 'Türkei', '#e30a17', '#ffffff', 'fortress'], ['br', 'Brasilien', '#009c3b', '#ffdf00', 'expansion'], ['jp', 'Japan', '#bc002d', '#ffffff', 'navy'],
  ['es', 'Spanien', '#aa151b', '#f1bf00', 'navy'], ['pl', 'Polen', '#dc143c', '#ffffff', 'fortress'], ['ua', 'Ukraine', '#0057b7', '#ffd700', 'fortress'], ['se', 'Schweden', '#006aa7', '#fecc00', 'industry'],
  ['pt', 'Portugal', '#046a38', '#da291c', 'navy'], ['ie', 'Irland', '#169b62', '#ff883e', 'trade'], ['nl', 'Niederlande', '#f36c21', '#21468b', 'trade'], ['be', 'Belgien', '#fdda24', '#000000', 'trade'],
  ['cz', 'Tschechien', '#11457e', '#d7141a', 'industry'], ['hu', 'Ungarn', '#477050', '#ce2939', 'expansion'], ['ro', 'Rumänien', '#002b7f', '#fcd116', 'expansion'], ['bg', 'Bulgarien', '#00966e', '#d62612', 'fortress'],
  ['gr', 'Griechenland', '#0d5eaf', '#ffffff', 'navy'], ['rs', 'Serbien', '#c6363c', '#0c4076', 'fortress'], ['hr', 'Kroatien', '#171796', '#ff0000', 'navy'], ['no', 'Norwegen', '#ba0c2f', '#00205b', 'navy'],
  ['fi', 'Finnland', '#003580', '#ffffff', 'fortress'], ['dk', 'Dänemark', '#c60c30', '#ffffff', 'navy'], ['by', 'Belarus', '#ce1720', '#007c30', 'fortress'], ['lt', 'Litauen', '#fdb913', '#006a44', 'fortress'],
  ['lv', 'Lettland', '#9e3039', '#ffffff', 'fortress'], ['ee', 'Estland', '#0072ce', '#000000', 'fortress'], ['sk', 'Slowakei', '#0b4ea2', '#ee1c25', 'industry'], ['is', 'Island', '#02529c', '#dc1e35', 'navy'],
  ['ba', 'Bosnien', '#002395', '#fecb00', 'fortress'], ['al', 'Albanien', '#e41e20', '#000000', 'fortress'], ['mk', 'Nordmazedonien', '#d20000', '#ffe600', 'fortress'], ['me', 'Montenegro', '#c40308', '#d3ae3b', 'navy'],
  ['xk', 'Kosovo', '#244aa5', '#d0a650', 'fortress'], ['si', 'Slowenien', '#005da4', '#ed1c24', 'industry'], ['md', 'Moldau', '#0046ae', '#ffd200', 'trade'],
  ['in', 'Indien', '#ff9933', '#138808', 'expansion'], ['mn', 'Mongolei', '#c4272f', '#015197', 'expansion'], ['kz', 'Kasachstan', '#00afca', '#fec50c', 'expansion'], ['ir', 'Iran', '#239f40', '#da0000', 'missile'],
  ['sa', 'Saudi-Arabien', '#006c35', '#ffffff', 'trade'], ['pk', 'Pakistan', '#01411c', '#ffffff', 'missile'], ['id', 'Indonesien', '#ce1126', '#ffffff', 'navy'], ['th', 'Thailand', '#2d2a4a', '#a51931', 'trade'],
  ['kr', 'Südkorea', '#0047a0', '#cd2e3a', 'industry'], ['kp', 'Nordkorea', '#ed1c27', '#024fa2', 'missile'], ['iq', 'Irak', '#007a3d', '#ce1126', 'expansion'], ['af', 'Afghanistan', '#000000', '#d32011', 'fortress'],
  ['vn', 'Vietnam', '#da251d', '#ffff00', 'expansion'], ['ph', 'Philippinen', '#0038a8', '#ce1126', 'navy'], ['mm', 'Myanmar', '#fecb00', '#34b233', 'fortress'], ['bd', 'Bangladesch', '#006a4e', '#f42a41', 'expansion'],
  ['uz', 'Usbekistan', '#0099b5', '#1eb53a', 'expansion'], ['my', 'Malaysia', '#010066', '#cc0001', 'trade'], ['il', 'Israel', '#0038b8', '#ffffff', 'airpower'], ['sy', 'Syrien', '#007a3d', '#ce1126', 'fortress'],
  ['np', 'Nepal', '#dc143c', '#003893', 'fortress'], ['lk', 'Sri Lanka', '#8d153a', '#ffbe29', 'trade'],
  ['eg', 'Ägypten', '#c8a951', '#ce1126', 'trade'], ['ng', 'Nigeria', '#008751', '#ffffff', 'expansion'], ['za', 'Südafrika', '#007a4d', '#ffb612', 'industry'], ['et', 'Äthiopien', '#078930', '#fcdd09', 'expansion'],
  ['cd', 'DR Kongo', '#007fff', '#f7d618', 'expansion'], ['dz', 'Algerien', '#006233', '#d21034', 'fortress'], ['ma', 'Marokko', '#c1272d', '#006233', 'trade'], ['ke', 'Kenia', '#922529', '#008c51', 'trade'],
  ['tz', 'Tansania', '#1eb53a', '#00a3dd', 'expansion'], ['ao', 'Angola', '#cc092f', '#000000', 'expansion'], ['sd', 'Sudan', '#007229', '#d21034', 'fortress'], ['ly', 'Libyen', '#239e46', '#e70013', 'fortress'],
  ['ml', 'Mali', '#14b53a', '#fcd116', 'trade'], ['gh', 'Ghana', '#006b3f', '#fcd116', 'trade'], ['mg', 'Madagaskar', '#007e3a', '#fc3d32', 'navy'], ['sn', 'Senegal', '#00853f', '#fdef42', 'trade'],
  ['ca', 'Kanada', '#d80621', '#ffffff', 'trade'], ['mx', 'Mexiko', '#006847', '#ce1126', 'trade'], ['ar', 'Argentinien', '#74acdf', '#ffffff', 'expansion'], ['co', 'Kolumbien', '#fcd116', '#003893', 'expansion'],
  ['pe', 'Peru', '#d91023', '#ffffff', 'expansion'], ['cl', 'Chile', '#0039a6', '#d52b1e', 'trade'], ['ve', 'Venezuela', '#ffcc00', '#00247d', 'industry'], ['cu', 'Kuba', '#002a8f', '#cf142b', 'fortress'],
  ['bo', 'Bolivien', '#007934', '#f9e300', 'fortress'], ['ec', 'Ecuador', '#ffdd00', '#034ea2', 'trade'], ['py', 'Paraguay', '#d52b1e', '#0038a8', 'expansion'], ['uy', 'Uruguay', '#0038a8', '#fcd116', 'trade'],
  ['gt', 'Guatemala', '#4997d0', '#ffffff', 'expansion'], ['ni', 'Nicaragua', '#0067c6', '#ffffff', 'fortress'], ['pa', 'Panama', '#005293', '#d21034', 'trade'], ['do', 'Dominikanische Republik', '#002d62', '#ce1126', 'trade'],
  ['gl', 'Grönland', '#d00c33', '#ffffff', 'navy'], ['au', 'Australien', '#00008b', '#ffffff', 'airpower'], ['nz', 'Neuseeland', '#00247d', '#cc142b', 'navy'], ['pg', 'Papua-Neuguinea', '#ce1126', '#fcd116', 'expansion'],
];

// prettier-ignore
const HISTORIC: Row[] = [
  ['h-austria-hungary', 'Österreich-Ungarn', '#b8860b', '#c8102e', 'fortress'],
  ['h-rome', 'Römisches Reich', '#8b0000', '#d4af37', 'expansion'],
  ['h-byzantium', 'Byzantinisches Reich', '#6a0dad', '#ffd700', 'fortress'],
  ['h-german-empire', 'Deutsches Kaiserreich', '#2b2b2b', '#dd0000', 'industry'],
  ['h-prussia', 'Preußen', '#1c2a44', '#ffffff', 'fortress'],
  ['h-ottoman', 'Osmanisches Reich', '#a01020', '#ffffff', 'expansion'],
  ['h-ussr', 'Sowjetunion', '#cc0000', '#ffd700', 'missile'],
  ['h-british-empire', 'Britisches Weltreich', '#9c1b30', '#012169', 'navy'],
  ['h-hre', 'Heiliges Römisches Reich', '#d9a400', '#000000', 'fortress'],
  ['h-macedon', 'Makedonien', '#1f4fa3', '#ffd700', 'expansion'],
  ['h-carthage', 'Karthago', '#5b2a86', '#f5f0e1', 'navy'],
  ['h-mongol', 'Mongolisches Reich', '#2a6fb0', '#f2c230', 'expansion'],
  ['h-yugoslavia', 'Jugoslawien', '#003893', '#de0000', 'industry'],
  ['h-kalmar', 'Kalmarer Union', '#e8b400', '#c8102e', 'navy'],
  ['h-habsburg', 'Habsburgermonarchie', '#1a1a1a', '#f2c230', 'fortress'],
  ['h-russia-empire', 'Russisches Kaiserreich', '#1a1a1a', '#f2c230', 'expansion'],
  ['h-italy-kingdom', 'Königreich Italien', '#1f8a3c', '#ce2b37', 'industry'],
  ['h-japan-empire', 'Japanisches Kaiserreich', '#bc002d', '#ffffff', 'navy'],
  ['h-korea-empire', 'Koreanisches Kaiserreich', '#cd2e3a', '#0047a0', 'fortress'],
  ['h-qing', 'Qing-Dynastie', '#f2c230', '#1f4fa3', 'expansion'],
  ['h-qajar', 'Persien (Kadscharen)', '#239f40', '#da0000', 'expansion'],
  ['h-jerusalem', 'Königreich Jerusalem', '#e8e2cf', '#d4af37', 'fortress'],
  ['h-goryeo', 'Goryeo', '#c0392b', '#f2c230', 'fortress'],
  ['h-german-colonies', 'Deutsche Kolonien', '#2b2b2b', '#dd0000', 'navy'],
  ['h-pirates', 'Piraten', '#1a1a1a', '#ffffff', 'navy'],
];

// Ancient states had no flags; these are their standards and emblem colours.
// prettier-ignore
const ANCIENT: Row[] = [
  ['h-egypt', 'Altes Ägypten', '#1e4fa0', '#d4af37', 'industry'],
  ['h-assyria', 'Assyrien', '#7a1f2b', '#d4af37', 'expansion'],
  ['h-hittites', 'Hethiterreich', '#8c2f1b', '#f2c230', 'fortress'],
  ['h-achaemenid', 'Achämenidenreich', '#1b2f6b', '#f2c230', 'trade'],
  ['h-han', 'Han-Dynastie', '#c4161c', '#f2c230', 'industry'],
  ['h-maurya', 'Maurya-Reich', '#d9731a', '#1a237e', 'expansion'],
  ['h-inca', 'Inkareich', '#c0392b', '#f2c230', 'industry'],
  ['h-aztec', 'Aztekenreich', '#1f9e9a', '#8b2500', 'expansion'],
  ['h-maya', 'Maya', '#2e7d32', '#f2c230', 'trade'],
  ['h-mali', 'Reich von Mali', '#d9a400', '#7a3b12', 'trade'],
  ['h-aksum', 'Aksum', '#8b1a1a', '#d4af37', 'navy'],
  ['h-venice', 'Republik Venedig', '#c8102e', '#d4af37', 'trade'],
  ['h-hanse', 'Hanse', '#d4181f', '#ffffff', 'navy'],
  ['h-golden-horde', 'Goldene Horde', '#d4a017', '#a31515', 'expansion'],
];

// Colony banners of the fantasy maps; names match `PLANET_SITES` so the AI nations find them.
// prettier-ignore
const FANTASY: Row[] = [
  ['f-tharsis', 'Tharsis', '#b7410e', '#f4e3d0', 'missile'], ['f-elysium', 'Elysium', '#cc7722', '#ffffff', 'airpower'], ['f-arabia', 'Arabia', '#d9a066', '#6b2d0e', 'trade'],
  ['f-noachis', 'Noachis', '#8c3b17', '#e8c39e', 'fortress'], ['f-syrtis-major', 'Syrtis Major', '#5a2a14', '#cc7722', 'industry'], ['f-terra-cimmeria', 'Terra Cimmeria', '#a0522d', '#ffffff', 'expansion'],
  ['f-terra-sirenum', 'Terra Sirenum', '#c1440e', '#e8c39e', 'expansion'], ['f-meridiani', 'Meridiani', '#cc7722', '#6b2d0e', 'trade'], ['f-chryse', 'Chryse', '#e0a050', '#8c3b17', 'industry'],
  ['f-amazonis', 'Amazonis', '#9c3d1b', '#f4e3d0', 'airpower'], ['f-promethei', 'Promethei', '#e8d5c0', '#b7410e', 'fortress'], ['f-aeolis', 'Aeolis', '#b7410e', '#cc7722', 'missile'],
  ['f-tempe', 'Tempe', '#d08a4a', '#ffffff', 'trade'], ['f-hesperia', 'Hesperia', '#7a3414', '#e8c39e', 'industry'],
  ['f-tycho', 'Tycho', '#8a8f98', '#14213d', 'missile'], ['f-kopernikus', 'Kopernikus', '#c9ced6', '#1d3557', 'industry'], ['f-kepler', 'Kepler', '#14213d', '#c9ced6', 'airpower'],
  ['f-aristarchus', 'Aristarchus', '#e8ecf1', '#14213d', 'trade'], ['f-plato', 'Plato', '#4a5568', '#c9ced6', 'fortress'], ['f-clavius', 'Clavius', '#1d3557', '#8a8f98', 'fortress'],
  ['f-fra-mauro', 'Fra Mauro', '#8a8f98', '#ffffff', 'expansion'], ['f-descartes', 'Descartes', '#c9ced6', '#14213d', 'airpower'], ['f-grimaldi', 'Grimaldi', '#2d3748', '#e2e8f0', 'missile'],
  ['f-langrenus', 'Langrenus', '#14213d', '#8a8f98', 'expansion'], ['f-petavius', 'Petavius', '#a0a7b3', '#1d3557', 'industry'], ['f-taurus-littrow', 'Taurus-Littrow', '#1d3557', '#e2e8f0', 'trade'],
];

const preset = (category: NationPreset['category']) => ([id, name, primary, secondary = '#ffffff', doctrine = 'industry']: Row): NationPreset => ({ id, name, category, primary, secondary, doctrine });

export const NATION_PRESETS: NationPreset[] = [...MODERN.map(preset('modern')), ...HISTORIC.map(preset('historic')), ...ANCIENT.map(preset('ancient')), ...FANTASY.map(preset('fantasy'))];

const byName = new Map(NATION_PRESETS.map((p) => [p.name, p]));
/** The flag a faction of this name flies: the real state's, if it is named after one. */
export const flagFor = (name: string): string | undefined => byName.get(name)?.id;

/** The profile a preset stands for. `ruler` and anything else the player has set stays theirs. */
export function applyPreset(p: NationPreset, current: NationProfile = DEFAULT_NATION): NationProfile {
  return {
    ...current,
    name: p.name.slice(0, MAX_NAME),
    primary: p.primary,
    secondary: p.secondary,
    doctrine: p.doctrine,
    flag: { layout: 'triH', colors: [p.primary, p.secondary, p.primary], emblem: 'none', emblemColor: p.secondary, preset: p.id },
  };
}

import { DEFAULT_NATION, MAX_NAME, type NationProfile } from './nation';

/**
 * A ready-made nation for the editor: a state of today, a historic empire, an ancient state or a fantasy colony.
 * Picking one fills in name, colours, flag and doctrine; everything stays editable.
 * The flag's picture belongs to the renderer (`src/render/flag.ts`); here it is only an id.
 */
export interface NationPreset {
  /** ISO 3166 alpha-2 code for a state, `r-...` for a region, `h-...` for an empire, `f-...` for a colony. Also the id of its flag. */
  id: string;
  name: string;
  category: 'modern' | 'region' | 'historic' | 'ancient' | 'fantasy';
  /** Territory and border colour. */
  primary: string;
  secondary: string;
  doctrine: string;
  /** When a historic or ancient state existed (negative: BC). */
  years?: [from: number, to: number];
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
  ['lu', 'Luxemburg', '#00a1de', '#ed2939', 'trade'], ['li', 'Liechtenstein', '#002b7f', '#ce1126', 'trade'], ['mc', 'Monaco', '#ce1126', '#ffffff', 'trade'], ['ad', 'Andorra', '#10069f', '#fedd00', 'fortress'],
  ['sm', 'San Marino', '#5eb6e4', '#ffffff', 'fortress'], ['va', 'Vatikanstadt', '#ffe000', '#ffffff', 'fortress'], ['mt', 'Malta', '#cf142b', '#ffffff', 'navy'], ['cy', 'Zypern', '#d57800', '#4e5b31', 'navy'],
  ['ge', 'Georgien', '#da291c', '#ffffff', 'fortress'], ['am', 'Armenien', '#d90012', '#f2a800', 'fortress'], ['az', 'Aserbaidschan', '#0092bc', '#e4002b', 'industry'], ['tm', 'Turkmenistan', '#00843d', '#d22630', 'industry'],
  ['kg', 'Kirgisistan', '#e8112d', '#ffef00', 'expansion'], ['tj', 'Tadschikistan', '#006600', '#cc0000', 'fortress'], ['kh', 'Kambodscha', '#032ea1', '#e00025', 'expansion'], ['la', 'Laos', '#002868', '#ce1126', 'fortress'],
  ['sg', 'Singapur', '#ef3340', '#ffffff', 'trade'], ['bn', 'Brunei', '#f7e017', '#000000', 'trade'], ['tl', 'Osttimor', '#dc241f', '#ffc726', 'expansion'], ['bt', 'Bhutan', '#ff4e12', '#ffd520', 'fortress'],
  ['mv', 'Malediven', '#d21034', '#007e3a', 'navy'], ['tw', 'Taiwan', '#000095', '#fe0000', 'missile'], ['ae', 'Vereinigte Arabische Emirate', '#00732f', '#ff0000', 'airpower'], ['qa', 'Katar', '#8a1538', '#ffffff', 'trade'],
  ['bh', 'Bahrain', '#ce1126', '#ffffff', 'trade'], ['kw', 'Kuwait', '#007a3d', '#ce1126', 'trade'], ['om', 'Oman', '#db161b', '#008000', 'navy'], ['ye', 'Jemen', '#ce1126', '#000000', 'missile'],
  ['jo', 'Jordanien', '#007a3d', '#ce1126', 'fortress'], ['lb', 'Libanon', '#ee161f', '#00a651', 'trade'], ['ps', 'Palästina', '#149954', '#e4312b', 'fortress'], ['tn', 'Tunesien', '#e70013', '#ffffff', 'trade'],
  ['ss', 'Südsudan', '#078930', '#0f47af', 'expansion'], ['so', 'Somalia', '#4189dd', '#ffffff', 'navy'], ['dj', 'Dschibuti', '#6ab2e7', '#12ad2b', 'navy'], ['er', 'Eritrea', '#12ad2b', '#4189dd', 'fortress'],
  ['ug', 'Uganda', '#fcdc04', '#d90000', 'expansion'], ['rw', 'Ruanda', '#00a1de', '#fad201', 'expansion'], ['bi', 'Burundi', '#18b637', '#cf0921', 'expansion'], ['zm', 'Sambia', '#198a00', '#ef7d00', 'industry'],
  ['zw', 'Simbabwe', '#006400', '#ffd200', 'expansion'], ['mz', 'Mosambik', '#007168', '#fce100', 'navy'], ['mw', 'Malawi', '#ce1126', '#339e35', 'expansion'], ['bw', 'Botswana', '#75aadb', '#000000', 'trade'],
  ['na', 'Namibia', '#003580', '#d21034', 'industry'], ['ls', 'Lesotho', '#00209f', '#009543', 'fortress'], ['sz', 'Eswatini', '#3e5eb9', '#ffd900', 'fortress'], ['cg', 'Republik Kongo', '#009543', '#fbde4a', 'expansion'],
  ['ga', 'Gabun', '#009e60', '#fcd116', 'industry'], ['gq', 'Äquatorialguinea', '#3e9a00', '#e32118', 'industry'], ['cm', 'Kamerun', '#007a5e', '#ce1126', 'expansion'], ['cf', 'Zentralafrika', '#003082', '#ffce00', 'expansion'],
  ['td', 'Tschad', '#002664', '#fecb00', 'expansion'], ['ne', 'Niger', '#e05206', '#0db02b', 'expansion'], ['bf', 'Burkina Faso', '#ef2b2d', '#009e49', 'expansion'], ['ci', 'Elfenbeinküste', '#f77f00', '#009e60', 'trade'],
  ['lr', 'Liberia', '#bf0a30', '#002868', 'navy'], ['sl', 'Sierra Leone', '#1eb53a', '#0072c6', 'navy'], ['gn', 'Guinea', '#ce1126', '#fcd116', 'industry'], ['gw', 'Guinea-Bissau', '#ce1126', '#fcd116', 'expansion'],
  ['gm', 'Gambia', '#0c1c8c', '#ce1126', 'trade'], ['mr', 'Mauretanien', '#00a95c', '#ffd700', 'expansion'], ['cv', 'Kap Verde', '#003893', '#cf2027', 'navy'], ['st', 'São Tomé und Príncipe', '#12ad2b', '#ffce00', 'navy'],
  ['km', 'Komoren', '#3a75c4', '#3d8e33', 'navy'], ['mu', 'Mauritius', '#ea2839', '#1a206d', 'trade'], ['sc', 'Seychellen', '#003d88', '#fcd955', 'navy'], ['bj', 'Benin', '#008751', '#fcd116', 'trade'],
  ['tg', 'Togo', '#006a4e', '#ffce00', 'trade'], ['eh', 'Westsahara', '#007a3d', '#c4111b', 'fortress'], ['hn', 'Honduras', '#00bce4', '#ffffff', 'expansion'], ['sv', 'El Salvador', '#0047ab', '#ffffff', 'industry'],
  ['cr', 'Costa Rica', '#002b7f', '#ce1126', 'trade'], ['bz', 'Belize', '#171696', '#d90f19', 'navy'], ['jm', 'Jamaika', '#009b3a', '#fed100', 'navy'], ['ht', 'Haiti', '#00209f', '#d21034', 'fortress'],
  ['bs', 'Bahamas', '#00778b', '#ffc72c', 'navy'], ['bb', 'Barbados', '#00267f', '#ffc726', 'trade'], ['tt', 'Trinidad und Tobago', '#da1a35', '#000000', 'industry'], ['ag', 'Antigua und Barbuda', '#ce1126', '#fcd116', 'navy'],
  ['dm', 'Dominica', '#006b3f', '#fcd116', 'navy'], ['gd', 'Grenada', '#ce1126', '#fcd116', 'navy'], ['lc', 'St. Lucia', '#65cfff', '#fcd116', 'navy'], ['vc', 'St. Vincent und die Grenadinen', '#009e60', '#fcd116', 'navy'],
  ['kn', 'St. Kitts und Nevis', '#009e49', '#ce1126', 'navy'], ['gy', 'Guyana', '#009e49', '#fcd116', 'expansion'], ['sr', 'Suriname', '#377e3f', '#b40a2d', 'expansion'], ['fj', 'Fidschi', '#68bfe5', '#002868', 'navy'],
  ['sb', 'Salomonen', '#0051ba', '#215b33', 'navy'], ['vu', 'Vanuatu', '#009543', '#d21034', 'navy'], ['ws', 'Samoa', '#ce1126', '#002b7f', 'navy'], ['to', 'Tonga', '#c10000', '#ffffff', 'navy'],
  ['ki', 'Kiribati', '#ce1126', '#003f87', 'navy'], ['tv', 'Tuvalu', '#5b97b1', '#fedd00', 'navy'], ['nr', 'Nauru', '#002b7f', '#ffc61e', 'trade'], ['pw', 'Palau', '#4aadd6', '#ffde00', 'navy'],
  ['fm', 'Mikronesien', '#75b2dd', '#ffffff', 'navy'], ['mh', 'Marshallinseln', '#003893', '#dd7500', 'navy'], ['fo', 'Färöer', '#0065bd', '#ed2939', 'navy'], ['pr', 'Puerto Rico', '#ed0000', '#0050f0', 'navy'],
  ['nc', 'Neukaledonien', '#0035ad', '#ed4135', 'industry'], ['hk', 'Hongkong', '#de2910', '#ffffff', 'trade'], ['aq', 'Antarktis', '#3a7dce', '#ffffff', 'expansion'], ['eu', 'Europäische Union', '#003399', '#ffcc00', 'trade'],
];

// prettier-ignore
const HISTORIC: Row[] = [
  ['h-austria-hungary', 'Österreich-Ungarn', '#b8860b', '#c8102e', 'fortress'],
  ['h-byzantium', 'Byzantinisches Reich', '#6a0dad', '#ffd700', 'fortress'],
  ['h-german-empire', 'Deutsches Kaiserreich', '#2b2b2b', '#dd0000', 'industry'],
  ['h-german-reich', 'Deutsches Reich', '#8f1a1a', '#1a1a1a', 'industry'],
  ['h-prussia', 'Preußen', '#1c2a44', '#ffffff', 'fortress'],
  ['h-ottoman', 'Osmanisches Reich', '#a01020', '#ffffff', 'expansion'],
  ['h-ussr', 'Sowjetunion', '#cc0000', '#ffd700', 'missile'],
  ['h-british-empire', 'Britisches Weltreich', '#9c1b30', '#012169', 'navy'],
  ['h-hre', 'Heiliges Römisches Reich', '#d9a400', '#000000', 'fortress'],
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
  ['h-venice', 'Republik Venedig', '#c8102e', '#d4af37', 'trade'],
  ['h-hanse', 'Hanse', '#d4181f', '#ffffff', 'navy'],
  ['h-golden-horde', 'Goldene Horde', '#d4a017', '#a31515', 'expansion'],
  // A nation without a file in src/assets/flags stays out of the library until its flag is there (docs/konzept-flaggen.md).
  ['h-france-kingdom', 'Königreich Frankreich', '#1f3a93', '#f2c230', 'expansion'],
  ['h-france-empire', 'Erstes Französisches Kaiserreich', '#0055a4', '#ef4135', 'expansion'],
  ['h-spain-empire', 'Spanisches Weltreich', '#b3202a', '#f2c230', 'navy'],
  ['h-portugal-kingdom', 'Königreich Portugal', '#2a52a3', '#ffffff', 'navy'],
  ['h-brazil-empire', 'Kaiserreich Brasilien', '#0b7a3b', '#f2c230', 'expansion'],
  ['h-mexico-empire', 'Kaiserreich Mexiko', '#0a6b45', '#c8102e', 'expansion'],
  ['h-poland-lithuania', 'Polen-Litauen', '#c22b3a', '#ffffff', 'expansion'],
  ['h-ddr', 'DDR', '#c23b22', '#ffcc00', 'industry'],
  ['h-hungary-kingdom', 'Königreich Ungarn', '#477050', '#cd2a3e', 'fortress'],
  ['h-china-republic', 'Republik China (1912)', '#df1b12', '#ffb600', 'expansion'],
  ['h-mughal', 'Mogulreich', '#1c7a43', '#f2c230', 'expansion'],
  ['h-maratha', 'Marathenreich', '#ff7f1f', '#a8480a', 'expansion'],
  ['h-british-raj', 'Britisch-Indien', '#c8102e', '#012169', 'trade'],
  ['h-safavid', 'Safawidenreich', '#0f7a3f', '#f2c230', 'fortress'],
  ['h-timurid', 'Timuridenreich', '#5c6b73', '#c23b22', 'expansion'],
  ['h-mamluk', 'Mamluken-Sultanat', '#e0b020', '#ffffff', 'fortress'],
  ['h-ayyubid', 'Ayyubiden', '#f2d13d', '#8a1c1c', 'fortress'],
  ['h-teutonic', 'Deutscher Orden', '#d9d9d9', '#1a1a1a', 'fortress'],
  ['h-malta-order', 'Johanniterorden', '#a8142a', '#ffffff', 'navy'],
  ['h-genoa', 'Republik Genua', '#ce1124', '#ffffff', 'navy'],
  ['h-papal', 'Kirchenstaat', '#f2d13d', '#ffffff', 'trade'],
  ['h-two-sicilies', 'Königreich beider Sizilien', '#c9c4b4', '#b3202a', 'navy'],
  ['h-tuscany', 'Großherzogtum Toskana', '#b3202a', '#ffffff', 'trade'],
  ['h-scotland', 'Schottland', '#0065bd', '#ffffff', 'fortress'],
  ['h-england', 'England', '#ce1124', '#ffffff', 'navy'],
  ['h-wales', 'Wales', '#00843d', '#d30731', 'fortress'],
  ['h-voc', 'Niederländische Ostindien-Kompanie', '#d1591f', '#21468b', 'trade'],
  ['h-eic', 'Britische Ostindien-Kompanie', '#b3202a', '#ffffff', 'trade'],
  ['h-dutch-republic', 'Republik der Vereinigten Niederlande', '#c8102e', '#21468b', 'trade'],
  ['h-cossacks', 'Kosaken-Hetmanat', '#a3152a', '#f2c230', 'expansion'],
  ['h-bavaria', 'Königreich Bayern', '#0098d4', '#ffffff', 'industry'],
  ['h-saxony', 'Königreich Sachsen', '#0b7a3b', '#ffffff', 'industry'],
  ['h-hannover', 'Königreich Hannover', '#e0b020', '#c8102e', 'industry'],
  ['h-granada', 'Emirat von Granada', '#a3152a', '#f2c230', 'fortress'],
  ['h-castile', 'Krone von Kastilien', '#a3152a', '#f2c230', 'expansion'],
  ['h-aragon', 'Krone Aragon', '#e0b020', '#da121a', 'navy'],
  ['h-ethiopia-empire', 'Kaiserreich Äthiopien', '#078930', '#fcdd09', 'fortress'],
  ['h-transvaal', 'Südafrikanische Republik', '#0b7a3b', '#c8102e', 'fortress'],
  ['h-orange', 'Oranje-Freistaat', '#ff7f1f', '#ffffff', 'expansion'],
  ['h-egypt-kingdom', 'Königreich Ägypten', '#006c35', '#ffffff', 'trade'],
  ['h-pahlavi', 'Kaiserreich Iran', '#239f40', '#da0000', 'airpower'],
  ['h-iraq-kingdom', 'Königreich Irak', '#1a1a1a', '#007a3d', 'industry'],
  ['h-siam', 'Königreich Siam', '#b3202a', '#ffffff', 'trade'],
  ['h-vietnam-nguyen', 'Dai Nam (Nguyen)', '#f2c230', '#c8102e', 'fortress'],
  ['h-joseon', 'Joseon', '#c60c30', '#003478', 'fortress'],
  ['h-tokugawa', 'Tokugawa-Shogunat', '#4a6b3a', '#ffffff', 'fortress'],
  ['h-ryukyu', 'Königreich Ryukyu', '#1f4fa3', '#c8102e', 'trade'],
  ['h-gran-colombia', 'Großkolumbien', '#f2c230', '#003893', 'expansion'],
  ['h-central-america', 'Zentralamerikanische Föderation', '#0067c6', '#ffffff', 'trade'],
  ['h-canada-dominion', 'Dominion Kanada', '#c8102e', '#012169', 'industry'],
  ['h-thirteen-colonies', 'Dreizehn Kolonien', '#b22234', '#3c3b6e', 'expansion'],
  ['h-ilkhanate', 'Ilchanat', '#e0b020', '#c8102e', 'expansion'],
  ['h-chagatai', 'Tschagatai-Khanat', '#6b7f8c', '#1f4fa3', 'expansion'],
  ['h-sassanid', 'Sassanidenreich', '#5b2a86', '#f2c230', 'fortress'],
  ['h-vikings', 'Wikinger', '#3a4a5a', '#ffffff', 'navy'],
  ['h-serbian-empire', 'Serbisches Kaiserreich', '#a3152a', '#f2c230', 'expansion'],
  ['h-bulgarian-empire', 'Zweites Bulgarisches Reich', '#7a1f2b', '#f2c230', 'expansion'],
  ['h-wallachia', 'Fürstentum Walachei', '#1f4fa3', '#f2c230', 'fortress'],
  ['h-moldavia', 'Fürstentum Moldau', '#a3152a', '#f2c230', 'fortress'],
  ['h-georgia-kingdom', 'Königreich Georgien', '#c8102e', '#ffffff', 'fortress'],
  ['h-cilicia', 'Königreich Kleinarmenien', '#d4a017', '#a3152a', 'fortress'],
  ['h-ashanti', 'Aschanti-Reich', '#0b7a3b', '#f2c230', 'trade'],
  ['h-benin', 'Königreich Benin (Edo)', '#a3152a', '#ffffff', 'trade'],
  ['h-zanzibar', 'Sultanat Sansibar', '#c8102e', '#0b7a3b', 'trade'],
  ['h-merina', 'Königreich Madagaskar', '#c8102e', '#ffffff', 'fortress'],
  ['h-latin-empire', 'Lateinisches Kaiserreich', '#a3152a', '#f2c230', 'fortress'],
  ['h-trebizond', 'Kaiserreich Trapezunt', '#c23b22', '#f2c230', 'trade'],
  ['h-sikh', 'Sikh-Reich', '#ff8c1a', '#1f4fa3', 'fortress'],
  ['h-durrani', 'Durrani-Reich', '#1a1a1a', '#ffffff', 'expansion'],
  ['h-vijayanagara', 'Vijayanagara-Reich', '#d1591f', '#f2c230', 'industry'],
  ['h-chola', 'Chola-Reich', '#a3152a', '#f2c230', 'navy'],
  ['h-mysore', 'Königreich Mysore', '#7a1f2b', '#f2c230', 'missile'],
  ['h-manchukuo', 'Mandschukuo', '#e0b020', '#c8102e', 'industry'],
  ['h-ezo', 'Republik Ezo', '#1f4fa3', '#c8102e', 'navy'],
  ['h-novgorod', 'Republik Nowgorod', '#1f4fa3', '#ffffff', 'trade'],
  ['h-moscow-tsardom', 'Zarentum Russland', '#a3152a', '#f2c230', 'expansion'],
  ['h-lithuania-grand', 'Großfürstentum Litauen', '#c8102e', '#ffffff', 'expansion'],
  ['h-crimean', 'Khanat der Krim', '#2a9ad6', '#f2c230', 'expansion'],
  ['h-almohad', 'Almohaden-Kalifat', '#8a1c1c', '#ffffff', 'expansion'],
  ['h-morocco-old', 'Sultanat Marokko', '#b3202a', '#0b7a3b', 'fortress'],
  ['h-tunis', 'Beylik Tunis', '#c8102e', '#0b7a3b', 'navy'],
  ['h-algiers', 'Regentschaft Algier', '#0b7a3b', '#c8102e', 'navy'],
  ['h-kongo', 'Kongo-Freistaat', '#1f4fa3', '#f2c230', 'industry'],
  ['h-catalonia', 'Katalonien', '#e0b020', '#da121a', 'trade'],
  ['h-basque', 'Baskenland', '#c8102e', '#0b7a3b', 'fortress'],
  ['h-galicia', 'Galicien', '#2a9ad6', '#ffffff', 'navy'],
  ['h-spanish-republic', 'Zweite Spanische Republik', '#5b2a86', '#f2c230', 'expansion'],
  ['h-south-vietnam', 'Südvietnam', '#f2d13d', '#d2001f', 'airpower'],
  ['h-georgia-democratic', 'Demokratische Republik Georgien', '#7a1020', '#1a1a1a', 'fortress'],
  ['h-eureka', 'Eureka-Rebellen', '#1f3a6e', '#ffffff', 'expansion'],
  ['h-tibet', 'Tibet', '#1f4fa3', '#f2c230', 'fortress'],
  ['h-florence', 'Republik Florenz', '#c8102e', '#ffffff', 'trade'],
  ['h-serbia-montenegro', 'Serbien und Montenegro', '#1f4fa3', '#d2001f', 'industry'],
  ['h-acadia', 'Akadien', '#0b4ea2', '#f2c230', 'navy'],
  ['h-trust-territory', 'Treuhandgebiet Pazifische Inseln', '#4aa3df', '#ffffff', 'navy'],
  ['h-korea-people', 'Volkskomitee Korea (1946)', '#c8102e', '#1f4fa3', 'fortress'],
  ['h-north-korea', 'Nordkorea (1948)', '#1f4fa3', '#ed1c27', 'missile'],
];

/** Parts of today's states; the AI nations of the country maps find their flag here by name. */
// prettier-ignore
const REGIONS: Row[] = [
  ['r-baden-wuerttemberg', 'Baden-Württemberg', '#1a1a1a', '#f2d13d', 'industry'],
  ['r-bavaria', 'Bayern', '#0098d4', '#ffffff', 'industry'],
  ['r-berlin', 'Berlin', '#e2001a', '#ffffff', 'trade'],
  ['r-bremen', 'Bremen', '#c8102e', '#ffffff', 'trade'],
  ['r-hamburg', 'Hamburg', '#d2001f', '#ffffff', 'navy'],
  ['r-lower-saxony', 'Niedersachsen', '#b3202a', '#f2c230', 'industry'],
  ['r-nrw', 'Nordrhein-Westfalen', '#00843d', '#e2001a', 'industry'],
  ['r-saxony', 'Sachsen', '#0b7a3b', '#ffffff', 'industry'],
  ['r-schleswig-holstein', 'Schleswig-Holstein', '#0b4ea2', '#d2001f', 'navy'],
  ['r-alsace', 'Elsass', '#d2001f', '#f2c230', 'fortress'],
  ['r-aquitaine', 'Aquitanien', '#c8102e', '#f2c230', 'trade'],
  ['r-anjou', 'Anjou', '#1f2f9c', '#d2001f', 'expansion'],
  ['r-auvergne', 'Auvergne', '#e0b020', '#0b7a3b', 'fortress'],
  ['r-brittany', 'Bretagne', '#2b2b2b', '#ffffff', 'navy'],
  ['r-burgundy', 'Burgund', '#1f2f9c', '#f2c230', 'expansion'],
  ['r-centre', 'Centre', '#1f2f9c', '#d2001f', 'fortress'],
  ['r-champagne', 'Champagne', '#1f2f9c', '#ffffff', 'trade'],
  ['r-corsica', 'Korsika', '#3a3a3a', '#ffffff', 'fortress'],
  ['r-dauphine', 'Dauphiné', '#e0b020', '#1f2f9c', 'fortress'],
  ['r-ile-de-france', 'Île-de-France', '#1f2f9c', '#f2c230', 'expansion'],
  ['r-lorraine', 'Lothringen', '#e0b020', '#d2001f', 'industry'],
  ['r-normandy', 'Normandie', '#c8501e', '#f2c230', 'navy'],
  ['r-occitania', 'Okzitanien', '#c8102e', '#f2c230', 'airpower'],
  ['r-pays-de-la-loire', 'Pays de la Loire', '#2a3a9c', '#ffffff', 'trade'],
  ['r-picardy', 'Picardie', '#1f2f9c', '#d2001f', 'industry'],
  ['r-provence', 'Provence', '#e0b020', '#d2001f', 'trade'],
  ['r-savoy', 'Savoyen', '#c8102e', '#ffffff', 'fortress'],
  ['r-canary', 'Kanaren', '#0768a9', '#ffcc00', 'navy'],
  ['r-asturias', 'Asturien', '#0066b3', '#f2c230', 'industry'],
  ['r-madrid', 'Region Madrid', '#c8102e', '#ffffff', 'trade'],
  ['r-murcia', 'Murcia', '#8a1c2a', '#f2c230', 'trade'],
  ['r-piedmont', 'Piemont', '#c8102e', '#1f4fa3', 'industry'],
  ['r-cornwall', 'Cornwall', '#2b2b2b', '#ffffff', 'navy'],
  ['r-isle-of-man', 'Isle of Man', '#c8102e', '#f2c230', 'navy'],
  ['r-brussels', 'Brüssel', '#1f2f9c', '#f2c230', 'trade'],
  ['r-flanders', 'Flandern', '#e0c020', '#1a1a1a', 'trade'],
  ['r-wallonia', 'Wallonien', '#e0b020', '#d2001f', 'industry'],
  ['r-alaska', 'Alaska', '#0f204b', '#ffb612', 'expansion'],
  ['r-arizona', 'Arizona', '#ce5c17', '#002868', 'expansion'],
  ['r-california', 'Kalifornien', '#7a4a2a', '#c8102e', 'industry'],
  ['r-colorado', 'Colorado', '#002868', '#ffd700', 'fortress'],
  ['r-florida', 'Florida', '#c8102e', '#ffffff', 'navy'],
  ['r-hawaii', 'Hawaii', '#1f4fa3', '#c8102e', 'navy'],
  ['r-maryland', 'Maryland', '#e0b020', '#1a1a1a', 'navy'],
  ['r-new-mexico', 'New Mexico', '#ffd700', '#bf0a30', 'missile'],
  ['r-ohio', 'Ohio', '#c1133d', '#001c5a', 'industry'],
  ['r-south-carolina', 'South Carolina', '#003366', '#ffffff', 'fortress'],
  ['r-tennessee', 'Tennessee', '#cc0000', '#002d65', 'industry'],
  ['r-texas', 'Texas', '#00285e', '#bf0a30', 'expansion'],
  ['r-washington', 'Washington', '#00704a', '#ffd700', 'airpower'],
  ['r-wyoming', 'Wyoming', '#0b4ea2', '#d2001f', 'expansion'],
  ['r-alberta', 'Alberta', '#0b4ea2', '#f2c230', 'industry'],
  ['r-british-columbia', 'British Columbia', '#0f3f8c', '#fcd116', 'navy'],
  ['r-nova-scotia', 'Nova Scotia', '#2a7fd4', '#f2c230', 'navy'],
  ['r-ontario', 'Ontario', '#c8102e', '#0b7a3b', 'industry'],
  ['r-quebec', 'Québec', '#003da5', '#ffffff', 'fortress'],
  ['r-new-south-wales', 'New South Wales', '#00008b', '#c8102e', 'industry'],
  ['r-queensland', 'Queensland', '#0a2f8c', '#ffffff', 'navy'],
  ['r-south-australia', 'South Australia', '#1a2a7a', '#ffd700', 'missile'],
  ['r-tasmania', 'Tasmanien', '#12237a', '#c8102e', 'navy'],
  ['r-western-australia', 'Western Australia', '#1a2f8c', '#ffd700', 'industry'],
];

// Ancient states had no flags; these are their standards and emblem colours.
// prettier-ignore
const ANCIENT: Row[] = [
  ['h-rome', 'Römisches Reich', '#8b0000', '#d4af37', 'expansion'],
  ['h-macedon', 'Makedonien', '#1f4fa3', '#ffd700', 'expansion'],
  ['h-carthage', 'Karthago', '#5b2a86', '#f5f0e1', 'navy'],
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

/** When each historic and ancient state existed (negative: BC), by common dating; for the year filter. */
// prettier-ignore
const YEARS: Record<string, [number, number]> = {
  'h-austria-hungary': [1867, 1918], 'h-rome': [-27, 476], 'h-byzantium': [395, 1453], 'h-german-empire': [1871, 1918], 'h-german-reich': [1933, 1945], 'h-prussia': [1701, 1947], 'h-ottoman': [1299, 1922],
  'h-ussr': [1922, 1991], 'h-british-empire': [1583, 1997], 'h-hre': [962, 1806], 'h-macedon': [-808, -168], 'h-carthage': [-814, -146], 'h-mongol': [1206, 1368],
  'h-yugoslavia': [1918, 1992], 'h-kalmar': [1397, 1523], 'h-habsburg': [1526, 1804], 'h-russia-empire': [1721, 1917], 'h-italy-kingdom': [1861, 1946], 'h-japan-empire': [1868, 1947],
  'h-korea-empire': [1897, 1910], 'h-qing': [1644, 1912], 'h-qajar': [1789, 1925], 'h-jerusalem': [1099, 1291], 'h-goryeo': [918, 1392], 'h-german-colonies': [1884, 1920],
  'h-pirates': [1650, 1730], 'h-venice': [697, 1797], 'h-hanse': [1356, 1669], 'h-golden-horde': [1242, 1502], 'h-france-kingdom': [987, 1792], 'h-france-empire': [1804, 1815],
  'h-spain-empire': [1492, 1898], 'h-portugal-kingdom': [1139, 1910], 'h-brazil-empire': [1822, 1889], 'h-mexico-empire': [1864, 1867], 'h-poland-lithuania': [1569, 1795],
  'h-ddr': [1949, 1990], 'h-hungary-kingdom': [1000, 1946], 'h-china-republic': [1912, 1949], 'h-mughal': [1526, 1857], 'h-maratha': [1674, 1818], 'h-british-raj': [1858, 1947],
  'h-safavid': [1501, 1736], 'h-timurid': [1370, 1507], 'h-mamluk': [1250, 1517], 'h-ayyubid': [1171, 1260], 'h-teutonic': [1190, 1525], 'h-malta-order': [1113, 1798],
  'h-genoa': [1099, 1797], 'h-papal': [756, 1870], 'h-two-sicilies': [1816, 1861], 'h-tuscany': [1569, 1859], 'h-scotland': [843, 1707], 'h-england': [927, 1707], 'h-wales': [1057, 1283],
  'h-voc': [1602, 1799], 'h-eic': [1600, 1874], 'h-dutch-republic': [1588, 1795], 'h-cossacks': [1649, 1764], 'h-bavaria': [1806, 1918], 'h-saxony': [1806, 1918], 'h-hannover': [1814, 1866],
  'h-granada': [1238, 1492], 'h-castile': [1065, 1715], 'h-aragon': [1035, 1715], 'h-ethiopia-empire': [1270, 1974], 'h-transvaal': [1852, 1902], 'h-orange': [1854, 1902],
  'h-egypt-kingdom': [1922, 1953], 'h-pahlavi': [1925, 1979], 'h-iraq-kingdom': [1921, 1958], 'h-siam': [1782, 1939], 'h-vietnam-nguyen': [1802, 1945], 'h-joseon': [1392, 1897],
  'h-tokugawa': [1603, 1868], 'h-ryukyu': [1429, 1879], 'h-gran-colombia': [1819, 1831], 'h-central-america': [1823, 1841], 'h-canada-dominion': [1867, 1982],
  'h-thirteen-colonies': [1607, 1783], 'h-ilkhanate': [1256, 1335], 'h-chagatai': [1227, 1363], 'h-sassanid': [224, 651], 'h-vikings': [793, 1066], 'h-serbian-empire': [1346, 1371],
  'h-bulgarian-empire': [1185, 1396], 'h-wallachia': [1330, 1859], 'h-moldavia': [1346, 1859], 'h-georgia-kingdom': [1008, 1490], 'h-cilicia': [1198, 1375], 'h-ashanti': [1701, 1901],
  'h-benin': [1180, 1897], 'h-zanzibar': [1856, 1964], 'h-merina': [1540, 1897], 'h-latin-empire': [1204, 1261], 'h-trebizond': [1204, 1461], 'h-sikh': [1799, 1849],
  'h-durrani': [1747, 1826], 'h-vijayanagara': [1336, 1646], 'h-chola': [848, 1279], 'h-mysore': [1399, 1947], 'h-manchukuo': [1932, 1945], 'h-ezo': [1869, 1869], 'h-novgorod': [1136, 1478],
  'h-moscow-tsardom': [1547, 1721], 'h-lithuania-grand': [1236, 1569], 'h-crimean': [1441, 1783], 'h-almohad': [1121, 1269], 'h-morocco-old': [1666, 1912], 'h-tunis': [1705, 1957],
  'h-algiers': [1516, 1830], 'h-kongo': [1885, 1908], 'h-catalonia': [1162, 1714], 'h-basque': [1936, 1937], 'h-galicia': [910, 1833], 'h-spanish-republic': [1931, 1939],
  'h-south-vietnam': [1955, 1975], 'h-georgia-democratic': [1918, 1921], 'h-eureka': [1854, 1854], 'h-tibet': [1912, 1951], 'h-florence': [1115, 1532], 'h-serbia-montenegro': [1992, 2006],
  'h-acadia': [1604, 1713], 'h-trust-territory': [1947, 1994], 'h-korea-people': [1945, 1946], 'h-north-korea': [1948, 2026], 'h-egypt': [-3100, -30], 'h-assyria': [-2025, -609],
  'h-hittites': [-1650, -1180], 'h-achaemenid': [-550, -330], 'h-han': [-202, 220], 'h-maurya': [-322, -185], 'h-inca': [1438, 1533], 'h-aztec': [1428, 1521], 'h-maya': [-2000, 1697],
  'h-mali': [1235, 1670], 'h-aksum': [100, 940],
};

const preset = (category: NationPreset['category']) => ([id, name, primary, secondary = '#ffffff', doctrine = 'industry']: Row): NationPreset => ({ id, name, category, primary, secondary, doctrine, ...(YEARS[id] && { years: YEARS[id] }) });

export const NATION_PRESETS: NationPreset[] = [...MODERN.map(preset('modern')), ...REGIONS.map(preset('region')), ...HISTORIC.map(preset('historic')), ...ANCIENT.map(preset('ancient')), ...FANTASY.map(preset('fantasy'))];

const byName = new Map(NATION_PRESETS.map((p) => [p.name, p]));
/** The flag a faction of this name flies: the real state's, if it is named after one. No flag of today on a map from before 1700. */
export function flagFor(name: string, year = Infinity): string | undefined {
  const p = byName.get(year < 0 && name === 'Ägypten' ? 'Altes Ägypten' : name);
  return p?.category === 'modern' && year < 1700 ? undefined : p?.id;
}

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

/**
 * Names were cut at 20 characters once, and profiles keep what they were saved with: "Heiliges Römisches R" gets the
 * rest of its name back. Only for a name that is exactly the cut one of its own flag; anything typed stays.
 */
export function healName(n: NationProfile): NationProfile {
  const full = NATION_PRESETS.find((p) => p.id === n.flag.preset)?.name;
  return full && full.length > 20 && n.name === full.slice(0, 20).trim() ? { ...n, name: full } : n;
}

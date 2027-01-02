/** The patch notes: CHANGELOG.md is the source, CHANGELOG.en.md its English version; parsed once for the dialog. */
import raw from '../../CHANGELOG.md?raw';
import rawEn from '../../CHANGELOG.en.md?raw';
import { lang, locale } from '../i18n';

export interface Note { icon: string; head: string; body: string; sub: Note[] }
export interface Release { version: string; date: string; title: string; notes: Note[]; fixes: Note[] }

// First match wins: the subjects in this order, looked up in the head, then in the body.
// `(?<!\p{L})` marks a word start (`\b` does not know umlauts).
const ICONS: [RegExp, string][] = [
  // Single subjects that a broader row below would catch.
  [/Patch Notes/u, 'campaign'],
  [/^Musik/u, 'music_note'],
  [/^Ton-|^Weniger Lärm/u, 'volume_up'],
  [/in Bögen/u, 'flight'],
  [/^Große Länder/u, 'castle'],
  [/^Neues Profilbild/u, 'palette'],
  [/im Norden|Antarktis/u, 'public'],
  [/^(\d+ )?Erfolge/u, 'trophy'],
  [/^Farbsehen|^Profilbilder/u, 'palette'],
  [/^Englisch/u, 'public'],
  [/^Aufgaben/u, 'task_alt'],
  [/^Belohnung|^Willkommenstruhe/u, 'redeem'],
  [/^Zehn neue Profilbilder/u, 'palette'],
  [/^Doktrinen nur/u, 'lock'],
  [/^Truppen ziehen/u, 'military_tech'],
  [/^Startseite/u, 'home'],
  [/^Shop/u, 'crown'],
  [/lohnen|^Verkaufen|^Münzen/u, 'paid'],
  [/Jahreszahl/u, 'history'],
  [/^Historischer Hinweis/u, 'info'],
  [/Zeitlimit/u, 'timer'],
  [/Hauptstadt|Führungsmächte/u, 'crown'],
  [/gegen jeden/iu, 'swords'],
  [/^Teams/u, 'groups'],
  [/^Tasten/u, 'keyboard'],
  [/^Ruhige Infobox|Zahlen/u, 'info'],
  [/Freunde/u, 'group_add'],
  [/Versionsnummer|Changelog/u, 'history'],
  [/Freies Land/u, 'tune'],
  [/Alarm/u, 'radar'],
  [/Gebäude-Stufen/u, 'castle'],
  [/Ländergrenzen|Karten auf/u, 'map'],
  [/Spieltempo/u, 'speed'],
  [/Tutorial/u, 'school'],
  [/Linksklick/u, 'stadia_controller'],
  [/Provinz|Brettspiel|Würfel/iu, 'casino'],
  [/Stämme/iu, 'groups'],
  [/Handy/iu, 'mobile'],
  [/Editor/iu, 'brush'],
  [/MIRV|Rakete/iu, 'rocket_launch'],
  [/Mars und Mond/iu, 'public'],
  [/Flagge/iu, 'flag'],
  [/Mehrspieler|Lobby|Server/iu, 'hub'],
  [/(?<!\p{L})Konto|Konten|Anmeldung/iu, 'account_circle'],
  [/Sieg|Rangliste|Statistik/iu, 'trophy'],
  [/(?<!\p{L})KI(?!\p{L})/u, 'smart_toy'],
  [/Leistung|flüssiger/iu, 'speed'],
  [/Eroberung|erobert|Angriff|Angriffe|Front(?!end)/u, 'swords'],
  [/Diplomatie|Bündnis|Angebote/iu, 'handshake'],
  [/(?<!\p{L})Sound|Klang|(?<!\p{L})Ton(?!\p{L})/u, 'volume_up'],
  [/menü|HUD/iu, 'menu'],
  [/Bedienung|Linksklick|Hotkeys|Komfort/iu, 'stadia_controller'],
  [/Schiff|Flotte|Seekampf|Seehandel|Transporter|(?<!\p{L})Häfen|Landungen|Inseln/iu, 'anchor'],
  [/Flugzeug|Bomber/iu, 'flight'],
  [/Versorgung|Fabrik/iu, 'factory'],
  [/Gebäude|Stufen/iu, 'castle'],
  [/Gold|Handel/iu, 'paid'],
  [/Truppen/iu, 'military_tech'],
  [/Startplanung|Startpunkt/iu, 'location_on'],
  [/(?<!\p{L})Städte|Stadtgrenzen|Weltstädte|Großraum/iu, 'location_city'],
  [/Reich|Dynastie/u, 'account_balance'],
  [/Spielmodi|Einstellungen|Hausregeln|Schwierigkeit|Balance|Doktrin|Spieltempo/iu, 'tune'],
  [/Welt|Kontinent|Europa|Antarktis/u, 'public'],
  [/Karte|Länder|Landesteile|Regionen|Grenze|Ränder/iu, 'map'],
  [/Nation|Namen/u, 'flag'],
  [/Look|Grafik|Vektorgrafik/iu, 'palette'],
];

const iconFor = (head: string, body: string): string =>
  (ICONS.find(([re]) => re.test(head)) ?? ICONS.find(([re]) => re.test(body)))?.[1] ?? 'stars';

function note(source: string, sub: string[] = []): Note {
  const text = source.replace(/(\d) %/g, '$1\u00a0%'); // never a lone percent sign on the next line
  const m = /^\*\*([^*]+):\*\*\s*(.*)$/.exec(text);
  const head = m?.[1] ?? '';
  const body = m ? m[2].charAt(0).toUpperCase() + m[2].slice(1) : text;
  // Without a head, a bold opening names the subject.
  const subject = head || (/^\*\*([^*]+)\*\*/.exec(text)?.[1] ?? '');
  return { icon: iconFor(subject, body), head, body, sub: sub.map((s) => note(s)) };
}

export function parseChangelog(md: string): Release[] {
  const found: { version: string; date: string; title: string; items: { text: string; sub: string[] }[] }[] = [];
  // Whether a continuation line belongs to the last sub-item or to the item itself.
  let inSub = false;
  for (const line of md.split(/\r?\n/)) {
    const release = /^## \[([^\]]+)\] [–-] (\d{4}-\d{2}-\d{2}) · (.+)$/.exec(line);
    if (release) {
      found.push({ version: release[1], date: release[2], title: release[3].trim(), items: [] });
      continue;
    }
    const items = found.at(-1)?.items;
    const item = items?.at(-1);
    const top = /^- (.*)$/.exec(line);
    const sub = /^ {2}- (.*)$/.exec(line);
    const more = /^ {2,}(\S.*)$/.exec(line);
    if (top) {
      items?.push({ text: top[1].trim(), sub: [] });
      inSub = false;
    } else if (sub && item) {
      item.sub.push(sub[1].trim());
      inSub = true;
    } else if (more && item) {
      if (inSub) item.sub[item.sub.length - 1] += ` ${more[1].trim()}`;
      else item.text += ` ${more[1].trim()}`;
    }
  }
  return found.map(({ items, ...release }) => {
    const isFixes = (i: { text: string }) => i.text === '**Behoben:**' || i.text === '**Fixed:**';
    return {
      ...release,
      notes: items.filter((i) => !isFixes(i)).map((i) => note(i.text, i.sub)),
      fixes: items.filter(isFixes).flatMap((i) => i.sub.map((s) => ({ ...note(s), icon: 'check' }))),
    };
  });
}

/** The icons are chosen by German words, so an English note takes the one of the German note at the same place. */
export function withIcons(english: Release[], german: Release[]): Release[] {
  const copy = (en: Note[], de: Note[] = []): Note[] => en.map((n, i) => ({ ...n, icon: de[i]?.icon ?? n.icon, sub: copy(n.sub, de[i]?.sub) }));
  return english.map((r) => ({ ...r, notes: copy(r.notes, german.find((g) => g.version === r.version)?.notes) }));
}

export const releases = lang === 'en' ? withIcons(parseChangelog(rawEn), parseChangelog(raw)) : parseChangelog(raw);

export function segments(text: string): { text: string; bold?: boolean; code?: boolean }[] {
  return text
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
    .filter(Boolean)
    .map((t) => (/^\*\*.+\*\*$/.test(t) ? { text: t.slice(2, -2), bold: true } : /^`.+`$/.test(t) ? { text: t.slice(1, -1), code: true } : { text: t }));
}

const longDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const formatDate = (date: string): string => longDate.format(new Date(date));

import { describe, expect, it } from 'vitest';
import german from '../../CHANGELOG.md?raw';
import english from '../../CHANGELOG.en.md?raw';
import { formatDate, parseChangelog, releases, segments, withIcons, type Note } from './changelog';
import { icon } from './icons';

const all = (notes: Note[]): Note[] => notes.flatMap((n) => [n, ...all(n.sub)]);
const notesOf = releases.flatMap((r) => all([...r.notes, ...r.fixes]));

describe('changelog', () => {
  it('reads every release of CHANGELOG.md, newest first', () => {
    expect(releases.length).toBeGreaterThanOrEqual(22);
    const newest = releases.map((r) => r.version).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
    expect(releases[0].version).toBe(newest);
    for (const r of releases) {
      expect(Number.isNaN(Date.parse(r.date)), r.version).toBe(false);
      expect(r.title, r.version).not.toBe('');
      expect(r.notes.length, r.version).toBeGreaterThan(0);
    }
  });

  it('parses heads, continuation lines, sub-items and fixes with CRLF', () => {
    const md = [
      '# Changelog', '', '## [1.1.0] – 2026-12-30 · Titel', '',
      '- **Kopf:** erste Zeile', '  zweite Zeile.',
      '  - Unterpunkt', '    geht weiter.',
      '- Ein **fetter** Satz.',
      '- **Behoben:**', '  - Ein Fehler', '    in zwei Zeilen.', '',
    ].join('\r\n');
    expect(parseChangelog(md)).toEqual([{
      version: '1.1.0', date: '2026-12-30', title: 'Titel',
      notes: [
        { icon: 'stars', head: 'Kopf', body: 'Erste Zeile zweite Zeile.', sub: [{ icon: 'stars', head: '', body: 'Unterpunkt geht weiter.', sub: [] }] },
        { icon: 'stars', head: '', body: 'Ein **fetter** Satz.', sub: [] },
      ],
      fixes: [{ icon: 'check', head: '', body: 'Ein Fehler in zwei Zeilen.', sub: [] }],
    }]);
  });

  it('has an icon for every note and leaves no markup to show', () => {
    for (const n of notesOf) {
      expect(icon(n.icon), `${n.icon}: ${n.head} ${n.body}`).not.toBe('');
      expect(segments(`${n.head} ${n.body}`).map((s) => s.text).join('')).not.toMatch(/\*\*|`/);
    }
  });

  it('has the same releases and notes in English, with the German icons', () => {
    const shape = (notes: Note[]): unknown[] => notes.map((n) => [n.icon, n.head !== '', shape(n.sub)]);
    const de = parseChangelog(german);
    const en = withIcons(parseChangelog(english), de);
    expect(en.map((r) => [r.version, r.date, shape(r.notes), r.fixes.length])).toEqual(de.map((r) => [r.version, r.date, shape(r.notes), r.fixes.length]));
  });

  it('writes the date in German', () => {
    expect(formatDate('2026-12-30')).toBe('30. Dezember 2026');
  });
});

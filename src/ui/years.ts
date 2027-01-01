import { t } from '../i18n';

/** Years of historic maps and nations (negative: BC) and the scale of the year filter. */
export type Span = [from: number, to: number];

export const formatYear = (y: number): string => (y < 0 ? t('{y} v. Chr.', { y: -y }) : y < 1000 ? t('{y} n. Chr.', { y }) : `${y}`);

export const formatSpan = ([from, to]: Span): string => (from === to ? formatYear(from) : `${formatYear(from)} – ${formatYear(to)}`);

export const overlaps = (a: Span, b: Span): boolean => a[0] <= b[1] && a[1] >= b[0];

export const PERIODS: [label: string, from: number, to: number][] = [
  [t('Antike'), -Infinity, 500],
  [t('Mittelalter'), 500, 1500],
  [t('Neuzeit'), 1500, 1900],
  [t('20. Jahrhundert'), 1900, Infinity],
];

/**
 * The positions of the thumbs: every year that occurs, plus the borders between the periods. A step per year
 * that occurs (not per calendar year) gives antiquity as much room as modern times.
 */
export function yearStops(years: number[]): number[] {
  const min = Math.min(...years);
  const max = Math.max(...years);
  const borders = PERIODS.map(([, , to]) => to).filter((y) => y > min && y < max);
  return [...new Set([...years, ...borders])].sort((a, b) => a - b);
}

import placesEnUrl from '../assets/places-en.json?url';
import { known } from './index';
import { NAMES_EN } from './names.en';

let loaded: Promise<void> | null = null;
/** English for the towns and parts of countries of `places.json`: loaded once and only for the province game in English. */
export const loadEnglishPlaces = (): Promise<void> =>
  (loaded ??= fetch(placesEnUrl)
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : Promise.reject(new Error(`${r.status}`))))
    .then((names) => mergeNames(names))
    .catch(() => {
      loaded = null; // the next game tries again; until then the German names stand
    }));

/** The hand-made dictionary wins: "Genf" is Geneva, whatever the generated file says. */
export function mergeNames(names: Record<string, string>): void {
  for (const [german, english] of Object.entries(names)) if (!Object.hasOwn(NAMES_EN, german)) NAMES_EN[german] = english;
  known.clear();
}

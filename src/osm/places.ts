import placesUrl from '../assets/places.json?url';
import type { PlaceBook } from '../core/maps/names';

let book: Promise<PlaceBook | null> | null = null;
/** Towns and parts of countries of the whole Earth, loaded on demand and once. Null if that fails: the board then keeps its plain names. */
export const loadPlaces = (): Promise<PlaceBook | null> =>
  (book ??= fetch(placesUrl)
    .then((r) => (r.ok ? (r.json() as Promise<PlaceBook>) : Promise.reject(new Error(`${r.status}`))))
    .catch(() => {
      book = null; // the next game tries again
      return null;
    }));

import board from '../assets/3d/board.webp';
import campaign from '../assets/3d/campaign.webp';
import type { GameKind } from './store.svelte';

/** The two games as the title screen offers them and as their setup names them. */
export const GAMES: Record<GameKind, { name: string; tagline: string; picture: string; beta?: boolean }> = {
  main: { name: 'Feldzug', tagline: 'Echtzeit-Krieg um jedes Feld, mit Städten, Flotten und Raketen', picture: campaign },
  provinces: { name: 'Provinzen', tagline: 'Brettspiel mit Figuren, Würfeln und Großregionen', picture: board, beta: true },
};

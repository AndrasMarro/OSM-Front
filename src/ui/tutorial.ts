import type { CommandResult } from '../core/commands';
import { NEUTRAL } from '../core/game';
import { t } from '../i18n';
import type { PlayerCommand } from '../net/lockstep';
import type { GameKind } from './store.svelte';

/** One step of the guided first game: what to tell the player, and which of their orders completes it. */
export interface TutorialStep {
  id: 'spawn' | 'attack' | 'economy' | 'diplomacy' | 'defence' | 'place' | 'strike' | 'regions' | 'shift' | 'done';
  title: string;
  /** May contain `**bold**` and `` `key` `` marks. */
  text: string;
  /** Does this order, with this outcome, complete the step? The last step completes on nothing. */
  done: (cmd: PlayerCommand, ok: boolean) => boolean;
}

const builds = (cmd: PlayerCommand, ...ids: string[]) => cmd.type === 'build' && ids.includes(cmd.def);

const CAMPAIGN_STEPS: TutorialStep[] = [
  {
    id: 'spawn',
    title: t('Startgebiet wählen'),
    text: t('Klicke mit **Links** auf ein Küstenfeld, um deine Nation zu gründen. Der pulsierende Kreis zeigt eine gute Stelle.'),
    done: (cmd, ok) => ok && cmd.type === 'spawn',
  },
  {
    id: 'attack',
    title: t('Expandieren & Angreifen'),
    text: t('Stelle unten deinen Angriffs-Regler auf 40 % (`{less}`/`{more}`) und klicke mit **Links** auf den benachbarten Stamm, um ihn zu erobern. Kleine Stämme sind friedlich, kosten mehr als freies Land und bringen Gold; Elite-Stämme (▲) wehren sich. Ein Linksklick auf freies Land breitet dein Reich aus.'),
    done: (cmd, ok) => ok && cmd.type === 'attack' && cmd.target !== NEUTRAL,
  },
  {
    id: 'economy',
    title: t('Wirtschaft aufbauen'),
    text: t('Drücke `{City}` (Stadt) oder `{Factory}` (Fabrik) und platziere das Gebäude mit **Linksklick** im grünen Bereich deines Gebiets.'),
    done: (cmd, ok) => ok && builds(cmd, 'City', 'Factory'),
  },
  {
    id: 'diplomacy',
    title: t('Spezial-Aktionen & Diplomatie'),
    text: t('Mache einen **Rechtsklick** auf eine fremde Nation, um das Radialmenü zu öffnen, und schließe unter „Diplomatie“ ein Handelsabkommen oder einen Nichtangriffspakt.'),
    done: (cmd, ok) => ok && cmd.type === 'propose' && cmd.treaty !== 'Alliance',
  },
  {
    id: 'defence',
    title: t('Verteidigung & Militär'),
    text: t('Drücke `{Bunker}` für einen Bunker an deiner Grenze oder baue per **Rechtsklick** einen Hafen an der Küste. Ein Hafen braucht 15 Sekunden, bis er bereit ist. Eigene Gebäude kannst du verkaufen (**Rechtsklick → Verkaufen**).'),
    done: (cmd, ok) => ok && builds(cmd, 'Bunker', 'Port'),
  },
  {
    id: 'done',
    title: t('Geschafft!'),
    text: t('Du kennst jetzt Angriff, Wirtschaft, Diplomatie und Verteidigung. Mit `{Bomber}` und `{Missile}` zielen Bomber und Raketen, `{help}` zeigt alle Tasten.'),
    done: () => false,
  },
];

const PROVINCE_STEPS: TutorialStep[] = [
  {
    id: 'spawn',
    title: t('Erste Provinz wählen'),
    text: t('Du bist Herrscher und suchst dir deinen Platz auf dem Brett: Klicke mit **Links** auf eine freie Provinz. Dort beginnst du mit 5 Truppen und 3 in Reserve.'),
    done: (cmd, ok) => ok && cmd.type === 'spawn',
  },
  {
    id: 'place',
    title: t('Truppen setzen'),
    text: t('Klicke auf deine Provinz, um sie zu **wählen**, und dann **noch einmal** darauf: Das setzt Truppen aus deiner Reserve. Wie viele, stellst du unten ein: 1, Hälfte, Alle oder eine genaue Zahl (`{less}`/`{more}`). Alle 30 Sekunden kommt Nachschub.'),
    done: (cmd, ok) => ok && cmd.type === 'place',
  },
  {
    id: 'strike',
    title: t('Angreifen'),
    text: t('Klicke auf eine **rot** umrandete Nachbarprovinz. Unter der Maus steht deine **Siegchance**. Der Angreifer würfelt mit bis zu 3, der Verteidiger mit bis zu 2 Würfeln; die höchsten treten gegeneinander an, bei **Gleichstand gewinnt der Verteidiger**. Gewürfelt wird, bis eine Seite fällt. Eine Truppe bleibt immer zurück.'),
    done: (cmd, ok) => ok && cmd.type === 'strike',
  },
  {
    id: 'regions',
    title: t('Großregionen'),
    text: t('Die Liste **Großregionen** zeigt für jede Provinz ein Feld in der Farbe ihres Herrschers. Wer **alle** Provinzen einer Region hält, bekommt jede Runde ihren Bonus. Gestrichelte Linien sind Seewege, über die du auch angreifen kannst. Greife noch einmal an, am besten in derselben Region.'),
    done: (cmd, ok) => ok && cmd.type === 'strike',
  },
  {
    id: 'shift',
    title: t('An die Grenze verlegen'),
    text: t('Truppen im Hinterland nützen wenig. Wähle eine eigene Provinz mit mindestens 2 Truppen, drücke unten **Verschieben** (`{move}`) und klicke auf eine **grün** markierte Provinz. Dafür brauchst du zwei benachbarte Provinzen.'),
    done: (cmd, ok) => ok && cmd.type === 'shift',
  },
  {
    id: 'done',
    title: t('Geschafft!'),
    text: t('Ziel: Erobere so viele Provinzen, wie das Siegziel verlangt, oder bleibe als Letzter übrig. Lieber Zug um Zug? Den **klassischen Modus** und deine Gegner wählst du in der Vorbereitung. `{help}` zeigt alle Regeln.'),
    done: () => false,
  },
];

export const TUTORIALS: Record<GameKind, TutorialStep[]> = { main: CAMPAIGN_STEPS, provinces: PROVINCE_STEPS };

/**
 * The guided first game as a state machine: it watches the outcome of the
 * player's own orders and moves on only when the current step's action has
 * really been carried out. No DOM in here; the page shows `step` and feeds `observe`.
 */
export class Tutorial {
  index = 0;
  readonly kind: GameKind;
  readonly steps: TutorialStep[];

  constructor(kind: GameKind = 'main') {
    this.kind = kind;
    this.steps = TUTORIALS[kind];
  }

  get step(): TutorialStep {
    return this.steps[this.index];
  }

  /** True on the closing step: nothing is left to do but to play on. */
  get finished(): boolean {
    return this.index === this.steps.length - 1;
  }

  /** Feeds one executed order. An offer that is on its way to another player counts as made. Returns whether the step changed. */
  observe(cmd: PlayerCommand, result: CommandResult): boolean {
    if (this.finished || !this.step.done(cmd, result === 'ok' || result === 'pending')) return false;
    this.index++;
    return true;
  }
}

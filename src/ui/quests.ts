import type { GameRow, QuestState } from '../net/account';
import { t } from '../i18n';

/** The sentences of the quests. Goals, rewards and the counting are in supabase/schema.sql (a test compares the ids). */
export const QUESTS: Record<string, { text: string; icon: string }> = {
  'd-games': { text: 'Beende {n} Spiele', icon: 'flag' },
  'd-win': { text: 'Gewinne ein Spiel', icon: 'trophy' },
  'd-main': { text: 'Beende einen Feldzug', icon: 'swords' },
  'd-board': { text: 'Beende eine Partie Provinzen', icon: 'casino' },
  'd-conquer': { text: 'Besiege {n} Gegner', icon: 'swords' },
  'd-share': { text: 'Beherrsche {n} % einer Karte', icon: 'public' },
  'd-minutes': { text: 'Spiele {n} Minuten', icon: 'timer' },
  'd-landing': { text: 'Lande an einer fremden Küste', icon: 'anchor' },
  'd-online': { text: 'Spiele eine Partie im Mehrspieler', icon: 'groups' },
  'd-turns': { text: 'Spiele Provinzen im klassischen Modus', icon: 'history' },
  'w-games': { text: 'Beende {n} Spiele', icon: 'flag' },
  'w-wins': { text: 'Gewinne {n} Spiele', icon: 'trophy' },
  'w-conquer': { text: 'Besiege {n} Gegner', icon: 'skull' },
  'w-maps': { text: 'Spiele auf {n} verschiedenen Karten', icon: 'map' },
  'w-minutes': { text: 'Spiele insgesamt {n} Minuten', icon: 'timer' },
  'w-hard': { text: 'Gewinne auf „Schwer“ oder „Unmöglich“', icon: 'shield' },
  'w-both': { text: 'Gewinne einen Feldzug und eine Partie Provinzen', icon: 'stars' },
  'w-historic': { text: 'Gewinne auf {n} historischen Karten', icon: 'account_balance' },
};
export const questText = (q: Pick<QuestState, 'id' | 'goal'>): string => t(QUESTS[q.id]?.text ?? q.id, { n: q.goal });

/**
 * How far a quest is, with what the running game adds. The server counts a game once it is decided, and only from a
 * minute on; what depends on finishing or winning it does not move before.
 */
export function questProgress(q: Pick<QuestState, 'id' | 'goal' | 'progress'>, live: GameRow | null): number {
  if (!live || live.seconds < 60) return q.progress;
  const kind = q.id.slice(2);
  const now =
    kind === 'conquer' ? q.progress + live.conquered
    : kind === 'minutes' ? q.progress + Math.floor(live.seconds / 60)
    : kind === 'landing' ? q.progress + +live.facts.includes('landing')
    : kind === 'share' ? Math.max(q.progress, Math.floor(live.peak_share))
    : q.progress;
  return Math.min(q.goal, now);
}

/** "noch 5 Std.", "noch 3 Tage": until new quests come. */
export function timeLeft(ends: string, now = Date.now()): string {
  const min = Math.max(1, Math.round((Date.parse(ends) - now) / 60_000));
  if (min < 60) return t('noch {n} Min.', { n: min });
  if (min < 1440) return t('noch {n} Std.', { n: Math.floor(min / 60) });
  const days = Math.floor(min / 1440);
  return days === 1 ? t('noch 1 Tag') : t('noch {n} Tage', { n: days });
}

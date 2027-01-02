import { t } from '../i18n';
import type { TrackChoice } from './sound';

/** The choice of music as the menus offer it. */
export const TRACK_CHOICES: { id: TrackChoice; name: string }[] = [
  { id: 'mix', name: t('Abwechselnd') },
  { id: 'departure', name: t('Aufbruch') },
  { id: 'march', name: t('Vormarsch') },
  { id: 'sea', name: t('Hohe See') },
  { id: 'night', name: t('Stille Front') },
];

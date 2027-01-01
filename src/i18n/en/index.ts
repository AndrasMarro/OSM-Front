import { ACCOUNT } from './account';
import { EDITOR } from './editor';
import { GAME } from './game';
import { MENU } from './menu';

/**
 * The interface in English, keyed by the German sentence in the code: `account` (title, account, shop, nation), `menu`
 * (setups, friends, tutorials), `game` (HUD, messages, index.html) and `editor`. `i18n.test.ts` names what is missing.
 */
export const EN: Record<string, string> = { ...ACCOUNT, ...MENU, ...GAME, ...EDITOR };

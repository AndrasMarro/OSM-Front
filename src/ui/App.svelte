<script lang="ts">
  import { untrack } from 'svelte';
  import { t } from '../i18n';
  import AccountDialog from './components/AccountDialog.svelte';
  import AchievementsDialog from './components/AchievementsDialog.svelte';
  import KeyBindings from './components/KeyBindings.svelte';
  import NationDialog from './components/NationDialog.svelte';
  import DiplomacyDialog from './components/DiplomacyDialog.svelte';
  import DiceTray from './components/DiceTray.svelte';
  import EndScreen from './components/EndScreen.svelte';
  import BoardSetup from './components/BoardSetup.svelte';
  import GiftDialog from './components/GiftDialog.svelte';
  import InviteToast from './components/InviteToast.svelte';
  import MapEditor from './components/MapEditor.svelte';
  import Dialog from './components/Dialog.svelte';
  import HistoricNotice from './components/HistoricNotice.svelte';
  import Icon from './components/Icon.svelte';
  import Notices from './components/Notices.svelte';
  import Offers from './components/Offers.svelte';
  import PatchNotesDialog from './components/PatchNotesDialog.svelte';
  import QuestsDialog from './components/QuestsDialog.svelte';
  import RoomPanel from './components/RoomPanel.svelte';
  import ShopDialog from './components/ShopDialog.svelte';
  import SetupScreen from './components/SetupScreen.svelte';
  import TitleScreen from './components/TitleScreen.svelte';
  import { actionOf } from './keys';
  import { actions, closeDialog, currentMapId, loadOwned, mergeFlags, optionsFor, picker, ui } from './store.svelte';

  // Who is signed in decides what is unlocked; the balance changing alone does not ask again.
  const signedIn = $derived(ui.profile?.id);
  $effect(() => {
    void signedIn;
    untrack(() => {
      void loadOwned();
      if (signedIn || ui.flags.length || !ui.nation.flag.preset) mergeFlags();
    });
  });
  // The welcome chest shows itself once per visit, when nothing else is open; after that it waits on the title screen.
  let shown = false;
  $effect(() => {
    if (shown || ui.profile?.gift !== null || !ui.menu || ui.dialog || ui.end || ui.busy) return;
    shown = true;
    ui.dialog = 'gift';
  });
  // Somebody waits for an answer: the tab says so too.
  $effect(() => {
    const n = ui.social.requests.length + ui.social.invites.length;
    document.title = n ? `(${n}) OSM-Front` : 'OSM-Front';
  });
  /** Pictures are part of the page: no dragging them out, no menu to copy them. */
  const keep = (e: Event) => {
    if (e.target instanceof Element && e.target.closest('img, svg')) e.preventDefault();
  };
  /** The key for the room (R), wherever the menu is and nothing else is open or being typed. */
  function shortcut(e: KeyboardEvent) {
    if (actionOf(e) !== 'room' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (!ui.menu || ui.picking || ui.editor !== null || ui.dialog || ui.end || ui.busy) return;
    if ((e.target as Element).closest?.('input:not([type=radio], [type=range], [type=checkbox]), textarea, select, dialog')) return;
    e.preventDefault();
    ui.dialog = 'room';
  }
  const takeView = () => {
    picker.done(actions.viewBox());
    ui.picking = false;
  };
  // The map behind the setup shows who starts where; the number of nations moves with its slider.
  $effect(() => {
    const pack = ui.maps.find((p) => p.id === currentMapId());
    if (ui.menu) actions.markStarts(ui.screen === 'setup' && !ui.picking && pack ? optionsFor(pack).nations : 0);
  });
  // The province game lies on its own wooden table: another set of colour tokens (style.css).
  $effect(() => {
    document.body.classList.toggle('board', ui.menu ? ui.screen === 'setup' && ui.game === 'provinces' : ui.board);
  });
</script>

<svelte:window onkeydown={shortcut} />
<svelte:document ondragstart={keep} oncontextmenu={keep} />

{#if ui.menu && !ui.picking}
  {#if ui.screen !== 'setup'}<TitleScreen />{:else if ui.game === 'provinces'}<BoardSetup />{:else}<SetupScreen />{/if}
{/if}
{#if ui.picking}
  <button type="button" class="primary take" onclick={takeView}><Icon name="check" /> {t('Diesen Ausschnitt übernehmen')}</button>
{/if}
{#if !ui.menu}<Offers />{/if}
{#if !ui.menu && ui.battle}{#key ui.battle.id}<DiceTray battle={ui.battle} />{/key}{/if}
{#if ui.editor !== null}<MapEditor />{/if}
<NationDialog />
<AccountDialog />
<QuestsDialog />
<DiplomacyDialog />
<AchievementsDialog />
<ShopDialog />
<Dialog open={ui.dialog === 'room'} title={t('Mehrspieler')} onclose={() => (ui.dialog = null)}><RoomPanel /></Dialog>
<PatchNotesDialog />
<Dialog open={ui.dialog === 'keys'} title={t('Tasten')} onclose={() => (ui.dialog = null)}><KeyBindings /></Dialog>
<Dialog open={ui.dialog === 'history'} title={t('Historischer Hinweis')} onclose={closeDialog}><HistoricNotice /></Dialog>
<GiftDialog />
<InviteToast />
<Notices />
<!-- A later result is a new screen, not the old one with other words. -->
{#if ui.end}{#key ui.end}<EndScreen end={ui.end} />{/key}{/if}

<style>
  .take {
    position: absolute;
    bottom: 32px;
    left: 50%;
    z-index: 5;
    padding: 12px 20px;
    transform: translateX(-50%);
  }
</style>

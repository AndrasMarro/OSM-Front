<script lang="ts">
  import AccountDialog from './components/AccountDialog.svelte';
  import NationDialog from './components/NationDialog.svelte';
  import DiceTray from './components/DiceTray.svelte';
  import EndScreen from './components/EndScreen.svelte';
  import BoardSetup from './components/BoardSetup.svelte';
  import InviteToast from './components/InviteToast.svelte';
  import MapEditor from './components/MapEditor.svelte';
  import Dialog from './components/Dialog.svelte';
  import HistoricNotice from './components/HistoricNotice.svelte';
  import Icon from './components/Icon.svelte';
  import Offers from './components/Offers.svelte';
  import PatchNotesDialog from './components/PatchNotesDialog.svelte';
  import SetupScreen from './components/SetupScreen.svelte';
  import TitleScreen from './components/TitleScreen.svelte';
  import { actions, currentMapId, optionsFor, picker, ui } from './store.svelte';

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

{#if ui.menu && !ui.picking}
  {#if ui.screen !== 'setup'}<TitleScreen />{:else if ui.game === 'provinces'}<BoardSetup />{:else}<SetupScreen />{/if}
{/if}
{#if ui.picking}
  <button type="button" class="primary take" onclick={takeView}><Icon name="check" /> Diesen Ausschnitt übernehmen</button>
{/if}
{#if !ui.menu}<Offers />{/if}
{#if !ui.menu && ui.battle}{#key ui.battle.id}<DiceTray battle={ui.battle} />{/key}{/if}
{#if ui.editor !== null}<MapEditor />{/if}
<NationDialog />
<AccountDialog />
<PatchNotesDialog />
<Dialog open={ui.dialog === 'history'} title="Historischer Hinweis" onclose={() => (ui.dialog = null)}><HistoricNotice /></Dialog>
<InviteToast />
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

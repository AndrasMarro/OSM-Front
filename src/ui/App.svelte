<script lang="ts">
  import AccountDialog from './components/AccountDialog.svelte';
  import LobbyDialog from './components/LobbyDialog.svelte';
  import NationDialog from './components/NationDialog.svelte';
  import Offers from './components/Offers.svelte';
  import StartScreen from './components/StartScreen.svelte';
  import { actions, picker, ui } from './store.svelte';

  const takeView = () => {
    picker.done(actions.viewBox());
    ui.picking = false;
  };
</script>

{#if ui.menu && !ui.picking}<StartScreen />{/if}
{#if ui.picking}
  <button type="button" class="primary take" onclick={takeView}>✔ Diesen Ausschnitt übernehmen</button>
{/if}
{#if !ui.menu}<Offers />{/if}
<NationDialog />
<LobbyDialog />
<AccountDialog />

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

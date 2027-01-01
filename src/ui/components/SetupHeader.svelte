<script lang="ts">
  import { t } from '../../i18n';
  import { GAMES } from '../games';
  import { ui } from '../store.svelte';
  import Icon from './Icon.svelte';
  import RoomPanel from './RoomPanel.svelte';

  /** The top of both setups: the way back, and which game this is - looking like the tile picked on the title. */
  const game = $derived(GAMES[ui.game]);
</script>

<header>
  <div class="bar">
    <button type="button" class="ghost back" onclick={() => (ui.screen = 'title')}><Icon name="arrow_back" size="1.4em" /> {t('Spiel wählen')}</button>
  </div>
  {#if ui.room}<RoomPanel compact />{/if}
  <div class="band {ui.game}">
    <img src={game.picture} alt="" width="600" height="440" />
    <div>
      <h1>{t(game.name)}{#if game.beta}{" "}<span class="beta" title={t('In Entwicklung')} aria-label={t('Beta, in Entwicklung')}>Beta</span>{/if}</h1>
      <p>{t(game.tagline)}</p>
    </div>
  </div>
</header>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .back {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    margin-left: -8px;
    padding: 0 8px;
  }
  .band {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 6px;
    padding: 8px 12px;
    border: 1px solid var(--edge);
    border-radius: var(--radius-l);
    background: var(--ground);
  }
  .band img {
    flex: none;
    width: 96px;
    height: auto;
  }
  h1 {
    margin: 0;
    font-size: 2em;
    line-height: 1.1;
  }
  p {
    margin: 2px 0 0;
    color: #d5d8cb;
    line-height: 1.35;
  }
</style>

<script lang="ts">
  import { RETREAT_LOSS_PCT } from '../../core/game';
  import { t } from '../../i18n';
  import { actions, ui } from '../store.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  /** The player's running attacks, under the hover line: where the troops are, and the way to call them back. */
  let all = $state(false);
  let width = $state(1280);
  // A phone shows two rows; more would cover the map.
  const narrow = $derived(width <= 720);
  const visible = $derived(narrow && !all ? ui.fronts.slice(0, 2) : ui.fronts);
</script>

<svelte:window bind:innerWidth={width} />

{#if ui.fronts.length}
  <section class="fronts panel" aria-label={t('Laufende Angriffe')}>
    {#each visible as f (f.target)}
      <div class="front">
        <button type="button" class="where" title={t('Zur Front: {name}', { name: f.name })} onclick={() => actions.showFront(f.target)}>
          {#if f.flag}<FlagView flag={f.flag} width={24} />{:else if f.icon}<span class="mark">{f.icon}</span>{:else}<Icon name="landscape" size="1.3em" />{/if}
          <span class="name">{f.name}</span>
        </button>
        <span class="troops" title={t('Truppen im Angriff')}>{f.troops}</span>
        <button
          type="button"
          class="back"
          aria-label={t('Angriff auf {name} zurückziehen', { name: f.name })}
          title={f.target === 0 ? t('Zurückziehen ohne Verlust') : t('Zurückziehen: {pct} % Verlust', { pct: RETREAT_LOSS_PCT })}
          onclick={() => actions.retreat(f.target, f.name)}
        >
          {#if narrow}<Icon name="undo" />{:else}{t('Zurückziehen')}{/if}
        </button>
      </div>
    {/each}
    {#if narrow && ui.fronts.length > 2}
      <button type="button" class="more" onclick={() => (all = !all)}>{all ? t('weniger zeigen') : t('+{n} weitere', { n: ui.fronts.length - 2 })}</button>
    {/if}
  </section>
{/if}

<style>
  .fronts {
    display: grid;
    gap: 2px;
    padding: 4px 6px;
    font-size: 0.9em;
    font-variant-numeric: tabular-nums;
  }
  .front {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 6px;
    align-items: center;
  }
  .where {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 4px 2px;
    border-color: transparent;
    background: transparent;
    text-align: left;
  }
  .mark {
    width: 24px;
    flex: none;
    text-align: center;
  }
  .name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .troops {
    color: var(--troops);
    font-weight: 600;
  }
  .back {
    padding: 4px 8px;
  }
  .more {
    padding: 3px;
  }
  /* The column is narrow on phones: the name may take two lines. */
  @media (max-width: 720px) {
    .front {
      gap: 4px;
    }
    .name {
      white-space: normal;
      line-height: 1.1;
    }
  }
</style>

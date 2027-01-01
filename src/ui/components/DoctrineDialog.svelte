<script lang="ts">
  import { tick } from 'svelte';
  import { doctrineRegistry } from '../../core/nation';
  import { t, tn } from '../../i18n';
  import { achievement } from '../achievements';
  import { DOCTRINE_ICON } from '../icons';
  import { DOCTRINE_KEY, doctrineOpen, shopItem } from '../shop';
  import { openShop, ui } from '../store.svelte';
  import Dialog from './Dialog.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';

  /** The doctrine as a choice of symbols; a pick closes the dialog, Esc goes back without one. A locked one leads to the shop. */
  let { open, value, onpick, onclose }: { open: boolean; value: string; onpick: (id: string) => void; onclose: () => void } = $props();
  let list = $state<HTMLElement>();
  // The keyboard starts on the current doctrine.
  $effect(() => {
    if (open) void tick().then(() => list?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus());
  });
</script>

<Dialog {open} title={t('Doktrin wählen')} {onclose}>
  <div class="tiles" bind:this={list}>
    {#each doctrineRegistry.list() as d (d.id)}
      {@const locked = value !== d.id && !doctrineOpen(d.id, ui.owned)}
      {@const key = locked ? achievement(DOCTRINE_KEY[d.id]) : undefined}
      <button type="button" class="tile" class:locked aria-pressed={value === d.id} onclick={() => (locked ? openShop('doctrine') : onpick(d.id))}>
        <Icon name={DOCTRINE_ICON[d.id] ?? 'flag'} size="2.6em" />
        <strong>{tn(d.name)}</strong>
        <span>{tn(d.text)}</span>
        {#if locked}
          <span class="key"><Icon name="lock" /> {t('Erfolg „{name}“ oder', { name: t(key?.name ?? '') })} <Gold n={shopItem(`doctrine-${d.id}`)?.price ?? 0} /></span>
        {/if}
      </button>
    {/each}
  </div>
</Dialog>

<style>
  .tiles {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  .tile {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 6px;
    width: 160px;
    padding: 16px 10px;
    text-align: center;
  }
  strong {
    font: 700 1.25em/1.1 var(--font-display);
  }
  span {
    color: var(--muted);
    font-size: 0.9em;
  }
  .tile[aria-pressed='true'] {
    border-color: var(--paper);
    background: var(--paper);
    color: var(--ink);
  }
  .tile[aria-pressed='true'] span {
    color: var(--ink);
  }
  .locked {
    border-style: dashed;
    background: transparent;
  }
  .locked > :global(.icon),
  .locked strong {
    color: var(--muted);
  }
  .key {
    color: var(--text);
  }
  @media (max-width: 440px) {
    .tile {
      width: calc(50% - 4px);
    }
  }
</style>

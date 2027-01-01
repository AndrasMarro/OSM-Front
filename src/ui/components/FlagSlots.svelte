<script lang="ts">
  import type { Flag } from '../../core/nation';
  import { t } from '../../i18n';
  import { flagSlots, nextSlot } from '../shop';
  import { openShop, setFlags, ui } from '../store.svelte';
  import FlagView from './FlagView.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';

  /** The player's own flags, one per slot. `current`: the slot being edited, -1 for none. */
  let { current, fresh, onpick }: { current: number; fresh: () => Flag; onpick: (flag: Flag, slot: number) => void } = $props();
  const slots = $derived(Math.max(flagSlots(ui.owned), ui.flags.length));
  const next = $derived(nextSlot(ui.owned));
  let deleting = $state(-1);

  function add() {
    const flag = fresh();
    setFlags([...$state.snapshot(ui.flags), flag]);
    onpick(flag, ui.flags.length - 1);
  }
  /** Takes a flag out of its slot; the nation keeps flying it until another one is chosen. */
  function remove(i: number) {
    setFlags($state.snapshot(ui.flags).filter((_, k) => k !== i));
    deleting = -1;
  }
</script>

<ul aria-label={t('Deine eigenen Flaggen')}>
  {#each { length: slots }, i}
    {@const flag = ui.flags[i]}
    <li>
      {#if flag}
        <button type="button" class="slot" aria-pressed={current === i} aria-label={t('Eigene Flagge {n}', { n: i + 1 })} onclick={() => onpick($state.snapshot(flag) as Flag, i)}><FlagView {flag} width={66} /></button>
        {#if deleting === i}
          <button type="button" class="danger small" onclick={() => remove(i)}>{t('Löschen?')}</button>
        {:else}
          <button type="button" class="ghost small" aria-label={t('Eigene Flagge {n} löschen', { n: i + 1 })} onclick={() => (deleting = i)}><Icon name="delete" /></button>
        {/if}
      {:else}
        <button type="button" class="slot empty" disabled={i > ui.flags.length} aria-label={t('Neue Flagge auf Platz {n}', { n: i + 1 })} onclick={add}><Icon name="add" size="1.5em" /></button>
        <small>{t('Platz {n}', { n: i + 1 })}</small>
      {/if}
    </li>
  {/each}
  {#if next && ui.accounts}
    <li>
      <button type="button" class="slot empty" aria-label={t('Weiteren Platz im Shop kaufen')} onclick={() => openShop('slot')}><Icon name="lock" size="1.3em" /></button>
      <small><Gold n={next.price} /></small>
    </li>
  {/if}
</ul>

<style>
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 2px;
  }
  .slot {
    display: grid;
    place-items: center;
    width: 78px;
    height: 56px;
    padding: 0;
  }
  .slot[aria-pressed='true'] {
    border-color: var(--paper);
    box-shadow: inset 0 0 0 1px var(--paper);
  }
  .empty {
    border-style: dashed;
    background: transparent;
    color: var(--muted);
  }
  .small {
    min-height: 26px;
    padding: 2px 8px;
  }
  small {
    min-height: 26px;
    color: var(--muted);
    line-height: 26px;
  }
</style>

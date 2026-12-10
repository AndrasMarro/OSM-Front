<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { TICKS_PER_SECOND } from '../../core/game';
  import type { Treaty } from '../../core/diplomacy';
  import { actions, ui, type OfferView } from '../store.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  /** Offers from other factions: small cards at the right edge, the newest on top, never in the way of the map. */
  const SHORT: Record<Treaty, string> = { NonAggressionPact: 'Nichtangriffspakt', Alliance: 'Bündnis', TradeAgreement: 'Handelsabkommen' };
  const TEXT: Record<Treaty, string> = {
    NonAggressionPact: 'Keine Angriffe aufeinander, solange er gilt.',
    Alliance: 'Gemeinsame Verteidigung; ein Bruch macht dich zum Verräter.',
    TradeAgreement: 'Gold für beide Seiten, solange es gilt.',
  };
  const SHOWN = 3;
  const declined = new SvelteSet<string>();
  let all = $state(false);
  const offers = $derived(ui.offers.filter((o) => !declined.has(o.key)));
  const visible = $derived(all ? offers : offers.slice(0, SHOWN));
  const left = (o: OfferView) => Math.max(0, Math.ceil((o.until - ui.tick) / TICKS_PER_SECOND));
  // A declined offer that has run out may come again; then it shows again.
  $effect(() => {
    const keys = new Set(ui.offers.map((o) => o.key));
    for (const k of declined) if (!keys.has(k)) declined.delete(k);
  });
</script>

{#if offers.length}
  <section class="offers" aria-label="Diplomatische Angebote" aria-live="polite">
    {#each visible as o (o.key)}
      <article class="offer" title="{o.name}: {SHORT[o.treaty]} – {TEXT[o.treaty]}">
        {#if o.flag}<FlagView flag={o.flag} width={36} />{:else}<span class="icon">{o.icon}</span>{/if}
        <div class="what">
          <strong>{o.name}</strong>
          <small>{SHORT[o.treaty]} · {left(o)} s</small>
        </div>
        <button type="button" class="yes" aria-label="{SHORT[o.treaty]} mit {o.name} annehmen" title="Annehmen" onclick={() => actions.acceptOffer(o)}><Icon name="check" /></button>
        <button type="button" class="no" aria-label="Ablehnen" title="Ablehnen" onclick={() => declined.add(o.key)}><Icon name="close" /></button>
        <i class="time" style:--left="{Math.min(1, left(o) / 30)}"></i>
      </article>
    {/each}
    {#if offers.length > SHOWN}
      <button type="button" class="more" onclick={() => (all = !all)}>{all ? 'weniger zeigen' : `+${offers.length - SHOWN} weitere Angebote`}</button>
    {/if}
  </section>
{/if}

<style>
  .offers {
    position: absolute;
    right: 12px;
    bottom: 164px;
    z-index: 5;
    display: grid;
    gap: 6px;
    width: 270px;
  }
  .offer {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 8px 9px;
    overflow: hidden;
    border: 1px solid var(--line);
    border-left: 3px solid var(--accent);
    border-radius: 10px;
    background: color-mix(in srgb, var(--panel) 94%, transparent);
    box-shadow: 0 6px 18px rgb(0 0 0 / 35%);
    animation: in 0.2s ease-out;
  }
  .icon {
    width: 36px;
    text-align: center;
    font-size: 1.2em;
  }
  .what {
    display: grid;
    flex: 1;
    min-width: 0;
    line-height: 1.2;
  }
  .what strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .what small {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  button {
    width: 30px;
    height: 30px;
    padding: 0;
    flex: none;
  }
  .yes {
    border-color: #2f7d49;
    background: #1c3b27;
  }
  .no {
    border-color: #6b2b2b;
    background: #2c1a1d;
  }
  .time {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 2px;
    width: calc(var(--left) * 100%);
    background: var(--accent);
    transition: width 1s linear;
  }
  .more {
    width: auto;
    height: auto;
    padding: 5px;
    font-size: 0.85em;
  }
  @keyframes in {
    from {
      transform: translateX(16px);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .offer {
      animation: none;
    }
    .time {
      transition: none;
    }
  }
</style>

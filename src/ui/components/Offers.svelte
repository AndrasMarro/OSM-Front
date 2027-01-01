<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { TICKS_PER_SECOND } from '../../core/game';
  import type { Treaty } from '../../core/diplomacy';
  import { t } from '../../i18n';
  import { actions, ui, type OfferView } from '../store.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  /** Offers from other factions: cards under the ranking at the right edge, never in the way of the map. */
  const SHORT: Record<Treaty, string> = { NonAggressionPact: t('Nichtangriffspakt'), Alliance: t('Bündnis'), TradeAgreement: t('Handelsabkommen') };
  const TEXT: Record<Treaty, string> = {
    NonAggressionPact: t('Keine Angriffe aufeinander, solange er gilt.'),
    Alliance: t('Gemeinsame Verteidigung; ein Bruch macht dich zum Verräter.'),
    TradeAgreement: t('Gold für beide Seiten, solange es gilt.'),
  };
  const declined = new SvelteSet<string>();
  let all = $state(false);
  let width = $state(1280);
  let height = $state(1080);
  // A phone shows one card, three would cover the map; on a low window as many as fit above the hotbar.
  const shown = $derived(width < 600 ? 1 : Math.max(1, Math.min(3, Math.floor((height - 560) / 165))));
  const offers = $derived(ui.offers.filter((o) => !declined.has(o.key)));
  const visible = $derived(all ? offers : offers.slice(0, shown));
  const left = (o: OfferView) => Math.max(0, Math.ceil((o.until - ui.tick) / TICKS_PER_SECOND));
  // A declined offer that has run out may come again; then it shows again.
  $effect(() => {
    const keys = new Set(ui.offers.map((o) => o.key));
    for (const k of declined) if (!keys.has(k)) declined.delete(k);
  });
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

{#if offers.length}
  <section class="offers" aria-label={t('Diplomatische Angebote')} aria-live="polite">
    {#each visible as o (o.key)}
      <article class="offer">
        <header>
          {#if o.flag}<FlagView flag={o.flag} width={48} />{:else}<span class="icon">{o.icon}</span>{/if}
          <div class="what">
            <strong>{o.name}</strong>
            <span>{SHORT[o.treaty]} <em>{left(o)} s</em></span>
          </div>
        </header>
        <p>{TEXT[o.treaty]}</p>
        <div class="acts">
          <button type="button" class="yes" aria-label={t('{treaty} mit {name} annehmen', { treaty: SHORT[o.treaty], name: o.name })} onclick={() => actions.acceptOffer(o)}><Icon name="check" /> {t('Annehmen')}</button>
          <button type="button" class="no" aria-label={t('{treaty} von {name} ablehnen', { treaty: SHORT[o.treaty], name: o.name })} onclick={() => declined.add(o.key)}>{t('Ablehnen')}</button>
        </div>
        <i class="time" style:--left="{Math.min(1, left(o) / 30)}"></i>
      </article>
    {/each}
    {#if offers.length > shown}
      <button type="button" class="more" onclick={() => (all = !all)}>{all ? t('weniger zeigen') : t('+{n} weitere', { n: offers.length - shown })}</button>
    {/if}
  </section>
{/if}

<style>
  /* Directly under the ranking (main.ts keeps --rank-bottom at its lower edge). */
  .offers {
    position: absolute;
    right: 12px;
    top: calc(var(--rank-bottom, 12px) + 8px);
    z-index: 5;
    display: grid;
    gap: 8px;
    width: min(320px, calc(100vw - 24px));
    zoom: var(--ui, 1.22);
  }
  .offer {
    position: relative;
    display: grid;
    gap: 6px;
    padding: 10px 12px 12px;
    overflow: hidden;
    border: 1px solid var(--paper);
    border-radius: var(--radius);
    background: var(--panel);
    animation:
      in 0.18s var(--ease),
      nudge 0.6s var(--ease) 0.2s 3;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .icon {
    width: 48px;
    text-align: center;
    font-size: 1.8em;
  }
  .what {
    display: grid;
    min-width: 0;
    line-height: 1.25;
  }
  .what strong {
    font: 700 1.25em var(--font-display);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .what span {
    color: var(--muted);
  }
  .what em {
    margin-left: 6px;
    color: var(--text);
    font-style: normal;
    font-variant-numeric: tabular-nums;
  }
  p {
    margin: 0;
    color: var(--muted);
    font-size: 0.9em;
  }
  .acts {
    display: grid;
    grid-template-columns: 3fr 2fr;
    gap: 8px;
  }
  .acts button {
    padding: 8px 6px;
    font-weight: 600;
  }
  .yes {
    border-color: var(--paper);
    background: var(--paper);
    color: var(--ink);
  }
  .no {
    background: transparent;
  }
  .time {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 3px;
    width: 100%;
    background: var(--paper);
    transform: scaleX(var(--left));
    transform-origin: left;
    transition: transform 1s linear;
  }
  .more {
    padding: 5px;
    font-size: 0.85em;
  }
  @keyframes in {
    from {
      transform: translateX(24px);
      opacity: 0;
    }
  }
  @keyframes nudge {
    50% {
      transform: translateX(-6px);
    }
  }
</style>

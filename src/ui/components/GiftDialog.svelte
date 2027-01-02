<script lang="ts">
  import { quartOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import chest from '../../assets/3d/chest.webp';
  import { t } from '../../i18n';
  import * as account from '../../net/account';
  import { IN_CHEST, rarity, RARITIES, shopItem } from '../shop';
  import { play } from '../sound';
  import { loadOwned, openShop, ui } from '../store.svelte';
  import Dialog from './Dialog.svelte';
  import Gold from './Gold.svelte';
  import ItemArt from './ItemArt.svelte';

  /**
   * The welcome chest: one draw per account. The server draws; the reel only shows it - a strip of random things from
   * the shop runs past the mark and comes to rest on what the draw was.
   */
  const open = $derived(ui.dialog === 'gift');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TILE = 128;
  const STOP = 38;
  let state = $state<'shut' | 'rolling' | 'won'>('shut');
  let reel = $state<string[]>([]);
  let won = $state('');
  let error = $state('');
  let busy = $state(false);
  const at = new Tween(0, { duration: still ? 0 : 5600, easing: quartOut });
  // One tick per tile that passes the mark; `play` leaves out what comes too fast.
  const passed = $derived(Math.floor(at.current / TILE));
  $effect(() => {
    if (state === 'rolling' && passed > 0) play('click', 0.6);
  });
  const item = $derived(shopItem(won));

  async function unlock() {
    busy = true;
    error = '';
    const got = await account.openGift();
    busy = false;
    if ('error' in got) return void (error = got.error);
    won = got.item;
    reel = Array.from({ length: STOP + 6 }, (_, i) => (i === STOP ? won : IN_CHEST[Math.floor(Math.random() * IN_CHEST.length)].id));
    state = 'rolling';
    // Not dead centre every time: it stops somewhere on the tile.
    await at.set(STOP * TILE + (Math.random() - 0.5) * TILE * 0.6);
    state = 'won';
    play('reward');
    void loadOwned();
  }
  async function wear() {
    error = (await account.wearAvatar(won)) ?? '';
    if (!error) ui.dialog = null;
  }
</script>

{#snippet tile(id: string)}
  {@const x = shopItem(id)}
  <span class="tile" style:--tier={x ? rarity(x).color : RARITIES[3].color}><ItemArt {id} /><small>{x ? t(x.name) : t('Gold')}</small></span>
{/snippet}

<Dialog {open} title={t('Willkommenstruhe')} onclose={() => state !== 'rolling' && (ui.dialog = null)}>
  <div class="gift">
    {#if state === 'shut'}
      <img class="chest" src={chest} alt="" width="420" height="340" />
      {#if ui.profile?.gift}
        <p>{t('Deine Truhe hast du schon geöffnet.')}</p>
      {:else}
        <p>{t('Schön, dass du da bist! In dieser Truhe liegt etwas Zufälliges aus dem Shop: ein Profilbild, ein Farbset oder ein Flaggenplatz. Je wertvoller, desto seltener.')}</p>
        <button type="button" class="primary big" disabled={busy} onclick={unlock}>{t('Truhe öffnen')}</button>
      {/if}
    {:else if state === 'rolling'}
      <div class="window" aria-hidden="true"><div class="reel" style:transform="translateX({-at.current - TILE / 2}px)">{#each reel as id, i (i)}{@render tile(id)}{/each}</div></div>
      <p role="status">{t('Was liegt wohl drin?')}</p>
    {:else}
      <div class="won" style:--tier={item ? rarity(item).color : RARITIES[3].color}>
        <i class="rays" aria-hidden="true"></i>
        <div class="art"><ItemArt id={won} size={160} /></div>
      </div>
      <div role="status">
        {#if item}
          <strong>{t(item.name)}</strong>
          <small class="tier" style:--tier={rarity(item).color}>{t(rarity(item).name)}</small>
          <p>{item.kind === 'avatar' ? t('Ein Profilbild für dich.') : item.kind === 'colors' ? t('Ein Farbset für Gebiet und Grenze deiner Nation.') : t('Ein Platz mehr für eigene Flaggen.')}</p>
        {:else}
          <strong><Gold n={500} sign="+" /></strong>
          <p>{t('Du hast schon alles aus dem Shop. Dafür gibt es Gold.')}</p>
        {/if}
      </div>
      <div class="acts">
        {#if item?.kind === 'avatar'}<button type="button" class="primary" onclick={wear}>{t('Gleich tragen')}</button>{:else if item}<button type="button" class="primary" onclick={() => openShop(item.kind)}>{t('Im Shop ansehen')}</button>{/if}
        <button type="button" onclick={() => (ui.dialog = null)}>{t('Schließen')}</button>
      </div>
    {/if}
    <p class="error" role="alert">{error}</p>
  </div>
</Dialog>

<style>
  .gift {
    display: grid;
    justify-items: center;
    gap: 14px;
    min-height: 380px;
    align-content: center;
    text-align: center;
  }
  p {
    max-width: 44ch;
    margin: 0;
    color: var(--muted);
  }
  .error {
    color: var(--bad);
  }
  .chest {
    width: min(100%, 340px);
    height: auto;
    animation: hop 2.4s var(--ease) infinite;
  }
  .big {
    padding: 14px 32px;
    font-size: 1.2em;
  }
  .window {
    position: relative;
    width: 100%;
    overflow: hidden;
    border-radius: var(--radius-l);
    background: var(--bg);
    mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
  }
  /* The mark the reel stops under. */
  .window::after {
    position: absolute;
    inset: 0 auto 0 calc(50% - 2px);
    width: 4px;
    background: var(--gold);
    content: '';
  }
  .reel {
    display: flex;
    margin-left: 50%;
    padding: 14px 0;
    will-change: transform;
  }
  .tile {
    display: grid;
    flex: none;
    justify-items: center;
    align-content: space-between;
    gap: 6px;
    box-sizing: border-box;
    width: 120px;
    height: 132px;
    margin: 0 4px;
    padding: 12px 8px;
    border-bottom: 5px solid var(--tier);
    border-radius: var(--radius);
    background: var(--panel-2);
  }
  .tile small {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .won {
    position: relative;
    display: grid;
    place-items: center;
    width: 240px;
    height: 220px;
  }
  .art {
    position: relative;
    display: grid;
    place-items: center;
    width: 180px;
    height: 180px;
    animation: pop 0.5s cubic-bezier(0.2, 1.6, 0.4, 1) both;
  }
  .rays {
    position: absolute;
    inset: -20px;
    background: repeating-conic-gradient(color-mix(in srgb, var(--tier) 45%, transparent) 0 9deg, transparent 9deg 20deg);
    mask-image: radial-gradient(closest-side, #000 30%, transparent);
    animation: turn 24s linear infinite;
  }
  strong {
    display: block;
    font: 700 2em/1.1 var(--font-display);
  }
  .tier {
    display: inline-block;
    margin: 6px 0;
    padding: 2px 12px;
    border-radius: var(--radius);
    background: var(--tier);
    color: var(--ink);
    font-weight: 700;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  @keyframes hop {
    0%,
    70%,
    100% {
      transform: none;
    }
    78% {
      transform: translateY(-8px) rotate(-2deg);
    }
    86% {
      transform: rotate(2deg);
    }
  }
  @keyframes pop {
    from {
      transform: scale(0.3);
      opacity: 0;
    }
  }
  @keyframes turn {
    to {
      transform: rotate(1turn);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .chest,
    .art,
    .rays {
      animation: none;
    }
  }
</style>

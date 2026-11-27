<script lang="ts">
  import type { MapPackDefinition } from '../../core/maps/types';
  import { silhouette } from '../../osm/countries';
  import { optionsFor, playersFor } from '../store.svelte';
  import Icon from './Icon.svelte';

  let { pack, selected, disabled, onselect }: { pack: MapPackDefinition; selected: boolean; disabled: boolean; onselect: () => void } = $props();
  // The outline needs the country data (loaded once for the whole menu); until then the tile shows its box.
  const outline = $derived(silhouette(pack));
  const opts = $derived(optionsFor(pack));
</script>

<button type="button" class="tile" class:selected {disabled} aria-pressed={selected} onclick={onselect}>
  <div class="shape">
    {#await outline}
      <div class="placeholder"></div>
    {:then s}
      <svg viewBox="0 0 {s.width} {s.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <path d={s.other} class="other" />
        <path d={s.own} class="own" />
      </svg>
    {:catch}
      <div class="placeholder"></div>
    {/await}
  </div>
  <strong>{pack.name}</strong>
  <small>{opts.nations} Nationen · {opts.tribes} Stämme</small>
  <small class="players"><Icon name="groups" /> {playersFor(pack)} Spieler empfohlen</small>
</button>

<style>
  .tile {
    display: grid;
    align-content: start;
    gap: 2px;
    padding: 8px 8px 10px;
    text-align: left;
    border-radius: 12px;
  }
  .tile.selected {
    border-color: var(--gold);
    background: color-mix(in srgb, var(--gold) 10%, var(--panel-2));
    box-shadow: 0 0 0 1px var(--gold);
  }
  .shape {
    display: grid;
    place-items: center;
    height: 78px;
    margin-bottom: 6px;
    border-radius: 8px;
    background: radial-gradient(ellipse at 50% 40%, #13304d, #0b1622);
    overflow: hidden;
  }
  svg {
    width: 100%;
    height: 100%;
  }
  .own {
    fill: #ffd45e;
    fill-rule: evenodd;
    stroke: #fff1c4;
    stroke-width: 0.3;
  }
  .other {
    fill: #3d5a78;
    fill-rule: evenodd;
  }
  .tile:not(.selected) .own {
    fill: #c9b26a;
    stroke: none;
  }
  .placeholder {
    width: 60%;
    height: 50%;
    border-radius: 6px;
    background: #1d3550;
  }
  strong {
    line-height: 1.2;
  }
  small {
    color: var(--muted);
    font-size: 0.78em;
  }
  .players {
    color: #9fc6ff;
  }
</style>

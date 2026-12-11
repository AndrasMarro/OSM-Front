<script module lang="ts">
  const thumbs = new Map<string, string>();
</script>

<script lang="ts">
  import type { MapPackDefinition } from '../../core/maps/types';
  import { GridProjection } from '../../core/maps/projection';
  import { generatePlanet } from '../../core/maps/planets';
  import { hash } from '../../core/maps/synth';
  import { silhouette } from '../../osm/countries';
  import { paintGround, themeOf } from '../../render/themes';
  import { optionsFor, playersFor } from '../store.svelte';
  import Icon from './Icon.svelte';

  /** Small picture of a planet pack: the generated grid at width 192 in the theme palette, cached per pack. */
  function thumbnail(p: MapPackDefinition): string {
    if (p.terrain.type !== 'planet') return '';
    let url = thumbs.get(p.id);
    if (!url) {
      const w = 192;
      const h = Math.round((w * 495) / 768);
      const canvas = document.createElement('canvas');
      paintGround(canvas, generatePlanet(p.terrain.planet, w, h, p.terrain.seed), w, h, themeOf(p), hash, false);
      url = canvas.toDataURL();
      thumbs.set(p.id, url);
    }
    return url;
  }

  /** Editor maps: the mask decoded small, in the theme's palette. */
  async function maskThumbnail(p: MapPackDefinition): Promise<string> {
    if (p.terrain.type !== 'mask') return '';
    const key = `${p.id}:${p.terrain.url.length}`;
    let url = thumbs.get(key);
    if (url) return url;
    const img = new Image();
    img.src = p.terrain.url;
    await img.decode();
    const gw = p.grid.width;
    const gh = new GridProjection(p.bbox, gw).height;
    const w = Math.min(192, gw);
    const h = Math.max(1, Math.round((w * gh) / gw));
    const read = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!;
    read.imageSmoothingEnabled = false;
    read.drawImage(img, 0, 0, w, h);
    const px = read.getImageData(0, 0, w, h).data;
    const grid = new Uint8Array(w * h);
    for (let i = 0; i < grid.length; i++) grid[i] = px[i * 4];
    const canvas = document.createElement('canvas');
    paintGround(canvas, grid, w, h, themeOf(p), hash, false);
    url = canvas.toDataURL();
    thumbs.set(key, url);
    return url;
  }

  let { pack, selected, disabled, onselect }: { pack: MapPackDefinition; selected: boolean; disabled: boolean; onselect: () => void } = $props();
  // The outline needs the country data (loaded once for the whole menu); until then the tile shows its box.
  const outline = $derived(silhouette(pack));
  let maskThumb = $state('');
  $effect(() => {
    const p = pack;
    maskThumb = '';
    if (p.terrain.type === 'mask' && (p.theme ?? 'earth') !== 'earth') void maskThumbnail(p).then((u) => p === pack && (maskThumb = u)).catch(() => {});
  });
  const thumb = $derived(pack.terrain.type === 'planet' ? thumbnail(pack) : maskThumb);
  const opts = $derived(optionsFor(pack));
</script>

<button type="button" class="tile" class:selected {disabled} aria-pressed={selected} onclick={onselect}>
  <div class="shape">
    {#if thumb}
      <img src={thumb} alt="" />
    {:else}
    {#await outline}
      <div class="placeholder"></div>
    {:then s}
      <svg viewBox="0 0 {s.width} {s.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <path d={s.other} class="other" />
        <path d={s.own} class="own" />
        <path d={s.cut} class="cut" />
      </svg>
    {:catch}
      <div class="placeholder"></div>
    {/await}
    {/if}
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
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    image-rendering: pixelated;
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
  .cut {
    fill: none;
    stroke: #fff1c4;
    stroke-width: 0.8;
    stroke-dasharray: 2 1.5;
    vector-effect: non-scaling-stroke;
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

<script module lang="ts">
  const thumbs = new Map<string, string>();
</script>

<script lang="ts">
  import type { MapPackDefinition } from '../../core/maps/types';
  import { GridProjection } from '../../core/maps/projection';
  import { generatePlanet } from '../../core/maps/planets';
  import { hash } from '../../core/maps/synth';
  import { t, tn } from '../../i18n';
  import { silhouette } from '../../osm/countries';
  import { paintGround, themeOf } from '../../render/themes';
  import { optionsFor, playersFor, ui } from '../store.svelte';
  import { formatYear } from '../years';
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
    // An atlas map has a mask too, but its picture is the projected outline.
    if (p.terrain.type === 'mask' && (p.theme ?? 'earth') !== 'earth' && p.theme !== 'atlas') void maskThumbnail(p).then((u) => p === pack && (maskThumb = u)).catch(() => {});
  });
  const thumb = $derived(pack.terrain.type === 'planet' ? thumbnail(pack) : maskThumb);
  const opts = $derived(optionsFor(pack));
</script>

<button type="button" class="tile" class:selected {disabled} aria-pressed={selected} onclick={onselect}>
  <div class="shape" class:space={pack.theme === 'atlas'}>
    {#if thumb}
      <img src={thumb} alt="" />
    {:else}
    {#await outline}
      <div class="placeholder"></div>
    {:then s}
      <svg viewBox="0 0 {s.width} {s.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <path d={s.globe} class="globe" />
        <path d={s.other} class="other" />
        <path d={s.own} class="own" />
        <path d={s.cut} class="cut" />
      </svg>
    {:catch}
      <div class="placeholder"></div>
    {/await}
    {/if}
  </div>
  <strong>{tn(pack.name)}</strong>
  {#if pack.year !== undefined}<small>{formatYear(pack.year)}</small>{/if}
  {#if ui.game === 'main'}<small>{opts.nations === 1 ? t('1 Nation') : t('{n} Nationen', { n: opts.nations })}{opts.tribes ? ` · ${opts.tribes === 1 ? t('1 Stamm') : t('{n} Stämme', { n: opts.tribes })}` : ''}</small>{/if}
  <small><Icon name="groups" /> {t('{players} Spieler empfohlen', { players: playersFor(pack) })}</small>
</button>

<style>
  .tile {
    display: grid;
    align-content: start;
    gap: 2px;
    padding: 6px 6px 8px;
    text-align: left;
  }
  .shape {
    display: grid;
    place-items: center;
    height: 78px;
    margin-bottom: 6px;
    border-radius: var(--radius);
    background: var(--sea);
    overflow: hidden;
  }
  .space {
    background: #0b0f15;
  }
  .globe {
    fill: var(--sea);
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
    fill: var(--land);
    fill-rule: evenodd;
  }
  .cut {
    fill: none;
    stroke: var(--paper);
    stroke-width: 0.8;
    stroke-dasharray: 2 1.5;
    vector-effect: non-scaling-stroke;
  }
  .other {
    fill: var(--out);
    fill-rule: evenodd;
  }
  .placeholder {
    width: 60%;
    height: 50%;
    border-radius: var(--radius);
    background: var(--out);
  }
  strong {
    font: 700 1.2em/1.15 var(--font-display);
  }
  small {
    color: var(--muted);
    font-size: 0.86em;
  }
</style>

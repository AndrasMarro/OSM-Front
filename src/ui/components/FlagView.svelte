<script lang="ts">
  import type { Flag } from '../../core/nation';
  import { drawFlag } from '../../render/flag';
  import { flagUrl } from '../../render/flag-library';

  /** A flag at any size, drawn the same way as on the map: 3:2, pictures cropped like `object-fit: cover`. */
  let { flag, width = 96, title = '' }: { flag: Flag; width?: number; title?: string } = $props();
  const height = $derived(Math.round((width * 2) / 3));
  const picture = $derived(flag.preset ? flagUrl(flag.preset) : undefined);
  let canvas = $state<HTMLCanvasElement>();
  $effect(() => {
    if (picture || !canvas) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    drawFlag(canvas.getContext('2d')!, flag, 0, 0, canvas.width, canvas.height);
  });
</script>

{#if picture}
  <img class="flagview" src={picture} alt={title} {title} style:width="{width}px" style:height="{height}px" />
{:else}
  <canvas bind:this={canvas} class="flagview" aria-label={title} {title} style:width="{width}px" style:height="{height}px"></canvas>
{/if}

<style>
  .flagview {
    display: block;
    flex: none;
    object-fit: cover;
    border-radius: 3px;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 45%);
  }
</style>

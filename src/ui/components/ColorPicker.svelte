<script lang="ts">
  import { t } from '../../i18n';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';

  /** A group of colours; with a `price` it is locked and leads to the shop. */
  export interface ColorSet {
    name: string;
    colors: string[];
    price?: number;
  }
  /**
   * A colour as a swatch; a click opens a palette, a hex field and the system picker. `sets`: the palettes to
   * choose from (default: all strong flag colours); `free`: the price of the hex field and picker while locked.
   */
  let { value = $bindable(), label, sets, free, onlocked }: { value: string; label: string; sets?: ColorSet[]; free?: number; onlocked?: () => void } = $props();
  const PALETTE = [
    '#c8102e', '#e0452f', '#e07a1f', '#f2b600', '#ffd45e', '#f5f0e1',
    '#ffffff', '#c9d1db', '#6b7785', '#2b2f36', '#101820', '#000000',
    '#1fa860', '#0f6b3a', '#477050', '#11a7b8', '#5fb0ff', '#2478ff',
    '#1f4fa3', '#12264d', '#8d4be0', '#5b2a86', '#e0559d', '#8b0000',
  ];
  const groups = $derived<ColorSet[]>(sets ?? [{ name: '', colors: PALETTE }]);
  let open = $state(false);
  let root: HTMLElement;
  let pop: HTMLElement | undefined = $state();
  let at = $state('');
  let hex = $state('');
  $effect(() => {
    hex = value;
  });
  const pick = (c: string) => {
    value = c;
    open = false;
  };
  const shop = () => {
    open = false;
    onlocked?.();
  };
  const typed = () => {
    const v = hex.trim().replace(/^([0-9a-f]{6})$/i, '#$1');
    if (/^#[0-9a-f]{6}$/i.test(v)) value = v.toLowerCase();
  };
  /** Over the dialog instead of inside its scrolling column, which would cut it off; always fully in the window. */
  const place = () => {
    if (!pop) return;
    const b = root.getBoundingClientRect();
    const left = Math.max(8, Math.min(b.left, innerWidth - pop.offsetWidth - 8));
    at = `left:${left}px;top:${Math.max(8, Math.min(b.bottom + 6, innerHeight - pop.offsetHeight - 8))}px`;
  };
  $effect(place);
  const outside = (e: PointerEvent) => {
    if (open && !root.contains(e.target as Node)) open = false;
  };
</script>

<svelte:window onpointerdown={outside} onresize={place} onscrollcapture={place} />

<div class="picker" bind:this={root}>
  <button type="button" class="swatch-button" aria-label="{label}: {value}" aria-expanded={open} onclick={() => (open = !open)}>
    <span class="swatch" style:background={value}></span>
    <span class="text"><small>{label}</small><code>{value}</code></span>
  </button>
  {#if open}
    <div class="pop" bind:this={pop} style={at} role="dialog" aria-label={label}>
      {#each groups as g (g.name)}
        {#if g.name}<small class="name">{g.name}</small>{/if}
        {#if g.price !== undefined}
          <button type="button" class="locked" aria-label={t('{name} im Shop ansehen, {n} Gold', { name: g.name, n: g.price })} onclick={shop}>
            <span class="strip" aria-hidden="true">{#each g.colors as c (c)}<i style:background={c}></i>{/each}</span>
            <Icon name="lock" /><Gold n={g.price} />
          </button>
        {:else}
          <div class="grid">
            {#each g.colors as c (c)}
              <button type="button" class="cell" class:on={c === value} style:background={c} aria-label={c} onclick={() => pick(c)}></button>
            {/each}
          </div>
        {/if}
      {/each}
      {#if free !== undefined}
        <button type="button" class="locked wide" onclick={shop}><Icon name="lock" /> {t('Freie Farbwahl')} <Gold n={free} /></button>
      {:else}
        <div class="row">
          <input aria-label={t('Hex-Farbe')} bind:value={hex} oninput={typed} maxlength="7" spellcheck="false" />
          <label class="native" title={t('Eigene Farbe')}>
            <span>{t('Eigene …')}</span>
            <input type="color" bind:value />
          </label>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .picker {
    position: relative;
  }
  .swatch-button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 6px 10px 6px 6px;
    text-align: left;
  }
  .swatch {
    width: 30px;
    height: 30px;
    flex: none;
    border-radius: var(--radius);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 18%);
  }
  .text {
    display: grid;
    line-height: 1.15;
  }
  small {
    color: var(--muted);
  }
  .text code {
    font-size: 0.85em;
    color: var(--text);
  }
  .pop {
    position: fixed;
    z-index: 20;
    display: grid;
    gap: 6px;
    width: 232px;
    max-height: calc(100dvh - 16px);
    padding: 10px;
    overflow-y: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius-l);
    background: var(--panel-2);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 5px;
  }
  .cell {
    aspect-ratio: 1;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 16%);
  }
  .cell.on {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .locked {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 0;
    padding: 4px 8px 4px 4px;
  }
  .wide {
    justify-content: space-between;
    margin-top: 4px;
    padding: 7px 8px;
  }
  .strip {
    display: flex;
    flex: 1;
    height: 18px;
    overflow: hidden;
    border-radius: var(--radius);
  }
  .strip i {
    flex: 1;
  }
  .row {
    display: flex;
    gap: 6px;
    margin-top: 4px;
  }
  .row > input {
    width: 0;
    flex: 1;
    font-family: ui-monospace, monospace;
  }
  .native {
    position: relative;
    display: grid;
    place-items: center;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    cursor: pointer;
    white-space: nowrap;
  }
  .native input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }
</style>

<script lang="ts">
  /** A colour as a swatch; a click opens a palette of strong flag colours, a hex field and the system picker. */
  let { value = $bindable(), label }: { value: string; label: string } = $props();
  const PALETTE = [
    '#c8102e', '#e0452f', '#e07a1f', '#f2b600', '#ffd45e', '#f5f0e1',
    '#ffffff', '#c9d1db', '#6b7785', '#2b2f36', '#101820', '#000000',
    '#1fa860', '#0f6b3a', '#477050', '#11a7b8', '#5fb0ff', '#2478ff',
    '#1f4fa3', '#12264d', '#8d4be0', '#5b2a86', '#e0559d', '#8b0000',
  ];
  let open = $state(false);
  let root: HTMLElement;
  let hex = $state('');
  $effect(() => {
    hex = value;
  });
  const pick = (c: string) => {
    value = c;
    open = false;
  };
  const typed = () => {
    const v = hex.trim().replace(/^([0-9a-f]{6})$/i, '#$1');
    if (/^#[0-9a-f]{6}$/i.test(v)) value = v.toLowerCase();
  };
  const outside = (e: PointerEvent) => {
    if (open && !root.contains(e.target as Node)) open = false;
  };
</script>

<svelte:window onpointerdown={outside} />

<div class="picker" bind:this={root}>
  <button type="button" class="swatch-button" aria-label="{label}: {value}" aria-expanded={open} onclick={() => (open = !open)}>
    <span class="swatch" style:background={value}></span>
    <span class="text"><small>{label}</small><code>{value}</code></span>
  </button>
  {#if open}
    <div class="pop" role="dialog" aria-label={label}>
      <div class="grid">
        {#each PALETTE as c (c)}
          <button type="button" class="cell" class:on={c === value} style:background={c} aria-label={c} onclick={() => pick(c)}></button>
        {/each}
      </div>
      <div class="row">
        <input aria-label="Hex-Farbe" bind:value={hex} oninput={typed} maxlength="7" spellcheck="false" />
        <label class="native" title="Eigene Farbe">
          <span>Eigene …</span>
          <input type="color" bind:value />
        </label>
      </div>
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
    border-radius: 7px;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 18%);
  }
  .text {
    display: grid;
    line-height: 1.15;
  }
  .text small {
    color: var(--muted);
  }
  .text code {
    font-size: 0.85em;
    color: var(--text);
  }
  .pop {
    position: absolute;
    z-index: 20;
    top: calc(100% + 6px);
    left: 0;
    width: 232px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--panel-2);
    box-shadow: 0 12px 32px rgb(0 0 0 / 50%);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
  }
  .cell {
    aspect-ratio: 1;
    padding: 0;
    border: 0;
    border-radius: 7px;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 16%);
  }
  .cell.on {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .row {
    display: flex;
    gap: 6px;
    margin-top: 10px;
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
    border-radius: 8px;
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

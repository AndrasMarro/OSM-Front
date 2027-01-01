<script lang="ts">
  import { t } from '../../i18n';
  import { formatSpan, formatYear, PERIODS, yearStops, type Span } from '../years';

  /** From/to filter over the years that occur; `range` null means all of them. */
  let { years, range = $bindable() }: { years: number[]; range: Span | null } = $props();

  const stops = $derived(yearStops(years));
  const last = $derived(stops.length - 1);
  const span = $derived<Span>(range ?? [stops[0], stops[last]]);
  const at = (year: number, fallback: number) => {
    const i = stops.findIndex((s) => s >= year);
    return i < 0 ? fallback : i;
  };
  const lo = $derived(at(span[0], last));
  const hi = $derived(at(span[1], last));
  const pct = (i: number) => (last ? (i / last) * 100 : 0);
  const clamp = ([from, to]: [number, number]): Span => [Math.max(from, stops[0]), Math.min(to, stops[last])];
  // A period that lies outside the available years is not offered.
  const periods = $derived(PERIODS.filter(([, from, to]) => from < stops[last] && to > stops[0]));
  const same = (s: Span) => range !== null && range[0] === s[0] && range[1] === s[1];

  function move(thumb: 0 | 1, input: HTMLInputElement) {
    const i = thumb ? Math.max(+input.value, lo) : Math.min(+input.value, hi);
    input.value = String(i); // the thumbs cannot pass each other
    range = thumb ? [stops[lo], stops[i]] : [stops[i], stops[hi]];
  }
</script>

<div class="years" role="group" aria-label={t('Nach Jahreszahl filtern')}>
  <div class="quick">
    <button type="button" aria-pressed={range === null} onclick={() => (range = null)}>{t('Alle')}</button>
    {#each periods as [label, from, to] (label)}
      <button type="button" aria-pressed={same(clamp([from, to]))} onclick={() => (range = clamp([from, to]))}>{label}</button>
    {/each}
  </div>
  <div class="slider">
    <div class="track"><i style="left: {pct(lo)}%; right: {100 - pct(hi)}%"></i></div>
    <input type="range" min="0" max={last} value={lo} aria-label={t('Von Jahr')} aria-valuetext={formatYear(stops[lo])} style:z-index={lo === last ? 2 : 1} oninput={(e) => move(0, e.currentTarget)} />
    <input type="range" min="0" max={last} value={hi} aria-label={t('Bis Jahr')} aria-valuetext={formatYear(stops[hi])} style:z-index="1" oninput={(e) => move(1, e.currentTarget)} />
  </div>
  <output aria-live="polite">{formatSpan(span)}</output>
</div>

<style>
  .years {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .quick button {
    padding: 3px 10px;
    font-size: 0.92em;
  }
  .quick button[aria-pressed='true'] {
    border-color: var(--paper);
    background: var(--paper);
    color: var(--ink);
  }
  .slider {
    position: relative;
    height: 28px;
  }
  .track {
    position: absolute;
    inset: 12px 10px;
    border-radius: 2px;
    background: var(--line);
  }
  .track i {
    position: absolute;
    top: 0;
    bottom: 0;
    background: var(--paper);
  }
  /* Two inputs over one track: only their thumbs take the pointer. */
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    appearance: none;
    pointer-events: none;
  }
  input::-webkit-slider-thumb {
    width: 20px;
    height: 20px;
    border: 3px solid var(--paper);
    border-radius: 50%;
    background: var(--bg);
    appearance: none;
    cursor: pointer;
    pointer-events: auto;
  }
  input::-moz-range-thumb {
    box-sizing: border-box;
    width: 20px;
    height: 20px;
    border: 3px solid var(--paper);
    border-radius: 50%;
    background: var(--bg);
    cursor: pointer;
    pointer-events: auto;
  }
  input:focus-visible::-webkit-slider-thumb {
    outline: 2px solid var(--paper);
    outline-offset: 2px;
  }
  input:focus-visible::-moz-range-thumb {
    outline: 2px solid var(--paper);
    outline-offset: 2px;
  }
  output {
    color: var(--muted);
    text-align: center;
  }
</style>

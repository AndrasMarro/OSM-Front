<script lang="ts">
  import { PRESETS } from '../../core/maps/presets';
  import { t } from '../../i18n';
  import { actions, currentMapId, locked, ui } from '../store.svelte';
  import type { Span } from '../years';
  import CustomMaps from './CustomMaps.svelte';
  import HistoricNotice from './HistoricNotice.svelte';
  import Icon from './Icon.svelte';
  import MapTile from './MapTile.svelte';
  import YearFilter from './YearFilter.svelte';

  /** The maps by category, for the setup of both games. */
  let { cities = true, onpick }: { /** City maps are too small a board for provinces. */ cities?: boolean; onpick?: () => void } = $props();

  const CONTINENTS = new Set(['World', 'WorldEqualArea', 'Europe', 'Asia', 'Africa', 'Americas', 'NorthAmerica', 'SouthAmerica', 'Australia', 'Antarctica']);
  const CITIES = new Set(['Vienna', 'Berlin', 'London', 'Paris', 'Rome', 'Moscow', 'Istanbul', 'NewYork', 'Beijing', 'Tokyo']);
  const presetIds = new Set(PRESETS.map((p) => p.id));
  const fantasy = (id: string) => ['mars', 'moon', 'plain'].includes(ui.maps.find((p) => p.id === id)?.theme ?? '') && presetIds.has(id);
  const inCities = (id: string) => CITIES.has(id);
  /** A map with a year is a historic one. */
  const historic = (id: string) => ui.maps.find((p) => p.id === id)?.year !== undefined;
  const CATEGORIES: [string, string, (id: string) => boolean][] = [
    [t('Welt & Kontinente'), 'public', (id) => CONTINENTS.has(id)],
    [t('Regionen & Länder'), 'landscape', (id) => presetIds.has(id) && !CONTINENTS.has(id) && !fantasy(id) && !historic(id) && !CITIES.has(id)],
    [t('Historische Reiche'), 'account_balance', historic],
    [t('Städte'), 'location_city', inCities],
    [t('Fantasy-Welten'), 'rocket_launch', fantasy],
    [t('Eigene Karten'), 'edit', (id) => !presetIds.has(id)],
  ];
  const categories = $derived(cities ? CATEGORIES : CATEGORIES.filter(([, , has]) => has !== inCities));
  let picked = $state(CATEGORIES.find(([, , has]) => has(currentMapId()))?.[0]);
  const category = $derived(categories.find(([label]) => label === picked) ?? categories[0]);
  const inCategory = $derived(ui.maps.filter((p) => category[2](p.id)));
  // The historic maps are sorted by their year and can be narrowed to a span of years.
  const dated = $derived(category[2] === historic);
  let range = $state<Span | null>(null);
  const shown = $derived(
    dated ? inCategory.filter((p) => !range || (p.year! >= range[0] && p.year! <= range[1])).sort((a, b) => a.year! - b.year!) : inCategory,
  );
  const pack = $derived(ui.maps.find((p) => p.id === currentMapId()));
  const isLocked = $derived(locked());
  const pick = (id: string) => {
    actions.selectMap(id);
    onpick?.();
  };
</script>

<div class="chips" role="tablist">
  {#each categories as [label, ic] (label)}
    <button type="button" role="tab" aria-selected={category[0] === label} onclick={() => (picked = label)}><Icon name={ic} /> {label}</button>
  {/each}
</div>
{#if dated}<div class="filter"><YearFilter years={inCategory.map((p) => p.year!)} bind:range /></div>{/if}
{#if pack?.id === 'GermanReich'}<div class="filter"><HistoricNotice /></div>{/if}
<div class="grid">
  {#each shown as p (p.id)}
    <MapTile pack={p} selected={p.id === currentMapId()} disabled={isLocked} onselect={() => pick(p.id)} />
  {:else}
    {#if dated}
      <p class="muted">{t('Keine Karte in diesem Zeitraum.')}</p>
      <button type="button" onclick={() => (range = null)}>{t('Filter zurücksetzen')}</button>
    {:else}
      <p class="muted">{t('Noch keine eigenen Karten – lege unten eine an oder importiere eine Datei.')}</p>
    {/if}
  {/each}
</div>
{#if pack?.area === 'rome-117'}<p class="muted">{t('Historische Grenzen: Ancient World Mapping Center, UNC (ODbL)')}</p>
{:else if pack?.area}<p class="muted">{t('Grenzen angenähert aus heutigen Verwaltungsgrenzen (Natural Earth)')}</p>{/if}
{#if category[1] === 'edit'}<CustomMaps />{/if}

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chips button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
  }
  .filter {
    margin-top: 10px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 8px;
    margin-top: 10px;
  }
  .muted {
    color: var(--muted);
  }
</style>

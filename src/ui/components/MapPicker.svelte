<script lang="ts">
  import { PRESETS } from '../../core/maps/presets';
  import { actions, currentMapId, locked, ui } from '../store.svelte';
  import CustomMaps from './CustomMaps.svelte';
  import Icon from './Icon.svelte';
  import MapTile from './MapTile.svelte';

  /** The maps by category, for the setup of both games. */
  let { cities = true, onpick }: { /** City maps are too small a board for provinces. */ cities?: boolean; onpick?: () => void } = $props();

  const CONTINENTS = new Set(['World', 'WorldEqualArea', 'Europe', 'Asia', 'Africa', 'Americas', 'NorthAmerica', 'SouthAmerica', 'Australia', 'Antarctica']);
  const EMPIRES = new Set(['RomanEmpire', 'MongolEmpire', 'OttomanEmpire', 'Qing', 'AustriaHungary', 'BritishEmpire', 'GermanReich', 'JapaneseEmpire', 'SovietUnion',
    'SpanishEmpire', 'PortugueseEmpire', 'FrenchEmpire', 'ItalianEmpire', 'DutchEmpire', 'GermanEmpire', 'ByzantineEmpire', 'HolyRomanEmpire', 'FrankishEmpire', 'UmayyadCaliphate', 'AlexanderEmpire', 'RussianEmpire']);
  const CITIES = new Set(['Vienna', 'Berlin', 'London', 'Paris', 'Rome', 'Moscow', 'Istanbul', 'NewYork', 'Beijing', 'Tokyo']);
  const presetIds = new Set(PRESETS.map((p) => p.id));
  const fantasy = (id: string) => ['mars', 'moon', 'plain'].includes(ui.maps.find((p) => p.id === id)?.theme ?? '') && presetIds.has(id);
  const inCities = (id: string) => CITIES.has(id);
  const CATEGORIES: [string, string, (id: string) => boolean][] = [
    ['Welt & Kontinente', 'public', (id) => CONTINENTS.has(id)],
    ['Regionen & Länder', 'landscape', (id) => presetIds.has(id) && !CONTINENTS.has(id) && !fantasy(id) && !EMPIRES.has(id) && !CITIES.has(id)],
    ['Historische Reiche', 'account_balance', (id) => EMPIRES.has(id)],
    ['Städte', 'location_city', inCities],
    ['Fantasy-Welten', 'rocket_launch', fantasy],
    ['Eigene Karten', 'edit', (id) => !presetIds.has(id)],
  ];
  const categories = $derived(cities ? CATEGORIES : CATEGORIES.filter(([, , has]) => has !== inCities));
  let picked = $state(CATEGORIES.find(([, , has]) => has(currentMapId()))?.[0]);
  const category = $derived(categories.find(([label]) => label === picked) ?? categories[0]);
  const shown = $derived(ui.maps.filter((p) => category[2](p.id)));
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
<div class="grid">
  {#each shown as p (p.id)}
    <MapTile pack={p} selected={p.id === currentMapId()} disabled={isLocked} onselect={() => pick(p.id)} />
  {:else}
    <p class="muted">Noch keine eigenen Karten – lege unten eine an oder importiere eine Datei.</p>
  {/each}
</div>
{#if pack?.area === 'rome-117'}<p class="muted">Historische Grenzen: Ancient World Mapping Center, UNC (ODbL)</p>
{:else if pack?.area}<p class="muted">Grenzen angenähert aus heutigen Verwaltungsgrenzen (Natural Earth)</p>{/if}
{#if category[0] === 'Eigene Karten'}<CustomMaps />{/if}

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

<script lang="ts">
  import { EMBLEM_PLACES, EMBLEMS, FLAG_LAYOUTS, FLAG_OVERLAYS, type Flag } from '../../core/nation';
  import { NATION_PRESETS, type NationPreset } from '../../core/nation-presets';
  import { flagUrl } from '../../render/flag-library';
  import ColorPicker from './ColorPicker.svelte';
  import FlagView from './FlagView.svelte';

  /**
   * The flag in layers: a library flag, or a field (pattern and three colours), a second layer on top
   * and an emblem with its place and size. Every option is shown as a small flag in the current colours.
   */
  let { flag, onchange, onpreset }: { flag: Flag; onchange: (flag: Flag) => void; onpreset: (preset: NationPreset) => void } = $props();

  const LAYOUT: Record<Flag['layout'], string> = { plain: 'Einfarbig', biH: 'Zwei Streifen', biV: 'Zwei Bahnen', triH: 'Trikolore', triV: 'Trikolore senkrecht', cross: 'Kreuz', nordic: 'Skandinavisches Kreuz', saltire: 'Andreaskreuz', quarters: 'Geviert', diagonal: 'Schräg geteilt', circle: 'Scheibe' };
  const OVERLAY: Record<NonNullable<Flag['overlay']>, string> = { none: 'Keine', canton: 'Obereck', hoist: 'Liekbahn', triangle: 'Dreieck', border: 'Bord', stripe: 'Mittelstreifen', disc: 'Kreis' };
  const EMBLEM: Record<Flag['emblem'], string> = { none: 'Keins', star: 'Stern', eagle: 'Adler', crown: 'Krone', shield: 'Schild', gear: 'Zahnrad', anchor: 'Anker', bolt: 'Blitz', sun: 'Sonne', crescent: 'Halbmond', mountain: 'Berge', tree: 'Baum' };
  const PLACE: Record<NonNullable<Flag['emblemPlace']>, string> = { center: 'Mitte', canton: 'Obereck', hoist: 'Liek' };
  const SIZE: Record<NonNullable<Flag['emblemSize']>, string> = { s: 'Klein', m: 'Mittel', l: 'Groß' };

  // Opens where the current flag comes from; the player switches freely afterwards.
  // svelte-ignore state_referenced_locally
  let tab = $state<'library' | 'own'>(flag.preset ? 'library' : 'own');
  let query = $state('');
  // The editor works on the self-made design; a library flag is kept apart in `preset`.
  const own = $derived<Flag>({ ...flag, preset: undefined });
  const set = (patch: Partial<Flag>) => onchange({ ...own, ...patch });
  const color = (i: 0 | 1 | 2, c: string) => {
    const colors = [...own.colors] as Flag['colors'];
    colors[i] = c;
    set({ colors });
  };
  // Only presets with a real picture are offered; a category without any disappears.
  const available = NATION_PRESETS.filter((p) => flagUrl(p.id));
  const CATEGORIES = (
    [
      ['modern', 'Heute'],
      ['historic', 'Historisch'],
      ['ancient', 'Antike'],
      ['fantasy', 'Fantasy'],
    ] as const
  ).filter(([id]) => available.some((p) => p.category === id));
  const own0 = available.find((p) => p.id === flag.preset)?.category;
  // svelte-ignore state_referenced_locally
  let category = $state<NationPreset['category']>(own0 ?? CATEGORIES[0]?.[0] ?? 'modern');
  // A search looks through every category; without one the chosen category is shown.
  const presets = $derived(available.filter((p) => (query.trim() ? p.name.toLowerCase().includes(query.trim().toLowerCase()) : p.category === category)));
  const groups = $derived(CATEGORIES.map(([id, label]) => [label, presets.filter((p) => p.category === id)] as const));
</script>

<div class="designer">
  <div class="tabs" role="tablist">
    <button type="button" role="tab" aria-selected={tab === 'library'} onclick={() => (tab = 'library')}>Vorlagen</button>
    <button type="button" role="tab" aria-selected={tab === 'own'} onclick={() => (tab = 'own')}>Eigene Flagge</button>
  </div>

  {#if tab === 'library'}
    <input class="search" type="search" placeholder="Staat, Reich oder Kolonie suchen …" bind:value={query} aria-label="Vorlage suchen" />
    {#if !query.trim()}
      <div class="cats" role="tablist" aria-label="Kategorie">
        {#each CATEGORIES as [id, label] (id)}
          <button type="button" role="tab" class:on={category === id} aria-selected={category === id} onclick={() => (category = id)}>{label}</button>
        {/each}
      </div>
    {/if}
    <div class="library">
      {#each groups as [label, list] (label)}
        {#if list.length}
          <h4>{label}</h4>
          <div class="presets">
            {#each list as p (p.id)}
              <button type="button" class="preset" class:on={flag.preset === p.id} onclick={() => onpreset(p)}>
                <FlagView flag={{ ...own, preset: p.id }} width={54} />
                <span>{p.name}</span>
              </button>
            {/each}
          </div>
        {/if}
      {/each}
    </div>
  {:else}
    <details open>
      <summary><span>1</span> Grundmuster und Farben</summary>
      <div class="options">
        {#each FLAG_LAYOUTS as layout (layout)}
          <button type="button" class="option" class:on={own.layout === layout} title={LAYOUT[layout]} onclick={() => set({ layout })}>
            <FlagView flag={{ ...own, layout, overlay: 'none', emblem: 'none' }} width={60} />
            <small>{LAYOUT[layout]}</small>
          </button>
        {/each}
      </div>
      <div class="colors">
        <ColorPicker label="Farbe 1" bind:value={() => own.colors[0], (c) => color(0, c)} />
        <ColorPicker label="Farbe 2" bind:value={() => own.colors[1], (c) => color(1, c)} />
        <ColorPicker label="Farbe 3" bind:value={() => own.colors[2], (c) => color(2, c)} />
      </div>
    </details>
    <details open>
      <summary><span>2</span> Auflage</summary>
      <div class="options">
        {#each FLAG_OVERLAYS as overlay (overlay)}
          <button type="button" class="option" class:on={(own.overlay ?? 'none') === overlay} title={OVERLAY[overlay]} onclick={() => set({ overlay, overlayColor: own.overlayColor ?? own.colors[2] })}>
            <FlagView flag={{ ...own, overlay, overlayColor: own.overlayColor ?? own.colors[2], emblem: 'none' }} width={60} />
            <small>{OVERLAY[overlay]}</small>
          </button>
        {/each}
      </div>
      {#if (own.overlay ?? 'none') !== 'none'}
        <div class="colors one">
          <ColorPicker label="Farbe der Auflage" bind:value={() => own.overlayColor ?? own.colors[2], (overlayColor) => set({ overlayColor })} />
        </div>
      {/if}
    </details>
    <details open>
      <summary><span>3</span> Emblem</summary>
      <div class="options">
        {#each EMBLEMS as emblem (emblem)}
          <button type="button" class="option" class:on={own.emblem === emblem} title={EMBLEM[emblem]} onclick={() => set({ emblem })}>
            <FlagView flag={{ ...own, emblem }} width={60} />
            <small>{EMBLEM[emblem]}</small>
          </button>
        {/each}
      </div>
      {#if own.emblem !== 'none'}
        <div class="emblem-row">
          <ColorPicker label="Farbe des Emblems" bind:value={() => own.emblemColor, (emblemColor) => set({ emblemColor })} />
          <div class="segmented" role="radiogroup" aria-label="Position">
            {#each EMBLEM_PLACES as place (place)}
              <button type="button" role="radio" aria-checked={(own.emblemPlace ?? 'center') === place} onclick={() => set({ emblemPlace: place })}>{PLACE[place]}</button>
            {/each}
          </div>
          <div class="segmented" role="radiogroup" aria-label="Größe">
            {#each ['s', 'm', 'l'] as const as size (size)}
              <button type="button" role="radio" aria-checked={(own.emblemSize ?? 'm') === size} onclick={() => set({ emblemSize: size })}>{SIZE[size]}</button>
            {/each}
          </div>
        </div>
      {/if}
    </details>
  {/if}
</div>

<style>
  .cats {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .cats button {
    padding: 4px 12px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--bg);
    color: var(--muted);
    cursor: pointer;
  }
  .cats button.on {
    border-color: var(--accent);
    color: var(--text);
  }
  .designer {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 4px;
    border-radius: 10px;
    background: var(--bg);
  }
  .tabs button {
    border: 0;
    background: transparent;
  }
  .tabs button[aria-selected='true'] {
    background: var(--panel-2);
    color: var(--text);
    box-shadow: 0 0 0 1px var(--line);
  }
  .search {
    width: 100%;
  }
  .library {
    max-height: 430px;
    overflow-y: auto;
    padding-right: 4px;
  }
  h4 {
    margin: 10px 0 6px;
    color: var(--muted);
    font-size: 0.8em;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .presets {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 6px;
  }
  .preset {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 8px 5px 5px;
    text-align: left;
  }
  .preset span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .on {
    border-color: var(--accent) !important;
    background: color-mix(in srgb, var(--accent) 16%, var(--panel-2)) !important;
  }
  details {
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--bg);
  }
  summary {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    cursor: pointer;
    font-weight: 600;
  }
  summary span {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--accent);
    font-size: 0.75em;
  }
  .options {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
    gap: 6px;
    padding: 0 12px 10px;
  }
  .option {
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 6px 4px;
  }
  .option small {
    overflow: hidden;
    max-width: 100%;
    color: var(--muted);
    font-size: 0.72em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .colors {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
    padding: 0 12px 12px;
  }
  .colors.one {
    grid-template-columns: minmax(0, 220px);
  }
  .emblem-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 0 12px 12px;
  }
  .segmented {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 9px;
    background: var(--panel);
  }
  .segmented button {
    padding: 5px 10px;
    border: 0;
    background: transparent;
  }
  .segmented button[aria-checked='true'] {
    background: var(--accent);
    color: #fff;
  }
</style>

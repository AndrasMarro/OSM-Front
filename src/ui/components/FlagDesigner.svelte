<script lang="ts">
  import { EMBLEM_PLACES, EMBLEMS, FLAG_LAYOUTS, FLAG_OVERLAYS, type Flag } from '../../core/nation';
  import { NATION_PRESETS, type NationPreset } from '../../core/nation-presets';
  import { lang, t, tn } from '../../i18n';
  import { flagUrl } from '../../render/flag-library';
  import { flagSlots } from '../shop';
  import { setFlags, ui } from '../store.svelte';
  import { formatSpan, overlaps, type Span } from '../years';
  import ColorPicker from './ColorPicker.svelte';
  import FlagSlots from './FlagSlots.svelte';
  import FlagView from './FlagView.svelte';
  import HistoricNotice from './HistoricNotice.svelte';
  import Icon from './Icon.svelte';
  import YearFilter from './YearFilter.svelte';

  /**
   * The flag in layers: a library flag, or a field (pattern and three colours), a second layer on top
   * and an emblem with its place and size. Every option is shown as a small flag in the current colours.
   */
  let { flag, onchange, onpreset }: { flag: Flag; onchange: (flag: Flag) => void; onpreset: (preset: NationPreset) => void } = $props();

  const LAYOUT: Record<Flag['layout'], string> = { plain: t('Einfarbig'), biH: t('Zwei Streifen'), biV: t('Zwei Bahnen'), triH: t('Trikolore'), triV: t('Trikolore senkrecht'), cross: t('Kreuz'), nordic: t('Skandinavisches Kreuz'), saltire: t('Andreaskreuz'), quarters: t('Geviert'), diagonal: t('Schräg geteilt'), circle: t('Scheibe') };
  const OVERLAY: Record<NonNullable<Flag['overlay']>, string> = { none: t('Keine'), canton: t('Obereck'), hoist: t('Liekbahn'), triangle: t('Dreieck'), border: t('Bord'), stripe: t('Mittelstreifen'), disc: t('Kreis') };
  const EMBLEM: Record<Flag['emblem'], string> = { none: t('Keins'), star: t('Stern'), eagle: t('Adler'), crown: t('Krone'), shield: t('Schild'), gear: t('Zahnrad'), anchor: t('Anker'), bolt: t('Blitz'), sun: t('Sonne'), crescent: t('Halbmond'), mountain: t('Berge'), tree: t('Baum') };
  const PLACE: Record<NonNullable<Flag['emblemPlace']>, string> = { center: t('Mitte'), canton: t('Obereck'), hoist: t('Liek') };
  const SIZE: Record<NonNullable<Flag['emblemSize']>, string> = { s: t('Klein'), m: t('Mittel'), l: t('Groß') };

  // Opens where the current flag comes from; the player switches freely afterwards.
  // svelte-ignore state_referenced_locally
  let tab = $state<'library' | 'own'>(flag.preset ? 'library' : 'own');
  let query = $state('');
  // The editor works on the self-made design; a library flag is kept apart in `preset`.
  const own = $derived<Flag>({ ...flag, preset: undefined });
  const same = (a: Flag, b: Flag) => JSON.stringify(a) === JSON.stringify(b);
  /** The slot being edited. A design that sits in no slot yet takes the first free one with the first change. */
  // svelte-ignore state_referenced_locally
  let slot = $state(flag.preset ? -1 : ui.flags.findIndex((f) => same($state.snapshot(f) as Flag, $state.snapshot(flag) as Flag)));
  let full = $state(false);
  const set = (patch: Partial<Flag>) => {
    const { preset: _, ...next } = { ...$state.snapshot(own), ...patch } as Flag;
    const flags = $state.snapshot(ui.flags) as Flag[];
    if (slot < 0 || slot >= flags.length) slot = flags.length;
    // No room for one more: nothing is overwritten unasked.
    full = slot >= flagSlots(ui.owned) && slot === flags.length;
    if (full) return void (slot = -1);
    flags[slot] = next;
    setFlags(flags);
    onchange(next);
  };
  const color = (i: 0 | 1 | 2, c: string) => {
    const colors = [...own.colors] as Flag['colors'];
    colors[i] = c;
    set({ colors });
  };
  // Only presets with a real picture are offered; a category without any disappears. States, regions and
  // historic realms are listed alphabetically, the others in the list's own order.
  const SORTED: NationPreset['category'][] = ['modern', 'region', 'historic'];
  const byName = (a: NationPreset, b: NationPreset) => tn(a.name).localeCompare(tn(b.name), lang);
  const all = NATION_PRESETS.filter((p) => flagUrl(p.id));
  const available = [...SORTED.flatMap((c) => all.filter((p) => p.category === c).sort(byName)), ...all.filter((p) => !SORTED.includes(p.category))];
  const CATEGORIES = (
    [
      ['modern', t('Heute')],
      ['region', t('Regionen')],
      ['historic', t('Historisch')],
      ['ancient', t('Antike')],
      ['fantasy', t('Fantasy')],
    ] as const
  ).filter(([id]) => available.some((p) => p.category === id));
  const own0 = available.find((p) => p.id === flag.preset)?.category;
  // svelte-ignore state_referenced_locally
  let category = $state<NationPreset['category']>(own0 ?? CATEGORIES[0]?.[0] ?? 'modern');
  // A search looks through every category; without one the chosen category is shown.
  const needle = $derived(query.trim().toLocaleLowerCase(lang));
  // The historic categories can be narrowed to a span of years; a search looks past that filter.
  const years = $derived(needle ? [] : available.filter((p) => p.category === category).flatMap((p) => p.years ?? []));
  let range = $state<Span | null>(null);
  const presets = $derived(
    available.filter((p) => (needle ? tn(p.name).toLocaleLowerCase(lang).includes(needle) : p.category === category && (!range || !p.years || overlaps(p.years, range)))),
  );
  const groups = $derived(CATEGORIES.map(([id, label]) => [label, presets.filter((p) => p.category === id)] as const));
</script>

<div class="designer">
  <div class="tabs" role="tablist">
    <button type="button" role="tab" aria-selected={tab === 'library'} onclick={() => (tab = 'library')}>{t('Vorlagen')}</button>
    <button type="button" role="tab" aria-selected={tab === 'own'} onclick={() => (tab = 'own')}>{t('Eigene Flaggen')}</button>
  </div>

  {#if tab === 'library'}
    <input class="search" type="search" placeholder={t('Staat, Region oder Reich suchen …')} bind:value={query} aria-label={t('Vorlage suchen')} />
    {#if needle}
      <p class="count" role="status">{presets.length === 1 ? t('1 Treffer') : t('{n} Treffer', { n: presets.length })}</p>
    {:else}
      <div class="cats" role="tablist" aria-label={t('Kategorie')}>
        {#each CATEGORIES as [id, label] (id)}
          <button type="button" role="tab" class:on={category === id} aria-selected={category === id} onclick={() => ((category = id), (range = null))}>{label}</button>
        {/each}
      </div>
      {#if years.length}<YearFilter {years} bind:range />{/if}
    {/if}
    {#if flag.preset === 'h-german-reich'}<HistoricNotice />{/if}
    <div class="scroll">
      {#each groups as [label, list] (label)}
        {#if list.length}
          {#if needle}<h4>{label}</h4>{/if}
          <div class="presets">
            {#each list as p (p.id)}
              <button type="button" class="preset" aria-pressed={flag.preset === p.id} onclick={() => onpreset(p)}>
                <img src={flagUrl(p.id)} alt="" loading="lazy" decoding="async" />
                <span>{tn(p.name)}{#if p.years}<small>{formatSpan(p.years)}</small>{/if}</span>
              </button>
            {/each}
          </div>
        {/if}
      {:else}
        {#if range && !needle}
          <div class="empty">
            <p>{t('Keine Flagge in diesem Zeitraum.')}</p>
            <button type="button" onclick={() => (range = null)}>{t('Filter zurücksetzen')}</button>
          </div>
        {:else if !needle}
          <p class="count">{t('Keine Flagge verfügbar.')}</p>
        {/if}
      {/each}
      {#if needle && !presets.length}
        <div class="empty">
          <Icon name="search" size="2.4em" />
          <p>{t('Keine Flagge passt zu „{text}“.', { text: query.trim() })}</p>
          <button type="button" onclick={() => (query = '')}>{t('Suche leeren')}</button>
        </div>
      {/if}
    </div>
  {:else}
    <div class="scroll own">
    <FlagSlots
      current={slot}
      fresh={() => ({ layout: 'triH', colors: [ui.nation.primary, '#ffffff', ui.nation.secondary === '#ffffff' ? '#12264d' : ui.nation.secondary], emblem: 'none', emblemColor: '#ffd45e' })}
      onpick={(f, i) => {
        slot = i;
        full = false;
        onchange(f);
      }}
    />
    {#if full}<p class="full" role="alert">{t('Alle Plätze sind belegt. Wähle eine deiner Flaggen zum Bearbeiten, lösche eine oder kauf einen Platz dazu.')}</p>{/if}
    <details open>
      <summary><span>1</span> {t('Grundmuster und Farben')}</summary>
      <div class="options">
        {#each FLAG_LAYOUTS as layout (layout)}
          <button type="button" class="option" class:on={own.layout === layout} title={LAYOUT[layout]} onclick={() => set({ layout })}>
            <FlagView flag={{ ...own, layout, overlay: 'none', emblem: 'none' }} width={60} />
            <small>{LAYOUT[layout]}</small>
          </button>
        {/each}
      </div>
      <div class="colors">
        <ColorPicker label={t('Farbe 1')} bind:value={() => own.colors[0], (c) => color(0, c)} />
        <ColorPicker label={t('Farbe 2')} bind:value={() => own.colors[1], (c) => color(1, c)} />
        <ColorPicker label={t('Farbe 3')} bind:value={() => own.colors[2], (c) => color(2, c)} />
      </div>
    </details>
    <details open>
      <summary><span>2</span> {t('Auflage')}</summary>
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
          <ColorPicker label={t('Farbe der Auflage')} bind:value={() => own.overlayColor ?? own.colors[2], (overlayColor) => set({ overlayColor })} />
        </div>
      {/if}
    </details>
    <details open>
      <summary><span>3</span> {t('Emblem')}</summary>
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
          <ColorPicker label={t('Farbe des Emblems')} bind:value={() => own.emblemColor, (emblemColor) => set({ emblemColor })} />
          <div class="segmented" role="radiogroup" aria-label={t('Position')}>
            {#each EMBLEM_PLACES as place (place)}
              <button type="button" role="radio" aria-checked={(own.emblemPlace ?? 'center') === place} onclick={() => set({ emblemPlace: place })}>{PLACE[place]}</button>
            {/each}
          </div>
          <div class="segmented" role="radiogroup" aria-label={t('Größe')}>
            {#each ['s', 'm', 'l'] as const as size (size)}
              <button type="button" role="radio" aria-checked={(own.emblemSize ?? 'm') === size} onclick={() => set({ emblemSize: size })}>{SIZE[size]}</button>
            {/each}
          </div>
        </div>
      {/if}
    </details>
    </div>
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
    border-radius: var(--radius-l);
    background: var(--bg);
    color: var(--muted);
    cursor: pointer;
  }
  .designer {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100%;
    min-width: 0;
  }
  .designer > * {
    flex: none;
  }
  /* The only part that scrolls, down to the bottom edge of the dialog. */
  .designer > .scroll {
    flex: 1;
    min-height: 0;
    padding: 2px 6px 2px 2px;
    overflow-y: auto;
  }
  .own {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .own details {
    flex: none;
  }
  .full {
    margin: 0;
    padding-left: 8px;
    border-left: 3px solid var(--attack);
  }
  .count {
    margin: 0;
    color: var(--muted);
  }
  .empty {
    display: grid;
    justify-items: center;
    gap: 8px;
    padding: 40px 16px;
    color: var(--muted);
    text-align: center;
  }
  .empty p {
    margin: 0;
  }
  @media (max-width: 760px) {
    .designer > .scroll {
      overflow: visible;
    }
  }
  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius);
    background: var(--bg);
  }
  .tabs button {
    border: 0;
    background: transparent;
  }
  .search {
    width: 100%;
  }
  h4 {
    margin: 10px 0 6px;
    color: var(--muted);
    font-size: 1.15em;
  }
  .presets {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
    gap: 8px;
  }
  .preset {
    display: grid;
    grid-template-rows: auto 1fr;
    align-content: start;
    justify-items: center;
    gap: 6px;
    padding: 7px;
    text-align: center;
    /* Three hundred flags: those out of sight are neither laid out nor painted. */
    content-visibility: auto;
    contain-intrinsic-size: auto 132px;
  }
  .preset img {
    width: 100%;
    aspect-ratio: 3 / 2;
    object-fit: cover;
    border-radius: var(--radius);
    box-shadow: 0 0 0 1px var(--line);
  }
  .preset span {
    line-height: 1.2;
    overflow-wrap: break-word;
    hyphens: auto;
  }
  .preset small {
    display: block;
    color: var(--muted);
    font-size: 0.82em;
  }
  .preset[aria-pressed='true'] small {
    color: var(--ink);
  }
  .preset[aria-pressed='true'] {
    border-color: var(--paper);
    background: var(--paper);
    color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--paper);
  }
  .on:not([aria-selected]) {
    border-color: var(--paper) !important;
    background: var(--paper) !important;
    color: var(--ink);
  }
  .on small {
    color: var(--ink) !important;
  }
  details {
    border: 1px solid var(--line);
    border-radius: var(--radius-l);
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
    background: var(--line);
    font-size: 12px;
  }
  .options {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
    gap: 6px;
    padding: 0 12px 10px;
  }
  .option {
    display: grid;
    align-content: start;
    justify-items: center;
    gap: 4px;
    padding: 6px 4px;
  }
  .option small {
    max-width: 100%;
    color: var(--muted);
    font-size: 0.86em;
    line-height: 1.15;
    overflow-wrap: break-word;
    hyphens: auto;
  }
  .colors {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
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
    border-radius: var(--radius);
    background: var(--panel);
  }
  .segmented button {
    padding: 5px 10px;
    border: 0;
    background: transparent;
  }
</style>

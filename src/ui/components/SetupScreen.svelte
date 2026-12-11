<script lang="ts">
  import { buildingRegistry } from '../../core/buildings';
  import type { Difficulty } from '../../core/game';
  import { PRESETS } from '../../core/maps/presets';
  import { unitRegistry } from '../../core/units';
  import { buildingIconUrl, unitIconUrl } from '../../render/icons';
  import { actions, customRules, defaultRules, locked, maxOptions, optionsFor, playersFor, storeOptions, storeRules, ui } from '../store.svelte';
  import CustomMaps from './CustomMaps.svelte';
  import DifficultyIcon from './DifficultyIcon.svelte';
  import Icon from './Icon.svelte';
  import MapTile from './MapTile.svelte';
  import Toggle from './Toggle.svelte';

  /**
   * A new game, one decision after the other: map, opponents, rules, and a last look before the start.
   * In a room only the host decides; everybody else sees the choices as they stand.
   */
  type Step = 'map' | 'opponents' | 'rules' | 'start';
  const STEPS: [Step, string, string][] = [
    ['map', 'Karte', 'map'],
    ['opponents', 'Gegner', 'swords'],
    ['rules', 'Regeln', 'tune'],
    ['start', 'Start', 'play_arrow'],
  ];
  let step = $state<Step>('map');

  const fantasy = (id: string) => (ui.maps.find((p) => p.id === id)?.theme ?? 'earth') !== 'earth' && presetIds.has(id);
  const CATEGORIES: [string, string, (id: string) => boolean][] = [
    ['Welt & Kontinente', 'public', (id) => CONTINENTS.has(id)],
    ['Regionen & Länder', 'landscape', (id) => presetIds.has(id) && !CONTINENTS.has(id) && !fantasy(id) && !EMPIRES.has(id) && !CITIES.has(id)],
    ['Historische Reiche', 'account_balance', (id) => EMPIRES.has(id)],
    ['Städte', 'location_city', (id) => CITIES.has(id)],
    ['Fantasy-Welten', 'rocket_launch', fantasy],
    ['Eigene Karten', 'edit', (id) => !presetIds.has(id)],
  ];
  const CONTINENTS = new Set(['World', 'Europe', 'Asia', 'Africa', 'Americas', 'NorthAmerica', 'SouthAmerica', 'Australia', 'Antarctica']);
  const EMPIRES = new Set(['RomanEmpire', 'MongolEmpire', 'OttomanEmpire', 'Qing', 'AustriaHungary', 'BritishEmpire', 'GermanReich', 'JapaneseEmpire', 'SovietUnion']);
  const CITIES = new Set(['Vienna', 'Berlin', 'London', 'Paris', 'Rome', 'Moscow', 'Istanbul', 'NewYork', 'Beijing', 'Tokyo']);
  const presetIds = new Set(PRESETS.map((p) => p.id));
  // svelte-ignore state_referenced_locally
  let category = $state(Math.max(0, CATEGORIES.findIndex(([, , has]) => has(ui.mapId))));
  const shown = $derived(ui.maps.filter((p) => CATEGORIES[category][2](p.id)));

  const LEVELS: [Difficulty, string][] = [
    ['easy', 'Leicht'],
    ['normal', 'Normal'],
    ['hard', 'Schwer'],
    ['impossible', 'Unmöglich'],
  ];
  const GOLD = [0, 1000, 3000, 10000];
  const PERCENT = [50, 75, 100, 150, 200, 300];
  // What can be switched off: every building, and the weapons that end games.
  const SWITCHES = [
    ...buildingRegistry.list().map((d) => ({ id: d.id, label: d.name, art: buildingIconUrl(d.id) })),
    ...['Bomber', 'Paratrooper', 'Missile', 'Nuke', 'MIRV'].map((id) => ({ id, label: unitRegistry.get(id)!.name, art: unitIconUrl(id) })),
  ];

  const pack = $derived(ui.maps.find((p) => p.id === ui.mapId));
  const opts = $derived(pack ? optionsFor(pack) : null);
  const max = $derived(pack ? maxOptions(pack) : null);
  const isLocked = $derived(locked());
  const setOpt = (key: 'nations' | 'tribes', value: number) => {
    if (!pack || !opts) return;
    ui.options[pack.id] = { ...opts, [key]: value };
    storeOptions($state.snapshot(ui.options));
    actions.settingsChanged();
  };
  const setRule = (patch: Partial<typeof ui.rules>) => {
    ui.rules = { ...ui.rules, ...patch };
    storeRules($state.snapshot(ui.rules));
    actions.settingsChanged();
  };
  const custom = $derived(customRules(ui.rules));
  const guest = $derived(ui.room !== null && !ui.lobby?.isHost);
  const toggle = (id: string) => setRule({ disabled: ui.rules.disabled.includes(id) ? ui.rules.disabled.filter((d) => d !== id) : [...ui.rules.disabled, id] });
  const index = $derived(STEPS.findIndex(([s]) => s === step));
  const playLabel = $derived(ui.room === null ? 'Spiel starten' : ui.lobby?.isHost ? 'Spiel für alle starten' : 'Warte auf den Host');
  const level = $derived(LEVELS.find(([l]) => l === ui.difficulty)![1]);
  const pct = (v: number) => `${v} %`;
</script>

<div class="setup">
  <aside class="panel">
    <header>
      <button type="button" class="ghost back" onclick={() => (ui.screen = 'title')} aria-label="Zurück zum Hauptmenü"><Icon name="arrow_back" size="1.4em" /></button>
      <h1>{ui.room ? `Raum ${ui.room}` : 'Neues Spiel'}</h1>
    </header>

    <nav class="steps" aria-label="Schritte">
      {#each STEPS as [s, label, ic], i (s)}
        <button type="button" class:on={step === s} class:done={i < index} onclick={() => (step = s)} aria-current={step === s ? 'step' : undefined}>
          <Icon name={ic} />
          <span>{label}</span>
        </button>
      {/each}
    </nav>

    {#if guest}<p class="note"><Icon name="info" /> Vom Host festgelegt: Karte, Schwierigkeit, Gegner und Regeln.</p>{/if}

    <div class="content">
      {#if step === 'map'}
        <div class="chips" role="tablist">
          {#each CATEGORIES as [label, ic], i (label)}
            <button type="button" role="tab" aria-selected={category === i} onclick={() => (category = i)}><Icon name={ic} /> {label}</button>
          {/each}
        </div>
        <div class="grid">
          {#each shown as p (p.id)}
            <MapTile pack={p} selected={p.id === ui.mapId} disabled={isLocked} onselect={() => actions.selectMap(p.id)} />
          {:else}
            <p class="muted">Noch keine eigenen Karten – lege unten eine an oder importiere eine Datei.</p>
          {/each}
        </div>
        {#if pack?.area === 'rome-117'}<p class="muted">Historische Grenzen: Ancient World Mapping Center, UNC (ODbL)</p>
        {:else if pack?.area}<p class="muted">Grenzen angenähert aus heutigen Verwaltungsgrenzen (Natural Earth)</p>{/if}
        {#if CATEGORIES[category][0] === 'Eigene Karten'}<CustomMaps />{/if}
      {:else if step === 'opponents'}
        <h2>Schwierigkeit</h2>
        <div class="levels" role="radiogroup" aria-label="Schwierigkeit">
          {#each LEVELS as [l, label] (l)}
            <button type="button" role="radio" class="level {l}" aria-checked={ui.difficulty === l} disabled={isLocked} onclick={() => actions.setDifficulty(l)}>
              <DifficultyIcon level={l} />
              <span>{label}</span>
            </button>
          {/each}
        </div>
        {#if pack && opts && max}
          <h2>Gegner auf {pack.name}</h2>
          <label class="slider">
            <span><Icon name="flag" /> KI-Nationen <output>{opts.nations}</output></span>
            <input type="range" min="0" max={max.nations} value={opts.nations} disabled={isLocked} oninput={(e) => setOpt('nations', +e.currentTarget.value)} />
          </label>
          <label class="slider">
            <span><Icon name="castle" /> Stämme <output>{opts.tribes}</output></span>
            <input type="range" min="0" max={max.tribes} value={opts.tribes} disabled={isLocked} oninput={(e) => setOpt('tribes', +e.currentTarget.value)} />
          </label>
          <p class="muted"><Icon name="groups" /> Empfohlen für {playersFor(pack)} Spieler.</p>
        {/if}
      {:else if step === 'rules'}
        <h2><Icon name="paid" /> Startgold für jede Nation</h2>
        <div class="segmented">
          {#each GOLD as v (v)}
            <button type="button" aria-pressed={ui.rules.startGold === v} disabled={isLocked} onclick={() => setRule({ startGold: v })}>{v === 0 ? 'Normal' : `+${v.toLocaleString('de-DE')}`}</button>
          {/each}
        </div>
        <h2><Icon name="trending_up" /> Einkommen</h2>
        <div class="segmented">
          {#each PERCENT as v (v)}
            <button type="button" aria-pressed={ui.rules.incomePct === v} disabled={isLocked} onclick={() => setRule({ incomePct: v })}>{pct(v)}</button>
          {/each}
        </div>
        <h2><Icon name="groups" /> Bevölkerungswachstum</h2>
        <div class="segmented">
          {#each PERCENT as v (v)}
            <button type="button" aria-pressed={ui.rules.growthPct === v} disabled={isLocked} onclick={() => setRule({ growthPct: v })}>{pct(v)}</button>
          {/each}
        </div>
        <h2><Icon name="block" /> Gebäude und Waffen</h2>
        <div class="toggles">
          {#each SWITCHES as s (s.id)}
            <Toggle on={!ui.rules.disabled.includes(s.id)} art={s.art} label={s.label} disabled={isLocked} ontoggle={() => toggle(s.id)} />
          {/each}
        </div>
        <button type="button" class="reset" disabled={isLocked || !custom} onclick={() => setRule(defaultRules())}><Icon name="restart_alt" /> Standard wiederherstellen</button>
      {:else}
        <h2>Bereit?</h2>
        {#if custom}<p class="custom"><Icon name="tune" /> Eigene Regeln aktiv</p>{/if}
        <dl class="summary">
          <dt><Icon name="map" /> Karte</dt>
          <dd>{pack?.name ?? '–'}</dd>
          <dt><Icon name="military_tech" /> Schwierigkeit</dt>
          <dd>{level}</dd>
          <dt><Icon name="swords" /> Gegner</dt>
          <dd>{opts?.nations ?? 0} Nationen, {opts?.tribes ?? 0} Stämme</dd>
          <dt><Icon name="paid" /> Startgold</dt>
          <dd>{ui.rules.startGold ? `+${ui.rules.startGold.toLocaleString('de-DE')}` : 'normal'}</dd>
          <dt><Icon name="trending_up" /> Einkommen · Wachstum</dt>
          <dd>{pct(ui.rules.incomePct)} · {pct(ui.rules.growthPct)}</dd>
          <dt><Icon name="block" /> Ausgeschaltet</dt>
          <dd>{ui.rules.disabled.length ? ui.rules.disabled.map((id) => SWITCHES.find((s) => s.id === id)?.label ?? id).join(', ') : 'nichts'}</dd>
        </dl>
      {/if}
    </div>

    <footer>
      {#if ui.progress !== undefined}<progress max="1" value={ui.progress ?? undefined}></progress>{/if}
      {#if ui.status}<p class="status" role="status">{ui.status}</p>{/if}
      <div class="actions">
        {#if index < STEPS.length - 1}
          <button type="button" onclick={() => (step = STEPS[index + 1][0])}>Weiter <Icon name="arrow_forward" /></button>
        {/if}
        <button type="button" class="primary start" disabled={isLocked || !pack} onclick={() => actions.play()}><Icon name="play_arrow" size="1.4em" /> {playLabel}</button>
      </div>
    </footer>
  </aside>
</div>

<style>
  .setup {
    position: absolute;
    inset: 0;
    display: flex;
    background: linear-gradient(90deg, rgb(6 9 13 / 85%) 0%, rgb(6 9 13 / 55%) 560px, rgb(6 9 13 / 0%) 900px);
    pointer-events: none;
  }
  .panel {
    display: flex;
    flex-direction: column;
    width: min(100%, 600px);
    height: 100%;
    box-sizing: border-box;
    padding: 18px 22px 16px;
    border-right: 1px solid var(--line);
    background: rgb(13 18 24 / 94%);
    pointer-events: auto;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  h1 {
    margin: 0;
    font: 600 1.8em 'Oswald', system-ui, sans-serif;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .back {
    width: 40px;
    height: 40px;
    padding: 0;
  }
  .steps {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
    margin: 14px 0 10px;
    padding: 4px;
    border-radius: 12px;
    background: var(--bg);
  }
  .steps button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 9px 4px;
    border: 0;
    background: transparent;
    font: 500 0.95em 'Oswald', system-ui, sans-serif;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .steps button.done {
    color: var(--gold);
  }
  .steps button.on {
    background: var(--panel-2);
    color: var(--text);
    box-shadow: inset 0 -2px 0 var(--gold);
  }
  .note {
    display: flex;
    gap: 6px;
    margin: 0 0 8px;
    color: var(--gold);
  }
  .content {
    flex: 1;
    min-height: 0;
    padding-right: 4px;
    overflow-y: auto;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 16px 0 8px;
    color: #c9d2dd;
    font: 500 1.05em 'Oswald', system-ui, sans-serif;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  h2:first-child {
    margin-top: 4px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chips button {
    display: flex;
    align-items: center;
    gap: 6px;
    border-radius: 999px;
    padding: 6px 14px;
  }
  .chips button[aria-selected='true'] {
    border-color: var(--gold);
    background: color-mix(in srgb, var(--gold) 14%, var(--panel-2));
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 8px;
    margin-top: 10px;
  }
  .levels {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .level {
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 14px 6px 10px;
    border-radius: 12px;
    font: 500 1em 'Oswald', system-ui, sans-serif;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .level.easy {
    color: #7fd39a;
  }
  .level.normal {
    color: #9fc6ff;
  }
  .level.hard {
    color: #ffb36b;
  }
  .level.impossible {
    color: #ff6b6b;
  }
  .level span {
    color: var(--text);
  }
  .level[aria-checked='true'] {
    border-color: currentColor;
    background: color-mix(in srgb, currentColor 14%, var(--panel-2));
  }
  .slider {
    display: grid;
    gap: 6px;
    margin: 10px 0 14px;
  }
  .slider span {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .slider output {
    margin-left: auto;
    color: var(--gold);
    font: 600 1.2em 'Oswald', system-ui, sans-serif;
  }
  .slider input {
    accent-color: var(--gold);
  }
  .segmented {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border-radius: 10px;
    background: var(--bg);
  }
  .segmented button {
    flex: 1;
    padding: 8px 6px;
    border: 0;
    background: transparent;
    white-space: nowrap;
  }
  .segmented button[aria-pressed='true'] {
    background: var(--gold);
    color: #1b1406;
    font-weight: 700;
  }
  .toggles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 6px;
  }
  .summary {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 10px 16px;
    margin: 0;
  }
  .summary dt {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
  }
  .summary dd {
    margin: 0;
    font-weight: 600;
  }
  footer {
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }
  footer progress {
    width: 100%;
    accent-color: var(--gold);
  }
  .status {
    margin: 6px 0;
    color: #cdd5df;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .actions button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .start {
    flex: 1;
    padding: 13px;
    border-color: #e0b84a !important;
    background: linear-gradient(180deg, #ffd45e, #d9a72a) !important;
    color: #1b1406 !important;
    font: 600 1.2em 'Oswald', system-ui, sans-serif !important;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .muted {
    color: var(--muted);
  }
  .reset {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 14px;
  }
  .custom {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 12px;
    color: var(--gold);
    font-weight: 600;
  }
  @media (max-width: 640px) {
    .levels {
      grid-template-columns: repeat(2, 1fr);
    }
    .steps span {
      display: none;
    }
  }
</style>

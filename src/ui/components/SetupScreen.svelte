<script lang="ts">
  import { buildingRegistry } from '../../core/buildings';
  import type { Difficulty } from '../../core/game';
  import { PRESETS } from '../../core/maps/presets';
  import { unitRegistry } from '../../core/units';
  import { buildingIconUrl, unitIconUrl } from '../../render/icons';
  import type { GameMode } from '../../core/game';
  import { actions, currentDifficulty, currentMapId, customRules, defaultProvinces, defaultRules, locked, maxOptions, optionsFor, playersFor, storeOptions, storeProvinces, storeRules, ui } from '../store.svelte';
  import CustomMaps from './CustomMaps.svelte';
  import DifficultyIcon from './DifficultyIcon.svelte';
  import Icon from './Icon.svelte';
  import MapTile from './MapTile.svelte';
  import Toggle from './Toggle.svelte';

  /**
   * A new game, one decision after the other: map, opponents, rules, and a last look before the start.
   * In a room only the host decides; everybody else sees the choices as they stand.
   * The province game (`ui.game`) uses the same screen with a goal in place of the rules.
   */
  type Step = 'map' | 'opponents' | 'rules' | 'start';
  const provinces = $derived(ui.game === 'provinces');
  const STEPS = $derived<[Step, string, string][]>([
    ['map', 'Karte', 'map'],
    ['opponents', 'Gegner', 'swords'],
    ['rules', provinces ? 'Spielziel' : 'Regeln', provinces ? 'target' : 'tune'],
    ['start', 'Start', 'play_arrow'],
  ]);
  let step = $state<Step>('map');
  const HOW: [string, string][] = [
    ['location_on', 'Setzen: Wähle zu Beginn ein freies Gebiet. Ein Klick auf eine eigene Provinz setzt Truppen aus deiner Reserve.'],
    ['swords', 'Angreifen: Eigene Provinz wählen, dann eine Nachbarprovinz anklicken. Die Würfel entscheiden.'],
    ['arrow_forward', 'Verschieben: Eigene Provinz wählen, dann eine eigene Nachbarprovinz.'],
    ['timer', 'Alle 30 Sekunden kommt Verstärkung in deine Reserve.'],
    ['public', 'Wer eine ganze Großregion hält, bekommt Bonustruppen.'],
  ];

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
  const CONTINENTS = new Set(['World', 'WorldEqualArea', 'Europe', 'Asia', 'Africa', 'Americas', 'NorthAmerica', 'SouthAmerica', 'Australia', 'Antarctica']);
  const EMPIRES = new Set(['RomanEmpire', 'MongolEmpire', 'OttomanEmpire', 'Qing', 'AustriaHungary', 'BritishEmpire', 'GermanReich', 'JapaneseEmpire', 'SovietUnion',
    'SpanishEmpire', 'PortugueseEmpire', 'FrenchEmpire', 'ItalianEmpire', 'DutchEmpire', 'GermanEmpire', 'ByzantineEmpire', 'HolyRomanEmpire', 'FrankishEmpire', 'UmayyadCaliphate', 'AlexanderEmpire', 'RussianEmpire']);
  const CITIES = new Set(['Vienna', 'Berlin', 'London', 'Paris', 'Rome', 'Moscow', 'Istanbul', 'NewYork', 'Beijing', 'Tokyo']);
  const presetIds = new Set(PRESETS.map((p) => p.id));
  // City maps are too small a board for provinces.
  const categories = $derived(provinces ? CATEGORIES.filter(([, , has]) => has !== inCities) : CATEGORIES);
  let picked = $state(CATEGORIES.find(([, , has]) => has(currentMapId()))?.[0]);
  const category = $derived(categories.find(([label]) => label === picked) ?? categories[0]);
  const shown = $derived(ui.maps.filter((p) => category[2](p.id)));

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

  const pack = $derived(ui.maps.find((p) => p.id === currentMapId()));
  const opts = $derived(pack ? optionsFor(pack) : null);
  const max = $derived(pack ? maxOptions(pack) : null);
  const isLocked = $derived(locked());
  const setOpt = (key: 'nations' | 'tribes', value: number) => {
    if (!pack || !opts) return;
    if (provinces) {
      ui.prov.nations[pack.id] = value;
      storeProvinces($state.snapshot(ui.prov));
    } else {
      ui.options[pack.id] = { ...opts, [key]: value };
      storeOptions($state.snapshot(ui.options));
    }
    actions.settingsChanged();
  };
  const setRule = (patch: Partial<typeof ui.rules>) => {
    ui.rules = { ...ui.rules, ...patch };
    storeRules($state.snapshot(ui.rules));
    actions.settingsChanged();
  };
  const setVictory = (victoryPct: number) => {
    if (!provinces) return setRule({ victoryPct });
    ui.prov.victoryPct = victoryPct;
    storeProvinces($state.snapshot(ui.prov));
    actions.settingsChanged();
  };
  const custom = $derived(!provinces && customRules(ui.rules));
  const guest = $derived(ui.room !== null && !ui.lobby?.isHost);
  const toggle = (id: string) => setRule({ disabled: ui.rules.disabled.includes(id) ? ui.rules.disabled.filter((d) => d !== id) : [...ui.rules.disabled, id] });
  const index = $derived(STEPS.findIndex(([s]) => s === step));
  const playLabel = $derived(ui.room === null ? 'Spiel starten' : ui.lobby?.isHost ? 'Spiel für alle starten' : 'Warte auf den Host');
  const level = $derived(LEVELS.find(([l]) => l === currentDifficulty())![1]);
  const victory = $derived(provinces ? ui.prov.victoryPct : (ui.rules.victoryPct ?? 80));
  const pct = (v: number) => `${v} %`;
  const mode = $derived(ui.rules.mode ?? 'ffa');
  const MODES: { id: GameMode; label: string; icon: string; text: string }[] = [
    { id: 'ffa', label: 'Jeder gegen jeden', icon: 'swords', text: 'Klassisch: Wer zuerst das Siegziel erreicht, gewinnt.' },
    { id: 'teams', label: 'Teams', icon: 'diversity_3', text: 'Feste Bündnisse: Das Team mit dem größten Reich gewinnt.' },
    { id: 'capitals', label: 'Hauptstadt', icon: 'crown', text: 'Fällt deine Hauptstadt, fällt dein Reich.' },
    { id: 'timed', label: 'Zeitlimit', icon: 'timer', text: 'Nach Ablauf der Zeit gewinnt das größte Reich.' },
  ];
</script>

<div class="setup">
  <aside class="panel">
    <header>
      <button type="button" class="ghost back" onclick={() => (ui.screen = 'title')} aria-label="Zurück zum Hauptmenü"><Icon name="arrow_back" size="1.4em" /></button>
      <h1>{provinces ? 'Provinzen' : ui.room ? `Raum ${ui.room}` : 'Neues Spiel'}</h1>
      {#if ui.room && provinces}<span class="room">Raum {ui.room}</span>{/if}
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
        {#if provinces}
          <details class="how" open>
            <summary><Icon name="help" /> So wird gespielt</summary>
            <ul>
              {#each HOW as [ic, text] (ic)}<li><Icon name={ic} /> <span>{text}</span></li>{/each}
            </ul>
          </details>
        {/if}
        <div class="chips" role="tablist">
          {#each categories as [label, ic] (label)}
            <button type="button" role="tab" aria-selected={category[0] === label} onclick={() => (picked = label)}><Icon name={ic} /> {label}</button>
          {/each}
        </div>
        <div class="grid">
          {#each shown as p (p.id)}
            <MapTile pack={p} selected={p.id === currentMapId()} disabled={isLocked} onselect={() => actions.selectMap(p.id)} />
          {:else}
            <p class="muted">Noch keine eigenen Karten – lege unten eine an oder importiere eine Datei.</p>
          {/each}
        </div>
        {#if pack?.area === 'rome-117'}<p class="muted">Historische Grenzen: Ancient World Mapping Center, UNC (ODbL)</p>
        {:else if pack?.area}<p class="muted">Grenzen angenähert aus heutigen Verwaltungsgrenzen (Natural Earth)</p>{/if}
        {#if category[0] === 'Eigene Karten'}<CustomMaps />{/if}
      {:else if step === 'opponents'}
        <h2>Schwierigkeit</h2>
        <div class="levels" role="radiogroup" aria-label="Schwierigkeit">
          {#each LEVELS as [l, label] (l)}
            <button type="button" role="radio" class="level {l}" aria-checked={currentDifficulty() === l} disabled={isLocked} onclick={() => actions.setDifficulty(l)}>
              <DifficultyIcon level={l} />
              <span>{label}</span>
            </button>
          {/each}
        </div>
        {#if pack && opts && max}
          <h2>Gegner auf {pack.name}</h2>
          <label class="slider">
            <span><Icon name="flag" /> KI-Nationen <output>{opts.nations}</output></span>
            <input type="range" min={provinces ? 1 : 0} max={max.nations} value={opts.nations} disabled={isLocked} oninput={(e) => setOpt('nations', +e.currentTarget.value)} />
          </label>
          {#if !provinces}
          <label class="slider">
            <span><Icon name="castle" /> Stämme <output>{opts.tribes}</output></span>
            <input type="range" min="0" max={max.tribes} value={opts.tribes} disabled={isLocked} oninput={(e) => setOpt('tribes', +e.currentTarget.value)} />
          </label>
          {/if}
          <p class="muted"><Icon name="groups" /> Empfohlen für {playersFor(pack)} Spieler.</p>
        {/if}
      {:else if step === 'rules'}
        {#if !provinces}
        <h2><Icon name="stadia_controller" /> Spielmodus</h2>
        <div class="modes" role="radiogroup" aria-label="Spielmodus">
          {#each MODES as m (m.id)}
            <button type="button" role="radio" class="mode" aria-checked={mode === m.id} disabled={isLocked} onclick={() => setRule({ mode: m.id })}>
              <Icon name={m.icon} size="1.6em" />
              <strong>{m.label}</strong>
              <span>{m.text}</span>
            </button>
          {/each}
        </div>
        {#if mode === 'teams'}
          <div class="segmented" role="group" aria-label="Anzahl der Teams">
            {#each [2, 3, 4] as v (v)}
              <button type="button" aria-pressed={ui.rules.teams === v} disabled={isLocked} onclick={() => setRule({ teams: v })}>{v} Teams</button>
            {/each}
          </div>
        {:else if mode === 'timed'}
          <div class="segmented" role="group" aria-label="Spieldauer">
            {#each [10, 20, 30, 45] as v (v)}
              <button type="button" aria-pressed={ui.rules.minutes === v} disabled={isLocked} onclick={() => setRule({ minutes: v })}>{v} min</button>
            {/each}
          </div>
        {/if}
        {/if}
        <h2><Icon name="target" /> Siegziel</h2>
        <div class="segmented" role="group" aria-label="Siegziel">
          {#each [50, 60, 70, 80, 90, 100] as v (v)}
            <button type="button" aria-pressed={victory === v} disabled={isLocked} onclick={() => setVictory(v)}>{v} %</button>
          {/each}
        </div>
        <p class="muted">{provinces ? 'Anteil der Provinzen' : 'Anteil der Landfläche'}, ab dem das Spiel entschieden ist.</p>
        {#if !provinces}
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
        {/if}
        <button type="button" class="reset" disabled={isLocked || (provinces ? victory === defaultProvinces().victoryPct : !custom)} onclick={() => (provinces ? setVictory(defaultProvinces().victoryPct) : setRule(defaultRules()))}><Icon name="restart_alt" /> Standard wiederherstellen</button>
      {:else}
        <h2>Bereit?</h2>
        {#if custom}<p class="custom"><Icon name="tune" /> Eigene Regeln aktiv</p>{/if}
        <dl class="summary">
          <dt><Icon name="map" /> Karte</dt>
          <dd>{pack?.name ?? '–'}</dd>
          <dt><Icon name="military_tech" /> Schwierigkeit</dt>
          <dd>{level}</dd>
          <dt><Icon name="swords" /> Gegner</dt>
          <dd>{opts?.nations ?? 0} Nationen{provinces ? '' : `, ${opts?.tribes ?? 0} Stämme`}</dd>
          {#if provinces}
            <dt><Icon name="target" /> Siegziel</dt>
            <dd>{victory} % der Provinzen</dd>
          {:else}
          <dt><Icon name="stadia_controller" /> Modus</dt>
          <dd>{MODES.find((m) => m.id === mode)?.label}{mode === 'teams' ? ` (${ui.rules.teams})` : mode === 'timed' ? ` (${ui.rules.minutes} min)` : ''} · Ziel {victory} %</dd>
          <dt><Icon name="paid" /> Startgold</dt>
          <dd>{ui.rules.startGold ? `+${ui.rules.startGold.toLocaleString('de-DE')}` : 'normal'}</dd>
          <dt><Icon name="trending_up" /> Einkommen · Wachstum</dt>
          <dd>{pct(ui.rules.incomePct)} · {pct(ui.rules.growthPct)}</dd>
          <dt><Icon name="block" /> Ausgeschaltet</dt>
          <dd>{ui.rules.disabled.length ? ui.rules.disabled.map((id) => SWITCHES.find((s) => s.id === id)?.label ?? id).join(', ') : 'nichts'}</dd>
          {/if}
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
    pointer-events: none;
  }
  .panel {
    display: flex;
    flex-direction: column;
    width: var(--column);
    height: 100%;
    box-sizing: border-box;
    padding: 18px 22px 16px;
    border-right: 1px solid var(--line);
    background: var(--panel);
    pointer-events: auto;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  h1 {
    margin: 0;
    font-size: 2em;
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
    border-radius: var(--radius);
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
    font: 700 1.15em var(--font-display);
  }
  .room {
    margin-left: auto;
    color: var(--muted);
  }
  .how {
    margin-bottom: 12px;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg);
  }
  .how summary {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
    cursor: pointer;
  }
  .how ul {
    display: grid;
    gap: 6px;
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
  }
  .how li {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px;
  }
  .note {
    display: flex;
    gap: 6px;
    margin: 0 0 8px;
    color: var(--muted);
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
    font-size: 1.3em;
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
    padding: 6px 12px;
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
    font: 700 1.15em var(--font-display);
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
    font: 700 1.3em var(--font-display);
    font-variant-numeric: tabular-nums;
  }
  .segmented {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius);
    background: var(--bg);
  }
  .segmented button {
    flex: 1;
    padding: 8px 6px;
    border: 0;
    background: transparent;
    white-space: nowrap;
  }
  .modes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 8px;
    margin-bottom: 8px;
  }
  .mode {
    display: grid;
    justify-items: start;
    gap: 4px;
    padding: 10px;
    border-radius: var(--radius);
    text-align: left;
  }
  .mode strong {
    font-family: var(--font-display);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .mode span {
    color: var(--muted);
    font-size: 0.85em;
  }
  .mode[aria-checked='true'] {
    border-color: var(--gold);
    background: color-mix(in srgb, var(--gold) 14%, var(--panel-2));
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
  }
  .status {
    margin: 6px 0;
    color: var(--muted);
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
    padding: 12px;
    font: 700 1.4em var(--font-display);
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
    font-weight: 600;
  }
  @media (max-width: 640px) {
    .levels {
      grid-template-columns: repeat(2, 1fr);
    }
    /* Only the step one is on keeps its label; the others keep it for screen readers. */
    .steps {
      grid-template-columns: repeat(4, auto);
    }
    .steps button:not(.on) span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
</style>

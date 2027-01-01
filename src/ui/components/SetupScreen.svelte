<script lang="ts">
  import { buildingRegistry } from '../../core/buildings';
  import type { Difficulty } from '../../core/game';
  import { locale, t, tn } from '../../i18n';
  import { unitRegistry } from '../../core/units';
  import { buildingIconUrl, unitIconUrl } from '../../render/icons';
  import type { GameMode } from '../../core/game';
  import { actions, currentDifficulty, currentMapId, customRules, defaultRules, locked, maxOptions, optionsFor, playersFor, storeOptions, storeRules, ui } from '../store.svelte';
  import DifficultyIcon from './DifficultyIcon.svelte';
  import Icon from './Icon.svelte';
  import MapPicker from './MapPicker.svelte';
  import SetupHeader from './SetupHeader.svelte';
  import Toggle from './Toggle.svelte';

  /**
   * A new game, one decision after the other: map, opponents, rules, and a last look before the start.
   * In a room only the host decides; everybody else sees the choices as they stand.
   * The province game has a page of its own (BoardSetup.svelte).
   */
  type Step = 'map' | 'opponents' | 'rules' | 'start';
  const STEPS: [Step, string, string][] = [
    ['map', t('Karte'), 'map'],
    ['opponents', t('Gegner'), 'swords'],
    ['rules', t('Regeln'), 'tune'],
    ['start', t('Start'), 'play_arrow'],
  ];
  let step = $state<Step>('map');

  const LEVELS: [Difficulty, string][] = [
    ['easy', tn('Leicht')],
    ['normal', tn('Normal')],
    ['hard', tn('Schwer')],
    ['impossible', tn('Unmöglich')],
  ];
  const GOLD = [0, 1000, 3000, 10000];
  const PERCENT = [50, 75, 100, 150, 200, 300];
  // What can be switched off: every building, and the weapons that end games.
  const SWITCHES = [
    ...buildingRegistry.list().map((d) => ({ id: d.id, label: tn(d.name), art: buildingIconUrl(d.id) })),
    ...['Bomber', 'Paratrooper', 'Missile', 'Nuke', 'MIRV'].map((id) => ({ id, label: tn(unitRegistry.get(id)!.name), art: unitIconUrl(id) })),
  ];

  const pack = $derived(ui.maps.find((p) => p.id === currentMapId()));
  const opts = $derived(pack ? optionsFor(pack) : null);
  const max = $derived(pack ? maxOptions(pack) : null);
  const isLocked = $derived(locked());
  const setOpt = (key: 'nations' | 'tribes', value: number) => {
    if (!pack || !opts) return;
    ui.options[pack.id] = { ...opts, [key]: value };
    storeOptions($state.snapshot(ui.options));
    actions.settingsChanged();
  };
  /** Back to the numbers the map comes with. */
  const resetOpts = () => {
    if (!pack) return;
    delete ui.options[pack.id];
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
  const playLabel = $derived(ui.room === null ? t('Feldzug starten') : ui.lobby?.isHost ? t('Feldzug für alle starten') : t('Warte auf den Host'));
  const level = $derived(LEVELS.find(([l]) => l === currentDifficulty())![1]);
  const victory = $derived(ui.rules.victoryPct ?? 80);
  const pct = (v: number) => t('{n} %', { n: v });
  const mode = $derived(ui.rules.mode ?? 'ffa');
  const MODES: { id: GameMode; label: string; icon: string; text: string }[] = [
    { id: 'ffa', label: t('Jeder gegen jeden'), icon: 'swords', text: t('Klassisch: Wer zuerst das Siegziel erreicht, gewinnt.') },
    { id: 'teams', label: t('Teams'), icon: 'diversity_3', text: t('Feste Bündnisse: Das Team mit dem größten Reich gewinnt.') },
    { id: 'capitals', label: t('Hauptstadt'), icon: 'crown', text: t('Fällt deine Hauptstadt, fällt dein Reich.') },
    { id: 'timed', label: t('Zeitlimit'), icon: 'timer', text: t('Nach Ablauf der Zeit gewinnt das größte Reich.') },
  ];
</script>

<div class="setup">
  <aside class="panel">
    <SetupHeader />

    <nav class="steps" aria-label={t('Schritte')}>
      {#each STEPS as [s, label, ic], i (s)}
        <button type="button" class:on={step === s} class:done={i < index} onclick={() => (step = s)} aria-current={step === s ? 'step' : undefined}>
          <Icon name={ic} />
          <span>{label}</span>
        </button>
      {/each}
    </nav>

    {#if guest}<p class="note"><Icon name="info" /> {t('Vom Host festgelegt: Karte, Schwierigkeit, Gegner und Regeln.')}</p>{/if}

    <div class="content">
      {#if step === 'map'}
        <MapPicker />
      {:else if step === 'opponents'}
        <h2>{t('Schwierigkeit')}</h2>
        <div class="levels" role="radiogroup" aria-label={t('Schwierigkeit')}>
          {#each LEVELS as [l, label] (l)}
            <button type="button" role="radio" class="level {l}" aria-checked={currentDifficulty() === l} disabled={isLocked} onclick={() => actions.setDifficulty(l)}>
              <DifficultyIcon level={l} />
              <span>{label}</span>
            </button>
          {/each}
        </div>
        {#if pack && opts && max}
          <h2>{t('Gegner auf {map}', { map: tn(pack.name) })}</h2>
          <label class="slider">
            <span><Icon name="flag" /> {t('KI-Nationen')} <output>{opts.nations}</output></span>
            <input type="range" min="0" max={max.nations} value={opts.nations} disabled={isLocked} oninput={(e) => setOpt('nations', +e.currentTarget.value)} />
          </label>
          <label class="slider">
            <span><Icon name="castle" /> {t('Stämme')} <output>{opts.tribes}</output></span>
            <input type="range" min="0" max={max.tribes} value={opts.tribes} disabled={isLocked} oninput={(e) => setOpt('tribes', +e.currentTarget.value)} />
          </label>
          <p class="muted"><Icon name="groups" /> {t('Empfohlen für {players} Spieler.', { players: playersFor(pack) })}</p>
          <button type="button" class="reset" disabled={isLocked || !ui.options[pack.id]} onclick={resetOpts}><Icon name="restart_alt" /> {t('Standard wiederherstellen')}</button>
        {/if}
      {:else if step === 'rules'}
        <h2><Icon name="stadia_controller" /> {t('Spielmodus')}</h2>
        <div class="modes" role="radiogroup" aria-label={t('Spielmodus')}>
          {#each MODES as m (m.id)}
            <button type="button" role="radio" class="mode" aria-checked={mode === m.id} disabled={isLocked} onclick={() => setRule({ mode: m.id })}>
              <Icon name={m.icon} size="1.6em" />
              <strong>{m.label}</strong>
              <span>{m.text}</span>
            </button>
          {/each}
        </div>
        {#if mode === 'teams'}
          <div class="segmented" role="group" aria-label={t('Anzahl der Teams')}>
            {#each [2, 3, 4] as v (v)}
              <button type="button" aria-pressed={ui.rules.teams === v} disabled={isLocked} onclick={() => setRule({ teams: v })}>{t('{n} Teams', { n: v })}</button>
            {/each}
          </div>
        {:else if mode === 'timed'}
          <div class="segmented" role="group" aria-label={t('Spieldauer')}>
            {#each [10, 20, 30, 45] as v (v)}
              <button type="button" aria-pressed={ui.rules.minutes === v} disabled={isLocked} onclick={() => setRule({ minutes: v })}>{t('{n} min', { n: v })}</button>
            {/each}
          </div>
        {/if}
        <h2><Icon name="target" /> {t('Siegziel')}</h2>
        <div class="segmented" role="group" aria-label={t('Siegziel')}>
          {#each [50, 60, 70, 80, 90, 100] as v (v)}
            <button type="button" aria-pressed={victory === v} disabled={isLocked} onclick={() => setRule({ victoryPct: v })}>{pct(v)}</button>
          {/each}
        </div>
        <p class="muted">{t('Anteil der Landfläche, ab dem das Spiel entschieden ist.')}</p>
        <h2><Icon name="paid" /> {t('Startgold für jede Nation')}</h2>
        <div class="segmented">
          {#each GOLD as v (v)}
            <button type="button" aria-pressed={ui.rules.startGold === v} disabled={isLocked} onclick={() => setRule({ startGold: v })}>{v === 0 ? t('Normal') : `+${v.toLocaleString(locale)}`}</button>
          {/each}
        </div>
        <h2><Icon name="trending_up" /> {t('Einkommen')}</h2>
        <div class="segmented">
          {#each PERCENT as v (v)}
            <button type="button" aria-pressed={ui.rules.incomePct === v} disabled={isLocked} onclick={() => setRule({ incomePct: v })}>{pct(v)}</button>
          {/each}
        </div>
        <h2><Icon name="groups" /> {t('Bevölkerungswachstum')}</h2>
        <div class="segmented">
          {#each PERCENT as v (v)}
            <button type="button" aria-pressed={ui.rules.growthPct === v} disabled={isLocked} onclick={() => setRule({ growthPct: v })}>{pct(v)}</button>
          {/each}
        </div>
        <h2><Icon name="block" /> {t('Gebäude und Waffen')}</h2>
        <div class="toggles">
          {#each SWITCHES as s (s.id)}
            <Toggle on={!ui.rules.disabled.includes(s.id)} art={s.art} label={s.label} disabled={isLocked} ontoggle={() => toggle(s.id)} />
          {/each}
        </div>
        <button type="button" class="reset" disabled={isLocked || !custom} onclick={() => setRule(defaultRules())}><Icon name="restart_alt" /> {t('Standard wiederherstellen')}</button>
      {:else}
        <h2>{t('Bereit?')}</h2>
        {#if custom}<p class="custom"><Icon name="tune" /> {t('Eigene Regeln aktiv')}</p>{/if}
        <dl class="summary">
          <dt><Icon name="map" /> {t('Karte')}</dt>
          <dd>{pack ? tn(pack.name) : '–'}</dd>
          <dt><Icon name="military_tech" /> {t('Schwierigkeit')}</dt>
          <dd>{level}</dd>
          <dt><Icon name="swords" /> {t('Gegner')}</dt>
          <dd>{(opts?.nations ?? 0) === 1 ? t('1 Nation') : t('{n} Nationen', { n: (opts?.nations ?? 0) })}, {(opts?.tribes ?? 0) === 1 ? t('1 Stamm') : t('{n} Stämme', { n: (opts?.tribes ?? 0) })}</dd>
          <dt><Icon name="stadia_controller" /> {t('Modus')}</dt>
          <dd>{MODES.find((m) => m.id === mode)?.label}{mode === 'teams' ? ` (${ui.rules.teams})` : mode === 'timed' ? ` (${ui.rules.minutes} min)` : ''} · {t('Ziel {n} %', { n: victory })}</dd>
          <dt><Icon name="paid" /> {t('Startgold')}</dt>
          <dd>{ui.rules.startGold ? `+${ui.rules.startGold.toLocaleString(locale)}` : t('normal')}</dd>
          <dt><Icon name="trending_up" /> {t('Einkommen · Wachstum')}</dt>
          <dd>{pct(ui.rules.incomePct)} · {pct(ui.rules.growthPct)}</dd>
          <dt><Icon name="block" /> {t('Ausgeschaltet')}</dt>
          <dd>{ui.rules.disabled.length ? ui.rules.disabled.map((id) => SWITCHES.find((s) => s.id === id)?.label ?? id).join(', ') : t('nichts')}</dd>
        </dl>
      {/if}
    </div>

    <footer>
      {#if ui.progress !== undefined}<progress max="1" value={ui.progress ?? undefined}></progress>{/if}
      {#if ui.status}<p class="status" role="status">{ui.status}</p>{/if}
      <div class="actions">
        {#if index < STEPS.length - 1}
          <button type="button" onclick={() => (step = STEPS[index + 1][0])}>{t('Weiter')} <Icon name="arrow_forward" /></button>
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
    padding: 18px 24px 16px;
    border-width: 0 1px 0 0;
    border-radius: 0;
    background: var(--panel);
    pointer-events: auto;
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
  .note {
    display: flex;
    gap: 6px;
    margin: 0 0 8px;
    color: var(--muted);
  }
  .content {
    flex: 1;
    min-height: 0;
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

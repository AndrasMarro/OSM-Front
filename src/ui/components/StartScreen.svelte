<script lang="ts">
  import { doctrineRegistry } from '../../core/nation';
  import type { Difficulty } from '../../core/game';
  import { actions, locked, maxOptions, optionsFor, ui } from '../store.svelte';
  import CustomMaps from './CustomMaps.svelte';
  import FlagView from './FlagView.svelte';
  import MapTile from './MapTile.svelte';

  const CONTINENTS = new Set(['World', 'Europe', 'Asia', 'Americas', 'NorthAmerica', 'SouthAmerica', 'Australia', 'Antarctica']);
  const LEVELS: [Difficulty, string][] = [
    ['easy', 'Leicht'],
    ['normal', 'Normal'],
    ['hard', 'Schwer'],
    ['impossible', 'Unmöglich'],
  ];
  type Tab = 'continents' | 'regions' | 'custom';
  const presetIds = new Set(ui.maps.map((p) => p.id));
  const tabOf = (id: string): Tab => (CONTINENTS.has(id) ? 'continents' : presetIds.has(id) ? 'regions' : 'custom');
  let tab = $state<Tab>(tabOf(ui.mapId));
  const shown = $derived(ui.maps.filter((p) => tabOf(p.id) === tab));
  const pack = $derived(ui.maps.find((p) => p.id === ui.mapId));
  const opts = $derived(pack ? optionsFor(pack) : null);
  const max = $derived(pack ? maxOptions(pack) : null);
  const isLocked = $derived(locked());
  const setOpt = (key: 'nations' | 'tribes', value: number) => {
    if (pack && opts) ui.options[pack.id] = { ...opts, [key]: value };
  };
  const playLabel = $derived(ui.room === null ? 'Einzelspieler starten' : ui.lobby?.isHost ? 'Spiel für alle starten' : 'Warte auf den Host …');
  const profile = $derived(ui.profile);
</script>

<div class="backdrop">
<main class="start" aria-label="Startmenü">
  <header>
    <div class="brand">
      <h1>OSM-Front</h1>
      <span class="version">v{__APP_VERSION__}</span>
    </div>
    <p>Echtzeit-Strategie auf echten OpenStreetMap-Daten.</p>
    {#if ui.accounts}
      <button type="button" class="account" onclick={() => (ui.dialog = 'account')}>
        {#if profile?.avatar_url}<img src={profile.avatar_url} alt="" width="26" height="26" referrerpolicy="no-referrer" />{/if}
        <span>{profile ? profile.display_name : 'Anmelden'}</span>
      </button>
    {/if}
  </header>

  <section class="card nation" style:--nation={ui.nation.primary} aria-label="Deine Nation">
    <h2><span class="step">1</span> Nation</h2>
    <FlagView flag={ui.nation.flag} width={150} title="Deine Flagge" />
    <strong>{ui.nation.name}</strong>
    <span>Herrscher: {ui.nation.ruler}</span>
    <span class="muted">{doctrineRegistry.get(ui.nation.doctrine)?.name ?? ''}</span>
    <button type="button" onclick={() => (ui.dialog = 'nation')}>✏️ Nation anpassen</button>
  </section>

  <section class="card maps" aria-label="Karte und Gegner">
    <h2><span class="step">2</span> Karte</h2>
    <div class="tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'continents'} onclick={() => (tab = 'continents')}>Welt &amp; Kontinente</button>
      <button type="button" role="tab" aria-selected={tab === 'regions'} onclick={() => (tab = 'regions')}>Regionen &amp; Länder</button>
      <button type="button" role="tab" aria-selected={tab === 'custom'} onclick={() => (tab = 'custom')}>Eigene Karten</button>
    </div>
    <div class="grid">
      {#each shown as p (p.id)}
        <MapTile pack={p} selected={p.id === ui.mapId} disabled={isLocked} onselect={() => actions.selectMap(p.id)} />
      {:else}
        <p class="muted empty">Noch keine eigenen Karten – lege unten eine an oder importiere eine Datei.</p>
      {/each}
    </div>
    {#if tab === 'custom'}<CustomMaps />{/if}

    <div class="settings">
      <div class="segmented" role="radiogroup" aria-label="Schwierigkeit">
        {#each LEVELS as [level, label] (level)}
          <button type="button" role="radio" aria-checked={ui.difficulty === level} disabled={isLocked} onclick={() => actions.setDifficulty(level)}>{label}</button>
        {/each}
      </div>
      {#if pack && opts && max}
        <label class="slider">
          <span>KI-Nationen <output>{opts.nations}</output></span>
          <input type="range" min="0" max={max.nations} value={opts.nations} disabled={isLocked} oninput={(e) => setOpt('nations', +e.currentTarget.value)} />
        </label>
        <label class="slider">
          <span>Stämme <output>{opts.tribes}</output></span>
          <input type="range" min="0" max={max.tribes} value={opts.tribes} disabled={isLocked} oninput={(e) => setOpt('tribes', +e.currentTarget.value)} />
        </label>
      {/if}
    </div>
    {#if ui.room !== null && !ui.lobby?.isHost}<p class="muted">Karte, Schwierigkeit und Gegner wählt der Host des Raums.</p>{/if}
  </section>

  <section class="card launch" aria-label="Spiel starten">
    <h2><span class="step">3</span> Los</h2>
    <div class="buttons">
      <button type="button" class="primary big" disabled={isLocked || !pack} onclick={() => actions.play()}>⚔️ {playLabel}</button>
      <button type="button" onclick={() => (ui.dialog = 'lobby')}>🌐 Mehrspieler{ui.room ? ` · Raum ${ui.room}` : ''}</button>
      <button type="button" class:suggest={ui.suggestTutorial} disabled={ui.busy || ui.room !== null} onclick={() => actions.tutorial()}>🎓 Tutorial</button>
    </div>
    {#if ui.progress !== undefined}
      <progress max="1" value={ui.progress ?? undefined}></progress>
    {/if}
    {#if ui.status}<p class="status" role="status">{ui.status}</p>{/if}
  </section>
</main>
</div>

<style>
  .backdrop {
    position: absolute;
    inset: 0;
    display: grid;
    overflow-y: auto;
    /* Dimmed, not hidden: the map behind stays part of the picture. */
    background: radial-gradient(ellipse at center, rgb(8 10 14 / 40%), rgb(8 10 14 / 82%));
  }
  .start {
    display: grid;
    grid-template-columns: 250px minmax(0, 1fr);
    grid-template-areas: 'head head' 'nation maps' 'launch launch';
    align-content: center;
    gap: 14px;
    width: min(100% - 32px, 1000px);
    margin: auto;
    padding: 20px 0;
  }
  header {
    position: relative;
    grid-area: head;
    text-align: center;
    text-shadow: 0 2px 14px #000;
  }
  .brand {
    display: inline-flex;
    align-items: baseline;
    gap: 10px;
  }
  h1 {
    margin: 0;
    font-size: 2.6em;
    letter-spacing: 0.04em;
  }
  .version {
    color: var(--muted);
    font-size: 0.85em;
  }
  header p {
    margin: 2px 0 0;
    color: #cdd5df;
  }
  .account {
    position: absolute;
    top: 6px;
    right: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 230px;
    text-shadow: none;
  }
  .account img {
    border-radius: 50%;
  }
  .account span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .card {
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: color-mix(in srgb, var(--panel) 92%, transparent);
    box-shadow: 0 10px 30px rgb(0 0 0 / 35%);
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 10px;
    font-size: 1em;
    color: #b8c2cf;
  }
  .step {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--accent);
    color: #fff;
    font-size: 0.8em;
  }
  .nation {
    grid-area: nation;
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 4px;
    border-top: 3px solid var(--nation);
  }
  .nation h2 {
    justify-self: start;
  }
  .nation strong {
    margin-top: 8px;
    font-size: 1.15em;
  }
  .nation button {
    width: 100%;
    margin-top: 10px;
  }
  .maps {
    grid-area: maps;
  }
  .tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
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
    background: var(--accent);
    color: #fff;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 8px;
    max-height: 330px;
    margin-top: 10px;
    overflow-y: auto;
  }
  .empty {
    grid-column: 1 / -1;
  }
  .settings {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) 1fr 1fr;
    gap: 14px;
    align-items: center;
    margin-top: 12px;
  }
  .segmented {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 2px;
    padding: 3px;
    border-radius: 10px;
    background: var(--bg);
  }
  .segmented button {
    padding: 7px 4px;
    border: 0;
    background: transparent;
  }
  .segmented button[aria-checked='true'] {
    background: var(--accent);
    color: #fff;
  }
  .slider {
    display: grid;
    gap: 4px;
    color: var(--muted);
    font-size: 0.88em;
  }
  .slider span {
    display: flex;
    justify-content: space-between;
  }
  .slider output {
    color: var(--text);
    font-weight: 600;
  }
  .slider input {
    width: 100%;
    accent-color: var(--accent);
  }
  .launch {
    grid-area: launch;
  }
  .buttons {
    display: grid;
    grid-template-columns: 2fr 1fr 1fr;
    gap: 10px;
  }
  .big {
    padding: 14px;
    font-size: 1.15em;
  }
  .suggest {
    border-color: var(--gold);
    box-shadow: 0 0 0 1px var(--gold);
  }
  progress {
    width: 100%;
    margin-top: 10px;
    accent-color: var(--accent);
  }
  .status {
    margin: 8px 0 0;
    color: #cdd5df;
  }
  .muted {
    color: var(--muted);
  }
  @media (max-width: 760px) {
    .start {
      grid-template-columns: 1fr;
      grid-template-areas: 'head' 'nation' 'maps' 'launch';
      align-content: start;
    }
    .account {
      position: static;
      margin: 8px auto 0;
    }
    .settings,
    .buttons {
      grid-template-columns: 1fr;
    }
  }
</style>

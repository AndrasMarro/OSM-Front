<script lang="ts">
  import board from '../../assets/3d/board.webp';
  import campaign from '../../assets/3d/campaign.webp';
  import { doctrineRegistry } from '../../core/nation';
  import { releases } from '../changelog';
  import { DOCTRINE_ICON } from '../icons';
  import { actions, ui, type GameKind } from '../store.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  /** The first screen: the game's name, the player's banner and the big choices. Everything else is one level down. */
  const profile = $derived(ui.profile);
  const guest = $derived(ui.room !== null && !ui.lobby?.isHost);
  // The two games side by side. A guest sees which one the host has set up.
  const game = (kind: GameKind, name: string, alone: string, picture: string) => ({
    kind,
    name,
    picture,
    hint: ui.room === null ? alone : !guest ? `Für Raum ${ui.room} einrichten` : ui.game === kind ? 'Vom Host gewählt – ansehen' : 'Der Host hat das andere Spiel gewählt',
    disabled: guest && ui.game !== kind,
  });
  const games = $derived([
    game('main', 'Feldzug', 'Echtzeit-Krieg um jedes Feld, mit Städten, Flotten und Raketen', campaign),
    game('provinces', 'Provinzen', 'Brettspiel mit Figuren, Würfeln und Großregionen', board),
  ]);
  // Whether this browser has opened the patch notes of the newest release.
  const newest = releases[0];
  const SEEN_KEY = 'osm-front:seen-version';
  function readSeen() {
    try {
      return localStorage.getItem(SEEN_KEY);
    } catch {
      return null;
    }
  }
  let seen = $state(readSeen());
  function openNotes() {
    ui.dialog = 'notes';
    seen = newest.version;
    try {
      localStorage.setItem(SEEN_KEY, newest.version);
    } catch {
      /* private mode: the mark returns next time */
    }
  }
  const entries = $derived([
    { icon: 'groups', label: 'Mehrspieler', hint: ui.room ? `Raum ${ui.room}` : 'Raum erstellen oder beitreten', act: () => (ui.dialog = 'lobby') },
    { icon: 'school', label: 'Tutorial', hint: 'Die Grundlagen in einer Minute', act: () => actions.tutorial(), disabled: ui.busy || ui.room !== null, mark: ui.suggestTutorial ? 'empfohlen' : '' },
    { icon: 'campaign', label: 'Patch Notes', hint: `Version ${newest.version}: ${newest.title}`, act: openNotes, mark: seen === newest.version ? '' : 'neu' },
  ]);
  // The front line under the wordmark, as on a military map: a wavy line with teeth pointing at the enemy.
  const wave = (x: number) => 14 + 5 * Math.sin(x / 34);
  const line = Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${i * 4} ${wave(i * 4).toFixed(1)}`).join('');
  const teeth = Array.from({ length: 11 }, (_, i) => 12 + i * 21.6).map((x) => `M${x - 5} ${wave(x - 5).toFixed(1)}L${x} ${(wave(x) - 9).toFixed(1)}L${x + 5} ${wave(x + 5).toFixed(1)}Z`).join('');
</script>

<div class="title-screen">
  <div class="column">
    <main>
      <h1>OSM-Front</h1>
      <svg class="front" viewBox="0 0 240 24" aria-hidden="true"><path d={line} class="line" /><path d={teeth} class="teeth" /></svg>
      <p class="lead">Echtzeit-Strategie auf echten Karten von OpenStreetMap.</p>

      <button type="button" class="nation" onclick={() => (ui.dialog = 'nation')} aria-label="Nation anpassen">
        <FlagView flag={ui.nation.flag} width={60} />
        <span class="text">
          <strong>{ui.nation.name}</strong>
          <small>{ui.nation.ruler} · <Icon name={DOCTRINE_ICON[ui.nation.doctrine] ?? 'flag'} /> {doctrineRegistry.get(ui.nation.doctrine)?.name ?? ''}</small>
        </span>
      </button>

      <nav class="games" aria-label="Spiel wählen">
        {#each games as g (g.kind)}
          <button type="button" class={g.kind} disabled={g.disabled} onclick={() => actions.openSetup(g.kind)}>
            <img src={g.picture} alt="" width="600" height="440" />
            <span class="text"><strong>{g.name}</strong><small>{g.hint}</small></span>
          </button>
        {/each}
      </nav>
      <nav class="menu" aria-label="Weitere Einträge">
        {#each entries as e (e.label)}
          <button type="button" disabled={e.disabled} onclick={e.act}>
            <Icon name={e.icon} size="1.6em" />
            <span class="text"><strong>{e.label}</strong><small>{e.hint}</small></span>
            {#if e.mark}<em>{e.mark}</em>{/if}
            <Icon name="arrow_forward" />
          </button>
        {/each}
      </nav>
      {#if ui.status}
        <p class="status" role="status">{ui.status}</p>
      {/if}
    </main>

    <footer>
      <div class="meta">
        <button type="button" class="version" aria-label="Patch Notes öffnen" onclick={openNotes}>v{__APP_VERSION__}</button>
        {#if ui.accounts}
          <button type="button" class="account" onclick={() => (ui.dialog = 'account')}>
            {#if profile?.avatar_url}<img src={profile.avatar_url} alt="" width="24" height="24" referrerpolicy="no-referrer" />{:else}<Icon name="account_circle" size="1.5em" />{/if}
            <span>{profile ? profile.display_name : 'Anmelden'}</span>
          </button>
        {/if}
      </div>
      <p class="credits">
        Karte: <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>
        <a href="https://openmaptiles.org" target="_blank" rel="noopener">© OpenMapTiles</a>
        Daten: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>
      </p>
    </footer>
  </div>
</div>

<style>
  .title-screen {
    position: absolute;
    inset: 0;
    display: flex;
    pointer-events: none;
  }
  /* The same width as the setup panel, so the step to it does not jump. */
  .column {
    display: flex;
    flex-direction: column;
    gap: 24px;
    width: var(--column);
    box-sizing: border-box;
    padding: 40px 32px 20px;
    overflow-y: auto;
    border-right: 1px solid var(--line);
    background: var(--panel);
    pointer-events: auto;
  }
  main {
    flex: 1 0 auto;
  }
  h1 {
    margin: 0;
    font-size: clamp(3.6rem, 9vw, 5.4rem);
    line-height: 0.95;
  }
  .front {
    display: block;
    width: min(100%, 320px);
    margin: 10px 0 8px;
  }
  .line {
    fill: none;
    stroke: var(--attack);
    stroke-width: 2;
  }
  .teeth {
    fill: var(--attack);
  }
  .lead {
    margin: 0 0 28px;
    color: var(--muted);
    font-size: 1.1em;
  }
  .nation,
  .menu button {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 12px 14px;
    text-align: left;
  }
  .nation {
    margin-bottom: 16px;
    border-color: var(--line);
    background: transparent;
  }
  .games {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 12px;
  }
  /* Each game on its own ground: the plotting table and the wooden board. */
  .games button {
    --ground: #1f434d;
    --edge: #4f7a86;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 12px 16px;
    border-color: var(--edge);
    border-radius: var(--radius-l);
    background: var(--ground);
    text-align: left;
  }
  .games .provinces {
    --ground: #4a2f1d;
    --edge: #8a6440;
  }
  .games button:hover:not(:disabled) {
    border-color: var(--paper);
    background: var(--ground);
  }
  .games img {
    width: 100%;
    height: auto;
    transition: transform 0.25s var(--ease);
  }
  .games button:hover:not(:disabled) img {
    transform: translateY(-4px) scale(1.03);
  }
  .games .text {
    flex: none;
    gap: 4px;
  }
  .games .text strong {
    font-size: 1.75em;
  }
  .games .text small {
    color: #d5d8cb;
    font-size: 1em;
    line-height: 1.35;
  }
  .menu {
    display: grid;
  }
  .menu button {
    border-width: 0 0 1px;
    border-radius: 0;
    border-color: var(--line);
    background: transparent;
  }
  .menu button:hover:not(:disabled) {
    background: var(--panel-2);
  }
  .text {
    display: grid;
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .text strong {
    font: 700 1.45em/1.15 var(--font-display);
  }
  .text small {
    color: var(--muted);
  }
  em {
    color: var(--paper);
    font-size: 0.9em;
    font-style: normal;
    border-bottom: 2px solid var(--paper);
  }
  .status {
    margin: 16px 0 0;
    color: var(--muted);
  }
  .meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    color: var(--muted);
  }
  .version {
    padding: 4px 0;
    border: 0;
    background: transparent;
  }
  .version:hover {
    text-decoration: underline;
  }
  .account {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 240px;
    padding: 5px 12px 5px 6px;
    color: var(--text);
  }
  .account img {
    border-radius: 50%;
  }
  .account span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .credits {
    margin: 10px 0 0;
    color: var(--muted);
    font-size: 12px;
  }
  .credits a {
    color: inherit;
    margin-right: 6px;
  }
  @media (max-width: 640px) {
    .column {
      padding: 24px 18px 16px;
      border-right: 0;
    }
    .games button {
      padding: 8px 10px 14px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .games img {
      transition: none;
    }
    .games button:hover:not(:disabled) img {
      transform: none;
    }
  }
</style>

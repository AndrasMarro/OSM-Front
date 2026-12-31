<script lang="ts">
  import { doctrineRegistry } from '../../core/nation';
  import { formatDate, releases } from '../changelog';
  import { GAMES } from '../games';
  import { DOCTRINE_ICON } from '../icons';
  import { actions, boardIdentity, ui, type GameKind } from '../store.svelte';
  import Avatar from './Avatar.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';
  import RoomPanel from './RoomPanel.svelte';

  /** The first screen: the game's name, the player's banner and the big choices. Everything else is one level down. */
  const profile = $derived(ui.profile);
  const waiting = $derived(ui.social.requests + ui.social.invites.length);
  const me = $derived(boardIdentity());
  const guest = $derived(ui.room !== null && !ui.lobby?.isHost);
  const LESSONS: Record<GameKind, string> = { main: 'Angriff, Wirtschaft, Verteidigung', provinces: 'Setzen, würfeln, verschieben' };
  // The two games side by side: picking one only selects it. A guest sees which one the host has set up.
  const games = $derived(
    (['main', 'provinces'] as const).map((kind) => ({
      ...GAMES[kind],
      kind,
      lesson: LESSONS[kind],
      hint: ui.room === null ? GAMES[kind].tagline : !guest ? `Für Raum ${ui.room} einrichten` : ui.game === kind ? 'Vom Host gewählt' : 'Der Host hat das andere Spiel gewählt',
      disabled: guest && ui.game !== kind,
    })),
  );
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
  function openAccount() {
    if (waiting) ui.accountTab = 'friends';
    ui.dialog = 'account';
  }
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
      <p class="lead">Strategie auf echten Karten von OpenStreetMap.</p>

      <button type="button" class="nation" onclick={() => (ui.game === 'provinces' ? actions.openSetup() : (ui.dialog = 'nation'))} aria-label={ui.game === 'provinces' ? 'Herrscher anpassen' : 'Nation anpassen'}>
        {#if ui.game === 'provinces'}
          <i class="token" style:background={me.color} aria-hidden="true"></i>
          <span class="text"><strong>{me.name}</strong><small>Herrscher in Provinzen</small></span>
        {:else}
          <FlagView flag={ui.nation.flag} width={60} />
          <span class="text">
            <strong>{ui.nation.name}</strong>
            <small>{ui.nation.ruler} · <Icon name={DOCTRINE_ICON[ui.nation.doctrine] ?? 'flag'} /> {doctrineRegistry.get(ui.nation.doctrine)?.name ?? ''}</small>
          </span>
        {/if}
        <Icon name="edit" />
      </button>

      <fieldset class="games">
        <legend>Spiel wählen</legend>
        {#each games as g (g.kind)}
          <div class="game {g.kind}" class:disabled={g.disabled}>
            <label>
              <input type="radio" name="game" value={g.kind} checked={ui.game === g.kind} disabled={g.disabled} onchange={() => actions.chooseGame(g.kind)} />
              <img src={g.picture} alt="" width="600" height="440" />
              {#if ui.game === g.kind}<span class="picked"><Icon name="check" /> Gewählt</span>{/if}
              <span class="text"><strong>{g.name}{#if g.beta}{" "}<span class="beta" title="In Entwicklung" aria-label="Beta, in Entwicklung">Beta</span>{/if}</strong><small>{g.hint}</small></span>
            </label>
            <button type="button" class="lesson" aria-label="Tutorial {g.name}" disabled={ui.busy || ui.room !== null} onclick={() => actions.tutorial(g.kind)}>
              <Icon name="school" size="1.5em" />
              <span class="text">
                <strong>Tutorial {#if ui.suggestTutorial && !ui.room && ui.game === g.kind}<em>empfohlen</em>{/if}</strong>
                <small>{ui.room === null ? g.lesson : 'Nicht im Raum möglich'}</small>
              </span>
            </button>
          </div>
        {/each}
      </fieldset>
      <button type="button" class="primary enter" onclick={() => actions.openSetup()}>{GAMES[ui.game].name} {guest ? 'ansehen' : 'einrichten'} <Icon name="arrow_forward" /></button>
      {#if ui.status}
        <p class="status" role="status">{ui.status}</p>
      {/if}
      <RoomPanel />
    </main>

    <footer>
      <button type="button" class="notes" onclick={openNotes}>
        <Icon name="campaign" size="1.5em" />
        <span class="text">
          <span><strong>Patch Notes</strong> {#if seen !== newest.version}<em>neu</em>{/if}</span>
          <small>Version {newest.version}: {newest.title} · {formatDate(newest.date)}</small>
        </span>
        <Icon name="arrow_forward" />
      </button>
      <div class="meta">
        {#if ui.accounts}
          <button type="button" class="account" onclick={openAccount}>
            <Avatar picture={profile?.avatar} url={profile?.avatar_url} size={28} />
            <span>{profile ? profile.display_name : 'Anmelden'}</span>
            {#if profile?.coins !== undefined}<b class="coins" title="Münzen"><Icon name="paid" /> {profile.coins.toLocaleString('de-DE')}</b>{/if}
            {#if waiting}<b class="badge" title="Anfragen und Einladungen">{waiting}</b>{/if}
          </button>
        {/if}
        <p class="credits">
          Karte: <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>
          <a href="https://openmaptiles.org" target="_blank" rel="noopener">© OpenMapTiles</a>
          Daten: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>
          <button type="button" class="link" onclick={() => (ui.dialog = 'history')}>Historischer Hinweis</button>
        </p>
      </div>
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
    gap: 12px;
    width: var(--column);
    box-sizing: border-box;
    padding: 28px 24px 14px;
    overflow-y: auto;
    border-right: 1px solid var(--line);
    background: var(--panel);
    pointer-events: auto;
  }
  main {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    gap: 12px;
  }
  h1 {
    margin: 0;
    font-size: clamp(3.6rem, 9vw, 5.4rem);
    line-height: 0.95;
  }
  .front {
    display: block;
    width: min(100%, 320px);
    margin: -4px 0 -6px;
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
    margin: 0;
    color: var(--muted);
    font-size: 1.1em;
  }
  .nation,
  .lesson,
  .notes {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    text-align: left;
  }
  .nation {
    padding: 10px 14px;
    border-color: var(--line);
    background: transparent;
  }
  .token {
    flex: none;
    width: 40px;
    height: 40px;
    margin: 0 10px;
    border: 3px solid var(--paper);
    border-radius: 50%;
  }
  /* The tiles take whatever height is left, up to a point. */
  .games {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 10px;
    min-width: 0;
    max-height: 460px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend,
  .games input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  /* The ground of each game: style.css. */
  .game {
    display: flex;
    flex-direction: column;
    min-width: 0;
    border: 2px solid var(--edge);
    border-radius: var(--radius-l);
    background: var(--ground);
  }
  .game:hover:not(.disabled) {
    border-color: var(--muted);
  }
  .game:has(:checked) {
    border-color: var(--paper);
  }
  .games label {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 10px 10px 12px;
    cursor: pointer;
  }
  .games label:has(:focus-visible) {
    outline: 2px solid var(--paper);
    outline-offset: -2px;
  }
  .disabled label {
    cursor: not-allowed;
  }
  .lesson {
    gap: 8px;
    padding: 8px 10px;
    border-width: 1px 0 0;
    border-color: var(--edge);
    border-radius: 0 0 var(--radius) var(--radius);
    background: rgb(0 0 0 / 22%);
  }
  .lesson:focus-visible {
    outline-offset: -2px;
  }
  .lesson:disabled {
    color: var(--muted);
    opacity: 1;
  }
  .lesson strong {
    font-size: 1.2em;
  }
  .lesson small {
    color: #d5d8cb;
  }
  .picked {
    position: absolute;
    top: 6px;
    right: 6px;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px 2px 6px;
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    font-weight: 600;
  }
  .games img {
    flex: 1 1 0;
    width: 100%;
    height: 0;
    min-height: 96px;
    object-fit: contain;
    transition: transform 0.25s var(--ease);
  }
  .game:not(:has(:checked)) img {
    opacity: 0.55;
  }
  .games label:hover img {
    transform: translateY(-4px) scale(1.03);
  }
  .disabled label:hover img {
    transform: none;
  }
  .games label .text {
    flex: none;
    gap: 4px;
  }
  .games label .text strong {
    font-size: 1.75em;
  }
  .games label .text small {
    color: #d5d8cb;
    font-size: 1em;
    line-height: 1.35;
  }
  .enter {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    padding: 12px;
    font: 700 1.4em var(--font-display);
  }
  .notes {
    padding: 6px 10px;
    border-color: var(--line);
    background: transparent;
  }
  .notes strong {
    font-size: 1.2em;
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
    font: 400 13px var(--font-body, inherit);
    font-style: normal;
    border-bottom: 2px solid var(--paper);
  }
  .status {
    margin: 0;
    color: var(--muted);
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    margin-top: 8px;
  }
  .account {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 300px;
    padding: 5px 12px 5px 6px;
    color: var(--text);
  }
  .coins {
    display: flex;
    align-items: center;
    gap: 4px;
    font-weight: 600;
  }
  .badge {
    min-width: 1.5em;
    border-radius: 1em;
    background: var(--attack);
    color: #fff;
    font-size: 0.85em;
  }
  .account span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .credits {
    flex: 1 1 200px;
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }
  .link {
    min-height: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-decoration: underline;
  }
  .credits a {
    color: inherit;
    margin-right: 6px;
  }
  /* Short screens: the head gives way, so the button stays in view. */
  @media (max-height: 860px) {
    .column {
      gap: 8px;
      padding-top: 16px;
    }
    main {
      gap: 9px;
    }
    h1 {
      font-size: 3.6rem;
    }
    .front {
      width: 240px;
    }
  }
  @media (max-width: 640px) {
    .column {
      padding: 24px 18px 16px;
      border-right: 0;
    }
    .games label {
      padding: 8px 8px 10px;
    }
    .lesson {
      padding: 8px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .games img {
      transition: none;
    }
    .games label:hover img {
      transform: none;
    }
  }
</style>

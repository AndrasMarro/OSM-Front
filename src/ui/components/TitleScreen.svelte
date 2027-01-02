<script lang="ts">
  import chest from '../../assets/3d/chest.webp';
  import banner from '../../assets/3d/title.webp';
  import { doctrineRegistry } from '../../core/nation';
  import { t, tn } from '../../i18n';
  import { formatDate, releases } from '../changelog';
  import { GAMES } from '../games';
  import { DOCTRINE_ICON } from '../icons';
  import { keyName, onKeys } from '../keys';
  import { actions, boardIdentity, openShop, ui, waitingAchievements, waitingQuests, weeklyWaits, type GameKind } from '../store.svelte';
  import Avatar from './Avatar.svelte';
  import FlagView from './FlagView.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';
  import RoomPanel from './RoomPanel.svelte';

  /** The first screen: the game's name, the player's banner and the big choices. Everything else is one level down. */
  const profile = $derived(ui.profile);
  let room = $state(keyName('room'));
  $effect(() => onKeys(() => (room = keyName('room'))));
  const waiting = $derived(ui.social.requests.length + ui.social.invites.length);
  const quests = $derived(waitingQuests().length + +weeklyWaits());
  const achievements = $derived(waitingAchievements().length);
  const me = $derived(boardIdentity());
  const title = $derived(tn(ui.game === 'provinces' ? me.name : ui.nation.name));
  const guest = $derived(ui.room !== null && !ui.lobby?.isHost);
  const LESSONS: Record<GameKind, string> = { main: t('Angriff, Wirtschaft, Verteidigung'), provinces: t('Setzen, würfeln, verschieben') };
  // The two games side by side: picking one only selects it. A guest sees which one the host has set up.
  const games = $derived(
    (['main', 'provinces'] as const).map((kind) => ({
      ...GAMES[kind],
      kind,
      lesson: LESSONS[kind],
      hint: ui.room === null ? t(GAMES[kind].tagline) : !guest ? t('Für Raum {room} einrichten', { room: ui.room }) : ui.game === kind ? t('Vom Host gewählt') : t('Der Host hat das andere Spiel gewählt'),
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
</script>

<div class="title-screen">
  <div class="column">
    <main>
      <header>
        <h1>OSM-Front</h1>
        <div class="me">
          {#if ui.accounts}
            <button type="button" class="account" aria-label={profile ? t('Konto von {name}', { name: profile.display_name }) : t('Anmelden')} onclick={openAccount}>
              <Avatar picture={profile?.avatar} url={profile?.avatar_url} size={36} />
              <span class="text">
                <span class="name">{profile ? profile.display_name : t('Anmelden')}</span>
                {#if profile?.coins !== undefined}<Gold n={profile.coins} />{/if}
              </span>
              {#if waiting}<b class="badge" title={t('Anfragen und Einladungen')}>{waiting}</b>{/if}
            </button>
          {/if}
          <button type="button" class="gear" title={t('Sprache, Ton und Farbsehen')} aria-label={t('Einstellungen')} onclick={() => ((ui.accountTab = 'settings'), (ui.dialog = 'account'))}><Icon name="settings" size="1.5em" /></button>
        </div>
      </header>
      <img class="front" src={banner} alt="" width="1200" height="300" />

      <!-- One card for both games: the picture box, the lines and the height are the same, so choosing a game moves nothing. -->
      <button type="button" class="nation" onclick={() => (ui.game === 'provinces' ? actions.openSetup() : (ui.dialog = 'nation'))} aria-label={ui.game === 'provinces' ? t('Herrscher anpassen') : t('Nation anpassen')}>
        <span class="picture">
          {#if ui.game === 'provinces'}<i class="token" style:background={me.color} aria-hidden="true"></i>{:else}<FlagView flag={ui.nation.flag} width={60} />{/if}
        </span>
        <span class="text">
          <strong class:long={title.length > 26}>{title}</strong>
          {#if ui.game === 'provinces'}
            <small>{t('Herrscher in Provinzen')}</small>
          {:else}
            <small>{tn(ui.nation.ruler)} · <Icon name={DOCTRINE_ICON[ui.nation.doctrine] ?? 'flag'} /> {tn(doctrineRegistry.get(ui.nation.doctrine)?.name ?? '')}</small>
          {/if}
        </span>
        <Icon name="edit" />
      </button>

      <fieldset class="games">
        <legend>{t('Spiel wählen')}</legend>
        {#each games as g (g.kind)}
          <div class="game {g.kind}" class:disabled={g.disabled}>
            <label>
              <input type="radio" name="game" value={g.kind} checked={ui.game === g.kind} disabled={g.disabled} onchange={() => actions.chooseGame(g.kind)} />
              <img src={g.picture} alt="" width="600" height="440" />
              {#if ui.game === g.kind}<span class="picked"><Icon name="check" /> {t('Gewählt')}</span>{/if}
              <span class="text"><strong>{t(g.name)}{#if g.beta}{" "}<span class="beta" title={t('In Entwicklung')} aria-label={t('Beta, in Entwicklung')}>Beta</span>{/if}</strong><small>{g.hint}</small></span>
            </label>
            <button type="button" class="lesson" aria-label="{t('Tutorial')} {t(g.name)}" disabled={ui.busy || ui.room !== null} onclick={() => actions.tutorial(g.kind)}>
              <Icon name="school" size="1.5em" />
              <span class="text">
                <strong>{t('Tutorial')}</strong>
                <small>{ui.room === null ? g.lesson : t('Nicht im Raum möglich')}</small>
              </span>
            </button>
          </div>
        {/each}
      </fieldset>
      <button type="button" class="primary enter" onclick={() => actions.openSetup()}>{guest ? t('{game} ansehen', { game: t(GAMES[ui.game].name) }) : t('{game} einrichten', { game: t(GAMES[ui.game].name) })} <Icon name="arrow_forward" /></button>
      {#if ui.status}
        <p class="status" role="status">{ui.status}</p>
      {/if}
      {#if ui.room === null}
        <button type="button" class="multi" aria-haspopup="dialog" aria-keyshortcuts="R" onclick={() => (ui.dialog = 'room')}>
          <Icon name="groups" size="1.5em" /> <strong>{t('Mehrspieler')}</strong> <small>{t('Raum erstellen oder beitreten')}</small> <kbd>{room}</kbd>
        </button>
      {:else}
        <RoomPanel />
      {/if}
      {#if profile?.gift === null}
        <button type="button" class="chest" aria-haspopup="dialog" onclick={() => (ui.dialog = 'gift')}>
          <img src={chest} alt="" width="84" height="68" />
          <span class="text"><strong>{t('Deine Willkommenstruhe')}</strong> <small>{t('Etwas Zufälliges aus dem Shop, geschenkt')}</small></span>
          <Icon name="arrow_forward" />
        </button>
      {/if}
      {#if ui.accounts}
        <nav aria-label={t('Fortschritt')}>
          <button type="button" aria-haspopup="dialog" onclick={() => (ui.dialog = 'quests')}><Icon name="task_alt" size="1.4em" /> {t('Aufgaben')}{#if quests}<b class="badge" title={t('Belohnungen warten')}>{quests}</b>{/if}</button>
          <button type="button" aria-haspopup="dialog" onclick={() => (ui.dialog = 'achievements')}><Icon name="trophy" size="1.4em" /> {t('Erfolge')}{#if achievements}<b class="badge" title={t('Belohnungen warten')}>{achievements}</b>{/if}</button>
          <button type="button" aria-haspopup="dialog" onclick={() => openShop()}><Icon name="storefront" size="1.4em" /> {t('Shop')}</button>
        </nav>
      {/if}
    </main>

    <footer>
      <button type="button" class="notes" onclick={openNotes}>
        <Icon name="campaign" size="1.5em" />
        <span class="text">
          <span><strong>Patch Notes</strong> {#if seen !== newest.version}<em>{t('neu')}</em>{/if}</span>
          <small>{t('Version')} {newest.version}: {newest.title} · {formatDate(newest.date)}</small>
        </span>
        <Icon name="arrow_forward" />
      </button>
      <div class="meta">
        <p class="credits">
          {t('Karte:')} <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>
          <a href="https://openmaptiles.org" target="_blank" rel="noopener">© OpenMapTiles</a>
          {t('Daten:')} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>
          <button type="button" class="link" onclick={() => (ui.dialog = 'history')}>{t('Historischer Hinweis')}</button>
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
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
  }
  h1 {
    margin: 0;
    font-size: clamp(3.2rem, 8vw, 4.4rem);
    line-height: 0.95;
  }
  .me {
    display: flex;
    flex: 0 1 auto;
    gap: 6px;
    min-width: 0;
    margin-left: auto;
  }
  .gear {
    flex: none;
    min-height: 40px;
    padding: 0 10px;
    color: var(--muted);
  }
  .front {
    display: block;
    flex: none;
    width: 100%;
    height: auto;
    margin: -4px 0 -2px;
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
    min-height: 72px;
    padding: 10px 14px;
    border-color: var(--line);
    background: transparent;
  }
  .picture {
    display: grid;
    flex: none;
    place-items: center;
    width: 60px;
    height: 40px;
  }
  .nation strong.long {
    font-size: 1.2em;
  }
  .token {
    box-sizing: border-box;
    width: 40px;
    height: 40px;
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
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 4px 12px 4px 6px;
    text-align: left;
  }
  .account .name {
    overflow: hidden;
    max-width: 130px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chest {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 10px 14px;
    border-color: var(--gold);
    background: linear-gradient(100deg, rgb(242 193 78 / 26%), transparent 70%), var(--panel-2);
    text-align: left;
  }
  .multi {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 9px 14px;
    text-align: left;
  }
  .multi strong {
    font: 700 1.35em/1.1 var(--font-display);
  }
  .multi small {
    flex: 1;
    min-width: 0;
    color: var(--muted);
  }
  nav {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  nav button {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 2px 8px;
    padding: 8px 6px;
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
      font-size: 3.4rem;
    }
    .front {
      height: 92px;
      object-fit: contain;
    }
  }
  /* No keyboard, no key to show. */
  @media (hover: none) {
    .multi kbd {
      display: none;
    }
  }
  @media (max-width: 640px) {
    nav button {
      position: relative;
      flex-direction: column;
      flex-wrap: nowrap;
    }
    nav .badge {
      position: absolute;
      top: 6px;
      right: 6px;
    }
    .column {
      padding: 24px 18px 16px;
      border-right: 0;
    }
    .games label {
      padding: 8px 8px 10px;
    }
    .account .name {
      max-width: 96px;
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

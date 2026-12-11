<script lang="ts">
  import { doctrineRegistry } from '../../core/nation';
  import { actions, ui } from '../store.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  /** The first screen: the game's name, the player's banner and the big choices. Everything else is one level down. */
  const profile = $derived(ui.profile);
  const entries = $derived([
    { icon: 'swords', label: ui.room === null ? 'Neues Spiel' : ui.lobby?.isHost ? 'Spiel einrichten' : 'Spiel ansehen', hint: ui.room === null ? 'Karte, Gegner und Regeln wählen' : `Raum ${ui.room}`, act: () => (ui.screen = 'setup'), main: true },
    { icon: 'groups', label: 'Mehrspieler', hint: ui.room ? `Raum ${ui.room}` : 'Raum erstellen oder beitreten', act: () => (ui.dialog = 'lobby') },
    { icon: 'school', label: 'Tutorial', hint: 'Die Grundlagen in einer Minute', act: () => actions.tutorial(), disabled: ui.busy || ui.room !== null, suggest: ui.suggestTutorial },
    { icon: 'flag', label: 'Nation', hint: 'Name, Farben, Flagge, Doktrin', act: () => (ui.dialog = 'nation') },
  ]);
</script>

<div class="title-screen">
  <header class="top">
    <span class="version">v{__APP_VERSION__}</span>
    {#if ui.accounts}
      <button type="button" class="account" onclick={() => (ui.dialog = 'account')}>
        {#if profile?.avatar_url}<img src={profile.avatar_url} alt="" width="28" height="28" referrerpolicy="no-referrer" />{:else}<Icon name="account_circle" size="1.5em" />{/if}
        <span>{profile ? profile.display_name : 'Anmelden'}</span>
      </button>
    {/if}
  </header>

  <main>
    <div class="logo">
      <h1>OSM<span>Front</span></h1>
      <p>Echtzeit-Strategie auf der echten Welt</p>
    </div>

    <div class="columns">
      <nav class="menu" aria-label="Hauptmenü">
        {#each entries as e (e.label)}
          <button type="button" class:main={e.main} class:suggest={e.suggest} disabled={e.disabled} onclick={e.act}>
            <Icon name={e.icon} size="1.6em" />
            <span class="text"><strong>{e.label}</strong><small>{e.hint}</small></span>
            <Icon name="arrow_forward" />
          </button>
        {/each}
      </nav>

      <button type="button" class="banner" style:--nation={ui.nation.primary} onclick={() => (ui.dialog = 'nation')} aria-label="Nation anpassen">
        <FlagView flag={ui.nation.flag} width={132} />
        <strong>{ui.nation.name}</strong>
        <span>{ui.nation.ruler}</span>
        <small>{doctrineRegistry.get(ui.nation.doctrine)?.name ?? ''}</small>
      </button>
    </div>
    {#if ui.status}<p class="status" role="status">{ui.status}</p>{/if}
  </main>
</div>

<style>
  .title-screen {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-rows: auto 1fr;
    overflow-y: auto;
    background:
      linear-gradient(90deg, rgb(6 9 13 / 92%) 0%, rgb(6 9 13 / 70%) 45%, rgb(6 9 13 / 20%) 100%),
      linear-gradient(0deg, rgb(6 9 13 / 60%), transparent 40%);
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 14px;
    padding: 16px 24px;
  }
  .version {
    color: var(--muted);
    font-size: 0.85em;
  }
  .account {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 240px;
    border-radius: 999px;
    padding: 5px 14px 5px 6px;
  }
  .account img {
    border-radius: 50%;
  }
  .account span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  main {
    align-self: center;
    width: min(100% - 32px, 980px);
    padding: 0 0 40px 6vw;
  }
  .logo h1 {
    margin: 0;
    font: 700 clamp(3em, 8vw, 5.6em) / 0.95 'Oswald', system-ui, sans-serif;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-shadow: 0 4px 30px rgb(0 0 0 / 70%);
  }
  .logo h1 span {
    margin-left: 0.18em;
    color: var(--gold);
  }
  .logo p {
    margin: 6px 0 0;
    color: #c9d2dd;
    font: 500 1.05em 'Oswald', system-ui, sans-serif;
    letter-spacing: 0.22em;
    text-transform: uppercase;
  }
  .columns {
    display: flex;
    flex-wrap: wrap;
    gap: 28px;
    align-items: flex-start;
    margin-top: 40px;
  }
  .menu {
    display: grid;
    gap: 10px;
    width: min(100%, 420px);
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 18px;
    border: 1px solid var(--line);
    border-left: 3px solid transparent;
    border-radius: 10px;
    background: rgb(17 23 31 / 90%);
    text-align: left;
    transition:
      transform 0.15s ease,
      border-color 0.15s ease;
  }
  .menu button:hover:not(:disabled),
  .menu button:focus-visible {
    border-left-color: var(--gold);
    background: rgb(26 34 46 / 95%);
    transform: translateX(4px);
  }
  .menu button.main {
    border-left-color: var(--gold);
    background: linear-gradient(90deg, rgb(255 212 94 / 16%), rgb(17 23 31 / 92%) 70%);
  }
  .menu button.suggest {
    box-shadow: 0 0 0 1px var(--gold);
  }
  .text {
    display: grid;
    flex: 1;
  }
  .text strong {
    font: 600 1.25em 'Oswald', system-ui, sans-serif;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .text small {
    color: var(--muted);
  }
  .banner {
    display: grid;
    justify-items: center;
    gap: 4px;
    width: 220px;
    padding: 18px 16px;
    border: 1px solid var(--line);
    border-top: 4px solid var(--nation);
    border-radius: 12px;
    background: linear-gradient(180deg, color-mix(in srgb, var(--nation) 22%, rgb(17 23 31)), rgb(17 23 31 / 92%));
  }
  .banner strong {
    margin-top: 10px;
    font: 600 1.25em 'Oswald', system-ui, sans-serif;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .banner span,
  .banner small {
    color: var(--muted);
  }
  .status {
    margin-top: 18px;
    color: #cdd5df;
  }
  @media (prefers-reduced-motion: reduce) {
    .menu button {
      transition: none;
    }
  }
  @media (max-width: 640px) {
    main {
      padding-left: 0;
    }
    .banner {
      width: 100%;
    }
  }
</style>

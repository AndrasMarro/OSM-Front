<script lang="ts">
  import type { NationProfile } from '../../core/nation';
  import { parseRoom } from '../../net/lobby';
  import { actions, ui } from '../store.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  /** Multiplayer on the menu itself: make or join a room, or see the one you are in. `compact`: one line for the setups. */
  let { compact = false }: { compact?: boolean } = $props();

  const players = $derived(ui.lobby?.players ?? []);
  let code = $state('');
  let error = $state('');
  let copied = $state('');
  const join = (e: SubmitEvent) => {
    e.preventDefault();
    const id = parseRoom(code);
    if (!id) return void (error = 'Das ist kein Raum-Code: 3 bis 40 Buchstaben, Ziffern, - oder _.');
    location.hash = `room=${id}`;
  };
  const copy = (text: string, what: string) => {
    const failed = () => (copied = 'Kopieren nicht möglich.');
    if (!navigator.clipboard) return void failed();
    void navigator.clipboard.writeText(text).then(() => (copied = `${what} kopiert.`), failed);
  };
</script>

{#snippet token(nation: NationProfile)}
  {#if ui.game === 'provinces'}
    <i class="token" style:background={nation.primary} aria-hidden="true"></i>
  {:else}
    <FlagView flag={nation.flag} width={24} />
  {/if}
{/snippet}

{#snippet friends()}
  {#if ui.profile}<button type="button" onclick={() => ((ui.accountTab = 'friends'), (ui.dialog = 'account'))}><Icon name="group_add" /> Freunde einladen</button>{/if}
{/snippet}

{#if compact}
  <div class="compact">
    <strong>Raum {ui.room}</strong>
    {#if ui.lobby}
      <span class="who">{players.length} Spieler: {players.map((p) => p.nation.ruler).join(', ')}</span>
    {:else}
      <span class="who">Verbinde …</span>
    {/if}
    <button type="button" onclick={() => copy(location.href, 'Link')}><Icon name="link" /> Link kopieren</button>
    <span class="copied" role="status">{copied}</span>
  </div>
{:else if ui.room === null}
  <section class="panel-room" aria-labelledby="room-heading">
    <div class="head">
      <h2 id="room-heading"><Icon name="groups" /> Mehrspieler</h2>
      {@render friends()}
    </div>
    <div class="start">
      <button type="button" onclick={() => actions.createRoom()}><Icon name="group_add" /> Raum erstellen</button>
      <form onsubmit={join}>
        <input bind:value={code} oninput={() => (error = '')} aria-label="Raum-Code oder Einladungslink" placeholder="Code oder Link" autocomplete="off" required />
        <button type="submit">Beitreten</button>
      </form>
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{:else}
  <section class="panel-room joined" aria-labelledby="room-heading">
    <h2 id="room-heading">Raum <strong>{ui.room}</strong></h2>
    <div class="body">
      <div class="row">
        <button type="button" onclick={() => copy(ui.room!, 'Code')}><Icon name="content_copy" /> Code kopieren</button>
        <button type="button" onclick={() => copy(location.href, 'Link')}><Icon name="link" /> Link kopieren</button>
        {@render friends()}
        <span class="copied" role="status">{copied}</span>
      </div>
      {#if players.length}
        <ul>
          {#each players as p (p.id)}
            <li>
              {@render token(p.nation)}
              <span>{p.nation.ruler}</span>
              {#if p.host}<em>Host</em>{/if}
              {#if p.self}<em class="you">du</em>{/if}
            </li>
          {/each}
        </ul>
      {/if}
      {#if !ui.lobby}
        <p role="status">Verbinde …</p>
      {:else if ui.lobby.isHost}
        <p role="status">Du bist Host ({players.length} im Raum). Von diesem Raum aus kannst du beides starten: Feldzug und Provinzen.</p>
      {:else}
        <p role="status">{ui.lobby.status}</p>
      {/if}
      <div class="row end">
        <small>{ui.lobby?.via}</small>
        <button type="button" class="danger" onclick={() => actions.leaveRoom()}><Icon name="logout" /> Raum verlassen</button>
      </div>
    </div>
  </section>
{/if}

<style>
  .panel-room {
    border: 1px solid var(--line);
    border-radius: var(--radius-l);
    background: var(--bg);
    padding: 10px 12px 12px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
    font-size: 1.45em;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 8px;
    margin-bottom: 8px;
  }
  .head h2 {
    margin: 0;
  }
  .start,
  form,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  form {
    flex: 1 1 220px;
    min-width: 0;
  }
  input {
    flex: 1;
    min-width: 0;
    min-height: 40px;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--text);
    font: inherit;
  }
  input::placeholder {
    color: var(--muted);
  }
  button {
    min-height: 40px;
  }
  .error {
    margin: 8px 0 0;
    color: var(--text);
    border-left: 3px solid var(--attack);
    padding-left: 8px;
  }

  .joined {
    padding: 0;
    border: 2px solid var(--accent);
    overflow: hidden;
  }
  .joined h2 {
    flex-wrap: wrap;
    align-items: baseline;
    margin: 0;
    padding: 6px 12px;
    background: var(--accent);
    color: var(--ink);
  }
  .joined h2 strong {
    min-width: 0;
    font: 700 1.7em/1.1 ui-monospace, monospace;
    letter-spacing: 0.12em;
    overflow-wrap: anywhere;
  }
  .body {
    display: grid;
    gap: 10px;
    padding: 10px 12px 12px;
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 4px 10px;
    border-radius: var(--radius);
    background: var(--panel-2);
    overflow-wrap: anywhere;
  }
  .token {
    flex: none;
    width: 18px;
    height: 18px;
    border: 2px solid var(--paper);
    border-radius: 50%;
  }
  em {
    padding: 0 6px;
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    font-size: 0.85em;
    font-style: normal;
  }
  em.you {
    background: var(--line);
    color: var(--text);
  }
  p {
    margin: 0;
  }
  .end {
    justify-content: space-between;
  }
  small {
    flex: 1;
    color: var(--muted);
  }
  .copied {
    color: var(--ok);
  }
  .copied:empty {
    display: none;
  }

  .compact {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    margin-top: 6px;
    padding: 4px 6px 4px 10px;
    border: 2px solid var(--accent);
    border-radius: var(--radius);
  }
  .compact strong {
    overflow-wrap: anywhere;
  }
  .who {
    flex: 1 1 100px;
    min-width: 0;
    overflow: hidden;
    color: var(--muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>

<script lang="ts">
  import { parseRoom } from '../../net/lobby';
  import { actions, ui } from '../store.svelte';
  import Dialog from './Dialog.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  const viaServer = Boolean(import.meta.env.VITE_RELAY_URL);
  let code = $state('');
  let error = $state('');
  let copied = $state('');
  const join = (e: SubmitEvent) => {
    e.preventDefault();
    const id = parseRoom(code);
    if (!id) return void (error = 'Das ist kein Raum-Code: 3 bis 40 Buchstaben, Ziffern, - oder _.');
    location.hash = `room=${id}`;
  };
  const copy = (text: string, what: string) => navigator.clipboard?.writeText(text).then(() => (copied = what), () => {});
</script>

<Dialog open={ui.dialog === 'lobby'} title="Mehrspieler" onclose={() => (ui.dialog = null)}>
  {#if ui.room === null}
    <p class="muted">
      {viaServer
        ? 'Spiele mit Freunden über den OSM-Front-Server – das klappt auch hinter strengen Routern.'
        : 'Spiele mit Freunden direkt von Browser zu Browser (Peer-to-Peer).'}
      Erstelle einen Raum und schicke den Code, oder tritt mit einem Code bei.
    </p>
    <button type="button" class="primary wide" onclick={() => actions.createRoom()}><Icon name="group_add" /> Raum erstellen</button>
    <div class="or"><span>oder</span></div>
    <form onsubmit={join}>
      <label>Raum-Code oder Einladungslink
        <input bind:value={code} oninput={() => (error = '')} placeholder="z. B. 0i6l90" autocomplete="off" required />
      </label>
      <button type="submit">Beitreten</button>
    </form>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  {:else}
    <div class="code">
      <small>Raum-Code</small>
      <strong>{ui.room}</strong>
      <div class="row">
        <button type="button" onclick={() => copy(ui.room!, 'Code')}><Icon name="content_copy" /> Code kopieren</button>
        <button type="button" onclick={() => copy(location.href, 'Link')}><Icon name="link" /> Link kopieren</button>
      </div>
      {#if copied}<small class="ok">{copied} kopiert.</small>{/if}
    </div>
    <ul class="players">
      {#each ui.lobby?.players ?? [] as p (p.id)}
        <li>
          <FlagView flag={p.nation.flag} width={33} />
          <span>{p.nation.ruler} von {p.nation.name}</span>
          {#if p.host}<em>Host</em>{/if}
          {#if p.self}<em class="you">du</em>{/if}
        </li>
      {:else}
        <li class="muted">Verbinde …</li>
      {/each}
    </ul>
    {#if ui.lobby}
      <p class="status" role="status">{ui.lobby.status}</p>
      <p class="muted small">{ui.lobby.via}</p>
    {/if}
    <div class="row end">
      <button type="button" class="danger" onclick={() => actions.leaveRoom()}><Icon name="logout" /> Raum verlassen</button>
      {#if ui.lobby?.isHost}
        <button type="button" class="primary" onclick={() => ((ui.dialog = null), (ui.screen = 'setup'))}><Icon name="tune" /> Spiel einrichten</button>
      {/if}
    </div>
  {/if}
</Dialog>

<style>
  .muted {
    color: var(--muted);
  }
  .small {
    font-size: 0.85em;
  }
  .wide {
    width: 100%;
    padding: 12px;
  }
  .or {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 14px 0;
    color: var(--muted);
  }
  .or::before,
  .or::after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--line);
  }
  form {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: end;
  }
  label {
    display: grid;
    flex: 1;
    gap: 4px;
    color: var(--muted);
  }
  .error {
    color: var(--bad);
  }
  .code {
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 14px;
    border-radius: var(--radius);
    background: var(--bg);
  }
  .code small {
    color: var(--muted);
  }
  .code strong {
    font: 700 2em ui-monospace, monospace;
    letter-spacing: 0.12em;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .row.end {
    justify-content: space-between;
  }
  .ok {
    color: var(--ok) !important;
  }
  .players {
    display: grid;
    gap: 4px;
    margin: 12px 0;
    padding: 0;
    list-style: none;
  }
  .players li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 10px;
    border-radius: var(--radius);
    background: var(--panel-2);
  }
  .players span {
    flex: 1;
  }
  em {
    padding: 1px 8px;
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    font-size: 0.8em;
    font-style: normal;
  }
  em.you {
    background: var(--line);
    color: var(--text);
  }
</style>

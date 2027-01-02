<script lang="ts">
  import type { NationProfile } from '../../core/nation';
  import { t, tn } from '../../i18n';
  import { parseRoom } from '../../net/lobby';
  import { actions, ui } from '../store.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  /** Make or join a room (in the dialog), or see the one you are in. `compact`: one line for the setups. */
  let { compact = false }: { compact?: boolean } = $props();

  const players = $derived(ui.lobby?.players ?? []);
  /** Who has given no name is not "Du" to the others, but the nation they play. */
  const who = (n: NationProfile) => tn(n.ruler === 'Du' ? n.name : n.ruler);
  let code = $state('');
  let error = $state('');
  let copied = $state('');
  const join = (e: SubmitEvent) => {
    e.preventDefault();
    const id = parseRoom(code);
    if (!id) return void (error = t('Das ist kein Raum-Code: 3 bis 40 Buchstaben, Ziffern, - oder _.'));
    ui.dialog = null;
    location.hash = `room=${id}`;
  };
  const create = () => {
    ui.dialog = null;
    void actions.createRoom();
  };
  const copy = (text: string, what: string) => {
    const failed = () => (copied = t('Kopieren nicht möglich.'));
    if (!navigator.clipboard) return void failed();
    void navigator.clipboard.writeText(text).then(() => (copied = t('{what} kopiert.', { what })), failed);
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
  {#if ui.profile}<button type="button" onclick={() => ((ui.accountTab = 'friends'), (ui.dialog = 'account'))}><Icon name="group_add" /> {t('Freunde einladen')}</button>{/if}
{/snippet}

{#if compact}
  <div class="compact">
    {#if players.length}
      <strong>{t('Raum')} {ui.room}</strong>
      <span class="who">{t('{n} Spieler', { n: players.length })}: {players.map((p) => who(p.nation)).join(', ')}</span>
      <button type="button" onclick={() => copy(location.href, 'Link')}><Icon name="link" /> {t('Link kopieren')}</button>
    {:else}
      <strong>{t('Raum')}</strong>
      <span class="who">{ui.lobby?.status ?? t('Verbinde …')}</span>
    {/if}
    <span class="copied" role="status">{copied}</span>
  </div>
{:else if ui.room === null}
  <section class="choice">
    <h3>{t('Neuer Raum')}</h3>
    <p>{t('Du bist Host und wählst Spiel, Karte und Regeln. Die anderen kommen über deinen Link oder Code dazu.')}</p>
    <div class="row">
      <button type="button" class="primary" onclick={create}><Icon name="add" /> {t('Raum erstellen')}</button>
      {@render friends()}
    </div>
  </section>
  <section class="choice">
    <h3>{t('Einem Raum beitreten')}</h3>
    <form onsubmit={join}>
      <label>{t('Raum-Code oder Einladungslink')} <input bind:value={code} oninput={() => (error = '')} placeholder={t('zum Beispiel abc123')} autocomplete="off" required /></label>
      <button type="submit">{t('Beitreten')}</button>
    </form>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{:else}
  <section class="panel-room joined" aria-labelledby="room-heading">
    <!-- The code is final, and worth passing on, only once the room is open. -->
    <h2 id="room-heading">{t('Raum')} {#if players.length}<strong>{ui.room}</strong>{/if}</h2>
    <div class="body">
      {#if players.length}
        <div class="row">
          <button type="button" onclick={() => copy(ui.room!, 'Code')}><Icon name="content_copy" /> {t('Code kopieren')}</button>
          <button type="button" onclick={() => copy(location.href, 'Link')}><Icon name="link" /> {t('Link kopieren')}</button>
          {@render friends()}
          <span class="copied" role="status">{copied}</span>
        </div>
        <ul>
          {#each players as p (p.id)}
            <li>
              {@render token(p.nation)}
              <span>{who(p.nation)}</span>
              {#if p.host}<em>Host</em>{/if}
              {#if p.self}<em class="you">{t('du')}</em>{/if}
            </li>
          {/each}
        </ul>
      {/if}
      {#if !ui.lobby}
        <p role="status">{t('Verbinde …')}</p>
      {:else if !players.length}
        <p role="status">{ui.lobby.status}</p>
        <p class="hint">{t('Oft findet dann der DNS-Server deines Netzwerks die Adresse nicht. Ein zweiter Versuch hilft meistens.')}</p>
      {:else if ui.lobby.isHost}
        <p role="status">{t('Du bist Host ({n} im Raum). Von diesem Raum aus kannst du beides starten: Feldzug und Provinzen.', { n: players.length })}</p>
      {:else}
        <p role="status">{ui.lobby.status}</p>
      {/if}
      <div class="row end">
        <small>{ui.lobby?.via}</small>
        {#if ui.lobby && !players.length}<button type="button" class="primary" onclick={() => location.reload()}><Icon name="sync" /> {t('Nochmal versuchen')}</button>{/if}
        <button type="button" class="danger" onclick={() => actions.leaveRoom()}><Icon name="logout" /> {t('Raum verlassen')}</button>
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
  .choice + .choice {
    margin-top: 20px;
    padding-top: 20px;
    border-top: 1px solid var(--line);
  }
  .choice h3 {
    margin: 0 0 8px;
    font-size: 1.35em;
  }
  .choice p:not(.error) {
    margin-bottom: 12px;
    color: var(--muted);
  }
  label {
    display: grid;
    flex: 1 1 220px;
    gap: 4px;
    color: var(--muted);
  }
  form {
    align-items: flex-end !important;
  }
  form,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  input {
    width: 100%;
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

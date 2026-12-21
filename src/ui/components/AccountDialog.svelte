<script lang="ts">
  import * as account from '../../net/account';
  import { ui } from '../store.svelte';
  import Dialog from './Dialog.svelte';

  const open = $derived(ui.dialog === 'account');
  let version = $state(0);
  let message = $state('');
  let code = $state('');
  // Reloaded whenever the dialog opens or something here changed.
  const data = $derived.by(() => {
    void version;
    return open && ui.profile ? Promise.all([account.myStanding(), account.leaderboard(), account.friends()]) : null;
  });
  const act = async (work: () => unknown) => {
    await work();
    version++;
  };
  const addFriend = async (e: SubmitEvent) => {
    e.preventDefault();
    message = await account.addFriend(code);
    code = '';
    version++;
  };
  const join = (room: string) => {
    ui.dialog = null;
    location.hash = `room=${room}`;
  };
</script>

<Dialog {open} title="Konto" onclose={() => (ui.dialog = null)}>
  {#if !ui.profile}
    <p class="muted">
      Melde dich an, damit deine Nation, deine Einstellungen und deine eigenen Karten auf jedem Gerät da sind, deine Spiele in die
      Rangliste kommen und du Freunde einladen kannst. Spielen geht auch ohne Konto.
    </p>
    <button type="button" class="primary google" onclick={() => account.signIn()}>Mit Google anmelden</button>
  {:else}
    {@const p = ui.profile}
    <div class="who">
      {#if p.avatar_url}<img src={p.avatar_url} alt="" width="48" height="48" referrerpolicy="no-referrer" />{/if}
      <div>
        <strong>{p.display_name}</strong>
        <small>Dein Freundes-Code: <code>{p.friend_code}</code></small>
      </div>
      <button type="button" class="ghost" onclick={() => account.signOut()}>Abmelden</button>
    </div>
    {#await data}
      <p class="muted">Lade …</p>
    {:then result}
      {#if result}
        {@const [mine, board, friends] = result}
        <h3>Deine Statistik</h3>
        {#if mine}
          <div class="stats">
            <div><strong>{mine.games}</strong><small>Spiele</small></div>
            <div><strong>{mine.wins}</strong><small>Siege ({Math.round((100 * mine.wins) / mine.games)} %)</small></div>
            <div><strong>{mine.points}</strong><small>Punkte</small></div>
            <div><strong>{mine.best_share.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %</strong><small>größtes Reich</small></div>
          </div>
        {:else}
          <p class="muted">Noch keine Spiele – nach deinem ersten Spiel steht hier deine Bilanz.</p>
        {/if}

        <h3>Rangliste</h3>
        <ol class="list board">
          {#each board as row (row.id)}
            <li class:me={row.id === p.id}>
              {#if row.avatar_url}<img src={row.avatar_url} alt="" width="22" height="22" referrerpolicy="no-referrer" />{/if}
              <span>{row.display_name}</span>
              <small>{row.points} P · {row.wins}/{row.games} Siege</small>
            </li>
          {:else}
            <li class="muted">Noch niemand. Punkte je Sieg: Leicht 1, Normal 2, Schwer 3, Unmöglich 5.</li>
          {/each}
        </ol>

        <h3>Freunde</h3>
        <form onsubmit={addFriend}>
          <input bind:value={code} maxlength="6" placeholder="Freundes-Code, z. B. ABC123" autocomplete="off" aria-label="Freundes-Code" required />
          <button type="submit">Hinzufügen</button>
        </form>
        {#if message}<p class="muted" role="status">{message}</p>{/if}
        <ul class="list">
          {#each friends as f (f.profile.id)}
            {@const there = account.friendRoom(f)}
            <li>
              {#if f.profile.avatar_url}<img src={f.profile.avatar_url} alt="" width="22" height="22" referrerpolicy="no-referrer" />{/if}
              <span>{f.profile.display_name}</span>
              <small>{f.incoming ? 'möchte dein Freund sein' : !f.accepted ? 'Anfrage gesendet' : there ? `spielt (Raum ${there})` : ''}</small>
              {#if f.incoming}<button type="button" onclick={() => act(() => account.acceptFriend(f.profile.id))}>Annehmen</button>{/if}
              {#if there && there !== ui.room}<button type="button" class="primary" onclick={() => join(there)}>Beitreten</button>{/if}
              <button type="button" class="ghost" onclick={() => act(() => account.removeFriend(f.profile.id))}>{f.accepted ? 'Entfernen' : f.incoming ? 'Ablehnen' : 'Zurückziehen'}</button>
            </li>
          {:else}
            <li class="muted">Noch keine Freunde. Gib deinen Code weiter oder trag den eines Freundes ein.</li>
          {/each}
        </ul>
      {/if}
    {:catch}
      <p class="muted">Das Konto ist gerade nicht erreichbar.</p>
    {/await}
  {/if}
</Dialog>

<style>
  .muted {
    color: var(--muted);
  }
  .google {
    width: 100%;
    padding: 12px;
  }
  .who {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .who div {
    display: grid;
    flex: 1;
  }
  .who small {
    color: var(--muted);
  }
  img {
    border-radius: 50%;
    object-fit: cover;
  }
  code {
    padding: 1px 8px;
    border-radius: var(--radius);
    background: var(--bg);
    font: 600 1.05em ui-monospace, monospace;
    letter-spacing: 0.08em;
  }
  h3 {
    margin: 18px 0 8px;
    color: var(--muted);
    font-size: 0.95em;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  .stats div {
    display: grid;
    padding: 10px;
    border-radius: var(--radius);
    background: var(--bg);
    text-align: center;
  }
  .stats strong {
    font-size: 1.3em;
  }
  .stats small {
    color: var(--muted);
  }
  .list {
    display: grid;
    gap: 4px;
    max-height: 200px;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
    counter-reset: rank;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 8px;
    border-radius: var(--radius);
    background: var(--panel-2);
  }
  .board li::before {
    counter-increment: rank;
    content: counter(rank) '.';
    min-width: 2ch;
    color: var(--muted);
  }
  .list li.me {
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .list span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .list small {
    color: var(--muted);
  }
  .list button {
    padding: 3px 9px;
  }
  form {
    display: flex;
    gap: 8px;
    margin-bottom: 8px;
  }
  form input {
    flex: 1;
  }
</style>

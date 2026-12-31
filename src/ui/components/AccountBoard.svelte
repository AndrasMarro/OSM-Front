<script lang="ts">
  import * as account from '../../net/account';
  import { ui } from '../store.svelte';
  import Avatar from './Avatar.svelte';

  const data = Promise.all([account.leaderboard(), account.myStanding()]).then(async ([board, mine]) => {
    const rows = board.map((row, i) => ({ ...row, place: i + 1 }));
    // Beyond the first twenty the own row is added with its place.
    if (mine && !board.some((row) => row.id === mine.id)) {
      const place = await account.rankOf(mine.points);
      if (place) rows.push({ ...mine, place });
    }
    return rows;
  });
</script>

<p class="muted">Punkte je Sieg: Leicht 1, Normal 2, Schwer 3, Unmöglich 5.</p>
{#await data}
  <p class="muted">Lade …</p>
{:then rows}
  <ol class="rows">
    {#each rows as row (row.id)}
      <li class:me={row.id === ui.profile?.id}>
        <b>{row.place}.</b>
        <Avatar picture={row.avatar} url={row.avatar_url} size={32} />
        <span class="name">{row.display_name}</span>
        <small class="muted">{row.points} P · {row.wins}/{row.games} Siege</small>
      </li>
    {:else}
      <li class="muted">Noch niemand.</li>
    {/each}
  </ol>
{:catch}
  <p class="muted">Die Rangliste ist gerade nicht erreichbar.</p>
{/await}

<style>
  p {
    margin: 0 0 12px;
  }
  b {
    min-width: 2.5ch;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  li.me {
    box-shadow: inset 0 0 0 1px var(--accent);
  }
</style>

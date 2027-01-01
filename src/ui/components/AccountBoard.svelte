<script lang="ts">
  import { t } from '../../i18n';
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

<p class="muted">{t('Punkte je Sieg: Leicht 1, Normal 2, Schwer 3, Unmöglich 5.')}</p>
{#await data}
  <p class="muted">{t('Lade …')}</p>
{:then rows}
  <ol class="rows">
    {#each rows as row (row.id)}
      <li class:me={row.id === ui.profile?.id}>
        <b>{row.place}.</b>
        <Avatar picture={row.avatar} url={row.avatar_url} size={32} />
        <span class="name">{row.display_name}</span>
        <small class="muted">{t('{points} P · {wins}/{games} Siege', { points: row.points, wins: row.wins, games: row.games })}</small>
      </li>
    {:else}
      <li class="muted">{t('Noch niemand.')}</li>
    {/each}
  </ol>
{:catch}
  <p class="muted">{t('Die Rangliste ist gerade nicht erreichbar.')}</p>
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

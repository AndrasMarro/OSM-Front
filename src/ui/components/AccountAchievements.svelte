<script lang="ts">
  import * as account from '../../net/account';
  import { ACHIEVEMENTS, progress, totals } from '../achievements';
  import { ui } from '../store.svelte';
  import Icon from './Icon.svelte';

  const data = Promise.all([account.earnedAchievements(), account.myGames(), account.friends()]).then(([earned, games, friends]) => {
    const when = new Map(earned.map((e) => [e.id, e.earned_at]));
    const t = totals(games, friends.filter((f) => f.accepted).length);
    // Earned first, the rest in their order.
    const list = ACHIEVEMENTS.map((a) => ({ a, at: when.get(a.id), ...progress(a, t) })).sort((x, y) => +!!y.at - +!!x.at);
    return { list, count: list.filter((x) => x.at).length };
  });
</script>

{#if ui.profile?.coins === undefined}
  <p class="muted">Erfolge und Shop sind gleich da: Die Datenbank wird gerade umgestellt.</p>
{:else}
  {#await data}
    <p class="muted">Lade …</p>
  {:then { list, count }}
    <h3>{count} von {list.length} erreicht</h3>
    <ul>
      {#each list as { a, at, text, part } (a.id)}
        <li class:earned={at}>
          <span class="mark"><Icon name={a.icon} size="2.2em" /></span>
          <div>
            <strong>{a.name}</strong>
            <small>{a.description}</small>
            {#if at}
              <small class="when"><Icon name="check" /> Erreicht am {new Date(at).toLocaleDateString('de-DE')}</small>
            {:else}
              <span class="bar"><progress value={part} max="1" aria-label="{a.name}: {text}"></progress><small>{text}</small></span>
            {/if}
          </div>
          <span class="coins"><Icon name="paid" /> {a.coins}</span>
        </li>
      {/each}
    </ul>
  {:catch}
    <p class="muted">Die Erfolge sind gerade nicht erreichbar.</p>
  {/await}
{/if}

<style>
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
    gap: 16px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    gap: 16px;
    padding: 16px;
    border: 1px solid transparent;
    border-radius: var(--radius-l);
    background: var(--panel-2);
  }
  li.earned {
    border-color: var(--gold);
  }
  li div {
    display: grid;
    flex: 1;
    align-content: start;
    gap: 4px;
    min-width: 0;
  }
  .mark {
    color: var(--muted);
  }
  .earned .mark,
  .when {
    color: var(--gold);
  }
  small {
    color: var(--muted);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
  }
  progress {
    flex: 1;
    min-width: 0;
    height: 6px;
  }
</style>

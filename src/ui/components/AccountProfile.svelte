<script lang="ts">
  import { locale, t } from '../../i18n';
  import * as account from '../../net/account';
  import { achievement } from '../achievements';
  import { ui } from '../store.svelte';
  import Icon from './Icon.svelte';

  const data = Promise.all([account.myStanding(), account.earnedAchievements()]);
  const percent = (v: number) => v.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
</script>

{#await data}
  <p class="muted">{t('Lade …')}</p>
{:then [mine, earned]}
  <section>
    <h3>{t('Deine Statistik')}</h3>
    {#if mine}
      <div class="stats">
        <div><strong>{mine.games}</strong><small>{t('Spiele')}</small></div>
        <div><strong>{mine.wins}</strong><small>{t('Siege')} ({Math.round((100 * mine.wins) / mine.games)} %)</small></div>
        <div><strong>{mine.points}</strong><small>{t('Punkte')}</small></div>
        <div><strong>{percent(mine.best_share)} %</strong><small>{t('größtes Reich')}</small></div>
      </div>
    {:else}
      <p class="muted">{t('Noch keine Spiele – nach deinem ersten Spiel steht hier deine Bilanz.')}</p>
    {/if}
  </section>
  {#if ui.profile?.coins !== undefined}
    <section>
      <h3>{t('Zuletzt erreicht')}</h3>
      <ul class="rows">
        {#each earned.slice(0, 3) as e (e.id)}
          {@const a = achievement(e.id)}
          {#if a}
            <li>
              <Icon name={a.icon} size="2em" />
              <span class="name"><strong>{t(a.name)}</strong><small class="muted">{t(a.description)}</small></span>
              <small class="muted">{new Date(e.earned_at).toLocaleDateString(locale)}</small>
            </li>
          {/if}
        {:else}
          <li class="muted">{t('Noch keine Erfolge. Der erste wartet nach deinem nächsten Spiel.')}</li>
        {/each}
      </ul>
      <button type="button" class="ghost more" onclick={() => (ui.dialog = 'achievements')}>{t('Alle Erfolge ansehen')}</button>
    </section>
  {/if}
{:catch}
  <p class="muted">{t('Das Konto ist gerade nicht erreichbar.')}</p>
{/await}

<style>
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
    gap: 12px;
  }
  .stats div {
    display: grid;
    padding: 16px;
    border-radius: var(--radius);
    background: var(--panel-2);
    text-align: center;
  }
  .stats strong {
    font: 700 2em/1.1 var(--font-display);
  }
  .stats small {
    color: var(--muted);
  }
  .more {
    margin-top: 8px;
  }
</style>

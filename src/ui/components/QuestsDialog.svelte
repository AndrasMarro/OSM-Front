<script lang="ts">
  import { t } from '../../i18n';
  import * as account from '../../net/account';
  import { QUESTS, questText, timeLeft } from '../quests';
  import { avatarUrl, shopItem } from '../shop';
  import { loadOwned, ui, weeklyWaits } from '../store.svelte';
  import Dialog from './Dialog.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';
  import SignIn from './SignIn.svelte';

  const open = $derived(ui.dialog === 'quests');
  const q = $derived(ui.quests);
  const periods = $derived(
    (['day', 'week'] as const).map((period) => ({ period, title: period === 'day' ? t('Heute') : t('Diese Woche'), list: q?.quests.filter((x) => x.period === period) ?? [] })),
  );
  let busy = $state(false);
  let error = $state('');

  // Once per opening: games counted elsewhere, and a new day since the page was loaded.
  $effect(() => {
    if (open && ui.accounts) void account.claimAchievements().then(loadOwned);
  });
  async function choose(choice: string) {
    busy = true;
    error = (await account.chooseWeekly(choice)) ?? '';
    await loadOwned();
    busy = false;
  }
</script>

{#snippet gift(id: string)}
  {@const item = shopItem(id)}
  {#if id === 'gold'}
    <Icon name="gold" size="3.4em" />
    <strong><Gold n={q?.gold ?? 0} /></strong>
  {:else if item?.kind === 'avatar'}
    <img src={avatarUrl(id)} alt="" width="72" height="72" />
    <strong>{t(item.name)}</strong><small>{t('Profilbild')}</small>
  {:else if item}
    <span class="strip" aria-hidden="true">{#each item.colors ?? [] as c (c)}<i style:background={c}></i>{/each}</span>
    <strong>{t(item.name)}</strong><small>{t('Farben')}</small>
  {/if}
{/snippet}

<Dialog {open} title={t('Aufgaben')} wide={!!q} onclose={() => (ui.dialog = null)}>
  {#if !ui.profile}
    <SignIn>{t('Jeden Tag und jede Woche warten drei Aufgaben auf dich, dazu eine Belohnung der Woche zum Aussuchen. Dafür brauchst du ein Konto.')}</SignIn>
  {:else if !q}
    <p class="muted">{t('Die Aufgaben sind gerade nicht erreichbar.')}</p>
  {:else}
    <section class="weekly" class:waits={weeklyWaits()} aria-labelledby="weekly-heading">
      <h3 id="weekly-heading"><Icon name="redeem" /> {t('Belohnung der Woche')}</h3>
      {#if q.choice}
        <p class="done"><Icon name="check" /> {t('Abgeholt. Nächste Woche gibt es eine neue.')}</p>
      {:else if weeklyWaits()}
        <p>{t('Such dir eine aus:')}</p>
      {:else}
        <p>{t('Spiele diese Woche {n} Spiele ab einer Minute, dann suchst du dir eine dieser Belohnungen aus:', { n: q.needed })}</p>
        <span class="bar"><progress value={q.games} max={q.needed} aria-label={t('Spiele dieser Woche')}></progress><small>{q.games}/{q.needed}</small></span>
      {/if}
      {#if !q.choice}
        <ul class="gifts">
          {#each ['gold', ...q.items] as id (id)}
            <li>
              {#if weeklyWaits()}
                <button type="button" disabled={busy} onclick={() => choose(id)}>{@render gift(id)}<span class="take">{t('Nehmen')}</span></button>
              {:else}
                <div>{@render gift(id)}</div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
      <p class="error" role="alert">{error}</p>
    </section>
    <div class="columns">
      {#each periods as { period, title, list } (period)}
        <section aria-labelledby="quests-{period}">
          <h3 id="quests-{period}">{title} {#if list[0]}<small>{timeLeft(list[0].ends)}</small>{/if}</h3>
          <ul class="list">
            {#each list as x (x.id)}
              {@const done = x.progress >= x.goal}
              <li class:finished={done}>
                <Icon name={done ? 'check' : (QUESTS[x.id]?.icon ?? 'flag')} size="1.8em" />
                <div>
                  <strong>{questText(x)}</strong>
                  {#if done}<small>{t('Erledigt, das Gold hast du schon')}</small>{:else}<span class="bar"><progress value={x.progress} max={x.goal} aria-label={questText(x)}></progress><small>{x.progress}/{x.goal}</small></span>{/if}
                </div>
                <Gold n={x.reward} />
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
    <p class="muted note">{t('Es zählen Spiele ab einer Minute. Das Gold kommt von selbst, sobald eine Aufgabe erfüllt ist.')}</p>
  {/if}
</Dialog>

<style>
  h3 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0 0 10px;
    font-size: 1.35em;
  }
  h3 small {
    font: 400 0.7em var(--font-body, inherit);
  }
  p {
    margin: 0 0 10px;
  }
  small,
  .muted {
    color: var(--muted);
  }
  .weekly {
    margin-bottom: 20px;
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-l);
    background: var(--bg);
  }
  .weekly.waits {
    border-color: var(--gold);
  }
  .done {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: var(--ok);
  }
  .error {
    margin: 0;
    color: var(--bad);
  }
  .error:not(:empty) {
    margin-top: 10px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .gifts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
    gap: 12px;
    margin-top: 12px;
  }
  .gifts button,
  .gifts li > div {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 6px;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    min-height: 140px;
    padding: 12px;
    border-radius: var(--radius-l);
    background: var(--panel-2);
    text-align: center;
  }
  .gifts :global(.icon) {
    color: var(--gold);
  }
  .gifts img {
    border-radius: 50%;
  }
  .take {
    padding: 2px 14px;
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    font-weight: 600;
  }
  .strip {
    display: flex;
    width: 100%;
    height: 40px;
    overflow: hidden;
    border-radius: var(--radius);
  }
  .strip i {
    flex: 1;
  }
  .columns {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: 20px;
  }
  .list {
    display: grid;
    gap: 8px;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border-radius: var(--radius);
    background: var(--panel-2);
  }
  .list li div {
    display: grid;
    flex: 1;
    gap: 4px;
    min-width: 0;
  }
  .finished {
    color: var(--ok);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  progress {
    flex: 1;
    min-width: 0;
    height: 6px;
  }
  .note {
    margin: 16px 0 0;
  }
</style>

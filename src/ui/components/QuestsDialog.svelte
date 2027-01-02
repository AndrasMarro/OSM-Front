<script lang="ts">
  import { t } from '../../i18n';
  import * as account from '../../net/account';
  import { QUESTS, questProgress, questText, timeLeft } from '../quests';
  import { shopItem } from '../shop';
  import { checkGoals, closeDialog, loadOwned, ui, waitingQuests, weeklyWaits } from '../store.svelte';
  import Collect from './Collect.svelte';
  import Dialog from './Dialog.svelte';
  import GoalSwitch from './GoalSwitch.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';
  import ItemArt from './ItemArt.svelte';
  import SignIn from './SignIn.svelte';

  const open = $derived(ui.dialog === 'quests');
  const q = $derived(ui.quests);
  const periods = $derived(
    (['day', 'week'] as const).map((period) => ({ period, title: period === 'day' ? t('Heute') : t('Diese Woche'), list: q?.quests.filter((x) => x.period === period) ?? [] })),
  );
  const waiting = $derived(waitingQuests());
  /** Quests and achievements wait to be collected; a database from before has paid them already. */
  const collects = $derived(ui.profile?.gift !== undefined);
  let busy = $state(false);
  let error = $state('');

  // Once per opening: games counted elsewhere, and a new day since the page was loaded.
  $effect(() => {
    if (open && ui.accounts) void checkGoals();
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
  <ItemArt {id} />
  {#if item}
    <strong>{t(item.name)}</strong><small>{item.kind === 'avatar' ? t('Profilbild') : t('Farben')}</small>
  {:else}
    <strong><Gold n={q?.gold ?? 0} /></strong>
  {/if}
{/snippet}

{#snippet quest(x: { id: string; goal: number; reward: number }, state: 'open' | 'later' | 'ready' | 'done', note: string, progress = x.goal)}
  <li class={state}>
    <span class="mark"><Icon name={state === 'done' ? 'check' : (QUESTS[x.id]?.icon ?? 'flag')} size="1.8em" /></span>
    <div>
      <strong>{questText(x)}</strong>
      {#if note}<small>{note}</small>{/if}
      {#if state === 'open'}<span class="bar"><progress value={progress} max={x.goal} aria-label={questText(x)}></progress><small>{progress}/{x.goal}</small></span>{/if}
    </div>
    {#if state === 'ready'}<Collect id={x.id} gold={x.reward} />{:else if state === 'done'}<b class="stamp">{t('Geschafft')}</b>{:else}<Gold n={x.reward} />{/if}
  </li>
{/snippet}

<Dialog {open} title={t('Aufgaben und Erfolge')} wide={!!q} onclose={closeDialog}>
  <GoalSwitch />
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
    {#if waiting.length > 1}
      <p class="all"><Collect gold={waiting.reduce((sum, x) => sum + x.reward, 0)} label={t('Alle abholen')} /></p>
    {/if}
    {#if q.waiting?.length}
      <section class="earlier" aria-labelledby="quests-earlier">
        <h3 id="quests-earlier">{t('Noch abzuholen')}</h3>
        <ul class="list">
          {#each q.waiting as x (x.id + x.starts)}{@render quest(x, 'ready', x.period === 'day' ? t('Von einem früheren Tag') : t('Aus einer früheren Woche'))}{/each}
        </ul>
      </section>
    {/if}
    <div class="columns">
      {#each periods as { period, title, list } (period)}
        <section aria-labelledby="quests-{period}">
          <h3 id="quests-{period}">{title} {#if list[0]}<small>{timeLeft(list[0].ends)}</small>{/if}</h3>
          <ul class="list">
            {#each list as x (x.id)}
              {@const now = questProgress(x, ui.live)}
              {@const state = x.progress >= x.goal ? (collects && !x.claimed ? 'ready' : 'done') : now >= x.goal ? 'later' : 'open'}
              {@render quest(x, state, state === 'later' ? t('Erfüllt. Zählt, sobald dein Spiel entschieden ist.') : '', now)}
            {/each}
          </ul>
        </section>
      {/each}
    </div>
    <p class="muted note">{t('Es zählen Spiele ab einer Minute, die bis zur Entscheidung gespielt sind. Gold, das du nicht abholst, wartet auf dich.')}</p>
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
  .weekly .done {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: var(--gold);
  }
  .all {
    display: flex;
    justify-content: flex-end;
  }
  .earlier {
    margin-bottom: 20px;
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
  .take {
    padding: 2px 14px;
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    font-weight: 600;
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
    border: 1px solid transparent;
    border-radius: var(--radius);
    background: var(--panel-2);
  }
  /* What is done stands out by its stamp and its tick, not by a colour alone. */
  .list .ready,
  .list .later {
    border-color: var(--gold);
  }
  .list .done {
    background: var(--bg);
  }
  .list .done strong {
    color: var(--muted);
  }
  .list .done .mark {
    display: grid;
    border-radius: 50%;
    background: var(--gold);
    color: var(--ink);
  }
  .stamp {
    flex: none;
    color: var(--gold);
    font: 700 1.15em var(--font-display);
  }
  .list li div {
    display: grid;
    flex: 1;
    gap: 4px;
    min-width: 0;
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

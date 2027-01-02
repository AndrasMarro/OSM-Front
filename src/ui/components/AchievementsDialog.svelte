<script lang="ts">
  import { tick } from 'svelte';
  import { doctrineRegistry } from '../../core/nation';
  import { locale, t } from '../../i18n';
  import * as account from '../../net/account';
  import { ACHIEVEMENTS, progressNow, type AchievementGroup } from '../achievements';
  import { DOCTRINE_KEY, SHOP_ITEMS } from '../shop';
  import { checkGoals, closeDialog, ui, waitingAchievements } from '../store.svelte';
  import Collect from './Collect.svelte';
  import Dialog from './Dialog.svelte';
  import GoalSwitch from './GoalSwitch.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';
  import SignIn from './SignIn.svelte';
  import Tabs from './Tabs.svelte';

  const open = $derived(ui.dialog === 'achievements');
  const id = $derived(ui.profile?.id);
  let group = $state<AchievementGroup>('main');
  let list = $state<HTMLElement>();

  async function load() {
    // Past games and new friendships count too.
    const [, games, friends] = await Promise.all([checkGoals(), account.myGames(), account.friends()]);
    return { games, friends: friends.filter((f) => f.accepted).length };
  }
  // Once per opening.
  const data = $derived(open && id ? load() : null);
  const waiting = $derived(waitingAchievements());
  // The way to something locked: its tab, and the card in view.
  $effect(() => {
    const goal = open && ui.goal;
    if (!goal || !data) return;
    group = ACHIEVEMENTS.find((a) => a.id === goal)?.group ?? group;
    void data.then(tick).then(() => list?.querySelector('.goal')?.scrollIntoView({ block: 'center' }));
  });
  $effect(() => {
    // Where something waits is where the player lands.
    if (open && !ui.goal && waiting.length) group = ACHIEVEMENTS.find((a) => a.id === waiting[0].id)?.group ?? 'main';
  });

  /** What an achievement unlocks, in words. */
  function unlocks(achievement: string): string {
    const doctrine = Object.entries(DOCTRINE_KEY).find(([, key]) => key === achievement)?.[0];
    if (doctrine) return t('Schaltet die Doktrin „{name}“ frei', { name: t(doctrineRegistry.get(doctrine)?.name ?? '') });
    const item = SHOP_ITEMS.find((i) => i.achievement === achievement);
    return item ? t('Schaltet das Profilbild „{name}“ frei', { name: t(item.name) }) : '';
  }
  /** To collect first, then what is still open, then what is done. */
  const order = (e?: account.Earned) => (!e ? 1 : e.claimed_at ? 2 : 0);
</script>

<Dialog {open} title={t('Aufgaben und Erfolge')} tall={!!ui.profile} onclose={closeDialog}>
  {#if !ui.profile}
    <GoalSwitch />
    <SignIn>{t('{n} Erfolge warten auf dich, für Feldzug, für Provinzen und für beide Spiele. Jeder bringt Gold, manche schalten eine Doktrin oder ein Profilbild frei. Dafür brauchst du ein Konto.', { n: ACHIEVEMENTS.length })}</SignIn>
  {:else if ui.profile.coins === undefined}
    <p class="muted">{t('Die Erfolge sind gleich da: Die Datenbank wird gerade umgestellt.')}</p>
  {:else if data}
    <div class="all">
      <div class="head">
        <GoalSwitch />
        {#if waiting.length > 1}<Collect gold={waiting.reduce((sum, x) => sum + x.reward, 0)} label={t('Alle abholen')} />{/if}
      </div>
      {#await data}
        <p class="muted">{t('Lade …')}</p>
      {:then { games, friends }}
        {@const earned = new Map(ui.earned.map((e) => [e.id, e]))}
        {@const of = (g: AchievementGroup) => ACHIEVEMENTS.filter((a) => a.group === g)}
        {@const tab = (key: AchievementGroup, name: string, icon: string) => ({ key, label: `${name} ${of(key).filter((a) => earned.has(a.id)).length}/${of(key).length}`, icon, badge: of(key).filter((a) => order(earned.get(a.id)) === 0).length })}
        <Tabs id="achievements" label={t('Spiel')} tabs={[tab('main', t('Feldzug'), 'swords'), tab('provinces', t('Provinzen'), 'casino'), tab('both', t('Beide Spiele'), 'stars')]} bind:value={group}>
          <ul bind:this={list}>
            {#each of(group).toSorted((x, y) => order(earned.get(x.id)) - order(earned.get(y.id))) as a (a.id)}
              {@const e = earned.get(a.id)}
              {@const prize = unlocks(a.id)}
              {@const { text, part } = progressNow(a, games, ui.live, friends)}
              <li class:ready={e && !e.claimed_at} class:done={e?.claimed_at} class:goal={ui.goal === a.id}>
                <span class="mark"><Icon name={e?.claimed_at ? 'check' : a.icon} size="2.2em" /></span>
                <div>
                  <strong>{t(a.name)}</strong>
                  <small>{t(a.description)}</small>
                  {#if prize}<small class="unlock"><Icon name={e ? 'check' : 'lock'} /> {prize}</small>{/if}
                  {#if e}
                    <small class="when">{t('Erreicht am {date}', { date: new Date(e.earned_at).toLocaleDateString(locale) })}</small>
                  {:else if part >= 1 && ui.live}
                    <small class="when"><Icon name="check" /> {t('Erfüllt. Zählt, sobald dein Spiel entschieden ist.')}</small>
                  {:else}
                    <span class="bar"><progress value={part} max="1" aria-label="{t(a.name)}: {text}"></progress><small>{text}</small></span>
                  {/if}
                  {#if e && !e.claimed_at}<Collect id={a.id} gold={e.reward} />{/if}
                </div>
                {#if e?.claimed_at}<b class="stamp">{t('Geschafft')}</b>{:else if !e}<Gold n={a.coins} />{/if}
              </li>
            {/each}
          </ul>
        </Tabs>
      {:catch}
        <p class="muted">{t('Die Erfolge sind gerade nicht erreichbar.')}</p>
      {/await}
    </div>
  {/if}
</Dialog>

<style>
  .all {
    display: flex;
    flex-direction: column;
    gap: 16px;
    height: 100%;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }
  .head > :global(nav) {
    flex: 1;
    min-width: min(100%, 260px);
    margin: 0;
  }
  .muted,
  small {
    color: var(--muted);
  }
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
    align-items: flex-start;
    gap: 16px;
    padding: 16px;
    border: 1px solid transparent;
    border-radius: var(--radius-l);
    background: var(--panel-2);
  }
  /* What is done stands out by its stamp and its tick, not by a colour alone. */
  li.ready {
    border-color: var(--gold);
    background: linear-gradient(120deg, rgb(242 193 78 / 22%), transparent 60%), var(--panel-2);
  }
  li.done {
    background: var(--bg);
  }
  li.goal {
    outline: 3px solid var(--paper);
  }
  li div {
    display: grid;
    flex: 1;
    align-content: start;
    justify-items: start;
    gap: 4px;
    min-width: 0;
  }
  .mark,
  .unlock {
    color: var(--muted);
  }
  .ready .mark,
  .when {
    color: var(--gold);
  }
  .done .mark {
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
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    margin-top: 4px;
  }
  progress {
    flex: 1;
    min-width: 0;
    height: 6px;
  }
</style>

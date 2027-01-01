<script lang="ts">
  import { locale, t } from '../../i18n';
  import * as account from '../../net/account';
  import { ACHIEVEMENTS, progress, totals, type AchievementGroup } from '../achievements';
  import { doctrineRegistry } from '../../core/nation';
  import { DOCTRINE_KEY } from '../shop';
  import { loadOwned, ui } from '../store.svelte';
  import Dialog from './Dialog.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';
  import SignIn from './SignIn.svelte';
  import Tabs from './Tabs.svelte';

  const open = $derived(ui.dialog === 'achievements');
  const id = $derived(ui.profile?.id);
  let group = $state<AchievementGroup>('main');

  async function load() {
    // Past games and new friendships count too.
    if ((await account.claimAchievements())?.bonus) void loadOwned();
    const [earned, games, friends] = await Promise.all([account.earnedAchievements(), account.myGames(), account.friends()]);
    const when = new Map(earned.map((e) => [e.id, e.earned_at]));
    const all = totals(games, friends.filter((f) => f.accepted).length);
    // Earned first, the rest in their order.
    return ACHIEVEMENTS.map((a) => ({ a, at: when.get(a.id), ...progress(a, all) })).sort((x, y) => +!!y.at - +!!x.at);
  }
  // Once per opening.
  const data = $derived(open && id ? load() : null);
  const unlocks = (achievement: string) => Object.entries(DOCTRINE_KEY).find(([, key]) => key === achievement)?.[0];
</script>

<Dialog {open} title={t('Erfolge')} tall={!!ui.profile} onclose={() => (ui.dialog = null)}>
  {#if !ui.profile}
    <SignIn>{t('{n} Erfolge warten auf dich, für Feldzug, für Provinzen und für beide Spiele. Jeder bringt Gold, manche schalten eine Doktrin frei. Dafür brauchst du ein Konto.', { n: ACHIEVEMENTS.length })}</SignIn>
  {:else if ui.profile.coins === undefined}
    <p class="muted">{t('Die Erfolge sind gleich da: Die Datenbank wird gerade umgestellt.')}</p>
  {:else if data}
    {#await data}
      <p class="muted">{t('Lade …')}</p>
    {:then list}
      {@const label = (g: AchievementGroup, name: string) => `${name} ${list.filter((x) => x.a.group === g && x.at).length}/${list.filter((x) => x.a.group === g).length}`}
      <div class="all">
        <Tabs
          id="achievements"
          label={t('Spiel')}
          tabs={[
            { key: 'main', label: label('main', t('Feldzug')), icon: 'swords' },
            { key: 'provinces', label: label('provinces', t('Provinzen')), icon: 'casino' },
            { key: 'both', label: label('both', t('Beide Spiele')), icon: 'stars' },
          ]}
          bind:value={group}
        >
          <ul>
            {#each list.filter((x) => x.a.group === group) as { a, at, text, part } (a.id)}
              {@const doctrine = unlocks(a.id)}
              <li class:earned={at}>
                <span class="mark"><Icon name={a.icon} size="2.2em" /></span>
                <div>
                  <strong>{t(a.name)}</strong>
                  <small>{t(a.description)}</small>
                  {#if doctrine}<small class="unlock"><Icon name={at ? 'check' : 'lock'} /> {t('Schaltet die Doktrin „{name}“ frei', { name: t(doctrineRegistry.get(doctrine)?.name ?? '') })}</small>{/if}
                  {#if at}
                    <small class="when"><Icon name="check" /> {t('Erreicht am {date}', { date: new Date(at).toLocaleDateString(locale) })}</small>
                  {:else}
                    <span class="bar"><progress value={part} max="1" aria-label="{t(a.name)}: {text}"></progress><small>{text}</small></span>
                  {/if}
                </div>
                <Gold n={a.coins} />
              </li>
            {/each}
          </ul>
        </Tabs>
      </div>
    {:catch}
      <p class="muted">{t('Die Erfolge sind gerade nicht erreichbar.')}</p>
    {/await}
  {/if}
</Dialog>

<style>
  .all {
    display: flex;
    flex-direction: column;
    gap: 16px;
    height: 100%;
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
  .mark,
  .unlock {
    color: var(--muted);
  }
  .earned .mark,
  .when {
    color: var(--gold);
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

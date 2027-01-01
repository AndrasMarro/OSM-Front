<script lang="ts">
  import picture from '../../assets/3d/gold.webp';
  import { locale, t } from '../../i18n';
  import * as account from '../../net/account';
  import { achievement } from '../achievements';
  import { DOCTRINE_ICON } from '../icons';
  import { doctrineRegistry } from '../../core/nation';
  import { avatarUrl, doctrineOpen, DOCTRINE_KEY, FREE_SLOTS, flagSlots, nextSlot, owns, SHOP_ITEMS, type ShopItem, type ShopKind } from '../shop';
  import { loadOwned, ui } from '../store.svelte';
  import Avatar from './Avatar.svelte';
  import Dialog from './Dialog.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';
  import SignIn from './SignIn.svelte';
  import Tabs from './Tabs.svelte';

  const SHELVES: { key: ShopKind; label: string; icon: string }[] = [
    { key: 'avatar', label: t('Profilbilder'), icon: 'account_circle' },
    { key: 'colors', label: t('Farben'), icon: 'palette' },
    { key: 'doctrine', label: t('Doktrinen'), icon: 'military_tech' },
    { key: 'slot', label: t('Flaggenplätze'), icon: 'flag' },
  ];
  const open = $derived(ui.dialog === 'shop');
  const coins = $derived(ui.profile?.coins ?? 0);
  const items = $derived(SHOP_ITEMS.filter((i) => i.kind === ui.shopKind));
  const slot = $derived(nextSlot(ui.owned));
  /** The item whose price waits to be confirmed. */
  let asking = $state('');
  let busy = $state(false);
  let error = $state('');

  async function run(work: () => Promise<string | null>) {
    busy = true;
    error = (await work()) ?? '';
    await loadOwned();
    busy = false;
    asking = '';
  }
  const wear = (id: string | null) => run(() => account.wearAvatar(id));
  const buy = (item: ShopItem) => run(() => account.buyItem(item.id));
  function close() {
    ui.dialog = ui.shopFrom;
    ui.shopFrom = null;
    asking = error = '';
  }
</script>

{#snippet price(item: ShopItem)}
  {#if asking === item.id}
    <span class="ask">{t('Für {n} Gold kaufen?', { n: item.price.toLocaleString(locale) })}</span>
    <span class="pair">
      <button type="button" class="primary" disabled={busy} onclick={() => buy(item)}>{t('Kaufen')}</button>
      <button type="button" disabled={busy} onclick={() => (asking = '')}>{t('Abbrechen')}</button>
    </span>
  {:else if coins >= item.price}
    <button type="button" aria-label={t('{name} für {n} Gold kaufen', { name: t(item.name), n: item.price })} onclick={() => (asking = item.id)}><Gold n={item.price} /></button>
  {:else}
    <button type="button" disabled aria-label="{t(item.name)}: {item.price} {t('Gold')}"><Gold n={item.price} /></button>
    <small>{t('Noch {n} Gold', { n: (item.price - coins).toLocaleString(locale) })}</small>
  {/if}
{/snippet}

<Dialog {open} title={t('Shop')} tall={!!ui.profile} onclose={close}>
  {#if !ui.profile}
    <SignIn>{t('Im Shop gibt es Profilbilder, Farben, Doktrinen und Plätze für eigene Flaggen. Bezahlt wird mit Gold, das du nach jedem Spiel bekommst. Dafür brauchst du ein Konto.')}</SignIn>
  {:else if ui.profile.coins === undefined}
    <p class="muted">{t('Der Shop ist gleich da: Die Datenbank wird gerade umgestellt.')}</p>
  {:else if open}
    <div class="shop">
      <div class="purse">
        <img src={picture} alt="" width="320" height="200" />
        <div>
          <strong><Gold n={coins} /></strong>
          <small>{t('Gold gibt es für Spiele, Aufgaben und Erfolge. Doktrinen aus dem Shop sind anders, nicht stärker.')}</small>
        </div>
        <button type="button" onclick={() => (ui.dialog = 'quests')}><Icon name="task_alt" /> {t('Aufgaben')}</button>
      </div>
      <Tabs id="shop" label={t('Regal')} tabs={SHELVES} bind:value={ui.shopKind} onchange={() => (asking = error = '')}>
        <p class="error" role="alert">{error}</p>
        {#if ui.shopKind !== 'avatar' && ui.owned.all}
          <p class="muted">{t('Das hier ist noch für alle frei: Die Datenbank kennt dieses Regal noch nicht.')}</p>
        {:else if ui.shopKind === 'avatar'}
          <ul>
            <li class:worn={!ui.profile.avatar}>
              <Avatar url={ui.profile.avatar_url} size={96} />
              <strong>{t('Google-Bild')}</strong>
              {#if !ui.profile.avatar}<button type="button" disabled><Icon name="check" /> {t('Getragen')}</button>{:else}<button type="button" disabled={busy} onclick={() => wear(null)}>{t('Tragen')}</button>{/if}
            </li>
            {#each items as item (item.id)}
              <li class:worn={ui.profile.avatar === item.id}>
                {#if avatarUrl(item.id)}<img src={avatarUrl(item.id)} alt="" width="96" height="96" loading="lazy" />{/if}
                <strong>{t(item.name)}</strong>
                {#if ui.profile.avatar === item.id}
                  <button type="button" disabled><Icon name="check" /> {t('Getragen')}</button>
                {:else if owns(item.id, ui.owned)}
                  <button type="button" disabled={busy} onclick={() => wear(item.id)}>{t('Tragen')}</button>
                {:else}
                  {@render price(item)}
                {/if}
              </li>
            {/each}
          </ul>
        {:else if ui.shopKind === 'colors'}
          <p class="muted">{t('Für Gebiet und Grenze deiner Nation. Die Grundfarben und die Farben deiner Flagge hast du immer.')}</p>
          <ul class="broad">
            {#each items as item (item.id)}
              <li>
                <span class="strip" class:rainbow={!item.colors} aria-hidden="true">{#each item.colors ?? [] as c (c)}<i style:background={c}></i>{/each}</span>
                <strong>{t(item.name)}</strong>
                <small>{item.colors ? t('{n} Farben', { n: item.colors.length }) : t('Jede Farbe, auch als Hex-Wert')}</small>
                {#if owns(item.id, ui.owned)}<span class="have"><Icon name="check" /> {t('Gehört dir')}</span>{:else}{@render price(item)}{/if}
              </li>
            {/each}
          </ul>
        {:else if ui.shopKind === 'doctrine'}
          <p class="muted">{t('Vier Doktrinen hat jeder. Diese drei schaltest du mit einem Erfolg oder mit Gold frei. Sie spielen sich anders, sind aber nicht stärker.')}</p>
          <ul class="broad">
            {#each items as item (item.id)}
              {@const id = item.id.replace('doctrine-', '')}
              <li>
                <Icon name={DOCTRINE_ICON[id]} size="3.4em" />
                <strong>{t(item.name)}</strong>
                <small>{t(doctrineRegistry.get(id)?.text ?? '')}</small>
                {#if doctrineOpen(id, ui.owned)}
                  <span class="have"><Icon name="check" /> {t('Freigeschaltet')}</span>
                {:else}
                  {@const a = achievement(DOCTRINE_KEY[id])}
                  {#if a}<small class="way"><Icon name="trophy" /> {t('Gratis mit „{name}“: {what}', { name: t(a.name), what: t(a.description) })}</small>{/if}
                  {@render price(item)}
                {/if}
              </li>
            {/each}
          </ul>
        {:else}
          <p class="muted">{t('{free} Plätze für eigene Flaggen hat jeder, du hast {n}. Vorlagen aus der Bibliothek brauchen keinen Platz.', { free: FREE_SLOTS, n: flagSlots(ui.owned) })}</p>
          <ul class="broad">
            {#each items as item (item.id)}
              <li class:later={!owns(item.id, ui.owned) && slot?.id !== item.id}>
                <Icon name="flag" size="3.4em" />
                <strong>{t(item.name)}</strong>
                {#if owns(item.id, ui.owned)}<span class="have"><Icon name="check" /> {t('Gehört dir')}</span>{:else if slot?.id === item.id}{@render price(item)}{:else}<small><Gold n={item.price} /></small><small>{t('Nach dem Platz davor')}</small>{/if}
              </li>
            {/each}
          </ul>
        {/if}
      </Tabs>
    </div>
  {/if}
</Dialog>

<style>
  .shop {
    display: flex;
    flex-direction: column;
    gap: 14px;
    height: 100%;
  }
  .purse {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .purse img {
    flex: none;
    width: 128px;
    height: 80px;
    object-fit: contain;
  }
  .purse div {
    display: grid;
    flex: 1;
    gap: 2px;
    min-width: 0;
  }
  .purse strong {
    font: 700 1.9em/1.1 var(--font-display);
  }
  p {
    margin: 0 0 12px;
  }
  small,
  .muted {
    color: var(--muted);
  }
  .error {
    color: var(--bad);
  }
  .error:empty {
    margin: 0;
  }
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(140px, 44%), 1fr));
    gap: 16px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .broad {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
  }
  li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 16px 12px;
    border: 1px solid transparent;
    border-radius: var(--radius-l);
    background: var(--panel-2);
    text-align: center;
  }
  .broad li > :global(button),
  li > .pair,
  .have {
    margin-top: auto;
  }
  li.worn {
    border-color: var(--paper);
  }
  li.later {
    opacity: 0.6;
  }
  li img {
    border-radius: 50%;
  }
  .strip {
    display: flex;
    width: 100%;
    height: 56px;
    overflow: hidden;
    border-radius: var(--radius);
  }
  .strip i {
    flex: 1;
  }
  .rainbow {
    background: linear-gradient(90deg, #e0452f, #f2b600, #1fa860, #11a7b8, #2478ff, #8d4be0, #e0559d);
  }
  .have {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    color: var(--ok);
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .pair {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }
  @media (max-width: 520px) {
    .purse {
      gap: 10px;
    }
    .purse img {
      width: 72px;
      height: 46px;
    }
    .purse small {
      display: none;
    }
  }
</style>

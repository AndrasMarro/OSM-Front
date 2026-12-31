<script lang="ts">
  import * as account from '../../net/account';
  import { avatarUrl, SHOP_ITEMS, type ShopItem } from '../shop';
  import { ui } from '../store.svelte';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';

  let version = $state(0);
  /** The picture whose price waits to be confirmed. */
  let asking = $state('');
  let busy = $state(false);
  let error = $state('');
  const data = $derived.by(() => {
    void version;
    return account.purchases();
  });
  const coins = $derived(ui.profile?.coins ?? 0);

  async function run(work: () => Promise<string | null>) {
    busy = true;
    error = (await work()) ?? '';
    busy = false;
    asking = '';
    version++;
  }
  const wear = (id: string | null) => run(() => account.wearAvatar(id));
  const buy = (item: ShopItem) => run(() => account.buyItem(item.id));
</script>

{#if ui.profile?.coins === undefined}
  <p class="muted">Erfolge und Shop sind gleich da: Die Datenbank wird gerade umgestellt.</p>
{:else}
  <p class="muted">Profilbilder für dein Konto. Münzen gibt es nach jedem Spiel und für Erfolge.</p>
  <p class="error" role="alert">{error}</p>
  {#await data then bought}
    <ul>
      <li class:worn={!ui.profile.avatar}>
        <Avatar url={ui.profile.avatar_url} size={96} />
        <strong>Google-Bild</strong>
        {#if !ui.profile.avatar}<button type="button" disabled><Icon name="check" /> Getragen</button>{:else}<button type="button" disabled={busy} onclick={() => wear(null)}>Tragen</button>{/if}
      </li>
      {#each SHOP_ITEMS as item (item.id)}
        {@const owned = item.price === 0 || bought.includes(item.id)}
        <li class:worn={ui.profile.avatar === item.id}>
          {#if avatarUrl(item.id)}<img src={avatarUrl(item.id)} alt="" width="96" height="96" loading="lazy" />{:else}<span class="blank"><Icon name="account_circle" size="96px" /></span>{/if}
          <strong>{item.name}</strong>
          {#if ui.profile.avatar === item.id}
            <button type="button" disabled><Icon name="check" /> Getragen</button>
          {:else if owned}
            <button type="button" disabled={busy} onclick={() => wear(item.id)}>Tragen</button>
          {:else if asking === item.id}
            <span>Für {item.price} Münzen kaufen?</span>
            <span class="pair">
              <button type="button" class="primary" disabled={busy} onclick={() => buy(item)}>Kaufen</button>
              <button type="button" disabled={busy} onclick={() => (asking = '')}>Abbrechen</button>
            </span>
          {:else if coins >= item.price}
            <button type="button" onclick={() => (asking = item.id)}><Icon name="paid" /> {item.price}</button>
          {:else}
            <button type="button" disabled><Icon name="paid" /> {item.price}</button>
            <small class="muted">Noch {item.price - coins} Münzen</small>
          {/if}
        </li>
      {/each}
    </ul>
  {:catch}
    <p class="muted">Der Shop ist gerade nicht erreichbar.</p>
  {/await}
{/if}

<style>
  p {
    margin: 0 0 12px;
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
  li.worn {
    border-color: var(--paper);
  }
  img {
    border-radius: 50%;
  }
  .blank {
    color: var(--muted);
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
</style>

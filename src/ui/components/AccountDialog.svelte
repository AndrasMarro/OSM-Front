<script lang="ts">
  import { onMount } from 'svelte';
  import * as account from '../../net/account';
  import { ui, type AccountTab } from '../store.svelte';
  import AccountAchievements from './AccountAchievements.svelte';
  import AccountBoard from './AccountBoard.svelte';
  import AccountFriends from './AccountFriends.svelte';
  import AccountProfile from './AccountProfile.svelte';
  import AccountShop from './AccountShop.svelte';
  import Avatar from './Avatar.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';

  const TABS: [AccountTab, string, string][] = [
    ['profile', 'Profil', 'person'],
    ['achievements', 'Erfolge', 'trophy'],
    ['friends', 'Freunde', 'groups'],
    ['shop', 'Shop', 'paid'],
    ['board', 'Rangliste', 'military_tech'],
  ];
  const open = $derived(ui.dialog === 'account');
  const id = $derived(ui.profile?.id);
  // Once per opening: past games and new friendships count too.
  const claimed = $derived(open && id ? account.claimAchievements() : null);
  const waiting = $derived(ui.social.requests + ui.social.invites.length);

  // A `#friend=CODE` link: ask that player, or first explain why to sign in (the hash survives the sign-in).
  let linked = $state<string | null>(null);
  let answer = $state('');
  let known = $state(false);
  onMount(() => {
    const read = () => (linked = account.parseFriendHash(location.hash) ?? linked);
    read();
    addEventListener('hashchange', read);
    void account.ready.then(() => (known = true));
    return () => removeEventListener('hashchange', read);
  });
  $effect(() => {
    if (!linked || !known || !ui.accounts) return;
    ui.dialog = 'account';
    if (!ui.profile) return;
    const code = linked;
    linked = null;
    history.replaceState(null, '', location.pathname + location.search);
    ui.accountTab = 'friends';
    void account.addFriend(code).then((text) => {
      answer = text;
      void account.pollSocial();
    });
  });

  let tabs = $state<HTMLElement>();
  function arrows(e: KeyboardEvent) {
    const at = TABS.findIndex(([key]) => key === ui.accountTab);
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + TABS.length) % TABS.length;
    ui.accountTab = TABS[next][0];
    (tabs!.children[next] as HTMLElement).focus();
  }
</script>

<Dialog {open} title="Konto" tall={!!ui.profile} onclose={() => (ui.dialog = null)}>
  {#if !ui.profile}
    {#if linked}
      <p><strong>Jemand möchte mit dir befreundet sein</strong> (Code {linked}). Melde dich an, dann geht deine Anfrage raus.</p>
    {/if}
    <p class="muted">
      Melde dich an, damit deine Nation, deine Einstellungen und deine eigenen Karten auf jedem Gerät da sind, deine Spiele in die
      Rangliste kommen, du Münzen und Erfolge sammelst und Freunde einladen kannst. Spielen geht auch ohne Konto.
    </p>
    <button type="button" class="primary google" onclick={() => account.signIn()}>Mit Google anmelden</button>
  {:else}
    {@const p = ui.profile}
    <div class="account">
      <div class="who">
        <Avatar picture={p.avatar} url={p.avatar_url} size={64} />
        <div>
          <strong>{p.display_name}</strong>
          {#if p.coins !== undefined}<span class="coins"><Icon name="paid" /> {p.coins.toLocaleString('de-DE')} Münzen</span>{/if}
        </div>
        <button type="button" class="ghost out" title="Abmelden" onclick={() => account.signOut()}><Icon name="logout" /> <span>Abmelden</span></button>
      </div>
      <div class="tabs" role="tablist" aria-label="Konto" tabindex="-1" bind:this={tabs} onkeydown={arrows}>
        {#each TABS as [key, label, icon] (key)}
          <button type="button" role="tab" id="account-tab-{key}" aria-selected={ui.accountTab === key} aria-controls="account-panel" tabindex={ui.accountTab === key ? 0 : -1} onclick={() => (ui.accountTab = key)}>
            <Icon name={icon} />
            {label}
            {#if key === 'friends' && waiting}<b class="badge">{waiting}</b>{/if}
          </button>
        {/each}
      </div>
      <div class="panel-body" id="account-panel" role="tabpanel" aria-labelledby="account-tab-{ui.accountTab}" tabindex="0">
        {#if open}
          {#if ui.accountTab === 'friends'}
            {#key answer}<AccountFriends {answer} />{/key}
          {:else if ui.accountTab === 'shop'}
            <AccountShop />
          {:else if ui.accountTab === 'board'}
            <AccountBoard />
          {:else}
            {#await claimed}
              <p class="muted">Lade …</p>
            {:then}
              {#if ui.accountTab === 'achievements'}<AccountAchievements />{:else}<AccountProfile />{/if}
            {/await}
          {/if}
        {/if}
      </div>
    </div>
  {/if}
</Dialog>

<style>
  .google {
    width: 100%;
    padding: 12px;
  }
  .muted,
  .account :global(.muted) {
    color: var(--muted);
  }
  .account {
    display: flex;
    flex-direction: column;
    gap: 16px;
    height: 100%;
  }
  .who {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .who > div {
    display: grid;
    flex: 1;
    min-width: 0;
    gap: 4px;
  }
  .who strong {
    overflow: hidden;
    font: 700 1.6em/1.1 var(--font-display);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .coins,
  .account :global(.coins) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--gold);
    font-weight: 600;
  }
  .out {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--line);
  }
  .tabs button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
  }
  .badge {
    min-width: 1.5em;
    border-radius: 1em;
    background: var(--attack);
    color: #fff;
    font-size: 0.85em;
    text-align: center;
  }
  /* The only thing that scrolls; its bar keeps clear of the content. */
  .panel-body {
    flex: 1;
    min-height: 0;
    padding: 0 14px 4px 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
  }
  .account :global(h3) {
    margin: 0 0 12px;
    font-size: 1.3em;
  }
  .account :global(section + section) {
    margin-top: 24px;
  }
  .account :global(.rows) {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .account :global(.rows li) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border-radius: var(--radius);
    background: var(--panel-2);
  }
  .account :global(.rows .name) {
    display: grid;
    flex: 1;
    min-width: 8em;
    overflow-wrap: anywhere;
  }
  .account :global(.rows button) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .account :global(.rows li > button:not(.primary):not(.ghost)) {
    background: var(--panel);
  }
  @media (max-width: 520px) {
    .who {
      gap: 10px;
    }
    .out span:last-child {
      display: none;
    }
    .tabs button {
      padding: 7px 9px;
    }
    .tabs :global(.icon) {
      display: none;
    }
    .panel-body {
      padding-right: 12px;
    }
  }
</style>

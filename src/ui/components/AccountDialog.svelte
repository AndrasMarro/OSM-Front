<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../i18n';
  import * as account from '../../net/account';
  import { ui } from '../store.svelte';
  import AccountBoard from './AccountBoard.svelte';
  import AccountFriends from './AccountFriends.svelte';
  import AccountProfile from './AccountProfile.svelte';
  import Avatar from './Avatar.svelte';
  import Dialog from './Dialog.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';
  import Settings from './Settings.svelte';
  import SignIn from './SignIn.svelte';
  import Tabs from './Tabs.svelte';

  const open = $derived(ui.dialog === 'account');
  const waiting = $derived(ui.social.requests.length + ui.social.invites.length);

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
</script>

<Dialog {open} title={ui.profile ? t('Konto') : ui.accounts ? t('Konto und Einstellungen') : t('Einstellungen')} tall={!!ui.profile} onclose={() => (ui.dialog = null)}>
  {#if !ui.profile}
    {#if ui.accounts}
      <section>
        {#if linked}
          <p><strong>{t('Jemand möchte mit dir befreundet sein')}</strong> ({t('Code')} {linked}). {t('Melde dich an, dann geht deine Anfrage raus.')}</p>
        {/if}
        <SignIn>{t('Melde dich an, damit deine Nation, deine Einstellungen und deine eigenen Karten auf jedem Gerät da sind, deine Spiele in die Rangliste kommen, du Gold und Erfolge sammelst und Freunde einladen kannst. Spielen geht auch ohne Konto.')}</SignIn>
      </section>
    {/if}
    {#if open}<section><Settings /></section>{/if}
  {:else}
    {@const p = ui.profile}
    <div class="account">
      <div class="who">
        <Avatar picture={p.avatar} url={p.avatar_url} size={64} />
        <div>
          <strong>{p.display_name}</strong>
          {#if p.coins !== undefined}<Gold n={p.coins} />{/if}
        </div>
        <button type="button" class="ghost out" title={t('Abmelden')} onclick={() => account.signOut()}><Icon name="logout" /> <span>{t('Abmelden')}</span></button>
      </div>
      <Tabs
        id="account"
        label={t('Konto')}
        tabs={[
          { key: 'profile', label: t('Profil'), icon: 'person' },
          { key: 'friends', label: t('Freunde'), icon: 'groups', badge: waiting },
          { key: 'board', label: t('Rangliste'), icon: 'military_tech' },
          { key: 'settings', label: t('Einstellungen'), icon: 'settings' },
        ]}
        bind:value={ui.accountTab}
      >
        {#if open}
          {#if ui.accountTab === 'friends'}
            {#key answer}<AccountFriends {answer} />{/key}
          {:else if ui.accountTab === 'board'}
            <AccountBoard />
          {:else if ui.accountTab === 'settings'}
            <Settings />
          {:else}
            <AccountProfile />
          {/if}
        {/if}
      </Tabs>
    </div>
  {/if}
</Dialog>

<style>
  section + section {
    margin-top: 24px;
    padding-top: 20px;
    border-top: 1px solid var(--line);
  }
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
  .out {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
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
  }
</style>

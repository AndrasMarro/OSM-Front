<script lang="ts">
  import { t } from '../../i18n';
  import * as account from '../../net/account';
  import { ui } from '../store.svelte';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';

  /** Somebody asks: into a room, or to be friends. Invitations first, one card at a time. */
  // The room one already is in needs no invitation.
  const invite = $derived(ui.social.invites.find((i) => i.room !== ui.room));
  /** Requests put off for this visit; they stay in the list of friends. */
  let later = $state<string[]>([]);
  const request = $derived(invite || (ui.dialog === 'account' && ui.accountTab === 'friends') ? undefined : ui.social.requests.find((r) => !later.includes(r.from)));
  const who = $derived(invite ?? request);
  /** Joining leaves a running game: it waits for a second click. */
  let armed = $state('');

  async function join(i: account.Invite) {
    if (!ui.menu && armed !== i.from) return void (armed = i.from);
    // First away with the invitation: changing rooms may reload the page.
    await account.dropInvite(i.from);
    ui.dialog = null;
    location.hash = `room=${i.room}`;
  }
  async function answer(from: string, yes: boolean) {
    later = [...later, from];
    await (yes ? account.acceptFriend(from) : account.removeFriend(from));
    void account.pollSocial();
  }
</script>

{#if who}
  {#key who.from + (invite ? 'room' : 'friend')}
    <aside class="panel" class:menu={ui.menu} role="alert">
      <span class="face"><Avatar picture={who.avatar} url={who.avatar_url} size={56} /><i><Icon name={invite ? 'swords' : 'group_add'} size="1.1em" /></i></span>
      <span class="text"><strong>{who.name}</strong> <span>{invite ? t('lädt dich in Raum {room} ein', { room: invite.room }) : t('möchte mit dir befreundet sein')}</span></span>
      <span class="acts">
        {#if invite}
          <button type="button" class="primary" onclick={() => join(invite)}>{armed === invite.from ? t('Spiel verlassen?') : t('Beitreten')}</button>
          <button type="button" onclick={() => account.dropInvite(invite.from)}>{t('Ablehnen')}</button>
        {:else if request}
          <button type="button" class="primary" onclick={() => answer(request.from, true)}>{t('Annehmen')}</button>
          <button type="button" onclick={() => answer(request.from, false)}>{t('Ablehnen')}</button>
          <button type="button" class="ghost" onclick={() => (later = [...later, request.from])}>{t('Später')}</button>
        {/if}
      </span>
    </aside>
  {/key}
{/if}

<style>
  /* Above the dock at the right edge, clear of the panels at the top. */
  aside {
    position: fixed;
    right: 12px;
    bottom: calc(var(--dock, 0px) + 12px);
    z-index: 7;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    box-sizing: border-box;
    width: min(420px, calc(100vw - 24px));
    padding: 16px;
    border: 2px solid var(--gold);
    box-shadow: 0 10px 30px rgb(0 0 0 / 45%);
    animation:
      come 0.4s var(--ease) both,
      ring 1.1s 0.4s var(--ease) 4 alternate;
  }
  /* On a phone the start button of the setup spans the bottom edge. */
  @media (max-width: 720px) {
    .menu {
      bottom: 104px;
    }
  }
  .face {
    position: relative;
    display: grid;
  }
  .face i {
    position: absolute;
    right: -6px;
    bottom: -4px;
    display: grid;
    padding: 4px;
    border-radius: 50%;
    background: var(--gold);
    color: var(--ink);
  }
  .text {
    display: grid;
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  strong {
    font: 700 1.4em/1.1 var(--font-display);
  }
  .acts {
    display: flex;
    flex: 1 1 100%;
    gap: 8px;
  }
  .acts .primary {
    flex: 1;
  }
  @keyframes come {
    from {
      transform: translateX(40px);
      opacity: 0;
    }
  }
  @keyframes ring {
    to {
      box-shadow:
        0 10px 30px rgb(0 0 0 / 45%),
        0 0 0 7px rgb(242 193 78 / 40%);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    aside {
      animation: none;
    }
  }
</style>

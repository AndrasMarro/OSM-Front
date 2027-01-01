<script lang="ts">
  import { t } from '../../i18n';
  import * as account from '../../net/account';
  import { ui } from '../store.svelte';
  import Avatar from './Avatar.svelte';

  // One at a time; the room one already is in needs no invitation.
  const invite = $derived(ui.social.invites.find((i) => i.room !== ui.room));
  /** Joining leaves a running game: it waits for a second click. */
  let armed = $state('');

  async function join(i: account.Invite) {
    if (!ui.menu && armed !== i.from) return void (armed = i.from);
    // First away with the invitation: changing rooms may reload the page.
    await account.dropInvite(i.from);
    ui.dialog = null;
    location.hash = `room=${i.room}`;
  }
</script>

{#if invite}
  <aside class="panel" class:menu={ui.menu} role="status">
    <Avatar picture={invite.avatar} url={invite.avatar_url} size={36} />
    <strong>{t('Einladung von {name}', { name: invite.name })}</strong>
    <button type="button" class="primary" onclick={() => join(invite)}>{armed === invite.from ? t('Spiel verlassen?') : t('Beitreten')}</button>
    <button type="button" onclick={() => account.dropInvite(invite.from)}>{t('Ablehnen')}</button>
  </aside>
{/if}

<style>
  /* Above the dock at the right edge, clear of the panels at the top. */
  aside {
    position: fixed;
    right: 12px;
    bottom: calc(var(--dock, 0px) + 12px);
    z-index: 6;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 10px;
    box-sizing: border-box;
    max-width: min(440px, calc(100vw - 24px));
  }
  /* On a phone the start button of the setup spans the bottom edge. */
  @media (max-width: 720px) {
    .menu {
      bottom: 104px;
    }
  }
  strong {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>

<script lang="ts">
  import { onMount } from 'svelte';
  import { locale, t } from '../../i18n';
  import * as account from '../../net/account';
  import { actions, ui } from '../store.svelte';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';

  /** `answer`: what came of a friend link. */
  let { answer = '' }: { answer?: string } = $props();

  // svelte-ignore state_referenced_locally
  let note = $state(answer);
  let code = $state('');
  /** The friend whose removal or whose room waits for a second click. */
  let removing = $state('');
  let joining = $state('');
  let list = $state<account.Friend[] | null>(null);
  let failed = $state(false);
  let asked = 0;
  /** The list as it is now; an answer that a later question has overtaken is dropped. */
  async function load() {
    const mine = ++asked;
    try {
      const next = await account.friends();
      if (mine !== asked) return;
      list = next;
      failed = false;
    } catch {
      failed = list === null;
    }
  }
  // The others change it too: they accept, come online, open a room. ponytail: asked every 4 s while it is on screen.
  onMount(() => {
    void load();
    const timer = setInterval(() => document.hidden || void load(), 4000);
    return () => clearInterval(timer);
  });
  const sorted = (list: account.Friend[]) => [...list].sort((a, b) => +account.isOnline(b) - +account.isOnline(a) || a.profile.display_name.localeCompare(b.profile.display_name, locale));

  const act = async (work: () => Promise<unknown>) => {
    await work();
    removing = '';
    await load();
    void account.pollSocial();
  };
  async function add(e: SubmitEvent) {
    e.preventDefault();
    await act(async () => (note = await account.addFriend(code)));
    code = '';
  }
  async function share(link: string) {
    try {
      // The share sheet on phones; on a desktop the clipboard is what one expects.
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'OSM-Front', url: link });
      else {
        await navigator.clipboard.writeText(link);
        note = t('Einladungslink kopiert.');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') note = t('Kopieren ging nicht. Dein Link: {link}', { link });
    }
  }
  async function invite(f: account.Friend) {
    if (!ui.room && !ui.menu) return void (note = t('Beende zuerst dein laufendes Spiel, dann kannst du einen Raum öffnen.'));
    if (!ui.room) note = t('Raum wird geöffnet …');
    const room = ui.room ?? (await actions.createRoom());
    if (!room) return void (note = t('Der Spielserver ist von hier aus gerade nicht erreichbar.'));
    note = (await account.inviteFriend(f.profile.id, room)) ? t('{name} ist in Raum {room} eingeladen.', { name: f.profile.display_name, room }) : t('Die Einladung ging nicht raus.');
  }
  function join(room: string) {
    // Joining leaves a running game: ask once more.
    if (!ui.menu && joining !== room) return void (joining = room);
    ui.dialog = null;
    location.hash = `room=${room}`;
  }
</script>

<section class="own">
  <div>
    <small class="muted">{t('Dein Freundes-Code')}</small>
    <code>{ui.profile?.friend_code}</code>
  </div>
  <button type="button" class="primary" onclick={() => share(account.friendLink(ui.profile!.friend_code))}><Icon name="link" /> {t('Einladungslink kopieren')}</button>
  <form onsubmit={add}>
    <input bind:value={code} maxlength="6" placeholder={t('Code eines Freundes')} autocomplete="off" aria-label={t('Freundes-Code')} required />
    <button type="submit"><Icon name="group_add" /> {t('Hinzufügen')}</button>
  </form>
</section>
<p class="muted" role="status">{note}</p>

{#if list}
  {@const incoming = list.filter((f) => f.incoming)}
  {#if incoming.length}
    <section>
      <h3>{t('Anfragen')}</h3>
      <ul class="rows">
        {#each incoming as f (f.profile.id)}
          <li>
            <Avatar picture={f.profile.avatar} url={f.profile.avatar_url} size={40} />
            <span class="name"><strong>{f.profile.display_name}</strong><small class="muted">{t('möchte mit dir befreundet sein')}</small></span>
            <button type="button" class="primary" onclick={() => act(() => account.acceptFriend(f.profile.id))}>{t('Annehmen')}</button>
            <button type="button" onclick={() => act(() => account.removeFriend(f.profile.id))}>{t('Ablehnen')}</button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
  <section>
    <h3>{t('Freunde')}</h3>
    <ul class="rows">
      {#each sorted(list.filter((f) => !f.incoming)) as f (f.profile.id)}
        {@const there = account.friendRoom(f)}
        <li>
          <Avatar picture={f.profile.avatar} url={f.profile.avatar_url} size={40} />
          <span class="name">
            <strong>{f.profile.display_name}</strong>
            <small class:online={f.accepted && account.isOnline(f)} class="muted">{f.accepted ? account.friendStatus(f) : t('Anfrage gesendet')}</small>
          </span>
          {#if removing === f.profile.id}
            <span>{f.accepted ? t('Wirklich entfernen?') : t('Anfrage zurückziehen?')}</span>
            <button type="button" class="danger" onclick={() => act(() => account.removeFriend(f.profile.id))}>{t('Ja')}</button>
            <button type="button" onclick={() => (removing = '')}>{t('Nein')}</button>
          {:else}
            {#if f.accepted && ui.profile?.coins !== undefined && !(there && there === ui.room)}
              <button type="button" onclick={() => invite(f)}><Icon name="mail" /> {t('Einladen')}</button>
            {/if}
            {#if there && there !== ui.room}
              <button type="button" class="primary" onclick={() => join(there)}>{joining === there ? t('Spiel verlassen und beitreten?') : t('Beitreten')}</button>
            {/if}
            <button type="button" class="ghost icon" aria-label={t('{name} entfernen', { name: f.profile.display_name })} title={t('Entfernen')} onclick={() => (removing = f.profile.id)}><Icon name="delete" /></button>
          {/if}
        </li>
      {:else}
        <li class="muted">{t('Noch keine Freunde. Schick deinen Einladungslink oder trag den Code eines Freundes ein.')}</li>
      {/each}
    </ul>
  </section>
{:else if failed}
  <p class="muted">{t('Die Freundesliste ist gerade nicht erreichbar.')}</p>
{/if}

<style>
  .own {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 16px;
  }
  .own div {
    display: grid;
    gap: 4px;
  }
  code {
    font: 700 1.6em ui-monospace, monospace;
    letter-spacing: 0.1em;
  }
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  form {
    display: flex;
    flex: 1;
    gap: 8px;
    min-width: min(100%, 280px);
  }
  form input {
    flex: 1;
    min-width: 0;
  }
  p {
    min-height: 1.4em;
    margin: 12px 0;
    overflow-wrap: anywhere;
  }
  .online {
    color: var(--ok);
  }
</style>

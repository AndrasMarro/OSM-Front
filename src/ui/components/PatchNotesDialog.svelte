<script lang="ts">
  import { locale, t } from '../../i18n';
  import { formatDate, releases, segments } from '../changelog';
  import { ui } from '../store.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';

  /** The version history as a time line, the picked release as a sheet beside it. */
  let selected = $state(0);
  let nav: HTMLElement;
  let sheet: HTMLElement;
  let page: HTMLElement;
  const release = $derived(releases[selected]);
  const years = new Set(releases.map((r) => r.date.slice(0, 4))).size;
  const shortDate = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC' });

  function pick(i: number) {
    selected = i;
    sheet.scrollTop = 0;
    // On a phone the time line is a row: the picked one moves to its middle.
    nav.querySelectorAll('button')[i].scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  // Every opening starts at the newest release.
  $effect(() => {
    if (ui.dialog !== 'notes') return;
    // After the dialog is shown: a hidden element cannot be scrolled.
    requestAnimationFrame(() => {
      pick(0);
      nav.scrollTo(0, 0);
      page.scrollTop = 0;
    });
  });

  function arrows(e: KeyboardEvent) {
    const step = /^Arrow(Down|Right)$/.test(e.key) ? 1 : /^Arrow(Up|Left)$/.test(e.key) ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = Math.min(releases.length - 1, Math.max(0, selected + step));
    pick(next);
    nav.querySelectorAll('button')[next].focus();
  }
</script>

{#snippet rich(text: string)}
  {#each segments(text) as s, i (i)}
    {#if s.bold}<strong>{s.text}</strong>{:else if s.code}<code>{s.text}</code>{:else}{s.text}{/if}
  {/each}
{/snippet}

<Dialog open={ui.dialog === 'notes'} title={t('Patch Notes')} tall onclose={() => (ui.dialog = null)}>
  <div class="layout" bind:this={page}>
    <nav bind:this={nav} aria-label={t('Versionsverlauf')}>
      <ol>
        {#each releases as r, i (r.version)}
          {#if years > 1 && r.date.slice(0, 4) !== releases[i - 1]?.date.slice(0, 4)}<li class="year">{r.date.slice(0, 4)}</li>{/if}
          <li class="release">
            <button type="button" aria-current={i === selected ? 'true' : undefined} onclick={() => pick(i)} onkeydown={arrows}>
              <span class="top"><strong>{r.version}</strong>{#if i === 0}<em>{t('Neu')}</em>{/if}</span>
              <small class="long">{formatDate(r.date)}</small>
              <small class="short">{shortDate.format(new Date(r.date))}</small>
              <span class="title">{r.title}</span>
            </button>
          </li>
        {/each}
      </ol>
    </nav>
    <article bind:this={sheet}>
      {#if release}
        <header>
          <strong class="version">{release.version}</strong>
          <div>
            <h3>{release.title}</h3>
            <p class="date"><Icon name="history" /> {formatDate(release.date)}</p>
          </div>
        </header>
        <ul class="notes">
          {#each release.notes as n, i (release.version + '/' + i)}
            <li>
              <span class="tile"><Icon name={n.icon} size="1.5em" /></span>
              <div class="text">
                {#if n.head}<h4>{@render rich(n.head)}</h4>{/if}
                <p>{@render rich(n.body)}</p>
                {#if n.sub.length}
                  <ul class="sub">
                    {#each n.sub as s, j (j)}
                      <li>{#if s.head}<strong>{s.head}:</strong>{' '}{/if}{@render rich(s.body)}</li>
                    {/each}
                  </ul>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
        {#if release.fixes.length}
          <section class="fixes">
            <h4>{t('Behoben')}</h4>
            <ul>
              {#each release.fixes as f, i (release.version + '/' + i)}
                <li><Icon name={f.icon} /><span>{#if f.head}<strong>{f.head}:</strong>{' '}{/if}{@render rich(f.body)}</span></li>
              {/each}
            </ul>
          </section>
        {/if}
      {/if}
    </article>
  </div>
</Dialog>

<style>
  .layout {
    display: grid;
    grid-template-columns: 270px minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 24px;
    height: 100%;
  }
  nav,
  article {
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
  }
  ol,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  ol {
    padding: 4px 4px 4px 0;
  }
  .release {
    position: relative;
    padding: 0 0 4px 24px;
  }
  /* The line of the time line and its marker, one piece per release. */
  .release::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 7px;
    width: 1px;
    background: var(--line);
  }
  .release::after {
    content: '';
    position: absolute;
    top: 17px;
    left: 3px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--line);
  }
  .release:has([aria-current='true'])::after {
    background: var(--attack);
  }
  .year {
    padding: 8px 0 4px 24px;
    color: var(--muted);
    font: 700 1.1em var(--font-display);
  }
  nav button {
    display: grid;
    width: 100%;
    padding: 6px 10px 8px;
    border-color: transparent;
    background: transparent;
    text-align: left;
    transition:
      background-color 0.14s var(--ease),
      color 0.14s var(--ease);
  }
  nav button:hover:not(:disabled) {
    background: var(--panel-2);
  }
  nav button[aria-current='true'] {
    border-color: var(--paper);
    background: var(--paper);
    color: var(--ink);
  }
  .top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .top strong {
    font: 700 1.6em/1.1 var(--font-display);
  }
  em {
    font-size: 0.85em;
    font-style: normal;
    border-bottom: 2px solid var(--attack);
  }
  nav small {
    color: var(--muted);
  }
  nav [aria-current='true'] small {
    color: inherit;
  }
  .short {
    display: none;
  }
  .title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    line-height: 1.3;
  }
  article {
    padding-right: 8px;
    overflow-wrap: anywhere;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 20px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--line);
  }
  .version {
    font: 700 4.4em/1 var(--font-display);
  }
  header div {
    flex: 1 1 14em;
  }
  h3 {
    margin: 0;
    font-size: 1.7em;
  }
  h4 {
    margin: 0 0 2px;
    font-size: 1.35em;
  }
  p {
    margin: 0;
  }
  .date {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
    color: var(--muted);
  }
  .notes {
    display: grid;
    gap: 18px;
    padding-top: 18px;
  }
  .notes > li {
    display: flex;
    align-items: flex-start;
    gap: 14px;
  }
  .tile {
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    box-sizing: border-box;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel-2);
    color: var(--paper);
  }
  /* A note without a head sits in the middle of its tile. */
  .text {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-width: 0;
    max-width: 68ch;
    min-height: 40px;
    line-height: 1.5;
  }
  .sub {
    display: grid;
    gap: 6px;
    margin-top: 8px;
    padding-left: 18px;
    list-style: disc;
  }
  .fixes {
    margin-top: 22px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }
  .fixes ul {
    display: grid;
    gap: 8px;
    margin-top: 8px;
  }
  .fixes li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    max-width: 68ch;
  }
  .fixes li :global(svg) {
    flex: none;
    margin-top: 0.2em;
    color: var(--muted);
  }
  code {
    padding: 0 4px;
    border-radius: var(--radius);
    background: var(--panel-2);
  }
  /* Narrow: the time line becomes a row of chips above the sheet. */
  @media (max-width: 720px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      gap: 12px;
    }
    nav {
      overflow-x: auto;
      overflow-y: hidden;
    }
    ol {
      display: flex;
      gap: 6px;
      width: max-content;
      padding: 4px;
    }
    .release {
      padding: 0;
    }
    .release::before,
    .release::after,
    .long,
    .title,
    em {
      display: none;
    }
    .year {
      align-self: center;
      padding: 0 4px;
    }
    nav button {
      min-width: 72px;
      min-height: 48px;
      padding: 4px 10px;
      border-color: var(--line);
    }
    .top strong {
      font-size: 1.25em;
    }
    .short {
      display: block;
    }
    article {
      padding-right: 0;
    }
    .version {
      font-size: 3.2em;
    }
  }
</style>

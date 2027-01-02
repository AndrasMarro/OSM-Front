<script lang="ts">
  import { t } from '../../i18n';
  import { ui } from '../store.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';

  /** What has just been completed; a click opens the list, where the gold is collected. */
  const isQuest = (key: string) => key.startsWith('d-') || key.startsWith('w-');
</script>

<div class="notices" class:menu={ui.menu} role="status">
  {#each ui.notices as n (n.key)}
    <button type="button" class="panel" onclick={() => ((ui.goal = isQuest(n.key) ? null : n.key), (ui.dialog = isQuest(n.key) ? 'quests' : 'achievements'))}>
      <span class="mark"><Icon name={n.icon} size="1.8em" /></span>
      <span class="text">
        <small>{n.title}</small>
        <strong>{n.text}</strong>
        <small>{n.later ? t('Zählt, sobald dein Spiel entschieden ist') : t('Hol dir dein Gold ab')}</small>
      </span>
      <Gold n={n.gold} sign="+" />
    </button>
  {/each}
</div>

<style>
  /* At the left edge, half way up: clear of the realm above, the dock below and the ranking on the other side. */
  .notices {
    position: fixed;
    top: 46%;
    left: 12px;
    z-index: 6;
    display: grid;
    gap: 8px;
    width: min(340px, calc(100vw - 24px));
    pointer-events: none;
  }
  /* In the menu the left side is the menu. */
  .notices.menu {
    top: 12px;
    right: 12px;
    left: auto;
  }
  button {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border: 2px solid var(--gold);
    text-align: left;
    pointer-events: auto;
    animation: come 0.35s var(--ease) both;
  }
  .mark {
    display: grid;
    padding: 6px;
    border-radius: 50%;
    background: var(--gold);
    color: var(--ink);
  }
  .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }
  small {
    color: var(--muted);
  }
  strong {
    font: 700 1.2em/1.15 var(--font-display);
  }
  @keyframes come {
    from {
      transform: translateY(16px);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    button {
      animation: none;
    }
  }
</style>

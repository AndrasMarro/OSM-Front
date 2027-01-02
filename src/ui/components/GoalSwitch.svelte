<script lang="ts">
  import { t } from '../../i18n';
  import { ui, waitingAchievements, waitingQuests, weeklyWaits } from '../store.svelte';
  import Icon from './Icon.svelte';

  /** Quests and achievements lie side by side: one click from one to the other. */
  const sides = $derived([
    { key: 'quests' as const, label: t('Aufgaben'), icon: 'task_alt', waits: waitingQuests().length + +weeklyWaits() },
    { key: 'achievements' as const, label: t('Erfolge'), icon: 'trophy', waits: waitingAchievements().length },
  ]);
</script>

<nav aria-label={t('Aufgaben und Erfolge')}>
  {#each sides as s (s.key)}
    <button type="button" aria-pressed={ui.dialog === s.key} onclick={() => (ui.dialog = s.key)}>
      <Icon name={s.icon} size="1.3em" /> {s.label}{#if s.waits}<b class="badge" title={t('Belohnungen warten')}>{s.waits}</b>{/if}
    </button>
  {/each}
</nav>

<style>
  nav {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin-bottom: 16px;
  }
  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 10px;
  }
  button[aria-pressed='true'] {
    background: var(--paper);
    color: var(--ink);
  }
</style>

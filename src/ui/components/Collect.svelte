<script lang="ts">
  import { t } from '../../i18n';
  import { collect } from '../store.svelte';
  import Gold from './Gold.svelte';
  import Icon from './Icon.svelte';

  /** Collects the gold of one quest or achievement; without an id that of everything that waits. */
  let { id, gold, label, done }: { id?: string; gold: number; label?: string; done?: () => void } = $props();
  let busy = $state(false);
  let failed = $state(false);
  async function take() {
    busy = true;
    failed = (await collect(id)) === null;
    busy = false;
    if (!failed) done?.();
  }
</script>

<button type="button" class="primary" disabled={busy} title={failed ? t('Das hat nicht geklappt. Versuch es gleich noch einmal.') : undefined} onclick={take}>
  <Icon name={failed ? 'restart_alt' : 'redeem'} size="1.3em" /> {failed ? t('Nochmal versuchen') : (label ?? t('Abholen'))} <Gold n={gold} sign="+" />
</button>

<style>
  button {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
    animation: glow 1.4s var(--ease) infinite alternate;
  }
  @keyframes glow {
    from {
      box-shadow: 0 0 0 0 transparent;
    }
    to {
      box-shadow: 0 0 0 4px rgb(242 193 78 / 45%);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    button {
      animation: none;
    }
  }
</style>

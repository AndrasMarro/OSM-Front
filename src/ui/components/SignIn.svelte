<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../../i18n';
  import * as account from '../../net/account';
  import { ui } from '../store.svelte';

  /** What an account is good for, and the way in. */
  let { children }: { children: Snippet } = $props();
</script>

<p>{@render children()}</p>
{#if ui.accounts}
  <button type="button" class="primary" onclick={() => account.signIn()}>{t('Mit Google anmelden')}</button>
{/if}

<style>
  p {
    margin: 0 0 16px;
    color: var(--muted);
  }
  button {
    width: 100%;
    padding: 12px;
  }
</style>

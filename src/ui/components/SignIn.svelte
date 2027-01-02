<script lang="ts">
  import type { Snippet } from 'svelte';
  import chest from '../../assets/3d/chest.webp';
  import { t } from '../../i18n';
  import * as account from '../../net/account';
  import { ui } from '../store.svelte';

  /** What an account is good for, and the way in. */
  let { children }: { children: Snippet } = $props();
</script>

<p>{@render children()}</p>
{#if ui.accounts}
  <p class="gift"><img src={chest} alt="" width="84" height="68" /> {t('Beim ersten Anmelden wartet eine Willkommenstruhe auf dich, mit etwas Zufälligem aus dem Shop.')}</p>
  <button type="button" class="primary" onclick={() => account.signIn()}>{t('Mit Google anmelden')}</button>
{/if}

<style>
  p {
    margin: 0 0 16px;
    color: var(--muted);
  }
  .gift {
    display: flex;
    align-items: center;
    gap: 14px;
    color: var(--text);
  }
  .gift img {
    flex: none;
  }
  button {
    width: 100%;
    padding: 12px;
  }
</style>

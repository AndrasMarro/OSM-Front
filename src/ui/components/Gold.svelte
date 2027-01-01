<script lang="ts">
  import { locale, t } from '../../i18n';
  import Icon from './Icon.svelte';

  /** An amount of the account's gold, wherever one is shown. */
  let { n, sign = '' }: { n: number; sign?: string } = $props();
</script>

<span class="gold" title={t('Gold')}><Icon name="gold" size="1.35em" /> {sign}{n.toLocaleString(locale)}</span>

<style>
  .gold {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--gold);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  /* On a pale button or a disabled one the gold would not be readable. */
  :global(button.primary) .gold,
  :global(button:disabled) .gold {
    color: inherit;
  }
</style>

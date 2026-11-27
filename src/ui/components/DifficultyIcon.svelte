<script lang="ts">
  import type { Difficulty } from '../../core/game';

  /** Rank insignia: one to three chevrons, and a skull for "impossible". */
  let { level, size = 34 }: { level: Difficulty; size?: number } = $props();
  const chevrons = $derived(level === 'easy' ? 1 : level === 'normal' ? 2 : 3);
</script>

<svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
  {#if level === 'impossible'}
    <path d="M20 4c-8 0-14 5.6-14 13 0 4.5 2.2 8 5.5 10.2V32a2 2 0 0 0 2 2h2.5v-4h2v4h4v-4h2v4h2.5a2 2 0 0 0 2-2v-4.8C31.8 25 34 21.5 34 17c0-7.4-6-13-14-13Z" fill="currentColor" />
    <circle cx="14" cy="18" r="3.6" fill="var(--panel, #141a23)" />
    <circle cx="26" cy="18" r="3.6" fill="var(--panel, #141a23)" />
    <path d="M20 22.5l-2.2 3.5h4.4z" fill="var(--panel, #141a23)" />
  {:else}
    {#each Array.from({ length: chevrons }, (_, i) => i) as i (i)}
      <path d="M6 {9 + i * 9}l14 8 14-8v5l-14 8-14-8z" fill="currentColor" />
    {/each}
  {/if}
</svg>

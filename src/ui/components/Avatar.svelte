<script lang="ts">
  import { avatarUrl } from '../shop';
  import Icon from './Icon.svelte';

  /** A person's picture, wherever one is shown: the shop picture worn, else the Google one, else an icon. */
  let { picture = null, url = null, size = 32 }: { picture?: string | null; url?: string | null; size?: number } = $props();
  const src = $derived(avatarUrl(picture) ?? url);
</script>

{#if src}
  <img {src} alt="" width={size} height={size} referrerpolicy="no-referrer" />
{:else}
  <Icon name="account_circle" size="{size}px" />
{/if}

<style>
  img {
    flex: none;
    border-radius: 50%;
    object-fit: cover;
  }
</style>

<script lang="ts">
  import { avatarUrl, shopItem } from '../shop';
  import Icon from './Icon.svelte';

  /** What a shop item looks like: the picture, the strip of colours, or a flag for a slot. 'gold' is a pile of it. */
  let { id, size = 72 }: { id: string; size?: number } = $props();
  const item = $derived(shopItem(id));
</script>

{#if item?.kind === 'avatar'}
  <img src={avatarUrl(id)} alt="" width={size} height={size} />
{:else if item?.kind === 'colors'}
  <span class="strip" class:rainbow={!item.colors} style:height="{size * 0.56}px" aria-hidden="true">{#each item.colors ?? [] as c (c)}<i style:background={c}></i>{/each}</span>
{:else}
  <Icon name={item ? 'flag' : 'gold'} size="{size * 0.75}px" />
{/if}

<style>
  img {
    border-radius: 50%;
  }
  .strip {
    display: flex;
    width: 100%;
    overflow: hidden;
    border-radius: var(--radius);
  }
  .strip i {
    flex: 1;
  }
  .rainbow {
    background: linear-gradient(90deg, #e0452f, #f2b600, #1fa860, #11a7b8, #2478ff, #8d4be0, #e0559d);
  }
</style>

<script lang="ts" generics="K extends string">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  /** Tabs with their panel: arrow keys, Home and End move between them, and only the panel scrolls. */
  let { id, label, tabs, value = $bindable(), onchange, children }: { id: string; label: string; tabs: { key: K; label: string; icon: string; badge?: number }[]; value: K; onchange?: () => void; children: Snippet } = $props();

  let bar = $state<HTMLElement>();
  const choose = (key: K) => {
    value = key;
    onchange?.();
  };
  function arrows(e: KeyboardEvent) {
    const at = tabs.findIndex((x) => x.key === value);
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + tabs.length) % tabs.length;
    choose(tabs[next].key);
    (bar!.children[next] as HTMLElement).focus();
  }
</script>

<div class="tabs" role="tablist" aria-label={label} tabindex="-1" bind:this={bar} onkeydown={arrows}>
  {#each tabs as x (x.key)}
    <button type="button" role="tab" id="{id}-tab-{x.key}" aria-selected={value === x.key} aria-controls="{id}-panel" tabindex={value === x.key ? 0 : -1} onclick={() => choose(x.key)}>
      <Icon name={x.icon} />
      {x.label}
      {#if x.badge}<b class="badge">{x.badge}</b>{/if}
    </button>
  {/each}
</div>
<div class="panel-body" id="{id}-panel" role="tabpanel" aria-labelledby="{id}-tab-{value}" tabindex="0">{@render children()}</div>

<style>
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--line);
  }
  button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
  }
  .badge {
    min-width: 1.5em;
    border-radius: 1em;
    background: var(--attack);
    color: #fff;
    font-size: 0.85em;
    text-align: center;
  }
  /* The only thing that scrolls; its bar keeps clear of the content. */
  .panel-body {
    flex: 1;
    min-height: 0;
    padding: 0 14px 4px 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
  }
  @media (max-width: 520px) {
    button {
      padding: 7px 9px;
    }
    .tabs :global(.icon) {
      display: none;
    }
    .panel-body {
      padding-right: 12px;
    }
  }
</style>

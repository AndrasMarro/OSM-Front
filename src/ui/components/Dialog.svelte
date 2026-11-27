<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let { open, title, onclose, wide = false, children }: { open: boolean; title: string; onclose: () => void; wide?: boolean; children: Snippet } = $props();
  let el: HTMLDialogElement;
  $effect(() => {
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  });
</script>

<!-- A click on the backdrop (the dialog element itself, outside its content) closes it. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={el} class="ui-dialog" class:wide {onclose} onclick={(e) => e.target === el && onclose()} aria-label={title}>
  <div class="inner">
    <header>
      <h2>{title}</h2>
      <button type="button" class="ghost icon" aria-label="Schließen" onclick={onclose}><Icon name="close" size="1.3em" /></button>
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  .ui-dialog {
    width: min(94vw, 560px);
    max-width: 96vw;
    max-height: min(92vh, 900px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 20px 60px rgb(0 0 0 / 55%);
  }
  .ui-dialog.wide {
    width: min(96vw, 1040px);
  }
  .ui-dialog::backdrop {
    background: rgb(6 9 13 / 70%);
  }
  .inner {
    padding: 18px 22px 22px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }
  h2 {
    margin: 0;
    font: 600 1.45em 'Oswald', system-ui, sans-serif;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
</style>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../../i18n';
  import Icon from './Icon.svelte';

  /** `tall`: a fixed large size; header and footer stay put and the content fills the space between. */
  let { open, title, onclose, wide = false, tall = false, footer, children }: { open: boolean; title: string; onclose: () => void; wide?: boolean; tall?: boolean; footer?: Snippet; children: Snippet } = $props();
  let el: HTMLDialogElement;
  $effect(() => {
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  });
</script>

<!-- A click on the backdrop (the dialog element itself, outside its content) closes it. The browser's `close` comes late:
     when `open` is already false, another dialog has taken over, and that one must not be closed. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={el} class="ui-dialog" class:wide class:tall onclose={() => open && onclose()} onclick={(e) => e.target === el && onclose()} aria-label={title}>
  <div class="inner">
    <header>
      <h2>{title}</h2>
      <button type="button" class="ghost icon" aria-label={t('Schließen')} onclick={onclose}><Icon name="close" size="1.3em" /></button>
    </header>
    <div class="body">{@render children()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  </div>
</dialog>

<style>
  .ui-dialog {
    width: min(94vw, 560px);
    max-width: 96vw;
    max-height: min(92vh, 900px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-l);
    background: var(--panel);
    color: var(--text);
  }
  .ui-dialog.wide {
    width: min(96vw, 1040px);
  }
  .ui-dialog.tall {
    width: min(1180px, 94vw);
    height: min(860px, 92vh);
    height: min(860px, 92dvh);
    max-height: none;
    overflow: hidden;
  }
  .tall .inner {
    display: flex;
    flex-direction: column;
    height: 100%;
    box-sizing: border-box;
    padding-bottom: 14px;
  }
  .tall .body {
    flex: 1;
    min-height: 0;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    padding-top: 12px;
    margin-top: 12px;
    border-top: 1px solid var(--line);
  }
  .ui-dialog::backdrop {
    background: rgb(14 32 39 / 75%);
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
    font-size: 1.8em;
  }
</style>

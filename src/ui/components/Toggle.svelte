<script lang="ts">
  import { t } from '../../i18n';
  /** A switchable card with a picture: on = allowed in this game. */
  let { on, art, label, disabled = false, ontoggle }: { on: boolean; art: string; label: string; disabled?: boolean; ontoggle: () => void } = $props();
</script>

<button type="button" class="toggle" class:off={!on} role="switch" aria-checked={on} {disabled} onclick={ontoggle}>
  <img src={art} alt="" width="40" height="40" />
  <span>{label}</span>
  <i class="state">{on ? t('an') : t('aus')}</i>
</button>

<style>
  .toggle {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 10px 6px 8px;
    border-radius: var(--radius);
  }
  .toggle span {
    font-size: 0.86em;
    text-align: center;
  }
  .state {
    position: absolute;
    top: 6px;
    right: 6px;
    padding: 0 6px;
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    font: 600 12px var(--font-body);
  }
  .off {
    opacity: 0.55;
  }
  .off img {
    filter: grayscale(1);
  }
  .off .state {
    background: var(--line);
    color: var(--text);
  }
</style>

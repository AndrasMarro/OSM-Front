<script lang="ts">
  import { t } from '../../i18n';
  import { actionName, bind, KEY_GROUPS, keyName, keysChanged, onKeys, resetKeys } from '../keys';

  let version = $state(0);
  $effect(() => onKeys(() => version++));
  const shown = (action: string) => (void version, keyName(action));
  const changed = $derived((void version, keysChanged()));

  /** The action whose new key is awaited. */
  let waiting = $state('');
  let said = $state('');
  /** The space bar would press the button again when it comes up. */
  let swallow = false;

  function press(e: KeyboardEvent, action: string) {
    if (waiting !== action || e.repeat || ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(e.key)) return;
    e.preventDefault(); // Escape would close the dialog
    e.stopPropagation();
    swallow = true;
    waiting = '';
    if (e.key === 'Escape') return;
    const done = bind(action, e.key);
    said = !done
      ? t('Diese Taste geht nicht. Nimm einen Buchstaben, eine Ziffer, ein Zeichen, Leertaste oder Enter.')
      : done.swapped
        ? t('Getauscht: {name} liegt jetzt auf {key}.', { name: actionName(done.swapped), key: keyName(done.swapped) })
        : '';
  }
  const release = (e: KeyboardEvent) => swallow && (e.preventDefault(), (swallow = false));
</script>

{#each KEY_GROUPS as group (group.title)}
  <h4>{group.title}</h4>
  <div class="keys">
    {#each group.actions as action (action)}
      <button type="button" class:waiting={waiting === action} onclick={() => ((waiting = action), (said = ''))} onkeydown={(e) => press(e, action)} onkeyup={release} onblur={() => waiting === action && (waiting = '')}>
        <span>{actionName(action)}</span>
        <kbd>{waiting === action ? t('Taste drücken') : shown(action)}</kbd>
      </button>
    {/each}
  </div>
{/each}
<!-- Stays in sight: what a key did is said here, wherever in the list it was pressed. -->
<div class="foot">
  <small role="status" class:said>{said || t('Anklicken, dann die neue Taste drücken, Esc bricht ab. Gilt sofort und nur auf diesem Gerät. Pfeiltasten und Esc sind fest.')}</small>
  <button type="button" disabled={!changed} onclick={() => (resetKeys(), (said = ''))}>{t('Zurücksetzen')}</button>
</div>

<style>
  h4 {
    margin: 14px 0 6px;
    color: var(--muted);
    font-size: 0.95em;
  }
  h4:first-child {
    margin-top: 0;
  }
  .keys {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 6px;
  }
  .keys button {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    min-height: 40px;
    padding: 5px 8px 5px 12px;
    text-align: left;
  }
  kbd {
    flex: none;
    min-width: 1.3em;
    text-align: center;
  }
  .waiting {
    border-color: var(--gold);
  }
  .waiting kbd {
    border-color: var(--gold);
    color: var(--gold);
  }
  .foot {
    position: sticky;
    bottom: 0;
    margin-top: 12px;
    padding: 10px 0;
    border-top: 1px solid var(--line);
    background: var(--panel);
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }
  .foot button {
    flex: none;
  }
  small {
    min-height: 4.2em;
    color: var(--muted);
  }
  .said {
    color: var(--gold);
  }
</style>

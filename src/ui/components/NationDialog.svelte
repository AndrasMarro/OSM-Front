<script lang="ts">
  import { doctrineRegistry, sanitizeNation, type Flag } from '../../core/nation';
  import { applyPreset, type NationPreset } from '../../core/nation-presets';
  import { DOCTRINE_ICON } from '../icons';
  import { actions, ui } from '../store.svelte';
  import ColorPicker from './ColorPicker.svelte';
  import Dialog from './Dialog.svelte';
  import DoctrineDialog from './DoctrineDialog.svelte';
  import FlagDesigner from './FlagDesigner.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  const n = $derived(ui.nation);
  const update = (patch: object) => actions.setNation(sanitizeNation({ ...$state.snapshot(ui.nation), ...patch }));
  const setFlag = (flag: Flag) => update({ flag });
  const usePreset = (p: NationPreset) => actions.setNation(applyPreset(p, $state.snapshot(ui.nation)));
  const doctrine = $derived(doctrineRegistry.get(n.doctrine));
  let choosing = $state(false);
</script>

<Dialog open={ui.dialog === 'nation'} title="Deine Nation" tall onclose={() => (ui.dialog = null)}>
  <div class="layout">
    <section class="identity">
      <div class="preview" style:--nation={n.primary}>
        <FlagView flag={n.flag} width={180} title="Deine Flagge" />
        <strong>{n.name}</strong>
        <span>Herrscher: {n.ruler}</span>
      </div>
      <label>Nation <input value={n.name} maxlength="48" oninput={(e) => update({ name: e.currentTarget.value })} /></label>
      <label>Herrscher <input value={n.ruler} maxlength="48" oninput={(e) => update({ ruler: e.currentTarget.value })} /></label>
      <div class="pair">
        <ColorPicker label="Gebietsfarbe" bind:value={() => n.primary, (primary) => update({ primary })} />
        <ColorPicker label="Grenzfarbe" bind:value={() => n.secondary, (secondary) => update({ secondary })} />
      </div>
      <div class="field">
        <span>Doktrin</span>
        <button type="button" class="doctrine" aria-haspopup="dialog" aria-label="Doktrin wählen, gewählt: {doctrine?.name}" onclick={() => (choosing = true)}>
          <Icon name={DOCTRINE_ICON[n.doctrine] ?? 'flag'} size="2em" />
          <span class="text"><strong>{doctrine?.name}</strong><small>{doctrine?.text}</small></span>
          <Icon name="arrow_forward" />
        </button>
      </div>
    </section>
    <section class="flags">
      <FlagDesigner flag={n.flag} onchange={setFlag} onpreset={usePreset} />
    </section>
  </div>
  {#snippet footer()}
    <button type="button" class="primary done" onclick={() => (ui.dialog = null)}><Icon name="check" /> Fertig</button>
  {/snippet}
</Dialog>
<DoctrineDialog
  open={choosing && ui.dialog === 'nation'}
  value={n.doctrine}
  onpick={(id) => {
    update({ doctrine: id });
    choosing = false;
  }}
  onclose={() => (choosing = false)}
/>

<style>
  .layout {
    display: grid;
    grid-template-columns: 300px minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 20px;
    height: 100%;
  }
  section {
    min-width: 0;
    min-height: 0;
  }
  .identity {
    display: flex;
    flex-direction: column;
    gap: 10px;
    /* Only on a window too low for it; at the usual sizes everything fits. */
    overflow-y: auto;
  }
  .identity > * {
    flex: none;
  }
  .preview {
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 14px;
    border-radius: var(--radius);
    background: var(--bg);
    border-bottom: 4px solid var(--nation);
  }
  .preview strong {
    margin-top: 6px;
    font-size: 1.2em;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .preview span {
    color: var(--muted);
  }
  label,
  .field {
    display: grid;
    gap: 4px;
    color: var(--muted);
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .doctrine {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    text-align: left;
    color: var(--text);
  }
  .doctrine .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }
  .doctrine small {
    color: var(--muted);
  }
  .done {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px 28px;
  }
  @media (max-width: 760px) {
    /* One column, one scrollbar. */
    .layout {
      display: block;
      overflow-y: auto;
    }
    .identity {
      margin-bottom: 16px;
      overflow: visible;
    }
  }
</style>

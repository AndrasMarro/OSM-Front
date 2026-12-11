<script lang="ts">
  import { doctrineRegistry, sanitizeNation, type Flag } from '../../core/nation';
  import { applyPreset, type NationPreset } from '../../core/nation-presets';
  import { actions, ui } from '../store.svelte';
  import ColorPicker from './ColorPicker.svelte';
  import Dialog from './Dialog.svelte';
  import FlagDesigner from './FlagDesigner.svelte';
  import FlagView from './FlagView.svelte';

  const n = $derived(ui.nation);
  const update = (patch: object) => actions.setNation(sanitizeNation({ ...$state.snapshot(ui.nation), ...patch }));
  const setFlag = (flag: Flag) => update({ flag });
  const usePreset = (p: NationPreset) => actions.setNation(applyPreset(p, $state.snapshot(ui.nation)));
</script>

<Dialog open={ui.dialog === 'nation'} title="Deine Nation" wide onclose={() => (ui.dialog = null)}>
  <div class="layout">
    <section class="identity">
      <div class="preview" style:--nation={n.primary} style:--border={n.secondary}>
        <FlagView flag={n.flag} width={210} title="Deine Flagge" />
        <strong>{n.name}</strong>
        <span>Herrscher: {n.ruler}</span>
      </div>
      <label>Nation <input value={n.name} maxlength="40" oninput={(e) => update({ name: e.currentTarget.value })} /></label>
      <label>Herrscher <input value={n.ruler} maxlength="40" oninput={(e) => update({ ruler: e.currentTarget.value })} /></label>
      <div class="pair">
        <ColorPicker label="Gebietsfarbe" bind:value={() => n.primary, (primary) => update({ primary })} />
        <ColorPicker label="Grenzfarbe" bind:value={() => n.secondary, (secondary) => update({ secondary })} />
      </div>
      <fieldset>
        <legend>Doktrin</legend>
        {#each doctrineRegistry.list() as d (d.id)}
          <label class="doctrine" class:on={n.doctrine === d.id}>
            <input type="radio" name="doctrine" value={d.id} checked={n.doctrine === d.id} onchange={() => update({ doctrine: d.id })} />
            <strong>{d.name}</strong>
            <small>{d.text}</small>
          </label>
        {/each}
      </fieldset>
    </section>
    <section>
      <FlagDesigner flag={n.flag} onchange={setFlag} onpreset={usePreset} />
    </section>
  </div>
  <div class="actions">
    <button type="button" class="primary" onclick={() => (ui.dialog = null)}>Fertig</button>
  </div>
</Dialog>

<style>
  .layout {
    display: grid;
    grid-template-columns: 300px minmax(0, 1fr);
    gap: 20px;
    align-items: start;
  }
  .identity {
    display: grid;
    gap: 10px;
  }
  .preview {
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 16px;
    border-radius: 12px;
    background: linear-gradient(160deg, color-mix(in srgb, var(--nation) 35%, var(--bg)), var(--bg));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--border) 25%, transparent);
  }
  .preview strong {
    margin-top: 8px;
    font-size: 1.2em;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .preview span {
    color: var(--muted);
  }
  label {
    display: grid;
    gap: 4px;
    color: var(--muted);
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  fieldset {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    grid-column: 1 / -1;
    margin-bottom: 6px;
    color: var(--muted);
  }
  .doctrine {
    position: relative;
    gap: 2px;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    color: var(--text);
    cursor: pointer;
  }
  .doctrine input {
    position: absolute;
    opacity: 0;
  }
  .doctrine:has(input:focus-visible) {
    outline: 2px solid var(--accent);
  }
  .doctrine small {
    color: var(--muted);
    font-size: 0.82em;
  }
  .doctrine.on {
    border-color: var(--accent);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 16px;
  }
  @media (max-width: 760px) {
    .layout {
      grid-template-columns: 1fr;
    }
  }
</style>

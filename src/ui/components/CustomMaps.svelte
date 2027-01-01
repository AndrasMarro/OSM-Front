<script lang="ts">
  import { packFromBBox } from '../../core/maps/custom';
  import type { BBox } from '../../core/maps/types';
  import { t, tn } from '../../i18n';
  import { MAX_FILE_BYTES } from '../custom-maps';
  import { actions, locked, picker, ui } from '../store.svelte';
  import Icon from './Icon.svelte';

  const editable = $derived(ui.mapId.startsWith('custom-edit-') && ui.maps.some((p) => p.id === ui.mapId));
  let name = $state(tn('Meine Karte'));
  let box = $state<BBox>([5, 45, 17, 55]);
  let width = $state(768);
  let tribes = $state(120);

  const create = (e: SubmitEvent) => {
    e.preventDefault();
    actions.addMap(packFromBBox(name.trim(), $state.snapshot(box) as BBox, width, tribes));
  };
  const pick = () => {
    ui.picking = true;
    // App shows "Ausschnitt übernehmen" while the menu steps aside; it hands the view back here.
    picker.done = (b) => (box = b);
  };
  const importFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return void (ui.status = t('Die Datei ist zu groß für eine Karte.'));
    try {
      actions.addMap(JSON.parse(await file.text()));
    } catch {
      ui.status = t('Die Datei enthält kein gültiges JSON.');
    }
  };
</script>

<div class="editor-row">
  <button type="button" class="primary" disabled={locked()} onclick={() => (ui.editor = '')}><Icon name="brush" /> {t('Karte erstellen')}</button>
  {#if editable}<button type="button" disabled={locked()} onclick={() => (ui.editor = ui.mapId)}><Icon name="edit" /> {t('Bearbeiten')}</button>{/if}
</div>
<details class="custom">
  <summary><Icon name="add" /> {t('Neue Karte anlegen oder importieren')}</summary>
  <form onsubmit={create}>
    <label class="wide">{t('Name')} <input bind:value={name} required maxlength="40" /></label>
    <fieldset>
      <legend>{t('Ausschnitt in Grad')} <button type="button" class="link" onclick={pick}>{t('auf der Karte wählen')}</button></legend>
      <label>{t('West')} <input type="number" step="any" min="-180" max="180" bind:value={box[0]} required /></label>
      <label>{t('Süd')} <input type="number" step="any" min="-85" max="85" bind:value={box[1]} required /></label>
      <label>{t('Ost')} <input type="number" step="any" min="-180" max="180" bind:value={box[2]} required /></label>
      <label>{t('Nord')} <input type="number" step="any" min="-85" max="85" bind:value={box[3]} required /></label>
    </fieldset>
    <label>{t('Auflösung')}
      <select bind:value={width}>
        <option value={512}>{t('{n} Zellen breit', { n: 512 })}</option>
        <option value={768}>{t('{n} Zellen breit', { n: 768 })}</option>
        <option value={1024}>{t('{n} Zellen breit', { n: 1024 })}</option>
      </select>
    </label>
    <label>{t('Zufällige Stämme')} <input type="number" min="0" max="300" bind:value={tribes} required /></label>
    <div class="buttons">
      <button type="submit" class="primary">{t('Karte anlegen')}</button>
      <label class="file">{t('JSON importieren')} <input type="file" accept="application/json,.json" onchange={importFile} /></label>
      <button type="button" class="danger" onclick={() => actions.clearMaps()}>{t('Eigene Karten löschen')}</button>
    </div>
  </form>
</details>

<style>
  .editor-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }
  .custom {
    margin-top: 8px;
    border: 1px dashed var(--line);
    border-radius: var(--radius-l);
  }
  summary {
    padding: 10px 12px;
    cursor: pointer;
    color: var(--muted);
  }
  form {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding: 0 12px 12px;
  }
  label {
    display: grid;
    gap: 3px;
    color: var(--muted);
  }
  .wide,
  fieldset,
  .buttons {
    grid-column: 1 / -1;
  }
  fieldset {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    min-width: 0;
    gap: 6px;
    margin: 0;
    padding: 6px 10px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }
  legend {
    color: var(--muted);
  }
  .link {
    margin-left: 6px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .file {
    position: relative;
    display: grid;
    place-items: center;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    color: var(--text);
    cursor: pointer;
  }
  .file input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }
</style>

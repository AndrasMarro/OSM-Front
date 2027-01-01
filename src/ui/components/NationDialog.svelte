<script lang="ts">
  import { doctrineRegistry, MAX_NAME, sanitizeNation, type Flag } from '../../core/nation';
  import { applyPreset, NATION_PRESETS, type NationPreset } from '../../core/nation-presets';
  import { t, tn } from '../../i18n';
  import { DOCTRINE_ICON } from '../icons';
  import { doctrineOpen, FREE_COLORS, owns, SHOP_ITEMS, shopItem } from '../shop';
  import { actions, openShop, ui } from '../store.svelte';
  import ColorPicker, { type ColorSet } from './ColorPicker.svelte';
  import Dialog from './Dialog.svelte';
  import DoctrineDialog from './DoctrineDialog.svelte';
  import FlagDesigner from './FlagDesigner.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  const n = $derived(ui.nation);
  const update = (patch: object) => actions.setNation(sanitizeNation({ ...$state.snapshot(ui.nation), ...patch }));
  const setFlag = (flag: Flag) => update({ flag });
  // A nation from the library brings its doctrine along, unless the player has not unlocked that one.
  const usePreset = (p: NationPreset) => {
    const next = applyPreset(p, $state.snapshot(ui.nation));
    actions.setNation(doctrineOpen(next.doctrine, ui.owned) ? next : { ...next, doctrine: ui.nation.doctrine });
  };
  const doctrine = $derived(doctrineRegistry.get(n.doctrine));
  let choosing = $state(false);

  // The colours of the own flag and the one in use are always free; sets from the shop come below the basic ones.
  const sets = $derived.by((): ColorSet[] => {
    const p = NATION_PRESETS.find((x) => x.id === n.flag.preset);
    const base = [...new Set([...(p ? [p.primary, p.secondary] : n.flag.colors), n.primary, n.secondary, ...FREE_COLORS].map((c) => c.toLowerCase()))];
    const shop = SHOP_ITEMS.filter((i) => i.kind === 'colors' && i.colors);
    return [{ name: t('Grundfarben und Flagge'), colors: base }, ...shop.map((i) => ({ name: t(i.name), colors: i.colors!, ...(owns(i.id, ui.owned) ? {} : { price: i.price }) }))];
  });
  const free = $derived(owns('colors-free', ui.owned) ? undefined : shopItem('colors-free')!.price);
</script>

<Dialog open={ui.dialog === 'nation'} title={t('Deine Nation')} tall onclose={() => (ui.dialog = null)}>
  <div class="layout">
    <section class="identity">
      <div class="preview" style:--nation={n.primary}>
        <FlagView flag={n.flag} width={180} title={t('Deine Flagge')} />
        <strong>{tn(n.name)}</strong>
        <span>{t('Herrscher')}: {tn(n.ruler)}</span>
      </div>
      <label>{t('Nation')} <input value={tn(n.name)} maxlength={MAX_NAME} oninput={(e) => e.currentTarget.value.trim() && update({ name: e.currentTarget.value })} onblur={(e) => (e.currentTarget.value = tn(n.name))} /></label>
      <label>{t('Herrscher')} <input value={tn(n.ruler)} maxlength={MAX_NAME} oninput={(e) => e.currentTarget.value.trim() && update({ ruler: e.currentTarget.value })} onblur={(e) => (e.currentTarget.value = tn(n.ruler))} /></label>
      <div class="pair">
        <ColorPicker label={t('Gebietsfarbe')} {sets} {free} onlocked={() => openShop('colors')} bind:value={() => n.primary, (primary) => update({ primary })} />
        <ColorPicker label={t('Grenzfarbe')} {sets} {free} onlocked={() => openShop('colors')} bind:value={() => n.secondary, (secondary) => update({ secondary })} />
      </div>
      <div class="field">
        <span>{t('Doktrin')}</span>
        <button type="button" class="doctrine" aria-haspopup="dialog" aria-label="{t('Doktrin wählen')}: {tn(doctrine?.name ?? '')}" onclick={() => (choosing = true)}>
          <Icon name={DOCTRINE_ICON[n.doctrine] ?? 'flag'} size="2em" />
          <span class="text"><strong>{tn(doctrine?.name ?? '')}</strong><small>{tn(doctrine?.text ?? '')}</small></span>
          <Icon name="arrow_forward" />
        </button>
      </div>
    </section>
    <section class="flags">
      <FlagDesigner flag={n.flag} onchange={setFlag} onpreset={usePreset} />
    </section>
  </div>
  {#snippet footer()}
    <button type="button" class="primary done" onclick={() => (ui.dialog = null)}><Icon name="check" /> {t('Fertig')}</button>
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

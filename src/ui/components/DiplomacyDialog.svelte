<script lang="ts">
  import type { Treaty } from '../../core/diplomacy';
  import { t } from '../../i18n';
  import { keyName } from '../keys';
  import { actions, ui, type DiplomacyView } from '../store.svelte';
  import Dialog from './Dialog.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  /** Every nation with what stands between it and the player, and the treaties to offer it in one click. */
  const TREATIES: { kind: Treaty; icon: string; label: string }[] = [
    { kind: 'NonAggressionPact', icon: 'shield_with_heart', label: t('Pakt') },
    { kind: 'Alliance', icon: 'handshake', label: t('Bündnis') },
    { kind: 'TradeAgreement', icon: 'balance', label: t('Handel') },
  ];
  const open = $derived(ui.dialog === 'diplomacy');
  const groups = $derived(
    [
      { title: t('Abkommen mit dir'), rows: ui.diplomacy.filter((r) => r.group === 'treaty') },
      { title: t('Nachbarn'), rows: ui.diplomacy.filter((r) => r.group === 'near') },
      { title: t('Weitere Nationen'), rows: ui.diplomacy.filter((r) => r.group === 'far') },
    ].filter((g) => g.rows.length),
  );
  const hint = (r: DiplomacyView, kind: Treaty) => (r.has[kind] ? t('gilt') : r.would[kind] === undefined ? t('entscheidet selbst') : r.would[kind] ? t('würde annehmen') : t('würde ablehnen'));
</script>

<Dialog {open} title={t('Diplomatie')} wide onclose={() => (ui.dialog = null)}>
  <p class="intro">{t('Biete Nachbarn einen Pakt oder ein Bündnis an, damit sie dich nicht angreifen. Goldene Knöpfe nimmt die Nation sofort an. Lehnt sie ab, hebt ein Goldgeschenk die Beziehung.')}</p>
  {#if !groups.length}<p>{t('Wähle zuerst dein Startgebiet.')}</p>{/if}
  {#each groups as g (g.title)}
    <h3>{g.title}</h3>
    <ul>
      {#each g.rows as r (r.id)}
        <li>
          {#if r.flag}<FlagView flag={r.flag} width={36} />{:else}<span class="icon">{r.icon}</span>{/if}
          <div class="who">
            <strong>{r.name}</strong>
            <span>{r.reply || r.status}</span>
          </div>
          <div class="acts">
            {#each TREATIES as x (x.kind)}
              <button type="button" class:good={r.would[x.kind]} class:has={r.has[x.kind]} disabled={r.has[x.kind]} title="{x.label}: {hint(r, x.kind)}" aria-label="{x.label} – {r.name}: {hint(r, x.kind)}" onclick={() => actions.propose(r.id, x.kind)}>
                <Icon name={r.has[x.kind] ? 'check' : x.icon} /> <span>{x.label}</span>
              </button>
            {/each}
            <button type="button" disabled={!r.gift} title={t('100 Gold schenken: hebt die Beziehung')} aria-label="{t('100 Gold schenken: hebt die Beziehung')} – {r.name}" onclick={() => actions.gift(r.id)}><Icon name="paid" /> <span>100</span></button>
          </div>
        </li>
      {/each}
    </ul>
  {/each}
  <p class="key">{t('Taste {key} · auch per Rechtsklick auf ein Land', { key: keyName('diplomacy') })}</p>
</Dialog>

<style>
  .intro,
  .key {
    margin: 0 0 8px;
    color: var(--muted);
  }
  .key {
    margin: 14px 0 0;
  }
  h3 {
    margin: 14px 0 6px;
  }
  ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }
  .icon {
    width: 36px;
    text-align: center;
  }
  .who {
    flex: 1 1 200px;
    min-width: 0;
  }
  .who strong,
  .who span {
    display: block;
  }
  .who span {
    color: var(--muted);
    font-size: 0.9em;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  @media (max-width: 480px) {
    .acts {
      gap: 4px;
    }
    .acts button {
      padding: 6px !important;
      font-size: 0.9em;
    }
  }
  .acts button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 10px;
  }
  /* Gold and the words in the title, never red against green. */
  .acts .good {
    border-color: var(--gold);
    color: var(--gold);
  }
  .acts .has {
    opacity: 1;
    border-color: transparent;
    background: transparent;
  }
</style>

<!-- The distancing statement: shown with the flag of 1933–1945, with the map of 1942 and in the dialog of the title screen. -->
<script lang="ts">
  import { t } from '../../i18n';
</script>

<div class="notice" role="note">
  <p>
    <strong>{t('Historischer Hinweis.')}</strong> {t('OSM-Front stellt Staaten, Grenzen und Flaggen der Geschichte dar, auch solche von Diktaturen und Unrechtsstaaten.')}
    {t('Die Hakenkreuzflagge des Deutschen Reichs (1933–1945) dient hier ausschließlich der geschichtlichen Darstellung und der künstlerischen Gestaltung eines Strategiespiels.')}
  </p>
  <p>
    {t('Wir distanzieren uns ausdrücklich vom Nationalsozialismus und von jeder Ideologie, die Menschen entrechtet, verfolgt oder ermordet.')}
    {t('Nichts in diesem Spiel verherrlicht, verharmlost oder rechtfertigt seine Verbrechen. Wer das Spiel dafür nutzen will, ist hier unerwünscht.')}
  </p>
</div>

<style>
  .notice {
    display: grid;
    gap: 8px;
    padding: 10px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg);
    line-height: 1.5;
  }
  p {
    margin: 0;
  }
</style>

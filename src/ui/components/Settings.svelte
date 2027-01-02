<script lang="ts">
  import { lang, setLang, t } from '../../i18n';
  import KeyBindings from './KeyBindings.svelte';
  import { getMusic, getTrack, getVolume, play, setMusic, setTrack, setVolume, type TrackChoice } from '../sound';
  import { actions } from '../store.svelte';
  import { TRACK_CHOICES } from '../tracks';
  import { onVision, setVision, vision, type Vision } from '../../render/vision';

  /** What holds for the person, not for a game: language, colour vision and keys. Works without an account too. */
  const VISIONS: { id: Vision; name: string; text: string }[] = [
    { id: 'normal', name: t('Normal'), text: t('Farben wie vorgesehen') },
    { id: 'protan', name: t('Protanopie'), text: t('Rotblindheit') },
    { id: 'deutan', name: t('Deuteranopie'), text: t('Grünblindheit') },
    { id: 'tritan', name: t('Tritanopie'), text: t('Blaublindheit') },
  ];
  let volume = $state(getVolume());
  let music = $state(getMusic());
  let track = $state(getTrack());
  const percent = (v: number) => (v ? t('{n} %', { n: Math.round(v * 100) }) : t('aus'));
  let seen = $state(vision());
  onVision(() => (seen = vision()));
</script>

<fieldset>
  <legend>{t('Sprache')}</legend>
  <div class="row two">
    <label><input type="radio" name="lang" checked={lang === 'de'} onchange={() => setLang('de')} /> <strong>Deutsch</strong></label>
    <label><input type="radio" name="lang" checked={lang === 'en'} onchange={() => setLang('en')} /> <strong>English</strong></label>
  </div>
  <small>{t('Die Seite lädt dafür einmal neu.')}</small>
</fieldset>
<fieldset class="sound">
  <legend>{t('Ton')}</legend>
  <label><span>{t('Lautstärke')} <output>{percent(volume)}</output></span><input type="range" min="0" max="1" step="0.05" bind:value={volume} oninput={() => { setVolume(volume); actions.soundChanged(); }} onchange={() => play('click')} /></label>
  <label><span>{t('Musik')} <output>{percent(music)}</output></span><input type="range" min="0" max="1" step="0.05" bind:value={music} oninput={() => { setMusic(music); actions.soundChanged(); }} /></label>
  <label><span>{t('Musikstück')}</span><select bind:value={track} onchange={() => { setTrack(track as TrackChoice); actions.soundChanged(); }}>{#each TRACK_CHOICES as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select></label>
  <small>{t('Mit Konto gelten diese Einstellungen auf jedem Gerät.')}</small>
</fieldset>
<fieldset>
  <legend>{t('Farbsehen')}</legend>
  <div class="row">
    {#each VISIONS as v (v.id)}
      <label><input type="radio" name="vision" checked={seen === v.id} onchange={() => setVision(v.id)} /> <span><strong>{v.name}</strong><small>{v.text}</small></span></label>
    {/each}
  </div>
  <small>{t('Gebiete, Fronten und Warnungen bekommen Farben, die sich gut unterscheiden lassen, und zusätzliche Muster. Gilt sofort, nur auf diesem Gerät und nur für dich.')}</small>
</fieldset>
<fieldset>
  <legend>{t('Tasten')}</legend>
  <KeyBindings />
</fieldset>

<style>
  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  fieldset + fieldset {
    margin-top: 24px;
  }
  legend {
    margin-bottom: 10px;
    padding: 0;
    font: 700 1.3em var(--font-display);
  }
  .sound {
    display: grid;
    gap: 10px;
  }
  .sound label {
    display: grid;
    grid-template-columns: minmax(96px, 1fr) 2fr;
    align-items: center;
    gap: 12px;
  }
  .sound output {
    color: var(--muted);
  }
  .row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 8px;
    margin-bottom: 8px;
  }
  .two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  label {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    box-sizing: border-box;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel-2);
    cursor: pointer;
  }
  label:has(input:checked) {
    border-color: var(--paper);
  }
  label:has(:focus-visible) {
    outline: 2px solid var(--paper);
    outline-offset: 2px;
  }
  label span {
    display: grid;
  }
  small {
    color: var(--muted);
  }
</style>

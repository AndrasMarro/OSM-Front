<script lang="ts">
  import board from '../../assets/3d/board.webp';
  import cavalry from '../../assets/3d/cavalry.webp';
  import dice from '../../assets/3d/dice.webp';
  import infantry from '../../assets/3d/infantry.webp';
  import type { Difficulty } from '../../core/game';
  import { actions, currentMapId, defaultProvinces, locked, maxOptions, optionsFor, playersFor, storeProvinces, ui } from '../store.svelte';
  import Icon from './Icon.svelte';
  import MapPicker from './MapPicker.svelte';

  /**
   * Setting up the province game: one page like the lid of a board game's box - how to play, the board, the players,
   * the goal. In a room only the host decides; everybody else sees the choices as they stand.
   */
  const LEVELS: [Difficulty, string][] = [
    ['easy', 'Leicht'],
    ['normal', 'Normal'],
    ['hard', 'Schwer'],
    ['impossible', 'Unmöglich'],
  ];
  const pack = $derived(ui.maps.find((p) => p.id === currentMapId()));
  const nations = $derived(pack ? optionsFor(pack).nations : 0);
  const most = $derived(pack ? maxOptions(pack).nations : 1);
  const isLocked = $derived(locked());
  const guest = $derived(ui.room !== null && !ui.lobby?.isHost);
  const playLabel = $derived(ui.room === null ? 'Spiel starten' : ui.lobby?.isHost ? 'Spiel für alle starten' : 'Warte auf den Host');
  let choosing = $state(false);

  const save = () => {
    storeProvinces($state.snapshot(ui.prov));
    actions.settingsChanged();
  };
  const setNations = (n: number) => {
    if (!pack) return;
    ui.prov.nations[pack.id] = n;
    save();
  };
  const setVictory = (pct: number) => {
    ui.prov.victoryPct = pct;
    save();
  };
  const standard = $derived(ui.prov.victoryPct === defaultProvinces().victoryPct && (!pack || ui.prov.nations[pack.id] === undefined));
  const reset = () => {
    if (pack) delete ui.prov.nations[pack.id];
    setVictory(defaultProvinces().victoryPct);
  };
</script>

<div class="setup">
  <aside class="panel">
    <header>
      <button type="button" class="ghost back" onclick={() => (ui.screen = 'title')} aria-label="Zurück zum Hauptmenü"><Icon name="arrow_back" size="1.4em" /></button>
      <h1>Provinzen</h1>
      {#if ui.room}<span class="room">Raum {ui.room}</span>{/if}
    </header>

    <div class="content">
      <img class="lid" src={board} alt="" width="600" height="440" />
      {#if guest}<p class="note"><Icon name="info" /> Vom Host festgelegt: Karte, Gegner und Siegziel.</p>{/if}

      <h2>So wird gespielt</h2>
      <ol class="how">
        <li>
          <span class="piece" style:--art="url({infantry})"></span>
          <p><strong>Setzen</strong> Klicke auf eine eigene Provinz. Alle 30 Sekunden kommt Verstärkung.</p>
        </li>
        <li>
          <span class="die" style:background-image="url({dice})"></span>
          <p><strong>Würfeln</strong> Eigene Provinz wählen, dann die Nachbarprovinz angreifen.</p>
        </li>
        <li>
          <span class="piece" style:--art="url({cavalry})" style:--tint="#2f6fc4"></span>
          <p><strong>Halten</strong> Wer eine ganze Großregion hält, bekommt Bonustruppen.</p>
        </li>
      </ol>

      <h2>Spielbrett</h2>
      <button type="button" class="chosen" aria-expanded={choosing} onclick={() => (choosing = !choosing)}>
        <Icon name="map" size="1.5em" />
        <span><strong>{pack?.name ?? '–'}</strong>{#if pack}<small>Empfohlen für {playersFor(pack)} Spieler</small>{/if}</span>
        <em>{choosing ? 'Schließen' : 'Andere Karte'}</em>
      </button>
      {#if choosing}<div class="maps"><MapPicker cities={false} onpick={() => (choosing = false)} /></div>{/if}

      <h2>Gegner</h2>
      <label class="slider">
        <span>Computer-Nationen <output>{nations}</output></span>
        <input type="range" min="1" max={most} value={nations} disabled={isLocked} oninput={(e) => setNations(+e.currentTarget.value)} />
      </label>
      <div class="segmented" role="radiogroup" aria-label="Schwierigkeit">
        {#each LEVELS as [l, label] (l)}
          <button type="button" role="radio" aria-checked={ui.prov.difficulty === l} disabled={isLocked} onclick={() => actions.setDifficulty(l)}>{label}</button>
        {/each}
      </div>

      <h2>Siegziel</h2>
      <div class="segmented" role="radiogroup" aria-label="Siegziel">
        {#each [50, 60, 70, 80, 90, 100] as v (v)}
          <button type="button" role="radio" aria-checked={ui.prov.victoryPct === v} disabled={isLocked} onclick={() => setVictory(v)}>{v} %</button>
        {/each}
      </div>
      <p class="muted">Wer zuerst so viele Provinzen hält, gewinnt.</p>
      <button type="button" class="reset" disabled={isLocked || standard} onclick={reset}><Icon name="restart_alt" /> Standard wiederherstellen</button>
    </div>

    <footer>
      {#if ui.progress !== undefined}<progress max="1" value={ui.progress ?? undefined}></progress>{/if}
      {#if ui.status}<p class="muted" role="status">{ui.status}</p>{/if}
      <button type="button" class="primary start" disabled={isLocked || !pack} onclick={() => actions.play()}><Icon name="play_arrow" size="1.4em" /> {playLabel}</button>
    </footer>
  </aside>
</div>

<style>
  .setup {
    position: absolute;
    inset: 0;
    display: flex;
    pointer-events: none;
  }
  .panel {
    display: flex;
    flex-direction: column;
    width: var(--column);
    height: 100%;
    box-sizing: border-box;
    padding: 18px 22px 16px;
    border-right: 1px solid var(--line);
    background: var(--panel);
    pointer-events: auto;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  h1 {
    margin: 0;
    font-size: 2em;
  }
  .back {
    width: 40px;
    height: 40px;
    padding: 0;
  }
  .room {
    margin-left: auto;
    color: var(--muted);
  }
  .content {
    flex: 1;
    min-height: 0;
    padding-right: 4px;
    overflow-y: auto;
  }
  .lid {
    display: block;
    width: min(100%, 340px);
    height: auto;
    margin: 0 auto;
  }
  .note {
    display: flex;
    gap: 6px;
    color: var(--muted);
  }
  h2 {
    margin: 22px 0 8px;
    font-size: 1.4em;
  }
  .how {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 14px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .how p {
    margin: 6px 0 0;
    color: var(--muted);
  }
  .how strong {
    display: block;
    color: var(--text);
    font: 700 1.3em/1.2 var(--font-display);
  }
  .how .piece,
  .how .die {
    display: block;
    width: 64px;
    height: 64px;
  }
  /* The sheet has 14 columns and two rows; this is the attacker's five. */
  .how .die {
    background-size: 1400% 200%;
    background-position: calc(100% * 4 / 13) 0;
  }
  .chosen {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 12px 14px;
    text-align: left;
  }
  .chosen span {
    display: grid;
    flex: 1;
  }
  .chosen strong {
    font: 700 1.4em/1.15 var(--font-display);
  }
  .chosen small {
    color: var(--muted);
  }
  .chosen em {
    font-style: normal;
    border-bottom: 2px solid var(--gold);
  }
  .maps {
    margin-top: 10px;
  }
  .slider {
    display: grid;
    gap: 6px;
    margin: 0 0 12px;
  }
  .slider span {
    display: flex;
    align-items: center;
  }
  .slider output {
    margin-left: auto;
    font: 700 1.3em var(--font-display);
    font-variant-numeric: tabular-nums;
  }
  .segmented {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius);
    background: var(--bg);
  }
  .segmented button {
    flex: 1;
    padding: 9px 6px;
    border: 0;
    background: transparent;
    white-space: nowrap;
  }
  .muted {
    color: var(--muted);
  }
  .reset {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 6px 0 12px;
  }
  footer {
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }
  footer progress {
    width: 100%;
  }
  .start {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    padding: 12px;
    font: 700 1.4em var(--font-display);
  }
  @media (max-width: 420px) {
    .how {
      grid-template-columns: 1fr;
      gap: 10px;
    }
    .how li {
      display: grid;
      grid-template-columns: 56px 1fr;
      gap: 12px;
      align-items: center;
    }
    .how .piece,
    .how .die {
      width: 56px;
      height: 56px;
    }
    .how p {
      margin: 0;
    }
  }
</style>

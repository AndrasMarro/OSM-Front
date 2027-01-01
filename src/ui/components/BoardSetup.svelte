<script lang="ts">
  import cavalry from '../../assets/3d/cavalry.webp';
  import dice from '../../assets/3d/dice.webp';
  import infantry from '../../assets/3d/infantry.webp';
  import type { Difficulty } from '../../core/game';
  import { MAX_SEATS, rulerRegistry, type Temper } from '../../core/rulers';
  import { locale, t, tn } from '../../i18n';
  import { actions, boardIdentity, boardRules, currentMapId, currentRules, defaultProvinces, locked, playersFor, storeProvinces, ui } from '../store.svelte';
  import Icon from './Icon.svelte';
  import MapPicker from './MapPicker.svelte';
  import SetupHeader from './SetupHeader.svelte';

  /**
   * Setting up the province game: one page like the lid of a board game's box - how it is played, who plays, the board,
   * the rules. In a room only the host decides; everybody else sees the choices as they stand and picks a ruler.
   */
  const LEVELS: [Difficulty, string][] = [
    ['easy', tn('Leicht')],
    ['normal', tn('Normal')],
    ['hard', tn('Schwer')],
    ['impossible', tn('Unmöglich')],
  ];
  const TEMPERS: [Temper, string][] = [
    ['calm', t('Ruhig')],
    ['balanced', t('Ausgewogen')],
    ['fierce', t('Angriffslustig')],
  ];
  const temperName = (temper: Temper) => TEMPERS.find(([id]) => id === temper)![1];
  const rulers = rulerRegistry.list().toSorted((a, b) => tn(a.name).localeCompare(tn(b.name), locale));

  const pack = $derived(ui.maps.find((p) => p.id === currentMapId()));
  const isLocked = $derived(locked());
  const guest = $derived(ui.room !== null && !ui.lobby?.isHost);
  // As it will be played: in a room a turn always has a limit.
  const rules = $derived(boardRules(currentRules()));
  const me = $derived(boardIdentity());
  const playLabel = $derived(ui.room === null ? t('Provinzen starten') : ui.lobby?.isHost ? t('Provinzen für alle starten') : t('Warte auf den Host'));
  let choosing = $state(false);

  const save = () => {
    storeProvinces($state.snapshot(ui.prov));
    actions.settingsChanged();
  };
  const set = (patch: Partial<typeof ui.prov>) => {
    Object.assign(ui.prov, patch);
    save();
  };
  /** A ruler sits at the board once: whoever is picked twice leaves the other seat to chance. */
  const seat = (i: number, ruler: string) => {
    for (const s of ui.prov.rulers) if (s.ruler === ruler) s.ruler = '';
    ui.prov.rulers[i].ruler = ruler;
    save();
  };
  const setTemper = (i: number, temper: string) => {
    if (temper) ui.prov.rulers[i].temper = temper as Temper;
    else delete ui.prov.rulers[i].temper;
    save();
  };
  const play = (id: string) => {
    for (const s of ui.prov.rulers) if (id && s.ruler === id) s.ruler = '';
    set({ me: id });
  };
  const { map: _map, difficulty: _difficulty, me: _me, ...standardRules } = defaultProvinces();
  const isStandard = $derived(Object.entries(standardRules).every(([k, v]) => JSON.stringify(ui.prov[k as keyof typeof standardRules]) === JSON.stringify(v)));
</script>

{#snippet choice(label: string, options: [value: string | number, text: string][], value: string | number, pick: (v: never) => void)}
  <div class="segmented" role="radiogroup" aria-label={label}>
    {#each options as [v, text] (v)}
      <button type="button" role="radio" aria-checked={value === v} disabled={isLocked} onclick={() => pick(v as never)}>{text}</button>
    {/each}
  </div>
{/snippet}

<div class="setup">
  <aside class="panel">
    <SetupHeader />

    <div class="content">
      {#if guest}<p class="note"><Icon name="info" /> {t('Spielart, Gegner, Brett und Regeln legt der Host fest. Deinen Herrscher wählst du selbst.')}</p>{/if}

      <h2>{t('Spielart')}</h2>
      <div class="styles" role="radiogroup" aria-label={t('Spielart')}>
        <button type="button" role="radio" aria-checked={!rules.turns} disabled={isLocked} onclick={() => set({ turns: false })}>
          <strong><Icon name="bolt" /> {t('Echtzeit')}</strong><small>{t('Alle spielen gleichzeitig, Verstärkung kommt nach der Uhr.')}</small>
        </button>
        <button type="button" role="radio" aria-checked={rules.turns} disabled={isLocked} onclick={() => set({ turns: true })}>
          <strong><Icon name="casino" /> {t('Klassisch')}</strong><small>{t('Zug um Zug wie am Tisch: setzen, angreifen, verschieben.')}</small>
        </button>
      </div>
      {#if rules.turns}
        <h3>{t('Bedenkzeit je Zug')}</h3>
        {@render choice(t('Bedenkzeit je Zug'), [...(ui.room === null ? [[0, t('Ohne')] as [number, string]] : []), [60, '1 min'], [90, '1½ min'], [120, '2 min'], [180, '3 min']], rules.turnSeconds, (v) => set({ turnSeconds: v }))}
      {:else}
        <h3>{t('Verstärkung alle')}</h3>
        {@render choice(t('Verstärkung alle'), [[15, '15 s'], [30, '30 s'], [45, '45 s'], [60, '60 s'], [90, '90 s']], rules.roundSeconds, (v) => set({ roundSeconds: v }))}
      {/if}
      <ol class="how">
        <li><span class="piece" style:--art="url({infantry})"></span><p><strong>{t('Setzen')}</strong> {rules.turns ? t('Jeder Zug beginnt mit Verstärkung.') : t('Alle {n} Sekunden kommt Verstärkung.', { n: rules.roundSeconds })}</p></li>
        <li><span class="die" style:background-image="url({dice})"></span><p><strong>{t('Würfeln')}</strong> {t('Eigene Provinz wählen, Nachbarn angreifen.')}</p></li>
        <li><span class="piece" style:--art="url({cavalry})" style:--tint="#2f6fc4"></span><p><strong>{t('Halten')}</strong> {t('Eine ganze Großregion bringt Bonustruppen.')}</p></li>
      </ol>

      <h2>{t('Du spielst als')}</h2>
      <div class="seat">
        <i class="token" style:background={me.color} aria-hidden="true"></i>
        <select aria-label={t('Dein Herrscher')} value={ui.prov.me} disabled={ui.busy} onchange={(e) => play(e.currentTarget.value)}>
          <option value="">{ui.prov.me ? t('Eigener Name') : t('{name} (eigener Name)', { name: tn(me.name) })}</option>
          {#each rulers as r (r.id)}<option value={r.id}>{tn(r.name)}</option>{/each}
        </select>
        <button type="button" disabled={ui.busy} onclick={() => ((ui.prov.me = ''), storeProvinces($state.snapshot(ui.prov)), (ui.dialog = 'nation'))}><Icon name="edit" /> {t('Name und Farbe')}</button>
      </div>

      <h2>{t('Gegner')} <output>{rules.rulers.length}</output></h2>
      <ul class="seats">
        {#each rules.rulers as s, i (i)}
          {@const r = rulerRegistry.get(s.ruler)}
          <li class="seat">
            <i class="token" class:random={!r} style:background={r?.color} aria-hidden="true">{r ? '' : '?'}</i>
            <select aria-label={t('Gegner {n}', { n: i + 1 })} value={s.ruler} disabled={isLocked} onchange={(e) => seat(i, e.currentTarget.value)}>
              <option value="">{t('Zufälliger Herrscher')}</option>
              {#each rulers.filter((o) => o.id !== ui.prov.me) as o (o.id)}<option value={o.id}>{tn(o.name)}</option>{/each}
            </select>
            <select aria-label={t('Wesen von Gegner {n}', { n: i + 1 })} value={s.temper ?? ''} disabled={isLocked} onchange={(e) => setTemper(i, e.currentTarget.value)}>
              <option value="">{r ? t('{temper} (typisch)', { temper: temperName(r.temper) }) : t('Typisches Wesen')}</option>
              {#each TEMPERS as [id, text] (id)}<option value={id}>{text}</option>{/each}
            </select>
            <button type="button" class="ghost icon" aria-label={t('Gegner {n} entfernen', { n: i + 1 })} title={t('Entfernen')} disabled={isLocked || (ui.room === null && rules.rulers.length < 2)} onclick={() => set({ rulers: ui.prov.rulers.filter((_, k) => k !== i) })}><Icon name="close" /></button>
          </li>
        {/each}
      </ul>
      <button type="button" class="add" disabled={isLocked || rules.rulers.length >= MAX_SEATS} onclick={() => set({ rulers: [...ui.prov.rulers, { ruler: '' }] })}><Icon name="add" /> {t('Gegner hinzufügen')}</button>
      <h3>{t('Schwierigkeit')}</h3>
      {@render choice(t('Schwierigkeit'), LEVELS, ui.prov.difficulty, (v) => actions.setDifficulty(v))}

      <h2>{t('Spielbrett')}</h2>
      <button type="button" class="chosen" aria-expanded={choosing} onclick={() => (choosing = !choosing)}>
        <Icon name="map" size="1.5em" />
        <span><strong>{pack ? tn(pack.name) : '–'}</strong>{#if pack}<small>{t('Empfohlen für {players} Spieler', { players: playersFor(pack) })}</small>{/if}</span>
        <em>{choosing ? t('Schließen') : t('Andere Karte')}</em>
      </button>
      {#if choosing}<div class="maps"><MapPicker cities={false} onpick={() => (choosing = false)} /></div>{/if}

      <h2>{t('Regeln')}</h2>
      <h3>{t('Siegziel: Anteil aller Provinzen')}</h3>
      {@render choice(t('Siegziel'), [50, 60, 70, 80, 90, 100].map((v): [number, string] => [v, t('{n} %', { n: v })]), rules.victoryPct, (v) => set({ victoryPct: v }))}
      <h3>{t('Truppen am Start')}</h3>
      {@render choice(t('Truppen am Start'), [3, 5, 8, 12, 20].map((v): [number, string] => [v, `${v}`]), rules.startTroops, (v) => set({ startTroops: v }))}
      <h3>{t('Besatzung freier Provinzen')}</h3>
      {@render choice(t('Besatzung freier Provinzen'), [['weak', t('Schwach (1)')], ['normal', t('Normal (1–3)')], ['strong', t('Stark (2–5)')]], rules.garrison, (v) => set({ garrison: v }))}
      <button type="button" class="reset" disabled={isLocked || isStandard} onclick={() => set(standardRules)}><Icon name="restart_alt" /> {t('Standard wiederherstellen')}</button>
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
    padding: 18px 24px 16px;
    border-width: 0 1px 0 0;
    border-radius: 0;
    background: var(--panel);
    pointer-events: auto;
  }
  .content {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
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
    margin: 16px 0 0;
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
  h3 {
    margin: 14px 0 6px;
    color: var(--muted);
    font: inherit;
  }
  .styles {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .styles button {
    display: grid;
    align-content: start;
    gap: 4px;
    padding: 10px 12px;
    text-align: left;
  }
  .styles strong {
    font: 700 1.35em/1.2 var(--font-display);
  }
  .styles small {
    line-height: 1.35;
  }
  .styles button:not([aria-checked='true']) small {
    color: var(--muted);
  }
  .seats {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .seat {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .seat select {
    flex: 1 1 0;
    min-width: 0;
    min-height: 40px;
    box-sizing: border-box;
    padding: 6px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg);
    color: var(--text);
    font: inherit;
  }
  .token {
    display: grid;
    flex: none;
    place-items: center;
    width: 26px;
    height: 26px;
    box-sizing: border-box;
    border: 2px solid var(--paper);
    border-radius: 50%;
    font-style: normal;
    font-weight: 700;
  }
  .token.random {
    border-style: dashed;
    border-color: var(--muted);
    color: var(--muted);
  }
  .add {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
  }
  h2 output {
    color: var(--muted);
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
    margin: 14px 0 12px;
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
    .seat {
      flex-wrap: wrap;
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

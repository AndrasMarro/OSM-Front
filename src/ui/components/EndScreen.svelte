<script lang="ts">
  import { onMount } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import defeat from '../../assets/3d/defeat.webp';
  import victory from '../../assets/3d/victory.webp';
  import { vision } from '../../render/vision';
  import { locale, t, tn } from '../../i18n';
  import * as account from '../../net/account';
  import { achievement } from '../achievements';
  import { QUESTS, questText } from '../quests';
  import { actions, ui, type GameEnd } from '../store.svelte';
  import Collect from './Collect.svelte';
  import FlagView from './FlagView.svelte';
  import Icon from './Icon.svelte';

  /** The full-screen end of a game: trophy, figures and how the land changed hands. */
  let { end }: { end: GameEnd } = $props();

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const waiting = $derived(end.control === 'guest' && end.paused);

  // What the game earned arrives after the screen is up.
  const reward = $derived(ui.reward);
  const earned = $derived(reward && reward !== 'pending' && !('guest' in reward) ? reward : null);
  /** What the game completed waits here to be collected; a database from before has paid it already. */
  const prizes = $derived([
    ...(earned?.quests ?? []).flatMap((id) => {
      const q = ui.quests?.quests.find((x) => x.id === id);
      return q ? [{ id, icon: QUESTS[id]?.icon ?? 'task_alt', name: questText(q), text: q.period === 'day' ? t('Aufgabe des Tages') : t('Aufgabe der Woche'), gold: q.reward, waits: q.claimed === false }] : [];
    }),
    ...(earned?.achievements ?? []).flatMap((id) => {
      const a = achievement(id);
      return a ? [{ id, icon: a.icon, name: t(a.name), text: t(a.description), gold: a.coins, waits: ui.earned.some((e) => e.id === id && !e.claimed_at) }] : [];
    }),
  ]);
  const waits = $derived(prizes.filter((p) => p.waits));
  const collected = $derived(ui.profile?.gift === undefined ? 0 : prizes.reduce((sum, p) => sum + (p.waits ? 0 : p.gold), 0));
  const coins = new Tween(0, { duration: still ? 0 : 900, easing: cubicOut });
  $effect(() => void (coins.target = earned ? earned.coins + earned.bonus + collected : 0));

  let dialog: HTMLDialogElement;
  let confetti = $state<HTMLCanvasElement>();
  /** How far the figures have counted up, 0..1. */
  let counted = $state(still ? 1 : 0);
  const shown = (v: number | string) => (typeof v === 'number' ? (Number.isInteger(v) ? Math.round(v * counted) : v * counted).toLocaleString(locale, { maximumFractionDigits: 1 }) : v);

  onMount(() => {
    dialog.showModal();
    // No button is preselected: the space bar pauses the game, and whoever hits it now must not land in the menu.
    dialog.focus();
    let frame = 0;
    const colors = [end.nation.color, ...(end.kind === 'provinces' ? [] : end.nation.flag.colors), '#f2c14e', '#efe7d2'];
    const ctx = !still && end.won ? confetti?.getContext('2d') : null;
    const w = innerWidth;
    const h = innerHeight;
    if (ctx) [confetti!.width, confetti!.height] = [w, h];
    const strips = Array.from({ length: ctx ? Math.min(180, Math.round(w / 8) + 40) : 0 }, (_, i) => ({ x: Math.random() * w, y: -Math.random() * h * 0.8, v: 150 + Math.random() * 200, turn: Math.random() * 6, color: colors[i % colors.length] }));
    let start = 0;
    let last = 0;
    const tick = (now: number) => {
      start ||= last = now;
      const t = (now - start) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      counted = still ? 1 : 1 - (1 - Math.min(1, t / 0.9)) ** 3;
      if (ctx) {
        ctx.clearRect(0, 0, w, h);
        ctx.globalAlpha = Math.max(0, Math.min(1, 4 - t));
        if (t < 4)
          for (const s of strips) {
            s.y += s.v * dt;
            s.turn += dt * 5;
            ctx.fillStyle = s.color;
            ctx.fillRect(s.x + Math.sin(s.turn) * 14, s.y, 7, 3 + Math.abs(Math.cos(s.turn)) * 11);
          }
      }
      if (t < (ctx ? 4 : 0.9)) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });

  // --- chart ----------------------------------------------------------------

  let width = $state(0);
  const height = $derived(width < 480 ? 220 : 300);
  const left = 40;
  const right = $derived(width < 480 ? 108 : 180);
  const top = 8;
  const DASHES = ['7 4', '2 3', '12 4 2 4', '4 4', '16 5'];
  const bottom = 24;
  const samples = $derived(Math.max(0, ...end.history.map((s) => s.points.length)));
  const yMax = $derived.by(() => {
    const most = Math.max(0, ...end.history.flatMap((s) => s.points));
    return [10, 20, 40, 60, 80].find((v) => v >= most) ?? 100;
  });
  const x = (i: number) => left + ((width - left - right) * i) / Math.max(1, samples - 1);
  const y = (v: number) => top + (height - top - bottom) * (1 - v / yMax);
  const path = (points: number[]) => points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const minutes = $derived(end.seconds / 60);
  const xTicks = $derived.by(() => {
    const most = width < 480 ? 4 : 8;
    const step = [0.5, 1, 2, 5, 10, 15, 30, 60].find((s) => minutes / s <= most) ?? 120;
    return Array.from({ length: Math.floor(minutes / step) + 1 }, (_, i) => i * step);
  });
  const percent = (v: number) => t('{n} %', { n: v.toLocaleString(locale, { maximumFractionDigits: v < 10 ? 1 : 0 }) });
  /** The names at the line ends, pushed apart until none covers another. */
  const labels = $derived.by(() => {
    const gap = 15;
    const list = end.history.map((s) => ({ ...s, value: s.points.at(-1) ?? 0, at: y(s.points.at(-1) ?? 0) })).sort((a, b) => a.at - b.at);
    const placed = list.map((l) => ({ ...l, ly: l.at }));
    for (let i = 1; i < placed.length; i++) placed[i].ly = Math.max(placed[i].ly, placed[i - 1].ly + gap);
    for (let i = placed.length - 1, max = height - bottom; i >= 0; i--, max -= gap) placed[i].ly = Math.min(placed[i].ly, max);
    return placed;
  });
  const short = (name: string) => {
    const most = width < 480 ? 9 : 18;
    return name.length > most ? `${name.slice(0, most - 1)}…` : name;
  };
  /** The sample under the time cursor. */
  let cursor = $state<number | null>(null);
  const clock = (i: number) => {
    const s = Math.round((end.seconds * i) / Math.max(1, samples - 1));
    return `${Math.floor(s / 60)}:${`${s % 60}`.padStart(2, '0')} min`;
  };
  const readout = $derived(cursor === null ? '' : `${clock(cursor)}: ${end.history.map((s) => `${tn(s.name)} ${percent(s.points[cursor!] ?? 0)}`).join(', ')}`);
  const clampSample = (i: number) => Math.max(0, Math.min(samples - 1, i));
  function point(e: PointerEvent) {
    const box = (e.currentTarget as Element).getBoundingClientRect();
    cursor = clampSample(Math.round(((e.clientX - box.left - left) / Math.max(1, width - left - right)) * (samples - 1)));
  }
  function step(e: KeyboardEvent) {
    const by = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10, Home: -samples, End: samples }[e.key];
    if (!by) return;
    e.preventDefault();
    cursor = clampSample((cursor ?? samples - 1) + by);
  }

  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    e.preventDefault(); // the dialog stays until the game code takes it away
    actions.endContinue();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} class="end" tabindex="-1" class:won={end.won} style:--nation={end.nation.color} aria-labelledby="end-title" onkeydown={escape} oncancel={(e) => e.preventDefault()}>
  {#if end.won && !still}<canvas bind:this={confetti} class="confetti" aria-hidden="true"></canvas>{/if}
  <div class="content">
    <section class="hero">
      <div class="trophy">
        {#if end.won}<div class="rays" aria-hidden="true"></div>{/if}
        <img src={end.won ? victory : defeat} alt="" width="520" height="520" />
      </div>
      <h1 id="end-title">{end.won ? t('Sieg') : t('Niederlage')}</h1>
      <p class="nation">{#if end.kind === 'provinces'}<i class="token" style:background={end.nation.color} aria-hidden="true"></i>{:else}<FlagView flag={end.nation.flag} width={48} />{/if} <strong>{end.nation.name}</strong></p>
      <p class="why">{end.text}</p>
      {#if reward === 'pending' || earned}
        <div class="reward" role="status">
          <p class="coins">
            <Icon name="gold" size="1.9em" />
            {#if earned}<strong>+{Math.round(coins.current).toLocaleString(locale)}</strong> {t('Gold')}{:else}<span>{t('Gold wird gezählt …')}</span>{/if}
          </p>
          {#if earned && !earned.coins}<small>{end.seconds < 60 ? t('Spiele unter einer Minute bringen kein Gold.') : t('Dieses Spiel brachte kein Gold mehr.')}</small>{/if}
          {#if prizes.length}
            <ul>
              {#each prizes as p (p.id)}
                <li class:waits={p.waits}>
                  <Icon name={p.waits ? p.icon : 'check'} size="1.6em" /><span><strong>{p.name}</strong><small>{p.text}</small></span>
                  {#if p.waits}<Collect id={p.id} gold={p.gold} />{:else}<b>+{p.gold}</b>{/if}
                </li>
              {/each}
            </ul>
            {#if waits.length > 1}<Collect gold={waits.reduce((sum, p) => sum + p.gold, 0)} label={t('Alle abholen')} />{/if}
          {/if}
        </div>
      {:else if reward}
        {@const game = reward.guest}
        <p class="guest">
          {t('Mit einem Konto sammelst du Gold und Erfolge.')}
          <!-- Signing in reloads the page: not in a room, where others are still playing. -->
          {#if ui.room === null}<button type="button" onclick={() => account.signIn(game)} title={t('Das Spielergebnis wird dabei gespeichert, das Spiel selbst endet.')}>{t('Anmelden')}</button>{/if}
        </p>
      {/if}
    </section>

    <section class="facts">
      <dl class="stats">
        {#each end.stats as s (s.label)}
          <div>
            <dt><Icon name={s.icon} size="1.4em" /> {s.label}</dt>
            <dd>{shown(s.value)}{#if s.unit}<small>{`\u00a0${s.unit}`}</small>{/if}</dd>
          </div>
        {/each}
      </dl>

      {#if samples > 1}
        <figure>
          <figcaption>{end.kind === 'provinces' ? t('Provinzen im Verlauf') : t('Landanteil im Verlauf')}</figcaption>
          <div class="chart" bind:clientWidth={width}>
            {#if width}
              <svg
                {width}
                {height}
                role="slider"
                tabindex="0"
                aria-label={t('Zeitpunkt im Diagramm, Pfeiltasten verschieben ihn')}
                aria-valuemin="0"
                aria-valuemax={samples - 1}
                aria-valuenow={cursor ?? samples - 1}
                aria-valuetext={readout}
                onpointermove={point}
                onpointerdown={point}
                onpointerleave={() => (cursor = null)}
                onfocus={() => (cursor ??= samples - 1)}
                onblur={() => (cursor = null)}
                onkeydown={step}
              >
                {#each [0, 0.5, 1] as k (k)}
                  <line class="grid" x1={left} x2={width - right} y1={y(yMax * k)} y2={y(yMax * k)} />
                  <text class="axis" x={left - 6} y={y(yMax * k)} text-anchor="end">{t('{n} %', { n: yMax * k })}</text>
                {/each}
                {#each xTicks as m, i (m)}
                  <text class="axis" x={left + ((width - left - right) * m) / minutes} y={height - 8} text-anchor="middle">{m.toLocaleString(locale)}{i === xTicks.length - 1 ? ' min' : ''}</text>
                {/each}
                {#each end.history as s, i (i)}
                  {#if s.mine}
                    <path d="{path(s.points)}L{x(s.points.length - 1)} {y(0)}L{left} {y(0)}Z" fill={s.color} opacity="0.18" />
                  {/if}
                {/each}
                <!-- The player's line last, so it lies on top. -->
                {#each [...end.history].sort((a, b) => +a.mine - +b.mine) as s, i (i)}
                  <!-- In a colour vision mode the others' lines differ by their dashes too. -->
                  <path d={path(s.points)} fill="none" stroke={s.color} stroke-dasharray={s.mine || vision() === 'normal' ? null : DASHES[i % DASHES.length]} stroke-width={s.mine ? 3.5 : 1.5} stroke-linejoin="round" />
                {/each}
                {#each labels as l, i (i)}
                  <path class="leader" d="M{width - right} {l.at}L{width - right + 8} {l.ly}" stroke={l.color} />
                  <text class="label" class:mine={l.mine} x={width - right + 11} y={l.ly} fill={l.color}>{short(tn(l.name))} {percent(l.value)}</text>
                {/each}
                {#if cursor !== null}
                  <line class="cursor" x1={x(cursor)} x2={x(cursor)} y1={top} y2={height - bottom} />
                  {#each end.history as s, i (i)}
                    <circle cx={x(cursor)} cy={y(s.points[cursor] ?? 0)} r={s.mine ? 4.5 : 3} fill={s.color} />
                  {/each}
                {/if}
              </svg>
              {#if cursor !== null}
                <ul class="readout" style:left={x(cursor) < width / 2 ? `${x(cursor) + 10}px` : null} style:right={x(cursor) < width / 2 ? null : `${width - x(cursor) + 10}px`} aria-hidden="true">
                  <li>{clock(cursor)}</li>
                  {#each end.history as s, i (i)}
                    <li><i style:background={s.color}></i>{short(tn(s.name))} <b>{percent(s.points[cursor] ?? 0)}</b></li>
                  {/each}
                </ul>
              {/if}
            {/if}
          </div>
        </figure>
      {/if}
    </section>

    <div class="buttons">
      {#if waiting}<p class="waiting">{t('Der Host entscheidet, ob es weitergeht.')}</p>{/if}
      <button type="button" class="primary" onclick={() => actions.endMenu()}><Icon name="home" /> {t('Zum Menü')}</button>
      {#if end.control === 'player'}
        <button type="button" onclick={() => actions.endAgain()}><Icon name="restart_alt" /> {t('Nochmal spielen')}</button>
      {/if}
      {#if !waiting}
        <button type="button" onclick={() => actions.endContinue()}><Icon name="play_arrow" /> {end.won ? t('Weiterspielen') : t('Weiter zuschauen')}</button>
      {/if}
    </div>
  </div>
</dialog>

<style>
  .end {
    width: 100%;
    max-width: 100%;
    height: 100%;
    max-height: 100%;
    margin: 0;
    padding: 0;
    overflow: hidden auto;
    border: 0;
    /* A defeat lies on grey ground. */
    background: rgb(22 24 25 / 96%);
    color: var(--text);
  }
  .end.won {
    background: color-mix(in srgb, var(--bg) 95%, transparent);
  }
  .end::backdrop {
    background: transparent;
  }
  .confetti {
    position: fixed;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .content {
    display: flex;
    flex-direction: column;
    align-items: center;
    box-sizing: border-box;
    width: min(100%, 900px);
    margin: 0 auto;
    padding: 16px 16px 0;
    text-align: center;
    animation: enter 0.45s var(--ease) both;
  }
  .end:focus {
    outline: none;
  }
  .hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 100%;
  }
  .facts {
    width: 100%;
    min-width: 0;
  }
  @keyframes enter {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
  }
  .trophy {
    position: relative;
    display: grid;
    place-items: center;
    width: min(64vw, 36vh, 420px);
    min-width: 180px;
    aspect-ratio: 1;
  }
  .trophy img {
    position: relative;
    width: 100%;
    height: auto;
  }
  .rays {
    position: absolute;
    inset: -30%;
    border-radius: 50%;
    background: repeating-conic-gradient(color-mix(in srgb, var(--nation) 45%, transparent) 0 8deg, transparent 8deg 20deg, color-mix(in srgb, var(--gold) 30%, transparent) 20deg 28deg, transparent 28deg 40deg);
    mask: radial-gradient(closest-side, #000 20%, transparent);
    animation: turn 60s linear infinite;
  }
  @keyframes turn {
    to {
      transform: rotate(1turn);
    }
  }
  h1 {
    position: relative;
    margin: 0;
    font: 700 clamp(3.4rem, 13vw, 8rem) / 0.95 var(--font-display);
    text-transform: uppercase;
    overflow-wrap: anywhere;
  }
  .won h1 {
    color: var(--gold);
  }
  .token {
    display: inline-block;
    width: 28px;
    height: 28px;
    border: 2px solid var(--paper);
    border-radius: 50%;
    vertical-align: middle;
  }
  .nation {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    max-width: 100%;
    margin: 12px 0 4px;
    font: 700 1.9em/1.1 var(--font-display);
    overflow-wrap: anywhere;
  }
  .nation strong {
    min-width: 0;
  }
  .why {
    margin: 0 0 20px;
    color: var(--muted);
    font-size: 1.15em;
  }
  .reward {
    display: grid;
    justify-items: center;
    gap: 8px;
    margin: -8px 0 20px;
  }
  .coins {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    margin: 0;
    color: var(--gold);
    font-size: 1.15em;
  }
  .coins strong {
    font: 700 1.9em/1 var(--font-display);
    font-variant-numeric: tabular-nums;
  }
  .reward small,
  .guest {
    color: var(--muted);
  }
  .reward ul {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
    /* The cards open out instead of pushing the page at once. */
    interpolate-size: allow-keywords;
    overflow: hidden;
    animation: unfold 0.4s var(--ease);
  }
  @keyframes unfold {
    from {
      height: 0;
      opacity: 0;
    }
  }
  .reward li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    border: 1px solid var(--gold);
    border-radius: var(--radius);
    background: var(--panel);
    text-align: left;
  }
  .reward li span:not(:global(.icon)) {
    display: grid;
  }
  .reward li b {
    color: var(--gold);
  }
  .guest {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
    margin: -8px 0 20px;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 1px;
    width: 100%;
    margin: 0 0 20px;
    border-block: 1px solid var(--line);
  }
  .stats div {
    min-width: 0;
    padding: 10px 6px;
  }
  .stats dt {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    color: var(--muted);
  }
  .stats dd {
    margin: 4px 0 0;
    font: 700 2em/1.1 var(--font-display);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .stats small {
    color: var(--muted);
    font-size: 0.5em;
  }
  figure {
    width: 100%;
    margin: 0 0 20px;
  }
  figcaption {
    margin-bottom: 6px;
    text-align: left;
    font: 700 1.4em var(--font-display);
  }
  .chart {
    position: relative;
    width: 100%;
    min-width: 0;
  }
  svg {
    display: block;
    touch-action: pan-y;
    text-align: left;
    font-variant-numeric: tabular-nums;
  }
  svg text {
    font-size: 12px;
    dominant-baseline: middle;
  }
  .axis {
    fill: var(--muted);
  }
  .label.mine {
    font-weight: 700;
    font-size: 13px;
  }
  .grid {
    stroke: var(--line);
  }
  .leader {
    fill: none;
    opacity: 0.6;
  }
  .cursor {
    stroke: var(--text);
    stroke-dasharray: 3 3;
  }
  .readout {
    position: absolute;
    top: 8px;
    margin: 0;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel);
    list-style: none;
    text-align: left;
    white-space: nowrap;
    pointer-events: none;
  }
  .readout i {
    display: inline-block;
    width: 10px;
    height: 3px;
    margin-right: 6px;
    vertical-align: middle;
  }
  .waiting {
    width: 100%;
    margin: 0;
    color: var(--muted);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
    /* Always in reach, however long the page. */
    position: sticky;
    bottom: 0;
    width: 100%;
    padding: 12px 0 16px;
    background: var(--bg);
  }
  .end:not(.won) .buttons {
    background: rgb(22 24 25);
  }
  .buttons button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 11px 20px;
    font: 700 1.3em var(--font-display);
  }
  /* Wide enough: the trophy beside the figures, all in one view. */
  @media (min-width: 1000px) {
    .content {
      display: grid;
      grid-template: 'hero facts' auto 'buttons facts' auto / minmax(0, 5fr) minmax(0, 7fr);
      column-gap: 48px;
      align-content: center;
      align-items: center;
      width: min(100%, 1320px);
      min-height: 100%;
      padding-bottom: 16px;
    }
    .hero {
      grid-area: hero;
    }
    .facts {
      grid-area: facts;
    }
    .buttons {
      grid-area: buttons;
      position: static;
      background: none;
    }
    .end:not(.won) .buttons {
      background: none;
    }
  }
  @media (max-width: 640px) {
    .buttons button {
      padding: 9px 12px;
      font-size: 1.1em;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .content,
    .rays,
    .reward ul {
      animation: none;
    }
  }
</style>

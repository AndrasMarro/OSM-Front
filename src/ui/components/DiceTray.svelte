<script lang="ts">
  import cannon from '../../assets/3d/cannon.webp';
  import cavalry from '../../assets/3d/cavalry.webp';
  import dice from '../../assets/3d/dice.webp';
  import infantry from '../../assets/3d/infantry.webp';
  import { outnumbers } from '../../core/provinces';
  import { t } from '../../i18n';
  import { pieceFor } from '../../render/pieces';
  import { play } from '../sound';
  import { shownThrows, THROW_MS, ui, type BattleView } from '../store.svelte';

  /** A battle of the player on the table: the real dice, the last throws of it one after the other, then the outcome. */
  const { battle }: { battle: BattleView } = $props();
  const ART = { infantry, cavalry, cannon };
  /** How long the dice tumble before they lie still, and how long the outcome stays. */
  const TUMBLE_MS = 230;
  const LINGER_MS = 2200;

  // The component is made anew for every battle (keyed by its id), so its script may read the battle once.
  // svelte-ignore state_referenced_locally
  const { rolls, attack, defense, id } = battle;
  /** Troops of both sides before each throw, and after the last one. */
  const counts: [number, number][] = [[attack, defense]];
  /** Whether equal dice go to the attacker in this throw. */
  const ties: boolean[] = [];
  for (const [a, d] of rolls) {
    let [att, def] = counts[counts.length - 1];
    const even = outnumbers(att, def);
    for (let i = 0; i < Math.min(a.length, d.length); i++) if (a[i] > d[i] || (even && a[i] === d[i])) def--; else att--;
    ties.push(even);
    counts.push([att, def]);
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let at = $state(calm ? rolls.length - 1 : rolls.length - shownThrows(rolls));
  let rolling = $state(!calm);
  const [a, d] = $derived(rolls[at]);
  const now = $derived(counts[rolling ? at : at + 1]);
  const over = $derived(!rolling && at === rolls.length - 1);

  $effect(() => {
    if (rolling) play('dice');
  });

  $effect(() => {
    const timer = setTimeout(
      () => {
        if (rolling) rolling = false;
        else if (!over) {
          at++;
          rolling = true;
        } else if (ui.battle?.id === id) ui.battle = null;
      },
      rolling ? TUMBLE_MS : over ? LINGER_MS : THROW_MS - TUMBLE_MS,
    );
    return () => clearTimeout(timer);
  });
</script>

{#snippet hand(faces: number[], other: number[], row: number)}
  <span class="hand">
    {#each faces as face, i (i)}
      <span class="die" class:rolling class:lost={!rolling && i < other.length && (face < other[i] || (face === other[i] && ties[at] === (row === 1)))} style:--col={face - 1} style:--row={row} style:--n={i} style:background-image="url({dice})"></span>
    {/each}
  </span>
{/snippet}

<section class="tray panel" class:good={over && battle.good} class:bad={over && !battle.good} aria-label={t('Würfelkampf')}>
  <header><strong>{battle.title}</strong>{#if rolls.length > 1}<small>{t('Wurf {n} von {total}', { n: at + 1, total: rolls.length })}</small>{/if}</header>
  <div class="table">
    <span class="piece" style:--art="url({ART[pieceFor(attack)]})" style:--tint={battle.colors[0]}></span>
    <b>{now[0]}</b>
    {@render hand(a, d, 0)}
    {@render hand(d, a, 1)}
    <b>{now[1]}</b>
    <span class="piece" style:--art="url({ART[pieceFor(defense)]})" style:--tint={battle.colors[1]}></span>
  </div>
  <p role="status">{over ? battle.outcome : ''}</p>
</section>

<style>
  .tray {
    --die: 44px;
    position: absolute;
    bottom: calc(var(--dock, 0px) + 12px);
    left: 50%;
    display: grid;
    gap: 6px;
    width: max-content;
    min-width: 340px;
    max-width: calc(100vw - 16px);
    box-sizing: border-box;
    padding: 10px 14px 8px;
    border-radius: var(--radius-l);
    pointer-events: none;
    transform: translateX(-50%);
    animation: rise 0.18s var(--ease);
  }
  header {
    display: flex;
    gap: 12px;
    align-items: baseline;
    justify-content: space-between;
  }
  header strong {
    overflow: hidden;
    font: 700 1.2em/1.1 var(--font-display);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small {
    flex: none;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .table {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
  }
  .piece {
    flex: none;
    width: 52px;
    height: 52px;
  }
  b {
    min-width: 1.3em;
    font: 700 1.7em/1 var(--font-display);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  .hand {
    display: flex;
    gap: 2px;
  }
  .hand:nth-of-type(3) {
    margin-left: 10px;
  }
  .die {
    width: var(--die);
    height: var(--die);
    background-size: 1400% 200%;
    background-position: calc(var(--col) * 100% / 13) calc(var(--row) * 100%);
    transition:
      opacity 0.15s,
      transform 0.15s var(--ease);
  }
  .die.rolling {
    animation: tumble 0.24s steps(8) infinite;
    animation-delay: calc(var(--n) * -70ms);
  }
  .die.lost {
    opacity: 0.38;
    transform: scale(0.86);
  }
  p {
    min-height: 1.4em;
    margin: 0;
    color: var(--muted);
    text-align: center;
  }
  .good p {
    color: var(--gold);
    font-weight: 600;
  }
  .bad p {
    color: var(--bad-text, #f0a08c);
  }
  /* Colour vision mode: won and lost wear a sign, not only a colour. */
  :global(html:is([data-vision='protan'], [data-vision='deutan'], [data-vision='tritan'])) .good p::before {
    content: '+ ';
  }
  :global(html:is([data-vision='protan'], [data-vision='deutan'], [data-vision='tritan'])) .bad p::before {
    content: '− ';
  }
  /* Columns 6 to 13 of the sheet are a die in the air. */
  @keyframes tumble {
    from {
      background-position-x: calc(600% / 13);
    }
    to {
      background-position-x: calc(1400% / 13);
    }
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translate(-50%, 10px);
    }
  }
  @media (max-width: 720px) {
    .tray {
      --die: 34px;
      min-width: min(340px, calc(100vw - 16px));
      padding: 8px 10px 6px;
    }
    .table {
      gap: 5px;
    }
    .piece {
      width: 38px;
      height: 38px;
    }
  }
</style>

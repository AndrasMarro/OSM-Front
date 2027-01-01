<script lang="ts">
  import { onMount } from 'svelte';
  import { cellToSpawn, checkMap, floodFill, islandsTemplate, lineCells, paintDisc, removeTinyIslands, spawnToCell, tinyIslands, type EditSpawn, type Finding } from '../../core/maps/edit';
  import { FANTASY_BBOX, generatePlanet, PLANET_SITES, planetToCell } from '../../core/maps/planets';
  import { GridProjection } from '../../core/maps/projection';
  import { validateMapPack } from '../../core/maps/registry';
  import { hash } from '../../core/maps/synth';
  import type { MapPackDefinition, MapTheme, SpawnKind } from '../../core/maps/types';
  import { Terrain as T } from '../../core/terrain';
  import { maskTerrain } from '../../osm/terrain';
  import { paintGround, THEMES } from '../../render/themes';
  import { t, tn } from '../../i18n';
  import { encodeMask, exportPack } from '../custom-maps';
  import { actions, ui } from '../store.svelte';
  import Icon from './Icon.svelte';

  type Snap = { grid: Uint8Array; spawns: EditSpawn[] };
  type Tool = 'brush' | 'fill' | 'spawn';
  type Template = 'water' | 'land' | 'islands' | 'mars' | 'moon';

  const SIZES: [number, string][] = [
    [512, t('Klein')],
    [768, t('Mittel')],
    [1024, t('Groß')],
  ];
  const WORLDS: [MapTheme, string][] = [
    ['plain', 'Neutral'],
    ['mars', 'Mars'],
    ['moon', tn('Mond')],
  ];
  const TEMPLATES: [Template, string][] = [
    ['water', t('Leer (Wasser)')],
    ['land', t('Leer (Land)')],
    ['islands', t('Inseln')],
    ['mars', t('Mars-Vorlage')],
    ['moon', t('Mond-Vorlage')],
  ];
  // The last column is the default name of a new spawn: it is stored in the map, so it stays German.
  const KINDS: [SpawnKind, string, string, string][] = [
    ['nation', t('Nation'), '#ffd45e', 'Nation'],
    ['tribe', t('Stamm'), '#7fd1ff', 'Stamm'],
    ['eliteTribe', t('Elite-Stamm'), '#ff8a7a', 'Elite-Stamm'],
  ];
  const kindColor = (k: SpawnKind) => KINDS.find(([id]) => id === k)![2];
  /** The check's sentences come from the engine in German: matched here and said again in the player's language. */
  const FINDINGS: [RegExp, (m: string[]) => string][] = [
    [/^Die Karte hat kein Land\.$/, () => t('Die Karte hat kein Land.')],
    [/^Landanteil (\d+) % – sinnvoll/, ([, share]) => t('Landanteil {share} % – sinnvoll sind 10 bis 90 %.', { share })],
    [/^Landanteil (\d+) %\.$/, ([, share]) => t('Landanteil {share} %.', { share })],
    [/^Startpunkt „(.*)“ liegt im Wasser\.$/, ([, spawn]) => t('Startpunkt „{spawn}“ liegt im Wasser.', { spawn: tn(spawn) })],
    [/^Mindestens 2 Nationen nötig \(platziert: (\d+)\)/, ([, n]) => t('Mindestens 2 Nationen nötig (platziert: {n}).', { n })],
    [/^„(.*)“ und „(.*)“ liegen weniger als (\d+) Zellen/, ([, a, b, n]) => t('„{a}“ und „{b}“ liegen weniger als {n} Zellen auseinander.', { a: tn(a), b: tn(b), n })],
    [/^… und (\d+) weitere/, ([, n]) => t('… und {n} weitere Nationen-Paare zu nah beieinander.', { n })],
    [/^1 Landmasse\.$/, () => t('1 Landmasse.')],
    [/^(\d+) Landmassen\.$/, ([, n]) => t('{n} Landmassen.', { n })],
    [/^1 Mini-Insel unter (\d+) /, ([, cells]) => t('1 Mini-Insel unter {cells} Zellen – so klein ist sie kaum spielbar.', { cells })],
    [/^(\d+) Mini-Inseln unter (\d+) /, ([, n, cells]) => t('{n} Mini-Inseln unter {cells} Zellen – so klein ist sie kaum spielbar.', { n, cells })],
  ];
  function finding(text: string): string {
    for (const [pattern, say] of FINDINGS) {
      const m = pattern.exec(text);
      if (m) return say(m);
    }
    return text;
  }
  const HISTORY = 50;
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

  // --- state ------------------------------------------------------------------
  const existing = ui.editor ? ui.maps.find((p) => p.id === ui.editor) : undefined;
  let phase = $state<'setup' | 'edit'>(existing ? 'edit' : 'setup');
  let loadError = $state('');
  let name = $state(existing?.name ?? tn('Meine Karte'));
  let theme = $state<MapTheme>(existing?.theme ?? 'plain');
  let width = $state(existing?.grid.width ?? 512);
  let template = $state<Template>('islands');
  let tribes = $state(existing?.randomTribes ?? 60);
  let tool = $state<Tool>('brush');
  let brush = $state<number>(T.PLAINS);
  let size = $state(5);
  let kind = $state<SpawnKind>('nation');
  let spawns = $state<EditSpawn[]>([]);
  let selected = $state(-1);
  let findings = $state<Finding[] | null>(null);
  let tiny = $state(0);
  let hover = $state('');
  let dirty = $state(false);
  let askClose = $state(false);
  let undoCount = $state(0);
  let redoCount = $state(0);
  let cw = $state(0);
  let ch = $state(0);
  let panel = $state(false);

  let w = 0;
  let h = 0;
  let grid: Uint8Array = new Uint8Array(0);
  let undoStack: Snap[] = [];
  let redoStack: Snap[] = [];
  const themeStyle = $derived(THEMES[theme]);

  // --- ground picture -----------------------------------------------------------
  const ground = document.createElement('canvas');
  let gctx: CanvasRenderingContext2D;
  let gimg: ImageData;
  let pal: number[][] = [];
  let view = $state() as HTMLCanvasElement;
  let scale = 1;
  let ox = 0;
  let oy = 0;
  let fitted = false;
  let hoverCell: [number, number] | null = null;

  function repaintAll(): void {
    paintGround(ground, grid, w, h, themeStyle, hash, false);
    gctx = ground.getContext('2d')!;
    gimg = gctx.getImageData(0, 0, w, h);
    pal = themeStyle.palette.map(rgb);
    redraw();
  }
  function repaintRect(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * w + x;
        const c = pal[grid[i]] ?? pal[0];
        const k = 1 + (hash(x, y) - 0.5) * 0.12;
        for (let j = 0; j < 3; j++) gimg.data[i * 4 + j] = Math.max(0, Math.min(255, c[j] * k));
      }
    }
    gctx.putImageData(gimg, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    redraw();
  }

  let queued = false;
  function redraw(): void {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      draw();
    });
  }
  function draw(): void {
    if (!view || phase !== 'edit' || !gctx) return;
    const ctx = view.getContext('2d')!;
    ctx.fillStyle = themeStyle.space;
    ctx.fillRect(0, 0, view.width, view.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(ground, ox, oy, w * scale, h * scale);
    if (scale >= 8) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const x0 = Math.max(0, Math.floor(-ox / scale));
      const x1 = Math.min(w, Math.ceil((view.width - ox) / scale));
      const y0 = Math.max(0, Math.floor(-oy / scale));
      const y1 = Math.min(h, Math.ceil((view.height - oy) / scale));
      for (let x = x0; x <= x1; x++) (ctx.moveTo(ox + x * scale + 0.5, oy + y0 * scale), ctx.lineTo(ox + x * scale + 0.5, oy + y1 * scale));
      for (let y = y0; y <= y1; y++) (ctx.moveTo(ox + x0 * scale, oy + y * scale + 0.5), ctx.lineTo(ox + x1 * scale, oy + y * scale + 0.5));
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.strokeRect(ox - 0.5, oy - 0.5, w * scale + 1, h * scale + 1);
    if (tool === 'brush' && hoverCell && !panning) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const r = (size === 1 ? 1 : size) * scale * 0.5;
      ctx.arc(ox + (hoverCell[0] + 0.5) * scale, oy + (hoverCell[1] + 0.5) * scale, Math.max(r, 2), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    spawns.forEach((s, i) => {
      const px = ox + (s.x + 0.5) * scale;
      const py = oy + (s.y + 0.5) * scale;
      if (px < -20 || py < -20 || px > view.width + 20 || py > view.height + 20) return;
      const r = Math.max(6, Math.min(13, scale * 0.9));
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = kindColor(s.kind);
      ctx.fill();
      ctx.lineWidth = i === selected ? 3 : 1.5;
      ctx.strokeStyle = i === selected ? '#fff' : grid[s.y * w + s.x] === T.WATER ? '#e03030' : '#10151c';
      ctx.stroke();
      ctx.fillStyle = '#10151c';
      ctx.fillText(KINDS.find(([id]) => id === s.kind)![1][0], px, py + 4);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.lineWidth = 3;
      ctx.strokeText(tn(s.name), px, py + r + 12);
      ctx.fillText(tn(s.name), px, py + r + 12);
    });
  }
  $effect(() => {
    if (!view || cw <= 0 || ch <= 0) return;
    // Keep what is in the middle of the view in the middle when the panel resizes the stage.
    if (fitted) (ox += (cw - view.width) / 2), (oy += (ch - view.height) / 2);
    view.width = cw;
    view.height = ch;
    if (phase === 'edit' && !fitted) fit();
    draw(); // at once: resizing clears the canvas
  });
  $effect(() => {
    void [JSON.stringify(spawns), selected, tool, size];
    redraw();
  });

  function fit(): void {
    if (!w || cw <= 0) return;
    scale = Math.min(cw / w, ch / h) * 0.96;
    ox = (cw - w * scale) / 2;
    oy = (ch - h * scale) / 2;
    fitted = true;
    redraw();
  }
  const fitScale = () => Math.min(cw / w, ch / h);
  function zoomAt(px: number, py: number, factor: number): void {
    const ns = Math.max(fitScale() * 0.5, Math.min(64, scale * factor));
    ox = px - (px - ox) * (ns / scale);
    oy = py - (py - oy) * (ns / scale);
    scale = ns;
    redraw();
  }
  const wheel = (node: HTMLElement) => {
    const on = (e: WheelEvent) => {
      e.preventDefault();
      const r = view.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 1 / 1.15);
    };
    node.addEventListener('wheel', on, { passive: false });
    return { destroy: () => node.removeEventListener('wheel', on) };
  };

  // --- history ------------------------------------------------------------------
  const snap = (): Snap => ({ grid: grid.slice(), spawns: $state.snapshot(spawns) as EditSpawn[] });
  function commit(before: Snap): void {
    undoStack.push(before);
    if (undoStack.length > HISTORY) undoStack.shift();
    redoStack = [];
    sync();
    dirty = true;
    findings = null;
  }
  const sync = () => ((undoCount = undoStack.length), (redoCount = redoStack.length));
  function restore(s: Snap): void {
    grid = s.grid.slice();
    spawns = s.spawns.map((p) => ({ ...p }));
    selected = -1;
    findings = null;
    repaintAll();
  }
  function undo(): void {
    const s = undoStack.pop();
    if (!s) return;
    redoStack.push(snap());
    restore(s);
    sync();
    dirty = true;
  }
  function redo(): void {
    const s = redoStack.pop();
    if (!s) return;
    undoStack.push(snap());
    restore(s);
    sync();
    dirty = true;
  }

  // --- start ----------------------------------------------------------------------
  function begin(): void {
    w = width;
    h = new GridProjection(FANTASY_BBOX, w).height;
    const seed = (Math.random() * 1e6) | 0;
    grid =
      template === 'water' ? new Uint8Array(w * h) : template === 'land' ? new Uint8Array(w * h).fill(T.PLAINS) : template === 'islands' ? islandsTemplate(w, h, seed) : generatePlanet(template, w, h, 1);
    // A planet template brings its named sites along; they stay editable.
    const sites = template === 'mars' || template === 'moon' ? PLANET_SITES[template] : [];
    spawns = sites.map((s) => {
      const c = planetToCell(s.lon, s.lat, w, h);
      return { name: s.name, kind: s.kind, x: c % w, y: Math.floor(c / w) };
    });
    phase = 'edit';
    fitted = false;
    queueMicrotask(() => (repaintAll(), fit()));
  }
  onMount(async () => {
    if (!existing) return;
    try {
      if (existing.terrain.type !== 'mask') throw new Error(t('Nur Karten aus dem Editor lassen sich bearbeiten.'));
      w = existing.grid.width;
      const proj = new GridProjection(existing.bbox, w);
      h = proj.height;
      grid = await maskTerrain(existing.terrain.url, w, h);
      spawns = existing.spawns.map((s) => spawnToCell(s, proj)).filter((s): s is EditSpawn => s !== null);
      fitted = false;
      repaintAll();
      fit();
    } catch (err) {
      loadError = err instanceof Error ? err.message : String(err);
    }
  });

  // --- pointer --------------------------------------------------------------------
  const pts = new Map<number, { x: number; y: number }>();
  let panning = false;
  let space = $state(false);
  let stroke: { before: Snap; last: [number, number]; changed: boolean } | null = null;
  let pinch: { d: number; cx: number; cy: number } | null = null;
  let tap: { x: number; y: number; moved: boolean } | null = null;

  const local = (e: PointerEvent) => {
    const r = view.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const cellAt = (p: { x: number; y: number }): [number, number] => [Math.floor((p.x - ox) / scale), Math.floor((p.y - oy) / scale)];
  const inside = (c: [number, number]) => c[0] >= 0 && c[1] >= 0 && c[0] < w && c[1] < h;

  function dab(c: [number, number]): void {
    if (!stroke) return;
    for (const [x, y] of lineCells(stroke.last[0], stroke.last[1], c[0], c[1])) {
      const r = paintDisc(grid, w, h, x, y, size, brush);
      if (r) {
        stroke.changed = true;
        repaintRect(...r);
      }
    }
    stroke.last = c;
  }
  function endStroke(cancel = false): void {
    if (!stroke) return;
    if (cancel && stroke.changed) restore(stroke.before);
    else if (stroke.changed) commit(stroke.before);
    stroke = null;
  }
  function spawnNear(p: { x: number; y: number }): number {
    let best = -1;
    let bestD = Math.max(12, Math.min(13, scale * 0.9) + 6) ** 2;
    spawns.forEach((s, i) => {
      const d = (ox + (s.x + 0.5) * scale - p.x) ** 2 + (oy + (s.y + 0.5) * scale - p.y) ** 2;
      if (d <= bestD) (best = i), (bestD = d);
    });
    return best;
  }
  function act(p: { x: number; y: number }): void {
    const c = cellAt(p);
    if (tool === 'spawn') {
      const hit = spawnNear(p);
      if (hit >= 0) return void (selected = hit);
      if (!inside(c)) return;
      const before = snap();
      const label = KINDS.find(([id]) => id === kind)![3];
      spawns.push({ name: `${label} ${spawns.filter((s) => s.kind === kind).length + 1}`, x: c[0], y: c[1], kind });
      selected = spawns.length - 1;
      commit(before);
    } else if (tool === 'fill' && inside(c)) {
      const before = snap();
      if (floodFill(grid, w, h, c[0], c[1], brush).length) {
        repaintAll();
        commit(before);
      }
    }
  }

  function down(e: PointerEvent): void {
    view.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, local(e));
    if (pts.size === 2) {
      endStroke(true);
      tap = null;
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    if (pts.size > 2) return;
    const p = local(e);
    if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || space)) {
      panning = true;
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (tool === 'brush') {
      const c = cellAt(p);
      stroke = { before: snap(), last: c, changed: false };
      dab(c);
    } else tap = { x: p.x, y: p.y, moved: false };
  }
  function move(e: PointerEvent): void {
    const p = local(e);
    const prev = pts.get(e.pointerId);
    if (prev) pts.set(e.pointerId, p);
    const c = cellAt(p);
    hoverCell = inside(c) ? c : null;
    hover = hoverCell ? `${c[0]}, ${c[1]} · ${themeStyle.names[grid[c[1] * w + c[0]]]}` : '';
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      ox += cx - pinch.cx;
      oy += cy - pinch.cy;
      zoomAt(cx, cy, d / pinch.d);
      pinch = { d, cx, cy };
    } else if (panning && prev) {
      ox += p.x - prev.x;
      oy += p.y - prev.y;
      redraw();
    } else if (stroke && inside(c)) dab(c);
    else if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) > 8) tap.moved = true;
    redraw();
  }
  function up(e: PointerEvent): void {
    const p = local(e);
    pts.delete(e.pointerId);
    if (pinch) {
      if (pts.size < 2) pinch = null;
      return;
    }
    panning = false;
    endStroke();
    if (tap && !tap.moved && pts.size === 0) act(p);
    tap = null;
  }
  function leave(): void {
    hoverCell = null;
    hover = '';
    redraw();
  }

  // --- keys -----------------------------------------------------------------------
  const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) && (e.target as HTMLInputElement).type !== 'range';
  function keydown(e: KeyboardEvent): void {
    if (phase !== 'edit') return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !typing(e) && e.key.toLowerCase() === 'z') (e.preventDefault(), e.shiftKey ? redo() : undo());
    else if (mod && !typing(e) && e.key.toLowerCase() === 'y') (e.preventDefault(), redo());
    else if (e.key === ' ' && !typing(e)) (e.preventDefault(), (space = true));
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing(e) && selected >= 0) (e.preventDefault(), removeSpawn());
    else if (e.key === 'Escape' && !typing(e)) selected = -1;
  }
  const keyup = (e: KeyboardEvent) => e.key === ' ' && (space = false);

  // --- spawns, checks, save ---------------------------------------------------------
  function removeSpawn(): void {
    if (selected < 0) return;
    const before = snap();
    spawns.splice(selected, 1);
    selected = -1;
    commit(before);
  }
  let renameBefore: Snap | null = null;
  const renameStart = () => (renameBefore = snap());
  const renameEnd = () => {
    if (renameBefore) commit(renameBefore);
    renameBefore = null;
  };
  function check(): void {
    findings = checkMap(grid, w, h, $state.snapshot(spawns) as EditSpawn[]);
    tiny = tinyIslands(grid, w, h).length;
    panel = true;
  }
  function clean(): void {
    const before = snap();
    if (removeTinyIslands(grid, w, h)) {
      repaintAll();
      commit(before);
    }
    check();
  }

  /** The pack as it would be saved; `id` is kept when editing an existing map. */
  function build(): MapPackDefinition {
    const proj = new GridProjection(FANTASY_BBOX, w);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'map';
    return {
      id: existing?.id ?? `custom-edit-${slug}-${Math.random().toString(36).slice(2, 8)}`,
      name: name.trim(),
      theme,
      bbox: FANTASY_BBOX,
      // 180 degrees across fit a screen at zoom 2.2, as on the Mars preset
      zoom: { min: 1.5, max: 7 },
      grid: { width: w },
      terrain: { type: 'mask', url: encodeMask(grid, w, h) },
      spawns: (spawns as EditSpawn[]).map((s) => cellToSpawn($state.snapshot(s) as EditSpawn, proj)),
      randomTribes: tribes,
    };
  }
  let notice = $state('');
  function save(): void {
    check();
    if (!name.trim()) return void (notice = t('Gib der Karte einen Namen.'));
    if (findings!.some((f) => f.level === 'error')) return void (notice = t('Die Karte hat noch Fehler (siehe Prüfen).'));
    const pack = build();
    const errors = validateMapPack(pack);
    if (errors.length) return void (notice = t('Karte nicht nutzbar: {error}.', { error: errors[0] }));
    if (actions.addMap(pack) === false) return;
    ui.editor = null;
  }
  function exportIt(): void {
    if (!name.trim()) return void (notice = t('Gib der Karte einen Namen.'));
    exportPack(build(), grid, w, h);
  }
  const close = () => (dirty && !askClose ? (askClose = true) : (ui.editor = null));
  const nationCount = $derived(spawns.filter((s) => s.kind === 'nation').length);
</script>

<svelte:window onkeydown={keydown} onkeyup={keyup} />

<div class="editor" role="dialog" aria-label={t('Karteneditor')}>
  {#if phase === 'setup'}
    <form class="card" onsubmit={(e) => (e.preventDefault(), begin())}>
      <h1><Icon name="brush" /> {t('Karte erstellen')}</h1>
      <label>{t('Name')} <input bind:value={name} required maxlength="40" /></label>
      <label>{t('Welt')}
        <select bind:value={theme}>{#each WORLDS as [id, label] (id)}<option value={id}>{label}</option>{/each}</select>
      </label>
      <label>{t('Größe')}
        <select bind:value={width}>{#each SIZES as [px, label] (px)}<option value={px}>{t('{label} ({width} × {height} Zellen)', { label, width: px, height: new GridProjection(FANTASY_BBOX, px).height })}</option>{/each}</select>
      </label>
      <label>{t('Start mit')}
        <select
          bind:value={template}
          onchange={() => {
            if (template === 'mars' || template === 'moon') theme = template;
          }}>{#each TEMPLATES as [id, label] (id)}<option value={id}>{label}</option>{/each}</select>
      </label>
      <div class="row">
        <button type="button" onclick={() => (ui.editor = null)}>{t('Abbrechen')}</button>
        <button type="submit" class="primary"><Icon name="play_arrow" /> {t('Editor öffnen')}</button>
      </div>
    </form>
  {:else}
    <header>
      <button type="button" class="ghost" onclick={close} aria-label={t('Editor schließen')} title={t('Schließen')}><Icon name="arrow_back" size="1.4em" /></button>
      <input class="title" bind:value={name} maxlength="40" aria-label={t('Name der Karte')} />
      <button type="button" onclick={undo} disabled={!undoCount} aria-label={t('Rückgängig')} title={t('Rückgängig (Strg+Z)')}><Icon name="undo" /><span class="lbl">{t('Rückgängig')}</span></button>
      <button type="button" onclick={redo} disabled={!redoCount} aria-label={t('Wiederholen')} title={t('Wiederholen (Strg+Y)')}><Icon name="redo" /><span class="lbl">{t('Wiederholen')}</span></button>
      <button type="button" onclick={check} aria-label={t('Prüfen')} title={t('Prüfen')}><Icon name="fact_check" /><span class="lbl">{t('Prüfen')}</span></button>
      <button type="button" onclick={exportIt} aria-label={t('Exportieren')} title={t('Exportieren')}><Icon name="download" /><span class="lbl">{t('Exportieren')}</span></button>
      <button type="button" class="primary" onclick={save} aria-label={t('Speichern')} title={t('Speichern')}><Icon name="save" /><span class="lbl">{t('Speichern')}</span></button>
    </header>
    {#if askClose}
      <p class="bar">{t('Nicht gespeicherte Änderungen verwerfen?')}
        <button type="button" class="danger" onclick={() => (ui.editor = null)}>{t('Verwerfen')}</button>
        <button type="button" onclick={() => (askClose = false)}>{t('Weiter bearbeiten')}</button>
      </p>
    {/if}
    {#if notice}<p class="bar">{notice} <button type="button" onclick={() => (notice = '')}>{t('OK')}</button></p>{/if}
    {#if loadError}<p class="bar">{loadError} <button type="button" onclick={() => (ui.editor = null)}>{t('Schließen')}</button></p>{/if}
    <div class="body">
      <div class="stage" bind:clientWidth={cw} bind:clientHeight={ch} use:wheel>
        <canvas bind:this={view} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onpointerleave={leave} oncontextmenu={(e) => e.preventDefault()} class:grab={space}></canvas>
        <div class="zoom">
          <button type="button" onclick={() => zoomAt(cw / 2, ch / 2, 1.4)} aria-label={t('Vergrößern')}><Icon name="zoom_in" /></button>
          <button type="button" onclick={() => zoomAt(cw / 2, ch / 2, 1 / 1.4)} aria-label={t('Verkleinern')}><Icon name="zoom_out" /></button>
          <button type="button" onclick={fit} aria-label={t('Einpassen')}><Icon name="fit_screen" /></button>
        </div>
        {#if hover}<small class="hover">{hover}</small>{/if}
      </div>
      <aside>
        <div class="seg" role="radiogroup" aria-label={t('Werkzeug')}>
          <button type="button" role="radio" aria-checked={tool === 'brush'} onclick={() => (tool = 'brush')}><Icon name="brush" /> {t('Pinsel')}</button>
          <button type="button" role="radio" aria-checked={tool === 'fill'} onclick={() => (tool = 'fill')}><Icon name="format_color_fill" /> {t('Füllen')}</button>
          <button type="button" role="radio" aria-checked={tool === 'spawn'} onclick={() => (tool = 'spawn')}><Icon name="location_on" /> {t('Startpunkt')}</button>
        </div>
        {#if tool !== 'spawn'}
          <div class="chips" role="radiogroup" aria-label={t('Terrain')}>
            {#each themeStyle.names.slice(0, 8) as label, id (id)}
              <button type="button" role="radio" class="chip" aria-checked={brush === id} onclick={() => (brush = id)}><i style:background={themeStyle.palette[id]}></i>{label}</button>
            {/each}
          </div>
        {/if}
        {#if tool === 'brush'}
          <label class="slider">{t('Größe')} <output>{size}</output><input type="range" min="1" max="25" bind:value={size} /></label>
        {:else if tool === 'spawn'}
          <div class="seg" role="radiogroup" aria-label={t('Art des Startpunkts')}>
            {#each KINDS as [id, label, color] (id)}
              <button type="button" role="radio" aria-checked={kind === id} onclick={() => (kind = id)}><i style:background={color}></i>{label}</button>
            {/each}
          </div>
          <p class="hint">{t('Klick auf die Karte setzt einen Startpunkt, Klick auf einen Punkt wählt ihn aus. {nations} Nationen, {tribes} Stämme.', { nations: nationCount, tribes: spawns.length - nationCount })}</p>
          {#if selected >= 0 && spawns[selected]}
            <div class="sel">
              <label>{t('Name')} <input bind:value={spawns[selected].name} maxlength="40" onfocus={renameStart} onchange={renameEnd} /></label>
              <label>{t('Art')}
                <select
                  bind:value={spawns[selected].kind}
                  onfocus={renameStart}
                  onchange={renameEnd}>{#each KINDS as [id, label] (id)}<option value={id}>{label}</option>{/each}</select>
              </label>
              <button type="button" class="danger" onclick={removeSpawn}><Icon name="delete" /> {t('Startpunkt löschen')}</button>
            </div>
          {/if}
        {/if}
        <label class="slider">{t('Zufällige Stämme')} <output>{tribes}</output><input type="range" min="0" max="300" bind:value={tribes} oninput={() => (dirty = true)} /></label>
        {#if findings}
          <div class="check" class:open={panel}>
            <h2>{t('Prüfergebnis')}</h2>
            <ul>
              {#each findings as f (f.text)}<li class={f.level}>{finding(f.text)}</li>{/each}
              {#if findings.every((f) => f.level === 'info')}<li class="ok">{t('Keine Probleme gefunden.')}</li>{/if}
            </ul>
            {#if tiny}<button type="button" onclick={clean}>{t('Mini-Inseln entfernen')}</button>{/if}
          </div>
        {/if}
        <p class="hint">{t('Mausrad: Zoom · Rechte oder mittlere Taste, oder Leertaste: Verschieben · Touch: ein Finger malt, zwei Finger verschieben und zoomen.')}</p>
      </aside>
    </div>
  {/if}
</div>

<style>
  .editor {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    color: var(--text);
  }
  .card {
    display: grid;
    gap: 12px;
    width: min(420px, calc(100% - 24px));
    margin: auto;
    padding: 18px;
    border: 1px solid var(--line);
    border-radius: var(--radius-l);
    background: var(--panel);
  }
  h1,
  h2 {
    margin: 0;
    font-size: 1.6em;
  }
  h2 {
    font-size: 1.25em;
  }
  label {
    display: grid;
    gap: 3px;
    color: var(--muted);
  }
  .row {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    border-bottom: 1px solid var(--line);
    background: var(--panel);
  }
  header .title {
    flex: 1;
    min-width: 0;
    font-weight: 600;
  }
  header button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 40px;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 0;
    padding: 6px 10px;
    background: var(--panel-2);
  }
  .body {
    display: flex;
    flex: 1;
    min-height: 0;
  }
  .stage {
    position: relative;
    flex: 1;
    min-width: 0;
    overflow: hidden;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: crosshair;
    image-rendering: pixelated;
  }
  canvas.grab {
    cursor: grab;
  }
  .zoom {
    position: absolute;
    top: 8px;
    right: 8px;
    display: grid;
    gap: 4px;
  }
  .zoom button {
    width: 40px;
    height: 40px;
    padding: 0;
  }
  .hover {
    position: absolute;
    bottom: 6px;
    left: 8px;
    padding: 2px 6px;
    border-radius: var(--radius);
    background: var(--panel);
    pointer-events: none;
  }
  aside {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 300px;
    padding: 10px;
    overflow-y: auto;
    border-left: 1px solid var(--line);
    background: var(--panel);
  }
  .seg {
    display: flex;
    gap: 4px;
  }
  .seg button {
    display: inline-flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 40px;
    padding: 4px 6px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 8px;
  }
  i {
    display: inline-block;
    width: 12px;
    height: 12px;
    border: 1px solid var(--muted);
    border-radius: 3px;
  }
  .slider {
    grid-template-columns: 1fr auto;
  }
  .slider input {
    grid-column: 1 / -1;
  }
  .sel {
    display: grid;
    gap: 6px;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.85em;
  }
  .check ul {
    margin: 6px 0;
    padding-left: 18px;
  }
  .check li.error {
    color: var(--bad);
  }
  .check li.warn {
    color: var(--gold);
  }
  .check li.ok {
    color: var(--ok);
  }
  .check li.info {
    color: var(--muted);
  }
  @media (max-width: 720px) {
    .body {
      flex-direction: column;
    }
    aside {
      width: auto;
      max-height: 42vh;
      border-left: 0;
      border-top: 1px solid var(--line);
    }
    .lbl {
      display: none;
    }
    header {
      gap: 3px;
      padding: 4px;
    }
    header button {
      min-width: 40px;
      justify-content: center;
      padding: 0 6px;
    }
    .seg button {
      font-size: 0.9em;
    }
  }
</style>

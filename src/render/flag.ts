import type { Faction } from '../core/faction';
import type { Flag } from '../core/nation';
import { flagUrl } from './flag-library';

/** Emblems as outlines in a box from -1 to 1 (y down), filled with the emblem colour. */
const SHAPES: Partial<Record<Flag['emblem'], number[]>> = {
  star: [0, -1, 0.24, -0.31, 0.95, -0.31, 0.38, 0.12, 0.59, 0.81, 0, 0.4, -0.59, 0.81, -0.38, 0.12, -0.95, -0.31, -0.24, -0.31],
  // Spread wings, head and tail.
  eagle: [0, -0.75, 0.16, -0.5, 0.2, -0.2, 0.95, -0.6, 0.8, 0.05, 0.4, 0.2, 0.25, 0.45, 0.4, 0.9, 0, 0.7, -0.4, 0.9, -0.25, 0.45, -0.4, 0.2, -0.8, 0.05, -0.95, -0.6, -0.2, -0.2, -0.16, -0.5],
  crown: [-0.9, 0.7, -0.9, -0.6, -0.45, 0, 0, -0.8, 0.45, 0, 0.9, -0.6, 0.9, 0.7],
  shield: [-0.75, -0.85, 0.75, -0.85, 0.75, 0.05, 0.45, 0.6, 0, 0.95, -0.45, 0.6, -0.75, 0.05],
  bolt: [0.25, -1, -0.6, 0.15, -0.08, 0.15, -0.3, 1, 0.6, -0.2, 0.1, -0.2],
  mountain: [-1, 0.7, -0.35, -0.45, -0.05, 0.05, 0.35, -0.8, 1, 0.7],
  tree: [0, -1, 0.55, -0.2, 0.25, -0.2, 0.72, 0.45, 0.12, 0.45, 0.12, 0.95, -0.12, 0.95, -0.12, 0.45, -0.72, 0.45, -0.25, -0.2, -0.55, -0.2],
};

function emblem(ctx: CanvasRenderingContext2D, kind: Flag['emblem'], cx: number, cy: number, r: number): void {
  if (kind === 'none') return;
  ctx.beginPath();
  if (kind === 'gear') {
    // Teeth around a ring; the hole is cut out by the even-odd rule.
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const rr = i % 2 ? r : r * 0.72;
      for (const da of [-0.14, 0.14]) ctx.lineTo(cx + Math.cos(a + da) * rr, cy + Math.sin(a + da) * rr);
    }
    ctx.closePath();
    ctx.moveTo(cx + r * 0.32, cy);
    ctx.arc(cx, cy, r * 0.32, 0, Math.PI * 2);
    ctx.fill('evenodd');
    return;
  }
  if (kind === 'sun') {
    // A disc with sixteen alternating rays.
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      const rr = i % 2 ? r * 0.55 : i % 4 ? r * 0.85 : r;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.fill();
    return;
  }
  if (kind === 'crescent') {
    ctx.save();
    ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
    ctx.moveTo(cx + r * 0.25 + r * 0.72, cy - r * 0.08);
    ctx.arc(cx + r * 0.25, cy - r * 0.08, r * 0.72, 0, Math.PI * 2);
    ctx.fill('evenodd');
    ctx.restore();
    return;
  }
  if (kind === 'anchor') {
    ctx.lineWidth = r * 0.24;
    ctx.lineCap = 'round';
    ctx.moveTo(cx, cy - r * 0.55);
    ctx.lineTo(cx, cy + r * 0.85);
    ctx.moveTo(cx - r * 0.45, cy - r * 0.2);
    ctx.lineTo(cx + r * 0.45, cy - r * 0.2);
    ctx.moveTo(cx - r * 0.75, cy + r * 0.2);
    ctx.quadraticCurveTo(cx - r * 0.6, cy + r * 0.85, cx, cy + r * 0.85);
    ctx.quadraticCurveTo(cx + r * 0.6, cy + r * 0.85, cx + r * 0.75, cy + r * 0.2);
    ctx.moveTo(cx + r * 0.2, cy - r * 0.78);
    ctx.arc(cx, cy - r * 0.78, r * 0.2, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  const shape = SHAPES[kind]!;
  for (let i = 0; i < shape.length; i += 2) ctx.lineTo(cx + shape[i] * r, cy + shape[i + 1] * r);
  ctx.closePath();
  ctx.fill();
}

const SIZE: Record<NonNullable<Flag['emblemSize']>, number> = { s: 0.7, m: 1, l: 1.35 };

/** Paints a flag into the rectangle: the field in its three colours, the second layer, the emblem on top. */
export function drawFlag(ctx: CanvasRenderingContext2D, flag: Flag, x: number, y: number, w: number, h: number): void {
  const [a, b, c] = flag.colors;
  const rect = (color: string, rx: number, ry: number, rw: number, rh: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + rx, y + ry, rw, rh);
  };
  const poly = (color: string, ...pts: number[]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) ctx.lineTo(x + pts[i], y + pts[i + 1]);
    ctx.fill();
  };
  const disc = (color: string, cx: number, cy: number, r: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + cx, y + cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  rect(a, 0, 0, w, h);
  switch (flag.layout) {
    case 'biH':
      rect(b, 0, h / 2, w, h / 2 + 1);
      break;
    case 'biV':
      rect(b, w / 2, 0, w / 2 + 1, h);
      break;
    case 'triH':
      rect(b, 0, h / 3, w, h / 3);
      rect(c, 0, (2 * h) / 3, w, h / 3 + 1);
      break;
    case 'triV':
      rect(b, w / 3, 0, w / 3, h);
      rect(c, (2 * w) / 3, 0, w / 3 + 1, h);
      break;
    case 'cross':
    case 'nordic': {
      // A wide cross with a narrow one inside it; the Nordic one sits towards the hoist.
      const cx = flag.layout === 'nordic' ? w * 0.36 : w / 2;
      for (const [color, t] of [
        [c, h * 0.3],
        [b, h * 0.16],
      ] as const) {
        rect(color, 0, (h - t) / 2, w, t);
        rect(color, cx - t / 2, 0, t, h);
      }
      break;
    }
    case 'saltire':
      ctx.lineCap = 'butt';
      for (const [color, t] of [
        [c, h * 0.26],
        [b, h * 0.13],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = t;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y + h);
        ctx.moveTo(x + w, y);
        ctx.lineTo(x, y + h);
        ctx.stroke();
      }
      break;
    case 'quarters':
      rect(b, w / 2, 0, w / 2 + 1, h / 2);
      rect(b, 0, h / 2, w / 2, h / 2 + 1);
      rect(c, w / 2 - h * 0.04, 0, h * 0.08, h);
      rect(c, 0, h / 2 - h * 0.04, w, h * 0.08);
      break;
    case 'diagonal':
      poly(b, 0, h, w, 0, w, h);
      ctx.strokeStyle = c;
      ctx.lineWidth = h * 0.16;
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + w, y);
      ctx.stroke();
      break;
    case 'circle':
      disc(c, w / 2, h / 2, h * 0.4);
      disc(b, w / 2, h / 2, h * 0.32);
      break;
  }
  const o = flag.overlayColor ?? c;
  switch (flag.overlay) {
    case 'canton':
      rect(o, 0, 0, w * 0.45, h * 0.5);
      break;
    case 'hoist':
      rect(o, 0, 0, w * 0.3, h);
      break;
    case 'triangle':
      poly(o, 0, 0, w * 0.45, h / 2, 0, h);
      break;
    case 'border': {
      const t = h * 0.1;
      rect(o, 0, 0, w, t);
      rect(o, 0, h - t, w, t);
      rect(o, 0, 0, t, h);
      rect(o, w - t, 0, t, h);
      break;
    }
    case 'stripe':
      rect(o, 0, h * 0.4, w, h * 0.2);
      break;
    case 'disc':
      disc(o, w / 2, h / 2, h * 0.32);
      break;
  }
  const k = SIZE[flag.emblemSize ?? 'm'];
  const [ex, ey, er] = flag.emblemPlace === 'canton' ? [w * 0.225, h * 0.25, h * 0.17] : flag.emblemPlace === 'hoist' ? [w * (flag.overlay === 'triangle' ? 0.15 : 0.18), h / 2, h * 0.2] : [w / 2, h / 2, h * 0.27];
  ctx.fillStyle = ctx.strokeStyle = flag.emblemColor;
  emblem(ctx, flag.emblem, x + ex, y + ey, er * k);
  ctx.restore();
  ctx.strokeStyle = 'rgb(0 0 0 / 55%)';
  ctx.lineWidth = Math.max(1, h / 24);
  ctx.strokeRect(x, y, w, h);
}

/**
 * A picture that every browser can draw on a canvas. An SVG that only has a view box gets that as its size: without
 * one, Firefox lays it out in a 300 x 150 frame, so it lands squeezed and with bare strips at both sides.
 */
async function drawable(url: string): Promise<string> {
  if (!/\.svg($|\?)/.test(url)) return url;
  const svg = await fetch(url).then((r) => r.text());
  const root = /<svg\b[^>]*>/.exec(svg)?.[0];
  const box = root && /viewBox="[\d.-]+[ ,]+[\d.-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/.exec(root);
  if (!root || !box || /\s(width|height)=/.test(root)) return url;
  return `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg', `<svg width="${box[1]}" height="${box[2]}"`))}`;
}

/** Draws a picture into the rectangle the way CSS `object-fit: cover` shows it, so map and menus crop alike. */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number): void {
  const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 4 / 3;
  const [dw, dh] = ratio > w / h ? [h * ratio, h] : [w, w / ratio];
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

const cache = new Map<string, { canvas: HTMLCanvasElement; url: string }>();

/** The flag as a small image, rendered once per design: a canvas for the map, a data URL for the HUD. */
export function flagImage(flag: Flag): { canvas: HTMLCanvasElement; url: string } {
  const picture = flag.preset ? flagUrl(flag.preset) : undefined;
  const key = picture ? flag.preset! : JSON.stringify(flag);
  let entry = cache.get(key);
  if (!entry) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 96, height: 64 });
    const ctx = canvas.getContext('2d')!;
    // A library flag is a picture that arrives a moment later; until then the self-made design stands in.
    drawFlag(ctx, flag, 0, 0, 96, 64);
    if (picture) {
      const img = new Image();
      img.onload = () => {
        // Some pictures have clear parts (Nepal's two pennants): the stand-in must not show through.
        ctx.clearRect(0, 0, 96, 64);
        drawCover(ctx, img, 96, 64);
        ctx.strokeStyle = 'rgb(0 0 0 / 55%)';
        ctx.lineWidth = 3;
        ctx.strokeRect(0, 0, 96, 64);
      };
      void drawable(picture).then((src) => (img.src = src), () => (img.src = picture));
    }
    cache.set(key, (entry = { canvas, url: picture ?? canvas.toDataURL() }));
  }
  return entry;
}

/** The flag a faction flies: a player's own, an AI nation's real one, or none. */
export function factionFlag(f: Faction): Flag | null {
  if (f.nation) return f.nation.flag;
  return f.flag && flagUrl(f.flag) ? { layout: 'triH', colors: ['#555555', '#777777', '#555555'], emblem: 'none', emblemColor: '#ffffff', preset: f.flag } : null;
}

/** An `<img>` of the flag, sized by CSS (`.flag`). */
export function flagElement(flag: Flag): HTMLImageElement {
  return Object.assign(new Image(), { src: flagImage(flag).url, className: 'flag', alt: '' });
}

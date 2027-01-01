/**
 * Colour vision mode: which deficiency the player has, and how far two colours stay apart for such eyes. Display
 * only; the simulation never hears of it.
 */
export type Vision = 'normal' | 'protan' | 'deutan' | 'tritan';

const KEY = 'osm-front:vision';
const listeners: (() => void)[] = [];
const parse = (v: string | null): Vision => (v === 'protan' || v === 'deutan' || v === 'tritan' ? v : 'normal');

let current: Vision = 'normal';
try {
  current = parse(localStorage.getItem(KEY));
} catch {
  // no storage (tests, cookies off): normal
}
const show = (): void => {
  if (typeof document !== 'undefined') document.documentElement.dataset.vision = current;
};
show();

export const vision = (): Vision => current;

export function setVision(v: Vision): void {
  current = parse(v);
  try {
    localStorage.setItem(KEY, current);
  } catch {
    // kept for this visit only
  }
  show();
  for (const cb of listeners) cb();
}

export function onVision(cb: () => void): void {
  listeners.push(cb);
}

/** Machado et al. 2009, severity 1, on linear RGB. */
const MATRIX: Record<Exclude<Vision, 'normal'>, number[]> = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

const linear = (v: number) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);

/** The colour as somebody with this deficiency sees it, in OKLab: there equal steps look equally big. */
export function seen([r8, g8, b8]: readonly number[], v: Vision): [L: number, a: number, b: number] {
  let r = linear(r8), g = linear(g8), b = linear(b8);
  if (v !== 'normal') {
    const m = MATRIX[v];
    const clip = (x: number) => Math.max(0, Math.min(1, x));
    [r, g, b] = [clip(m[0] * r + m[1] * g + m[2] * b), clip(m[3] * r + m[4] * g + m[5] * b), clip(m[6] * r + m[7] * g + m[8] * b)];
  }
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

export function distance(a: readonly number[], b: readonly number[], v: Vision): number {
  const x = seen(a, v), y = seen(b, v);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

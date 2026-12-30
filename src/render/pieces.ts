import cannon from '../assets/3d/cannon.webp';
import cavalry from '../assets/3d/cavalry.webp';
import infantry from '../assets/3d/infantry.webp';

/** The playing pieces of the province game: neutral white renderings (scripts/blender), tinted per owner. */
const SOURCES = { infantry, cavalry, cannon };
export type Piece = keyof typeof SOURCES;

/** What stands on a province: foot soldiers, a rider from 5 troops, a cannon from 10. */
export const pieceFor = (troops: number): Piece => (troops >= 10 ? 'cannon' : troops >= 5 ? 'cavalry' : 'infantry');

const SIZE = 128;
/** Light rim around a piece, so that it stands out from land in its own colour. */
const RIM = 5;
const images = new Map<Piece, HTMLImageElement>();
const sprites = new Map<string, HTMLCanvasElement>();

/** The piece in `color` with a light rim, square; null until its picture has loaded. */
export function pieceSprite(piece: Piece, [r, g, b]: readonly number[]): HTMLCanvasElement | null {
  const key = `${piece} ${r} ${g} ${b}`;
  const done = sprites.get(key);
  if (done) return done;
  let img = images.get(piece);
  if (!img) {
    images.set(piece, (img = new Image()));
    img.src = SOURCES[piece];
  }
  if (!img.complete || img.naturalWidth === 0) return null;
  const source = img;
  /** The picture's shape, coloured by `mode`: multiplied to keep its shading, or filled flat. */
  const cut = (fill: string, mode: GlobalCompositeOperation) => {
    const c = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, SIZE, SIZE);
    ctx.globalCompositeOperation = mode;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(source, 0, 0, SIZE, SIZE);
    return c;
  };
  // Very dark colours would swallow the shading: lifted a little.
  const lift = (v: number) => Math.round(36 + (v * 219) / 255);
  const body = cut(`rgb(${lift(r)} ${lift(g)} ${lift(b)})`, 'multiply');
  const rim = cut('#fbf3df', 'source-in');
  const out = Object.assign(document.createElement('canvas'), { width: SIZE + 2 * RIM, height: SIZE + 2 * RIM });
  const ctx = out.getContext('2d')!;
  for (let i = 0; i < 16; i++) ctx.drawImage(rim, RIM + RIM * Math.cos((i * Math.PI) / 8), RIM + RIM * Math.sin((i * Math.PI) / 8));
  ctx.drawImage(body, RIM, RIM);
  sprites.set(key, out);
  return out;
}

/**
 * Sound effects: MP3 files rendered offline by scripts/audio/render-sounds.py, mixed with the Web Audio API.
 * Effects -> own gain (and low-pass when far away) -> pan -> bus -> limiter -> master volume.
 */
export type Sound = 'click' | 'order' | 'refuse' | 'build' | 'attack' | 'explosion' | 'hit' | 'nuke' | 'intercept' | 'landing' | 'salvo' | 'alarm' | 'offer' | 'victory' | 'defeat' | 'battle' | 'capital' | 'conquer'
  | 'sell' | 'upgrade' | 'mirv' | 'dice' | 'place' | 'reward' | 'invite';

const STORAGE_KEY = 'osm-front:volume';
const DEFAULT_VOLUME = 0.6;
/** The same effect is not started again within this many milliseconds: twenty explosions in one tick are one bang. */
const MIN_GAP_MS = 70;
/** Effects of a war that goes on for an hour get a longer gap. */
const GAPS: Partial<Record<Sound, number>> = { salvo: 900, attack: 2500, conquer: 8000, battle: 900, hit: 300, landing: 1500, explosion: 150 };
/** Each of these heard within the last `WEAR_MS` makes the next one quieter: the first shot is news, the tenth is not. */
const WEARING = new Set<Sound>(['attack', 'conquer', 'battle', 'hit', 'salvo', 'landing', 'explosion', 'dice']);
const WEAR_MS = 30_000;
/** How loud an effect still is after `heard` recent ones of its kind: never below a third. */
export const worn = (heard: number): number => Math.max(0.33, 0.8 ** heard);

/** Per effect: gain in the mix (the files are already levelled by class) and how many may sound at once. */
const MIX: Record<Sound, { gain: number; voices: number }> = {
  click: { gain: 0.8, voices: 3 },
  order: { gain: 0.9, voices: 2 },
  refuse: { gain: 0.9, voices: 1 },
  build: { gain: 0.9, voices: 3 },
  sell: { gain: 0.9, voices: 2 },
  upgrade: { gain: 0.9, voices: 2 },
  place: { gain: 1, voices: 4 },
  dice: { gain: 1, voices: 2 },
  hit: { gain: 0.6, voices: 3 },
  battle: { gain: 0.6, voices: 2 },
  salvo: { gain: 0.6, voices: 2 },
  landing: { gain: 0.9, voices: 2 },
  intercept: { gain: 0.9, voices: 3 },
  alarm: { gain: 1, voices: 1 },
  offer: { gain: 1, voices: 1 },
  reward: { gain: 0.9, voices: 2 },
  invite: { gain: 1, voices: 1 },
  conquer: { gain: 0.7, voices: 1 },
  explosion: { gain: 1, voices: 3 },
  attack: { gain: 0.6, voices: 1 },
  capital: { gain: 1, voices: 1 },
  mirv: { gain: 1, voices: 2 },
  victory: { gain: 1, voices: 1 },
  defeat: { gain: 1, voices: 1 },
  nuke: { gain: 1, voices: 2 },
};
/** Effects heard again and again: pitch and level vary a little. */
const REPEATING = new Set<Sound>(['build', 'explosion', 'hit', 'salvo', 'battle', 'dice', 'place', 'intercept', 'landing']);
/** Very short interface effects: still worth playing when their file arrives just after they were asked for. */
const SHORT_UI: Sound[] = ['click', 'order', 'refuse'];
const LATE_MS = 150;
/** These push everything else down while they go off. */
const DUCKING = new Set<Sound>(['nuke', 'mirv']);

/** URLs of each effect's files: `name.mp3`, or `name-1.mp3`, `name-2.mp3`, ... */
export const soundFiles: Partial<Record<Sound, string[]>> = {};
const assets = import.meta.glob<string>('../assets/sounds/*.mp3', { eager: true, query: '?url', import: 'default' });
for (const path of Object.keys(assets).sort()) {
  const name = path.slice(path.lastIndexOf('/') + 1).replace(/(-\d+)?\.mp3$/, '') as Sound;
  (soundFiles[name] ??= []).push(assets[path]);
}

/** Whether an effect asked for at `now` comes too soon after the last one of its kind. */
export const tooSoon = (name: Sound, last: number | undefined, now: number): boolean => last !== undefined && now - last < (GAPS[name] ?? MIN_GAP_MS);

/** Which of `count` variations to play: any but `previous`. `random` is in [0, 1). */
export function pickVariation(count: number, previous: number | undefined, random: number): number {
  if (previous === undefined || count < 2) return Math.floor(random * count);
  const i = Math.floor(random * (count - 1));
  return i >= previous ? i + 1 : i;
}

/** Seconds of silence before the sound starts (MP3 encoders pad the beginning). */
export function findOnset(data: Float32Array, sampleRate: number, threshold = 0.004): number {
  const i = data.findIndex((v) => Math.abs(v) > threshold);
  // Start a millisecond early so the attack is not cut into.
  return i < 0 ? 0 : Math.max(0, i / sampleRate - 0.001);
}

let volume = DEFAULT_VOLUME;
try {
  const stored = Number(localStorage.getItem(STORAGE_KEY) ?? DEFAULT_VOLUME);
  if (stored >= 0 && stored <= 1) volume = stored;
} catch {
  // No storage (disabled, or not in a browser): the default.
}

interface Clip {
  buffer: AudioBuffer;
  offset: number;
}

let ctx: AudioContext | null = null;
let master: GainNode;
let limiter: DynamicsCompressorNode;
/** Everything that a nuke pushes down; nukes themselves go straight to the limiter. */
let others: GainNode;
const clips = new Map<Sound, (Clip | undefined)[]>();
const loading = new Map<Sound, Promise<void>>();
const lastPlayed = new Map<Sound, number>();
/** When the effects that wear were heard of late. */
const heard = new Map<Sound, number[]>();
const lastVariation = new Map<Sound, number>();
const sounding = new Map<Sound, number>();
/** What was played most recently, newest last - for the browser console and automated tests. */
export const played: Sound[] = [];

export const getVolume = () => volume;

/** Sets the master volume, 0 (silent) to 1, and remembers it. */
export function setVolume(v: number): void {
  volume = Math.max(0, Math.min(1, v));
  if (ctx) master.gain.value = volume;
  try {
    localStorage.setItem(STORAGE_KEY, `${volume}`);
  } catch {
    // Storage disabled: the setting holds for this visit.
  }
}

async function decode(context: AudioContext, url: string): Promise<Clip | undefined> {
  try {
    const response = await fetch(url);
    if (!response.ok) return undefined;
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    return { buffer, offset: findOnset(buffer.getChannelData(0), buffer.sampleRate) };
  } catch {
    // A missing or broken file: that effect stays silent.
    return undefined;
  }
}

function load(context: AudioContext, name: Sound): Promise<void> {
  let job = loading.get(name);
  if (!job) {
    job = Promise.all((soundFiles[name] ?? []).map((url) => decode(context, url))).then((decoded) => {
      clips.set(name, decoded);
    });
    loading.set(name, job);
  }
  return job;
}

// Browsers only let a page make sound after the user has touched it.
function unlock(): void {
  if (!ctx) {
    const context = new AudioContext();
    ctx = context;
    master = context.createGain();
    master.gain.value = volume;
    limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 3;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.2;
    // The compressor adds make-up gain on its own; take it back out.
    const trim = context.createGain();
    trim.gain.value = 0.8;
    others = context.createGain();
    others.connect(limiter).connect(trim).connect(master).connect(context.destination);
    // The interface first, then the rest.
    void Promise.all(SHORT_UI.map((n) => load(context, n))).then(() => {
      for (const name of Object.keys(soundFiles) as Sound[]) void load(context, name);
    });
  }
  if (ctx.state === 'suspended') void ctx.resume();
}
if (typeof window !== 'undefined') {
  addEventListener('pointerdown', unlock, true);
  addEventListener('keydown', unlock, true);
}

function start(context: AudioContext, name: Sound, loudness: number, pan: number): void {
  const list = clips.get(name);
  const { gain, voices } = MIX[name];
  if (!list?.length || (sounding.get(name) ?? 0) >= voices) return;
  const variation = pickVariation(list.length, lastVariation.get(name), Math.random());
  const clip = list[variation];
  if (!clip) return;
  lastVariation.set(name, variation);

  const varies = REPEATING.has(name);
  const source = context.createBufferSource();
  source.buffer = clip.buffer;
  if (varies) source.playbackRate.value = 0.96 + Math.random() * 0.08;
  const amp = context.createGain();
  amp.gain.value = gain * loudness * (varies ? 0.85 + Math.random() * 0.15 : 1);
  let out: AudioNode = source.connect(amp);
  if (loudness < 0.5) {
    // Far away is dull, not only quiet.
    const far = context.createBiquadFilter();
    far.type = 'lowpass';
    far.frequency.value = 600 + loudness * 5000;
    out = out.connect(far);
  }
  const panner = context.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  out.connect(panner).connect(DUCKING.has(name) ? limiter : others);

  if (DUCKING.has(name)) {
    const t = context.currentTime;
    others.gain.cancelScheduledValues(t);
    others.gain.setTargetAtTime(0.35, t, 0.03);
    others.gain.setTargetAtTime(1, t + 1.5, 0.3);
  }
  sounding.set(name, (sounding.get(name) ?? 0) + 1);
  source.onended = () => {
    sounding.set(name, sounding.get(name)! - 1);
    panner.disconnect();
  };
  source.start(0, clip.offset);
}

/**
 * Plays an effect, `loudness` 0 to 1 of the master volume, `pan` -1 (left) to 1 (right).
 * Silent until the user has interacted with the page. False if it came too soon after the last one of its kind.
 */
export function play(name: Sound, loudness = 1, pan = 0): boolean {
  const now = performance.now();
  if (tooSoon(name, lastPlayed.get(name), now)) return false;
  lastPlayed.set(name, now);
  played.push(name);
  if (played.length > 50) played.shift();
  const context = ctx;
  if (WEARING.has(name)) {
    const recent = (heard.get(name) ?? []).filter((t) => now - t < WEAR_MS);
    loudness *= worn(recent.length);
    heard.set(name, [...recent, now]);
  }
  if (!context || context.state !== 'running' || volume === 0) return true;
  if (clips.has(name)) start(context, name, loudness, pan);
  else {
    const job = load(context, name);
    if (SHORT_UI.includes(name)) {
      void job.then(() => {
        if (performance.now() - now < LATE_MS) start(context, name, loudness, pan);
      });
    }
  }
  return true;
}

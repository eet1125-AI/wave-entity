import * as Tone from 'tone';
import { Rng } from '../lib/random';

export type OscType = 'sine' | 'triangle' | 'sawtooth' | 'square';
export type LfoTarget = 'off' | 'cutoff' | 'pitch' | 'amp';
export type FilterType = 'lowpass' | 'highpass' | 'bandpass';

export const PATCH_CATEGORIES = [
  '808 Bass',
  'Sub Bass',
  'Reese Bass',
  'Aggressive Bass',
  'Synth Lead',
  'Dark Pad',
  'Bell',
  'Pluck',
  'Keys',
  'Atmosphere',
  'Sci-Fi FX',
] as const;
export type PatchCategory = (typeof PATCH_CATEGORIES)[number];

export interface OscDef {
  on: boolean;
  type: OscType;
  octave: number; // -2..2
  semi: number; // -12..12
  detune: number; // cents
  level: number; // 0..1
  unison: number; // 1..7 voices
  spread: number; // cents between unison voices
}

export interface Env {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

export interface SynthPatch {
  id: string;
  name: string;
  category: PatchCategory;
  osc1: OscDef;
  osc2: OscDef;
  sub: number; // 0..1 sine one octave down
  noise: number; // 0..1
  filter: { type: FilterType; cutoff: number; resonance: number; envAmount: number };
  amp: Env;
  fenv: Env;
  pitchEnv: { amount: number; time: number }; // semitones, seconds
  lfo: { target: LfoTarget; rate: number; depth: number; shape: OscType };
  mono: boolean;
  glide: number;
  fx: {
    distortion: number;
    saturation: number;
    chorus: number;
    delay: number;
    delayTime: number; // seconds
    delayFeedback: number;
    reverb: number;
    reverbSize: number; // seconds
  };
  intensity: number; // 0..1 macro
  volume: number; // dB
}

const osc = (p: Partial<OscDef> = {}): OscDef => ({ on: true, type: 'sawtooth', octave: 0, semi: 0, detune: 0, level: 0.8, unison: 1, spread: 15, ...p });
const off = (): OscDef => osc({ on: false, level: 0 });

export const BASE_PATCH: SynthPatch = {
  id: 'init',
  name: 'Init',
  category: 'Synth Lead',
  osc1: osc(),
  osc2: off(),
  sub: 0,
  noise: 0,
  filter: { type: 'lowpass', cutoff: 3000, resonance: 1, envAmount: 0.3 },
  amp: { attack: 0.005, decay: 0.3, sustain: 0.7, release: 0.3 },
  fenv: { attack: 0.005, decay: 0.4, sustain: 0.3, release: 0.4 },
  pitchEnv: { amount: 0, time: 0.05 },
  lfo: { target: 'off', rate: 4, depth: 0.3, shape: 'sine' },
  mono: false,
  glide: 0.05,
  fx: { distortion: 0, saturation: 0.1, chorus: 0, delay: 0, delayTime: 0.32, delayFeedback: 0.3, reverb: 0.15, reverbSize: 2.5 },
  intensity: 0.5,
  volume: -8,
};

type PatchSeed = Omit<Partial<SynthPatch>, 'filter' | 'amp' | 'fenv' | 'pitchEnv' | 'lfo' | 'fx'> & {
  filter?: Partial<SynthPatch['filter']>;
  amp?: Partial<Env>;
  fenv?: Partial<Env>;
  pitchEnv?: Partial<SynthPatch['pitchEnv']>;
  lfo?: Partial<SynthPatch['lfo']>;
  fx?: Partial<SynthPatch['fx']>;
};

export function makePatch(seed: PatchSeed): SynthPatch {
  const b = BASE_PATCH;
  return {
    ...b,
    ...seed,
    osc1: seed.osc1 ?? b.osc1,
    osc2: seed.osc2 ?? b.osc2,
    filter: { ...b.filter, ...seed.filter },
    amp: { ...b.amp, ...seed.amp },
    fenv: { ...b.fenv, ...seed.fenv },
    pitchEnv: { ...b.pitchEnv, ...seed.pitchEnv },
    lfo: { ...b.lfo, ...seed.lfo },
    fx: { ...b.fx, ...seed.fx },
  } as SynthPatch;
}

export const FACTORY_PATCHES: SynthPatch[] = [
  makePatch({ id: 'f-808-boom', name: 'Boom 808', category: '808 Bass', osc1: osc({ type: 'sine', level: 1 }), osc2: osc({ type: 'triangle', level: 0.25 }), filter: { cutoff: 900, resonance: 0.7, envAmount: 0.1 }, amp: { attack: 0.002, decay: 1.4, sustain: 0.5, release: 0.5 }, pitchEnv: { amount: 12, time: 0.04 }, mono: true, glide: 0.08, fx: { saturation: 0.35, reverb: 0 }, volume: -4 }),
  makePatch({ id: 'f-808-grit', name: 'Gritty 808', category: '808 Bass', osc1: osc({ type: 'sine', level: 1 }), osc2: osc({ type: 'square', level: 0.15 }), filter: { cutoff: 2500, resonance: 1, envAmount: 0.2 }, amp: { attack: 0.002, decay: 1, sustain: 0.65, release: 0.35 }, pitchEnv: { amount: 15, time: 0.03 }, mono: true, glide: 0.07, fx: { distortion: 0.5, saturation: 0.6, reverb: 0 }, volume: -7 }),
  makePatch({ id: 'f-sub-pure', name: 'Pure Sub', category: 'Sub Bass', osc1: osc({ type: 'sine', level: 1 }), filter: { cutoff: 300, resonance: 0.5, envAmount: 0 }, amp: { attack: 0.01, decay: 0.3, sustain: 1, release: 0.25 }, mono: true, fx: { saturation: 0.05, reverb: 0 }, volume: -3 }),
  makePatch({ id: 'f-sub-warm', name: 'Warm Sub', category: 'Sub Bass', osc1: osc({ type: 'triangle', level: 0.9 }), sub: 0.6, filter: { cutoff: 450, resonance: 1, envAmount: 0.1 }, amp: { attack: 0.01, decay: 0.4, sustain: 0.9, release: 0.2 }, mono: true, fx: { saturation: 0.3, reverb: 0 }, volume: -5 }),
  makePatch({ id: 'f-reese-classic', name: 'Classic Reese', category: 'Reese Bass', osc1: osc({ unison: 3, spread: 22 }), osc2: osc({ detune: -11, unison: 2, spread: 14, level: 0.7 }), sub: 0.5, filter: { cutoff: 900, resonance: 2, envAmount: 0.2 }, lfo: { target: 'cutoff', rate: 0.25, depth: 0.35 }, amp: { attack: 0.01, decay: 0.5, sustain: 0.9, release: 0.3 }, mono: true, fx: { distortion: 0.25, saturation: 0.4, chorus: 0.3, reverb: 0.05 }, volume: -12 }),
  makePatch({ id: 'f-reese-dark', name: 'Dark Reese', category: 'Reese Bass', osc1: osc({ unison: 4, spread: 30 }), osc2: osc({ type: 'square', octave: -1, detune: 7, level: 0.5 }), sub: 0.4, filter: { cutoff: 600, resonance: 4, envAmount: 0.1 }, lfo: { target: 'cutoff', rate: 0.15, depth: 0.5, shape: 'triangle' }, mono: true, fx: { distortion: 0.45, saturation: 0.5, reverb: 0.08 }, volume: -13 }),
  makePatch({ id: 'f-aggro-growl', name: 'Growl Bass', category: 'Aggressive Bass', osc1: osc({ type: 'square', level: 0.8 }), osc2: osc({ type: 'sawtooth', semi: 7, level: 0.5 }), sub: 0.5, filter: { type: 'bandpass', cutoff: 700, resonance: 6, envAmount: 0.4 }, lfo: { target: 'cutoff', rate: 6, depth: 0.6, shape: 'triangle' }, mono: true, fx: { distortion: 0.75, saturation: 0.6, reverb: 0.05 }, volume: -14 }),
  makePatch({ id: 'f-aggro-punch', name: 'Punch Saw Bass', category: 'Aggressive Bass', osc1: osc({ unison: 2, spread: 12 }), sub: 0.7, filter: { cutoff: 400, resonance: 3, envAmount: 0.8 }, fenv: { attack: 0.001, decay: 0.18, sustain: 0.1, release: 0.2 }, amp: { attack: 0.001, decay: 0.3, sustain: 0.6, release: 0.15 }, mono: true, fx: { distortion: 0.5, saturation: 0.5, reverb: 0 }, volume: -12 }),
  makePatch({ id: 'f-lead-trap', name: 'Trap Lead', category: 'Synth Lead', osc1: osc({ type: 'square', level: 0.7 }), osc2: osc({ type: 'sawtooth', octave: 1, level: 0.3 }), filter: { cutoff: 3500, resonance: 1.5, envAmount: 0.3 }, lfo: { target: 'pitch', rate: 5.5, depth: 0.15 }, amp: { attack: 0.005, decay: 0.2, sustain: 0.7, release: 0.25 }, fx: { delay: 0.25, reverb: 0.25 }, volume: -14 }),
  makePatch({ id: 'f-lead-super', name: 'Super Lead', category: 'Synth Lead', osc1: osc({ unison: 7, spread: 35 }), osc2: osc({ octave: 1, unison: 3, spread: 20, level: 0.4 }), filter: { cutoff: 6000, resonance: 1, envAmount: 0.2 }, amp: { attack: 0.01, decay: 0.3, sustain: 0.8, release: 0.4 }, fx: { chorus: 0.3, delay: 0.2, reverb: 0.3 }, volume: -18 }),
  makePatch({ id: 'f-lead-acid', name: 'Acid Lead', category: 'Synth Lead', osc1: osc({ type: 'sawtooth' }), filter: { cutoff: 500, resonance: 12, envAmount: 0.75 }, fenv: { attack: 0.001, decay: 0.25, sustain: 0.1, release: 0.2 }, mono: true, glide: 0.06, fx: { distortion: 0.3, delay: 0.2, reverb: 0.1 }, volume: -14 }),
  makePatch({ id: 'f-pad-dark', name: 'Shadow Pad', category: 'Dark Pad', osc1: osc({ unison: 4, spread: 25, level: 0.6 }), osc2: osc({ type: 'triangle', octave: -1, level: 0.5 }), filter: { cutoff: 900, resonance: 2, envAmount: 0.2 }, fenv: { attack: 1.5, decay: 2, sustain: 0.5, release: 2 }, amp: { attack: 1.2, decay: 1, sustain: 0.85, release: 2.5 }, lfo: { target: 'cutoff', rate: 0.2, depth: 0.3 }, fx: { chorus: 0.5, reverb: 0.55, reverbSize: 5 }, volume: -16 }),
  makePatch({ id: 'f-pad-choir', name: 'Haunted Choir', category: 'Dark Pad', osc1: osc({ type: 'triangle', unison: 5, spread: 18 }), osc2: osc({ type: 'sine', octave: 1, level: 0.4 }), noise: 0.05, filter: { type: 'bandpass', cutoff: 1100, resonance: 2, envAmount: 0.1 }, amp: { attack: 0.9, decay: 1, sustain: 0.9, release: 2 }, lfo: { target: 'amp', rate: 3, depth: 0.15 }, fx: { chorus: 0.6, reverb: 0.6, reverbSize: 6 }, volume: -12 }),
  makePatch({ id: 'f-bell-glass', name: 'Glass Bell', category: 'Bell', osc1: osc({ type: 'sine', level: 0.8 }), osc2: osc({ type: 'sine', octave: 2, semi: 7, level: 0.35 }), filter: { cutoff: 8000, envAmount: 0 }, amp: { attack: 0.001, decay: 1.6, sustain: 0, release: 1.6 }, fx: { delay: 0.25, reverb: 0.4, reverbSize: 4 }, volume: -10 }),
  makePatch({ id: 'f-bell-dark', name: 'Dark Music Box', category: 'Bell', osc1: osc({ type: 'triangle', level: 0.8 }), osc2: osc({ type: 'sine', octave: 1, semi: 11, detune: 8, level: 0.3 }), filter: { cutoff: 3000, envAmount: 0.2 }, amp: { attack: 0.001, decay: 1.2, sustain: 0, release: 1.2 }, fx: { saturation: 0.2, reverb: 0.45, reverbSize: 4 }, volume: -9 }),
  makePatch({ id: 'f-pluck-trap', name: 'Trap Pluck', category: 'Pluck', osc1: osc({ type: 'sawtooth', unison: 2, spread: 10 }), filter: { cutoff: 700, resonance: 2, envAmount: 0.7 }, fenv: { attack: 0.001, decay: 0.2, sustain: 0, release: 0.2 }, amp: { attack: 0.001, decay: 0.35, sustain: 0, release: 0.3 }, fx: { delay: 0.3, reverb: 0.25 }, volume: -10 }),
  makePatch({ id: 'f-pluck-koto', name: 'Dark Koto', category: 'Pluck', osc1: osc({ type: 'triangle' }), osc2: osc({ type: 'square', octave: 1, level: 0.15 }), filter: { cutoff: 1500, resonance: 4, envAmount: 0.6 }, fenv: { attack: 0.001, decay: 0.15, sustain: 0, release: 0.2 }, amp: { attack: 0.001, decay: 0.6, sustain: 0, release: 0.4 }, pitchEnv: { amount: 1, time: 0.02 }, fx: { reverb: 0.3 }, volume: -8 }),
  makePatch({ id: 'f-keys-rhodes', name: 'Dusty Keys', category: 'Keys', osc1: osc({ type: 'sine' }), osc2: osc({ type: 'triangle', octave: 1, level: 0.25 }), filter: { cutoff: 2200, envAmount: 0.3 }, amp: { attack: 0.003, decay: 1.5, sustain: 0.25, release: 0.6 }, lfo: { target: 'amp', rate: 4.5, depth: 0.12 }, fx: { saturation: 0.3, chorus: 0.25, reverb: 0.2 }, volume: -7 }),
  makePatch({ id: 'f-keys-organ', name: 'Night Organ', category: 'Keys', osc1: osc({ type: 'sine' }), osc2: osc({ type: 'sine', octave: 1, level: 0.5 }), sub: 0.4, filter: { cutoff: 4000, envAmount: 0 }, amp: { attack: 0.01, decay: 0.1, sustain: 1, release: 0.15 }, fx: { chorus: 0.5, reverb: 0.2 }, volume: -10 }),
  makePatch({ id: 'f-atmo-wind', name: 'Void Wind', category: 'Atmosphere', osc1: off(), osc2: osc({ type: 'sine', octave: -1, level: 0.3 }), noise: 0.7, filter: { type: 'bandpass', cutoff: 900, resonance: 5, envAmount: 0.2 }, amp: { attack: 1.5, decay: 1, sustain: 0.9, release: 3 }, lfo: { target: 'cutoff', rate: 0.12, depth: 0.7, shape: 'triangle' }, fx: { reverb: 0.7, reverbSize: 8, delay: 0.2 }, volume: -12 }),
  makePatch({ id: 'f-atmo-drone', name: 'Cinema Drone', category: 'Atmosphere', osc1: osc({ unison: 5, spread: 12, octave: -1 }), osc2: osc({ type: 'square', semi: 7, level: 0.3 }), filter: { cutoff: 500, resonance: 3, envAmount: 0.3 }, fenv: { attack: 3, decay: 3, sustain: 0.6, release: 3 }, amp: { attack: 2, decay: 2, sustain: 0.9, release: 4 }, lfo: { target: 'cutoff', rate: 0.08, depth: 0.5 }, fx: { distortion: 0.15, chorus: 0.4, reverb: 0.6, reverbSize: 8 }, volume: -16 }),
  makePatch({ id: 'f-fx-laser', name: 'Laser Zap', category: 'Sci-Fi FX', osc1: osc({ type: 'square' }), filter: { cutoff: 5000, resonance: 6, envAmount: 0.5 }, amp: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.2 }, pitchEnv: { amount: 24, time: 0.3 }, fx: { delay: 0.35, delayFeedback: 0.5, reverb: 0.2 }, volume: -16 }),
  makePatch({ id: 'f-fx-alarm', name: 'Alien Alarm', category: 'Sci-Fi FX', osc1: osc({ type: 'sawtooth' }), osc2: osc({ type: 'square', semi: 6, level: 0.5 }), filter: { cutoff: 2000, resonance: 8, envAmount: 0.2 }, lfo: { target: 'pitch', rate: 7, depth: 1, shape: 'square' }, amp: { attack: 0.01, decay: 0.2, sustain: 0.8, release: 0.3 }, fx: { distortion: 0.3, delay: 0.3, reverb: 0.3 }, volume: -18 }),
  makePatch({ id: 'f-fx-riser', name: 'Noise Riser', category: 'Sci-Fi FX', osc1: osc({ type: 'sawtooth', level: 0.3 }), noise: 0.8, filter: { cutoff: 300, resonance: 4, envAmount: 1 }, fenv: { attack: 3, decay: 0.5, sustain: 1, release: 1 }, amp: { attack: 2.5, decay: 0.5, sustain: 1, release: 1 }, pitchEnv: { amount: -12, time: 3 }, fx: { reverb: 0.5, reverbSize: 6 }, volume: -14 }),
];

// ---------- Randomiser ----------

/** Random patch tuned to a category, so "randomize" still gives a usable sound. */
export function randomPatch(category: PatchCategory, chaos = 0.3, seed?: number): SynthPatch {
  const r = new Rng(seed);
  const types: OscType[] = ['sine', 'triangle', 'sawtooth', 'square'];
  const bass = category.includes('Bass');
  const pad = category === 'Dark Pad' || category === 'Atmosphere';
  const percussive = category === 'Bell' || category === 'Pluck' || category === 'Keys';
  const wild = category === 'Sci-Fi FX' || r.chance(chaos * 0.3);
  const o1: OscDef = osc({
    type: category === '808 Bass' || category === 'Sub Bass' ? r.pick(['sine', 'sine', 'triangle'] as OscType[]) : r.pick(types),
    unison: category === 'Sub Bass' ? 1 : category === 'Reese Bass' || pad || r.chance(0.3) ? r.int(2, 6) : 1,
    spread: Math.round(r.range(6, 40)),
    level: r.range(0.6, 1),
  });
  const o2: OscDef = r.chance(category === 'Sub Bass' ? 0.2 : 0.65)
    ? osc({ type: r.pick(types), octave: r.pick(bass ? [-1, 0, 0] : [-1, 0, 1, 1]), semi: r.chance(0.25 + chaos * 0.3) ? r.pick([3, 5, 7, 12, -5]) : 0, detune: Math.round(r.range(-15, 15)), level: r.range(0.2, 0.7), unison: r.chance(0.3) ? r.int(2, 4) : 1, spread: Math.round(r.range(5, 25)) })
    : off();
  const attack = pad ? r.range(0.4, 2.5) : percussive ? r.range(0.001, 0.01) : r.range(0.001, 0.05);
  const p = makePatch({
    id: `rnd-${r.seed}`,
    name: `Random ${category}`,
    category,
    osc1: o1,
    osc2: o2,
    sub: bass ? r.range(0.2, 0.8) : r.chance(0.2) ? r.range(0, 0.4) : 0,
    noise: category === 'Atmosphere' ? r.range(0.2, 0.8) : r.chance(0.15 + chaos * 0.2) ? r.range(0, 0.25) : 0,
    filter: {
      type: r.chance(0.12 + chaos * 0.2) ? r.pick(['bandpass', 'highpass'] as FilterType[]) : 'lowpass',
      cutoff: bass ? r.range(200, 1600) : r.range(500, 7000),
      resonance: r.chance(0.3 + chaos * 0.3) ? r.range(2, 12) : r.range(0.5, 2),
      envAmount: r.range(0, percussive ? 0.8 : 0.5),
    },
    amp: { attack, decay: r.range(0.1, pad ? 2.5 : 1.5), sustain: percussive ? r.range(0, 0.3) : r.range(0.4, 1), release: pad ? r.range(1, 4) : r.range(0.08, 0.8) },
    fenv: { attack: pad ? r.range(0.3, 3) : r.range(0.001, 0.05), decay: r.range(0.08, 1.5), sustain: r.range(0, 0.7), release: r.range(0.1, 1.5) },
    pitchEnv: { amount: category === '808 Bass' ? r.range(6, 18) : wild ? r.range(-24, 24) : r.chance(0.15) ? r.range(-3, 3) : 0, time: r.range(0.02, wild ? 1 : 0.1) },
    lfo: {
      target: r.chance(0.4 + chaos * 0.4) ? r.pick(['cutoff', 'pitch', 'amp'] as LfoTarget[]) : 'off',
      rate: wild ? r.range(0.1, 12) : r.range(0.1, 6),
      depth: r.range(0.05, wild ? 1 : 0.5),
      shape: r.pick(types),
    },
    mono: bass || (category === 'Synth Lead' && r.chance(0.4)),
    glide: r.range(0.02, 0.15),
    fx: {
      distortion: category === 'Aggressive Bass' ? r.range(0.4, 0.9) : r.chance(0.25 + chaos * 0.3) ? r.range(0, 0.6) : 0,
      saturation: r.range(0, 0.6),
      chorus: r.chance(0.35) ? r.range(0.1, 0.6) : 0,
      delay: bass ? 0 : r.chance(0.45) ? r.range(0.1, 0.4) : 0,
      delayTime: r.pick([0.16, 0.24, 0.32, 0.48]),
      delayFeedback: r.range(0.15, 0.55),
      reverb: bass ? r.range(0, 0.08) : r.range(0.1, pad ? 0.7 : 0.4),
      reverbSize: pad ? r.range(3, 8) : r.range(1.2, 4),
    },
    intensity: 0.5,
    volume: o1.unison > 3 ? -16 : -11,
  });
  return p;
}

// ---------- The synth ----------

interface ActiveVoice {
  midi: number;
  oscs: (Tone.Oscillator | Tone.FatOscillator)[];
  baseFreqs: number[];
  noise: Tone.Noise | null;
  filter: Tone.Filter;
  env: Tone.AmplitudeEnvelope;
  trem: Tone.Gain;
  mix: Tone.Gain;
  end: number;
  disposed: boolean;
}

function tanhCurve(drive: number): Float32Array {
  const n = 2048;
  const c = new Float32Array(n);
  const k = 1 + drive * 10;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return c;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Playable synthesizer built from a SynthPatch: two oscillators (with unison),
 * sub, noise, multimode filter with its own envelope, pitch envelope, LFO and an
 * effects chain. Works in the live context and in offline (WAV) rendering.
 */
export class PatchSynth {
  private patch: SynthPatch;
  private input: Tone.Gain;
  private dist: Tone.Distortion;
  private sat: Tone.WaveShaper;
  private chorus: Tone.Chorus;
  private delay: Tone.FeedbackDelay;
  private reverb: Tone.Reverb;
  private out: Tone.Volume;
  private lfo: Tone.LFO;
  private voices: ActiveVoice[] = [];
  private reverbSize = 0;
  private gcTimer: number | null = null;
  readonly ready: Promise<void>;

  constructor(patch: SynthPatch) {
    this.patch = patch;
    this.input = new Tone.Gain(1);
    this.dist = new Tone.Distortion({ distortion: 0, oversample: '2x' });
    this.sat = new Tone.WaveShaper(tanhCurve(0.1), 4096);
    this.chorus = new Tone.Chorus({ frequency: 1.5, delayTime: 3.5, depth: 0.7, wet: 0 }).start();
    this.delay = new Tone.FeedbackDelay({ delayTime: 0.32, feedback: 0.3, wet: 0 });
    this.reverb = new Tone.Reverb({ decay: patch.fx.reverbSize, wet: 0 });
    this.reverbSize = patch.fx.reverbSize;
    this.out = new Tone.Volume(patch.volume);
    this.input.chain(this.dist, this.sat, this.chorus, this.delay, this.reverb, this.out);
    this.lfo = new Tone.LFO({ frequency: 4, min: 0, max: 1 }).start();
    this.ready = this.reverb.ready.then(() => undefined);
    this.setPatch(patch);
  }

  get output(): Tone.Volume {
    return this.out;
  }

  connect(dest: Tone.InputNode) {
    this.out.connect(dest);
    return this;
  }

  chain(...nodes: Tone.InputNode[]) {
    this.out.chain(...nodes);
    return this;
  }

  /** Effective values after the Intensity macro. */
  private eff() {
    const p = this.patch;
    const k = p.intensity - 0.5; // -0.5..0.5
    return {
      cutoff: clamp(p.filter.cutoff * Math.pow(2, k * 2.4), 30, 18000),
      resonance: clamp(p.filter.resonance * (1 + k * 0.8), 0.1, 25),
      distortion: clamp(p.fx.distortion + k * 0.5, 0, 1),
      saturation: clamp(p.fx.saturation + k * 0.6, 0, 1),
    };
  }

  setPatch(p: SynthPatch) {
    this.patch = p;
    const e = this.eff();
    this.dist.distortion = e.distortion * 0.9;
    this.dist.wet.value = e.distortion > 0.01 ? 1 : 0;
    this.sat.curve = tanhCurve(e.saturation);
    this.chorus.wet.value = p.fx.chorus;
    this.delay.wet.value = p.fx.delay;
    this.delay.delayTime.value = p.fx.delayTime;
    this.delay.feedback.value = clamp(p.fx.delayFeedback, 0, 0.9);
    this.reverb.wet.value = p.fx.reverb;
    if (Math.abs(p.fx.reverbSize - this.reverbSize) > 0.25) {
      this.reverbSize = p.fx.reverbSize;
      this.reverb.decay = p.fx.reverbSize;
    }
    this.out.volume.value = p.volume;
    this.lfo.frequency.value = p.lfo.rate;
    this.lfo.type = p.lfo.shape;
    this.applyLfoRange();
    for (const v of this.voices) {
      if (v.disposed) continue;
      v.filter.type = p.filter.type;
      v.filter.Q.value = e.resonance;
    }
  }

  private applyLfoRange() {
    const { target, depth } = this.patch.lfo;
    if (target === 'cutoff') {
      this.lfo.min = -depth * 3600;
      this.lfo.max = depth * 3600;
    } else if (target === 'pitch') {
      this.lfo.min = -depth * 100;
      this.lfo.max = depth * 100;
    } else if (target === 'amp') {
      this.lfo.min = 1 - depth;
      this.lfo.max = 1;
    }
  }

  private createVoice(midi: number, time: number, velocity: number): ActiveVoice {
    const p = this.patch;
    const e = this.eff();
    // Build voice nodes in the synth's own context (matters for offline WAV rendering).
    const ctx = this.input.context;
    const base = Tone.Frequency(midi, 'midi').toFrequency();
    const mix = new Tone.Gain({ gain: 1, context: ctx });
    const filter = new Tone.Filter({ context: ctx, type: p.filter.type, frequency: e.cutoff, Q: e.resonance, rolloff: -24 });
    const trem = new Tone.Gain({ gain: 1, context: ctx });
    const env = new Tone.AmplitudeEnvelope({
      context: ctx,
      attack: Math.max(0.001, p.amp.attack),
      decay: Math.max(0.01, p.amp.decay),
      sustain: clamp(p.amp.sustain, 0, 1),
      release: Math.max(0.01, p.amp.release),
    });
    mix.chain(filter, env, trem, this.input);
    const oscs: (Tone.Oscillator | Tone.FatOscillator)[] = [];
    const baseFreqs: number[] = [];
    const levels = [p.osc1, p.osc2].filter((o) => o.on && o.level > 0);
    const norm = 1 / Math.max(1, levels.length + (p.sub > 0 ? 0.5 : 0));
    for (const o of levels) {
      const f = base * Math.pow(2, o.octave + o.semi / 12 + o.detune / 1200);
      const node =
        o.unison > 1
          ? new Tone.FatOscillator({ context: ctx, type: o.type, frequency: f, count: Math.round(clamp(o.unison, 2, 7)), spread: o.spread * (o.unison - 1) })
          : new Tone.Oscillator({ context: ctx, type: o.type, frequency: f });
      const g = new Tone.Gain({ gain: o.level * norm * (o.unison > 1 ? 0.7 : 1), context: ctx });
      node.chain(g, mix);
      oscs.push(node);
      baseFreqs.push(f);
    }
    if (p.sub > 0) {
      const sub = new Tone.Oscillator({ context: ctx, type: 'sine', frequency: base / 2 });
      const g = new Tone.Gain({ gain: p.sub * norm, context: ctx });
      sub.chain(g, mix);
      oscs.push(sub);
      baseFreqs.push(base / 2);
    }
    let noise: Tone.Noise | null = null;
    if (p.noise > 0) {
      noise = new Tone.Noise({ type: 'white', context: ctx });
      const g = new Tone.Gain({ gain: p.noise * 0.5, context: ctx });
      noise.chain(g, mix);
      noise.start(time);
    }
    // Pitch envelope
    oscs.forEach((o, i) => {
      const f = baseFreqs[i];
      if (Math.abs(p.pitchEnv.amount) > 0.01) {
        o.frequency.setValueAtTime(f * Math.pow(2, p.pitchEnv.amount / 12), time);
        o.frequency.exponentialRampToValueAtTime(f, time + Math.max(0.005, p.pitchEnv.time));
      }
      o.start(time);
    });
    // Filter envelope
    if (p.filter.envAmount > 0.001) {
      const peak = clamp(e.cutoff * Math.pow(2, p.filter.envAmount * 6), 30, 18000);
      const sus = clamp(e.cutoff * Math.pow(2, p.filter.envAmount * 6 * p.fenv.sustain), 30, 18000);
      filter.frequency.setValueAtTime(e.cutoff, time);
      filter.frequency.exponentialRampToValueAtTime(peak, time + Math.max(0.002, p.fenv.attack));
      filter.frequency.exponentialRampToValueAtTime(sus, time + Math.max(0.002, p.fenv.attack) + Math.max(0.01, p.fenv.decay));
    }
    // LFO routing (overrides the target's own value, which is neutral)
    if (p.lfo.target === 'cutoff') this.lfo.connect(filter.detune);
    else if (p.lfo.target === 'pitch') oscs.forEach((o) => this.lfo.connect(o.detune));
    else if (p.lfo.target === 'amp') this.lfo.connect(trem.gain);
    env.triggerAttack(time, clamp(velocity, 0.05, 1));
    const v: ActiveVoice = { midi, oscs, baseFreqs, noise, filter, env, trem, mix, end: Infinity, disposed: false };
    this.voices.push(v);
    this.scheduleGc();
    return v;
  }

  private releaseVoice(v: ActiveVoice, time: number) {
    const p = this.patch;
    v.env.triggerRelease(time);
    if (p.filter.envAmount > 0.001) {
      v.filter.frequency.cancelScheduledValues(time);
      v.filter.frequency.setTargetAtTime(this.eff().cutoff, time, Math.max(0.01, p.fenv.release / 3));
    }
    v.end = time + Math.max(0.01, p.amp.release) * 1.2 + 0.05;
    // Mono voices may be picked up again by a legato note, so they are stopped by
    // the cleanup timer instead of a scheduled stop.
    if (!p.mono) {
      const stopAt = v.end + 0.05;
      v.oscs.forEach((o) => o.stop(stopAt));
      v.noise?.stop(stopAt);
    }
  }

  private disposeVoice(v: ActiveVoice) {
    if (v.disposed) return;
    v.disposed = true;
    try {
      v.oscs.forEach((o) => o.dispose());
      v.noise?.dispose();
      v.filter.dispose();
      v.env.dispose();
      v.trem.dispose();
      v.mix.dispose();
    } catch {
      /* already gone */
    }
  }

  private scheduleGc() {
    if (this.gcTimer !== null || typeof window === 'undefined' || this.input.context instanceof Tone.OfflineContext) return;
    this.gcTimer = window.setInterval(() => {
      const now = Tone.now();
      this.voices = this.voices.filter((v) => {
        if (v.end < now - 0.2) {
          this.disposeVoice(v);
          return false;
        }
        return !v.disposed;
      });
      if (!this.voices.length && this.gcTimer !== null) {
        window.clearInterval(this.gcTimer);
        this.gcTimer = null;
      }
    }, 500);
  }

  /** Mono glide: retarget the held voice instead of starting a new one. */
  private glideTo(v: ActiveVoice, midi: number, time: number) {
    const ratio = Tone.Frequency(midi, 'midi').toFrequency() / Tone.Frequency(v.midi, 'midi').toFrequency();
    v.oscs.forEach((o, i) => {
      const target = v.baseFreqs[i] * ratio;
      o.frequency.cancelScheduledValues(time);
      o.frequency.setValueAtTime(o.frequency.getValueAtTime(time), time);
      o.frequency.exponentialRampToValueAtTime(target, time + Math.max(0.005, this.patch.glide));
      v.baseFreqs[i] = target;
    });
    v.midi = midi;
  }

  noteOn(midi: number, time = Tone.now(), velocity = 0.85) {
    if (this.patch.mono) {
      const held = this.voices.find((v) => !v.disposed && v.end === Infinity);
      if (held) {
        this.glideTo(held, midi, time);
        return;
      }
    }
    this.createVoice(midi, time, velocity);
  }

  noteOff(midi: number, time = Tone.now()) {
    for (const v of this.voices) if (!v.disposed && v.end === Infinity && v.midi === midi) this.releaseVoice(v, time);
  }

  triggerAttackRelease(freq: number, duration: Tone.Unit.Time, time: number, velocity = 0.85) {
    const midi = Math.round(Tone.Frequency(freq).toMidi());
    const dur = Tone.Time(duration).toSeconds();
    if (this.patch.mono) {
      const held = this.voices.find((v) => !v.disposed && v.end > time && v.end !== Infinity);
      if (held && held.end - Math.max(0.01, this.patch.amp.release) * 1.2 - 0.05 >= time - 0.01) {
        // Overlapping notes in mono mode glide (legato).
        held.env.cancel(time);
        held.filter.frequency.cancelScheduledValues(time);
        this.glideTo(held, midi, time);
        held.end = Infinity;
        this.releaseVoice(held, time + dur);
        return;
      }
    }
    const v = this.createVoice(midi, time, velocity);
    this.releaseVoice(v, time + dur);
  }

  releaseAll() {
    const now = Tone.now();
    for (const v of this.voices) if (!v.disposed && (v.end === Infinity || v.end > now)) this.releaseVoice(v, now);
  }

  dispose() {
    if (this.gcTimer !== null) window.clearInterval(this.gcTimer);
    this.voices.forEach((v) => this.disposeVoice(v));
    this.voices = [];
    [this.input, this.dist, this.sat, this.chorus, this.delay, this.reverb, this.out, this.lfo].forEach((n) => n.dispose());
  }
}

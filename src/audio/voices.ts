import * as Tone from 'tone';
import { PatchSynth, type SynthPatch } from './patch';

export type BuiltinVoiceId =
  | 'grandPiano'
  | 'darkPiano'
  | 'softKeys'
  | 'organ'
  | 'analogSynth'
  | 'supersaw'
  | 'sawLead'
  | 'arpSquare'
  | 'pluck'
  | 'darkBell'
  | 'strings'
  | 'glassPad'
  | 'subBass'
  // Synth presets added 2026-12
  | 'darkPad'
  | 'hauntedPad'
  | 'trapBell'
  | 'lofiKeys'
  | 'synthBrass'
  | 'filterPluck'
  | 'reeseBass'
  | 'hyperLead'
  // Sampled instruments (FluidR3 GM, CC BY 3.0), downloaded the first time they're picked
  | 'tineEP'
  | 'vibraphone'
  | 'musicBox'
  | 'celesta'
  | 'tubularBells'
  | 'kalimba'
  | 'nylonGuitar'
  | 'harp'
  | 'pizzicato'
  | 'realStrings'
  | 'choir'
  | 'voiceOohs'
  | 'flute'
  | 'brass'
  | 'frenchHorn';

/** Built-in voices, or a sound saved in the Sound Lab ("custom:<id>"). */
export type VoiceId = BuiltinVoiceId | `custom:${string}`;

export type VoiceCategory = 'Keys' | 'Synths' | 'Bells & Plucks' | 'Pads & Strings' | 'Choir & Orchestra' | 'Bass' | 'My Sounds';

/** Anything we can play notes on: synths and the sampled piano. */
export type PlayableInstrument = Tone.PolySynth | Tone.Sampler | PatchSynth;

const SAMPLES = `${import.meta.env.BASE_URL}samples/`;
const SAMPLE_BASE = `${SAMPLES}piano/`;

function pianoUrls(): Record<string, string> {
  const urls: Record<string, string> = {};
  for (let o = 1; o <= 7; o++) {
    for (const [n, f] of [['C', 'C'], ['D#', 'Ds'], ['F#', 'Fs'], ['A', 'A']]) urls[`${n}${o}`] = `${f}${o}.mp3`;
  }
  urls.C8 = 'C8.mp3';
  return urls;
}

// ---- Sample loading state (so the picker can show "loading…") ----
export type SampleState = 'loading' | 'ready' | 'error';
const sampleStates = new Map<string, SampleState>();
const sampleListeners = new Set<() => void>();
function setSampleState(dir: string, state: SampleState) {
  if (sampleStates.get(dir) === state) return;
  sampleStates.set(dir, state);
  sampleListeners.forEach((l) => l());
}
export function subscribeSamples(l: () => void): () => void {
  sampleListeners.add(l);
  return () => sampleListeners.delete(l);
}
/** undefined = not downloaded yet (it downloads the first time the sound is used). */
export function sampleState(id: VoiceId): SampleState | undefined {
  const dir = getVoice(id).samples;
  return dir ? sampleStates.get(dir) : undefined;
}

/** Sample files every minor third (decaying sounds) or major third (sustained, pre-looped to 7 s). */
const NOTE_SETS = {
  third: [['C', 'C'], ['D#', 'Ds'], ['F#', 'Fs'], ['A', 'A']],
  major: [['C', 'C'], ['E', 'E'], ['G#', 'Gs']],
} as const;

function sampler(dir: string, octaves: [number, number], set: keyof typeof NOTE_SETS, opts: { attack?: number; release?: number } = {}) {
  const urls: Record<string, string> = {};
  for (let o = octaves[0]; o <= octaves[1]; o++) for (const [n, f] of NOTE_SETS[set]) urls[`${n}${o}`] = `${f}${o}.mp3`;
  if (sampleStates.get(dir) !== 'ready') setSampleState(dir, 'loading');
  return new Tone.Sampler({
    urls,
    baseUrl: `${SAMPLES}${dir}/`,
    attack: opts.attack ?? 0,
    release: opts.release ?? 1,
    onload: () => setSampleState(dir, 'ready'),
    onerror: () => setSampleState(dir, 'error'),
  });
}

export interface VoiceDef {
  id: VoiceId;
  name: string;
  category: VoiceCategory;
  /** General MIDI program used in MIDI exports. */
  gmProgram: number;
  reverbSend: number; // dB
  delaySend: number; // dB
  volume: number; // dB trim
  /** Sampled instruments: the folder under public/samples/. */
  samples?: string;
  build: () => { synth: PlayableInstrument; chain: Tone.ToneAudioNode[] };
}

function sampled(
  id: BuiltinVoiceId,
  name: string,
  category: VoiceCategory,
  gmProgram: number,
  dir: string,
  octaves: [number, number],
  set: keyof typeof NOTE_SETS,
  o: { attack?: number; release?: number; reverb: number; delay: number; volume?: number },
): VoiceDef {
  return {
    id,
    name,
    category,
    gmProgram,
    reverbSend: o.reverb,
    delaySend: o.delay,
    volume: o.volume ?? -9,
    samples: dir,
    build: () => ({ synth: sampler(dir, octaves, set, o), chain: [] }),
  };
}

export const VOICES: VoiceDef[] = [
  {
    id: 'grandPiano',
    category: 'Keys',
    name: 'Grand Piano',
    gmProgram: 0,
    reverbSend: -14,
    delaySend: -40,
    volume: -2,
    samples: 'piano',
    build: () => {
      if (sampleStates.get('piano') !== 'ready') setSampleState('piano', 'loading');
      const synth = new Tone.Sampler({
        urls: pianoUrls(),
        baseUrl: SAMPLE_BASE,
        release: 1.2,
        onload: () => setSampleState('piano', 'ready'),
        onerror: () => setSampleState('piano', 'error'),
      });
      return { synth, chain: [] };
    },
  },
  {
    id: 'analogSynth',
    category: 'Synths',
    name: 'Analog Synth',
    gmProgram: 81,
    reverbSend: -16,
    delaySend: -22,
    volume: -12,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 2, spread: 12 },
        envelope: { attack: 0.01, decay: 0.3, sustain: 0.5, release: 0.4 },
      });
      const filter = new Tone.Filter(2200, 'lowpass', -24);
      filter.Q.value = 2;
      return { synth, chain: [filter] };
    },
  },
  {
    id: 'supersaw',
    category: 'Synths',
    name: 'Supersaw',
    gmProgram: 81,
    reverbSend: -10,
    delaySend: -18,
    volume: -17,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 7, spread: 45 },
        envelope: { attack: 0.02, decay: 0.3, sustain: 0.7, release: 0.5 },
      });
      return { synth, chain: [new Tone.Filter(6000, 'lowpass')] };
    },
  },
  {
    id: 'organ',
    category: 'Keys',
    name: 'Dark Organ',
    gmProgram: 16,
    reverbSend: -12,
    delaySend: -40,
    volume: -14,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'custom', partials: [1, 0.6, 0.35, 0, 0.2, 0, 0.1, 0.08] } as Tone.OmniOscillatorOptions,
        envelope: { attack: 0.01, decay: 0.1, sustain: 0.9, release: 0.15 },
      });
      return { synth, chain: [new Tone.Chorus(4, 2.5, 0.3).start()] };
    },
  },
  {
    id: 'strings',
    category: 'Pads & Strings',
    name: 'Synth Strings',
    gmProgram: 48,
    reverbSend: -8,
    delaySend: -40,
    volume: -14,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 3, spread: 20 },
        envelope: { attack: 0.25, decay: 0.3, sustain: 0.85, release: 0.9 },
      });
      const filter = new Tone.Filter(2400, 'lowpass', -12);
      const vib = new Tone.Vibrato(5, 0.06);
      return { synth, chain: [vib, filter] };
    },
  },
  {
    id: 'darkBell',
    category: 'Bells & Plucks',
    name: 'Dark Bell',
    gmProgram: 14,
    reverbSend: -10,
    delaySend: -18,
    volume: -8,
    build: () => {
      const synth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 3.01,
        modulationIndex: 14,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.002, decay: 1.2, sustain: 0.05, release: 1.4 },
        modulation: { type: 'square' },
        modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0.1, release: 0.8 },
      });
      const filter = new Tone.Filter(3200, 'lowpass');
      return { synth, chain: [filter] };
    },
  },
  {
    id: 'pluck',
    category: 'Bells & Plucks',
    name: 'Trap Pluck',
    gmProgram: 45,
    reverbSend: -14,
    delaySend: -14,
    volume: -6,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fattriangle', count: 2, spread: 18 },
        envelope: { attack: 0.002, decay: 0.28, sustain: 0.0, release: 0.25 },
      });
      const filter = new Tone.Filter(2600, 'lowpass', -24);
      return { synth, chain: [filter] };
    },
  },
  {
    id: 'sawLead',
    category: 'Synths',
    name: 'Aggro Saw Lead',
    gmProgram: 81,
    reverbSend: -16,
    delaySend: -20,
    volume: -14,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 3, spread: 24 },
        envelope: { attack: 0.005, decay: 0.2, sustain: 0.6, release: 0.2 },
      });
      const dist = new Tone.Distortion(0.25);
      const filter = new Tone.Filter(4200, 'lowpass', -12);
      return { synth, chain: [dist, filter] };
    },
  },
  {
    id: 'softKeys',
    category: 'Keys',
    name: 'Electric Piano',
    gmProgram: 4,
    reverbSend: -12,
    delaySend: -26,
    volume: -6,
    build: () => {
      const synth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 1,
        modulationIndex: 3.5,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.003, decay: 1.6, sustain: 0.2, release: 0.9 },
        modulation: { type: 'sine' },
        modulationEnvelope: { attack: 0.002, decay: 0.6, sustain: 0.1, release: 0.5 },
      });
      return { synth, chain: [new Tone.Filter(5000, 'lowpass')] };
    },
  },
  {
    id: 'darkPiano',
    category: 'Keys',
    name: 'Dark Felt Piano',
    gmProgram: 0,
    reverbSend: -8,
    delaySend: -30,
    volume: -5,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsine', count: 2, spread: 6 },
        envelope: { attack: 0.004, decay: 1.8, sustain: 0.0, release: 1.2 },
      });
      return { synth, chain: [new Tone.Filter(1400, 'lowpass', -12)] };
    },
  },
  {
    id: 'glassPad',
    category: 'Pads & Strings',
    name: 'Cinematic Pad',
    gmProgram: 89,
    reverbSend: -6,
    delaySend: -22,
    volume: -14,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 4, spread: 40 },
        envelope: { attack: 0.4, decay: 0.5, sustain: 0.8, release: 1.8 },
      });
      const filter = new Tone.Filter(1200, 'lowpass', -24);
      const chorus = new Tone.Chorus(2, 3, 0.5).start();
      return { synth, chain: [filter, chorus] };
    },
  },
  {
    id: 'arpSquare',
    category: 'Synths',
    name: 'Retro Square',
    gmProgram: 80,
    reverbSend: -16,
    delaySend: -12,
    volume: -16,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'pulse', width: 0.3 } as Tone.OmniOscillatorOptions,
        envelope: { attack: 0.002, decay: 0.15, sustain: 0.3, release: 0.12 },
      });
      return { synth, chain: [new Tone.Filter(3000, 'lowpass')] };
    },
  },
  {
    id: 'subBass',
    category: 'Bass',
    name: 'Sub Bass',
    gmProgram: 38,
    reverbSend: -60,
    delaySend: -60,
    volume: -6,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.005, decay: 0.3, sustain: 0.8, release: 0.2 },
      });
      return { synth, chain: [new Tone.Distortion(0.08)] };
    },
  },
  // ---------- Synth presets ----------
  {
    id: 'darkPad',
    category: 'Pads & Strings',
    name: 'Dark Pad',
    gmProgram: 89,
    reverbSend: -6,
    delaySend: -24,
    volume: -15,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 5, spread: 30 },
        envelope: { attack: 0.9, decay: 0.6, sustain: 0.85, release: 2.5 },
      });
      // Slow filter sweep so held chords breathe.
      const sweep = new Tone.AutoFilter({ frequency: 0.07, baseFrequency: 220, octaves: 2.6, depth: 0.8 }).start();
      sweep.filter.rolloff = -24;
      sweep.filter.Q.value = 1.5;
      const chorus = new Tone.Chorus(0.6, 4, 0.6).start();
      return { synth, chain: [sweep, chorus] };
    },
  },
  {
    id: 'hauntedPad',
    category: 'Pads & Strings',
    name: 'Haunted Pad',
    gmProgram: 91,
    reverbSend: -4,
    delaySend: -16,
    volume: -10,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fattriangle', count: 4, spread: 35 } as Tone.OmniOscillatorOptions,
        envelope: { attack: 1.2, decay: 0.5, sustain: 0.9, release: 3 },
      });
      const filter = new Tone.Filter(900, 'lowpass', -24);
      const trem = new Tone.Tremolo(0.35, 0.35).start();
      const chorus = new Tone.Chorus(0.3, 6, 0.7).start();
      return { synth, chain: [filter, trem, chorus] };
    },
  },
  {
    id: 'trapBell',
    category: 'Bells & Plucks',
    name: 'Trap Bell',
    gmProgram: 9,
    reverbSend: -8,
    delaySend: -12,
    volume: -4,
    build: () => {
      const synth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 4.01,
        modulationIndex: 9,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.001, decay: 1.6, sustain: 0, release: 1.6 },
        modulation: { type: 'sine' },
        modulationEnvelope: { attack: 0.001, decay: 0.25, sustain: 0.15, release: 1 },
      });
      return { synth, chain: [new Tone.Filter(7000, 'lowpass')] };
    },
  },
  {
    id: 'lofiKeys',
    category: 'Keys',
    name: 'Lo-Fi Keys',
    gmProgram: 4,
    reverbSend: -12,
    delaySend: -24,
    volume: -6,
    build: () => {
      const synth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 1,
        modulationIndex: 2.2,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.004, decay: 1.4, sustain: 0.25, release: 0.8 },
        modulation: { type: 'triangle' },
        modulationEnvelope: { attack: 0.002, decay: 0.5, sustain: 0.1, release: 0.5 },
      });
      // Tape wobble + dusty top end.
      const wow = new Tone.Vibrato(0.9, 0.12);
      const dirt = new Tone.Distortion(0.12);
      const filter = new Tone.Filter(2200, 'lowpass', -24);
      return { synth, chain: [wow, dirt, filter] };
    },
  },
  {
    id: 'synthBrass',
    category: 'Synths',
    name: 'Synth Brass',
    gmProgram: 62,
    reverbSend: -10,
    delaySend: -24,
    volume: -15,
    build: () => {
      const synth = new Tone.PolySynth(Tone.MonoSynth, {
        oscillator: { type: 'fatsawtooth', count: 3, spread: 18 } as Tone.OmniOscillatorOptions,
        envelope: { attack: 0.03, decay: 0.3, sustain: 0.7, release: 0.35 },
        filter: { Q: 1, type: 'lowpass', rolloff: -24 },
        filterEnvelope: { attack: 0.06, decay: 0.4, sustain: 0.45, release: 0.4, baseFrequency: 300, octaves: 3.4 },
      });
      return { synth, chain: [] };
    },
  },
  {
    id: 'filterPluck',
    category: 'Bells & Plucks',
    name: 'Filter Pluck',
    gmProgram: 84,
    reverbSend: -12,
    delaySend: -10,
    volume: -3,
    build: () => {
      const synth = new Tone.PolySynth(Tone.MonoSynth, {
        oscillator: { type: 'fatsquare', count: 2, spread: 14 } as Tone.OmniOscillatorOptions,
        envelope: { attack: 0.002, decay: 0.35, sustain: 0, release: 0.3 },
        filter: { Q: 4, type: 'lowpass', rolloff: -24 },
        filterEnvelope: { attack: 0.001, decay: 0.18, sustain: 0, release: 0.2, baseFrequency: 220, octaves: 4.5 },
      });
      return { synth, chain: [] };
    },
  },
  {
    id: 'reeseBass',
    category: 'Bass',
    name: 'Reese Bass',
    gmProgram: 38,
    reverbSend: -60,
    delaySend: -60,
    volume: -12,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth', count: 2, spread: 22 },
        envelope: { attack: 0.01, decay: 0.3, sustain: 0.9, release: 0.25 },
      });
      const dist = new Tone.Distortion(0.3);
      const filter = new Tone.Filter(650, 'lowpass', -24);
      filter.Q.value = 3;
      return { synth, chain: [dist, filter] };
    },
  },
  {
    id: 'hyperLead',
    category: 'Synths',
    name: 'Hyper Lead',
    gmProgram: 81,
    reverbSend: -10,
    delaySend: -12,
    volume: -16,
    build: () => {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsquare', count: 3, spread: 30 } as Tone.OmniOscillatorOptions,
        envelope: { attack: 0.01, decay: 0.2, sustain: 0.75, release: 0.35 },
      });
      const vib = new Tone.Vibrato(5.5, 0.08);
      const filter = new Tone.Filter(5200, 'lowpass', -12);
      const chorus = new Tone.Chorus(1.5, 2.5, 0.5).start();
      return { synth, chain: [vib, filter, chorus] };
    },
  },

  // ---------- Sampled instruments (FluidR3 GM, CC BY 3.0) ----------
  // Files live in public/samples/<dir>/ and download the first time the sound is used.
  sampled('tineEP', 'Tine Electric Piano', 'Keys', 4, 'rhodes', [2, 6], 'third', { release: 0.8, reverb: -12, delay: -26, volume: -16 }),
  sampled('vibraphone', 'Vibraphone', 'Bells & Plucks', 11, 'vibraphone', [3, 6], 'third', { release: 1.2, reverb: -10, delay: -22, volume: -7 }),
  sampled('musicBox', 'Music Box', 'Bells & Plucks', 10, 'music-box', [4, 7], 'third', { release: 1.5, reverb: -8, delay: -18, volume: -5.5 }),
  sampled('celesta', 'Celesta', 'Bells & Plucks', 8, 'celesta', [4, 7], 'third', { release: 1.2, reverb: -8, delay: -20, volume: -9 }),
  sampled('tubularBells', 'Tubular Bells', 'Bells & Plucks', 14, 'tubular-bells', [3, 6], 'third', { release: 2, reverb: -8, delay: -24, volume: -8 }),
  sampled('kalimba', 'Kalimba', 'Bells & Plucks', 108, 'kalimba', [3, 6], 'third', { release: 0.8, reverb: -12, delay: -16, volume: -3 }),
  sampled('nylonGuitar', 'Nylon Guitar', 'Bells & Plucks', 24, 'nylon-guitar', [2, 5], 'third', { release: 0.6, reverb: -14, delay: -26, volume: -6 }),
  sampled('harp', 'Harp', 'Bells & Plucks', 46, 'harp', [2, 6], 'third', { release: 1.5, reverb: -8, delay: -24, volume: -9 }),
  sampled('pizzicato', 'Pizzicato Strings', 'Pads & Strings', 45, 'pizzicato', [2, 5], 'third', { release: 0.3, reverb: -10, delay: -30, volume: -6.5 }),
  sampled('realStrings', 'String Section', 'Pads & Strings', 48, 'strings', [2, 6], 'major', { attack: 0.08, release: 0.9, reverb: -6, delay: -40, volume: -11 }),
  sampled('choir', 'Choir Aahs', 'Choir & Orchestra', 52, 'choir', [2, 5], 'major', { attack: 0.06, release: 1, reverb: -5, delay: -30, volume: -11 }),
  sampled('voiceOohs', 'Voice Oohs', 'Choir & Orchestra', 53, 'voice-oohs', [2, 5], 'major', { attack: 0.06, release: 1, reverb: -5, delay: -30, volume: -13 }),
  sampled('flute', 'Flute', 'Choir & Orchestra', 73, 'flute', [4, 6], 'major', { attack: 0.02, release: 0.4, reverb: -9, delay: -22, volume: -14 }),
  sampled('brass', 'Brass Section', 'Choir & Orchestra', 61, 'brass', [2, 5], 'major', { attack: 0.01, release: 0.4, reverb: -9, delay: -40, volume: -10 }),
  sampled('frenchHorn', 'French Horns', 'Choir & Orchestra', 60, 'french-horn', [2, 5], 'major', { attack: 0.03, release: 0.6, reverb: -7, delay: -40, volume: -13 }),

];

// Sounds saved in the Sound Lab, kept in sync from the store.
const customPatches = new Map<string, SynthPatch>();
export function setCustomPatches(patches: SynthPatch[]) {
  customPatches.clear();
  patches.forEach((p) => customPatches.set(p.id, p));
}
export function getCustomPatch(id: string): SynthPatch | undefined {
  return customPatches.get(id);
}

const GM_BY_CATEGORY: Record<string, number> = {
  '808 Bass': 38, 'Sub Bass': 38, 'Reese Bass': 39, 'Aggressive Bass': 39, 'Synth Lead': 81, 'Dark Pad': 89,
  Bell: 14, Pluck: 45, Keys: 4, Atmosphere: 95, 'Sci-Fi FX': 103,
};

export function getVoice(id: VoiceId): VoiceDef {
  if (id.startsWith('custom:')) {
    const patch = customPatches.get(id.slice(7));
    if (patch) {
      return {
        id,
        name: patch.name,
        category: 'My Sounds',
        gmProgram: GM_BY_CATEGORY[patch.category] ?? 81,
        reverbSend: -80, // the patch carries its own effects
        delaySend: -80,
        volume: 0,
        build: () => ({ synth: new PatchSynth(patch), chain: [] }),
      } as VoiceDef;
    }
  }
  return VOICES.find((v) => v.id === id) ?? VOICES[0];
}

export const VOICE_CATEGORIES: VoiceCategory[] = ['Keys', 'Synths', 'Bells & Plucks', 'Pads & Strings', 'Choir & Orchestra', 'Bass', 'My Sounds'];

export function voicesByCategory(): { category: VoiceCategory; voices: VoiceDef[] }[] {
  const mine = [...customPatches.keys()].map((id) => getVoice(`custom:${id}`));
  return VOICE_CATEGORIES.map((category) => ({
    category,
    voices: category === 'My Sounds' ? mine : VOICES.filter((v) => v.category === category),
  })).filter((g) => g.voices.length);
}

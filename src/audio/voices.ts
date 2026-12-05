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
  | 'subBass';

/** Built-in voices, or a sound saved in the Sound Lab ("custom:<id>"). */
export type VoiceId = BuiltinVoiceId | `custom:${string}`;

export type VoiceCategory = 'Keys' | 'Synths' | 'Bells & Plucks' | 'Pads & Strings' | 'Bass' | 'My Sounds';

/** Anything we can play notes on: synths and the sampled piano. */
export type PlayableInstrument = Tone.PolySynth | Tone.Sampler | PatchSynth;

const SAMPLE_BASE = `${import.meta.env.BASE_URL}samples/piano/`;

function pianoUrls(): Record<string, string> {
  const urls: Record<string, string> = {};
  for (let o = 1; o <= 7; o++) {
    for (const [n, f] of [['C', 'C'], ['D#', 'Ds'], ['F#', 'Fs'], ['A', 'A']]) urls[`${n}${o}`] = `${f}${o}.mp3`;
  }
  urls.C8 = 'C8.mp3';
  return urls;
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
  build: () => { synth: PlayableInstrument; chain: Tone.ToneAudioNode[] };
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
    build: () => {
      const synth = new Tone.Sampler({ urls: pianoUrls(), baseUrl: SAMPLE_BASE, release: 1.2 });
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
    name: 'Strings',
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

export const VOICE_CATEGORIES: VoiceCategory[] = ['Keys', 'Synths', 'Bells & Plucks', 'Pads & Strings', 'Bass', 'My Sounds'];

export function voicesByCategory(): { category: VoiceCategory; voices: VoiceDef[] }[] {
  const mine = [...customPatches.keys()].map((id) => getVoice(`custom:${id}`));
  return VOICE_CATEGORIES.map((category) => ({
    category,
    voices: category === 'My Sounds' ? mine : VOICES.filter((v) => v.category === category),
  })).filter((g) => g.voices.length);
}

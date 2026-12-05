import * as Tone from 'tone';

export type VoiceId = 'darkBell' | 'pluck' | 'sawLead' | 'softKeys' | 'glassPad' | 'darkPiano' | 'subBass' | 'arpSquare';

export interface VoiceDef {
  id: VoiceId;
  name: string;
  /** General MIDI program used in MIDI exports. */
  gmProgram: number;
  reverbSend: number; // dB
  delaySend: number; // dB
  volume: number; // dB trim
  build: () => { synth: Tone.PolySynth; chain: Tone.ToneAudioNode[] };
}

export const VOICES: VoiceDef[] = [
  {
    id: 'darkBell',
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
    name: 'Soft Keys',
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

export function getVoice(id: VoiceId): VoiceDef {
  return VOICES.find((v) => v.id === id) ?? VOICES[0];
}

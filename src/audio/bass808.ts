import * as Tone from 'tone';

export type Style808Id = 'deep' | 'distorted' | 'sliding' | 'punchy' | 'dark' | 'reese' | 'sub';

export interface Sound808 {
  style: Style808Id;
  attack: number; // s
  decay: number; // s
  sustain: number; // 0..1
  release: number; // s
  distortion: number; // 0..1
  saturation: number; // 0..1
  glide: number; // s
  punch: number; // 0..1 pitch-drop "knock" at the start of each hit
  sub: number; // 0..1: 0 = pure sine sub, 1 = harmonic-rich
  tone: number; // Hz low-pass cutoff
  pitchVar: number; // 0..1 subtle random detune per hit
  reese: number; // 0..1 detuned saw layer
  volume: number; // dB
}

export const STYLES_808: { id: Style808Id; name: string; sound: Omit<Sound808, 'style' | 'volume'> }[] = [
  { id: 'deep', name: 'Deep clean 808', sound: { attack: 0.003, decay: 1.2, sustain: 0.55, release: 0.45, distortion: 0, saturation: 0.15, glide: 0.08, punch: 0.3, sub: 0.1, tone: 900, pitchVar: 0, reese: 0 } },
  { id: 'distorted', name: 'Distorted trap 808', sound: { attack: 0.002, decay: 0.9, sustain: 0.7, release: 0.35, distortion: 0.55, saturation: 0.5, glide: 0.07, punch: 0.5, sub: 0.4, tone: 3200, pitchVar: 0.1, reese: 0 } },
  { id: 'sliding', name: 'Long sliding 808', sound: { attack: 0.004, decay: 2.2, sustain: 0.85, release: 0.9, distortion: 0.15, saturation: 0.3, glide: 0.18, punch: 0.25, sub: 0.25, tone: 1500, pitchVar: 0, reese: 0 } },
  { id: 'punchy', name: 'Short punchy 808', sound: { attack: 0.001, decay: 0.28, sustain: 0.08, release: 0.12, distortion: 0.2, saturation: 0.35, glide: 0.04, punch: 0.85, sub: 0.3, tone: 2400, pitchVar: 0.05, reese: 0 } },
  { id: 'dark', name: 'Dark aggressive 808', sound: { attack: 0.002, decay: 1.1, sustain: 0.75, release: 0.4, distortion: 0.8, saturation: 0.7, glide: 0.09, punch: 0.6, sub: 0.6, tone: 1800, pitchVar: 0.15, reese: 0.1 } },
  { id: 'reese', name: 'Reese bass', sound: { attack: 0.01, decay: 1.5, sustain: 0.9, release: 0.35, distortion: 0.3, saturation: 0.35, glide: 0.1, punch: 0.1, sub: 0.2, tone: 1200, pitchVar: 0, reese: 0.9 } },
  { id: 'sub', name: 'Sub-heavy bass', sound: { attack: 0.004, decay: 1.6, sustain: 0.9, release: 0.5, distortion: 0, saturation: 0.05, glide: 0.08, punch: 0.15, sub: 0, tone: 420, pitchVar: 0, reese: 0 } },
];

export function styleSound(id: Style808Id, volume = -4): Sound808 {
  const s = STYLES_808.find((x) => x.id === id) ?? STYLES_808[0];
  return { ...s.sound, style: s.id, volume };
}

function tanhCurve(drive: number): Float32Array {
  const n = 2048;
  const curve = new Float32Array(n);
  const k = 1 + drive * 12;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return curve;
}

/**
 * A monophonic 808 voice built from real oscillators: sine body, harmonic layer,
 * detuned saws for Reese, pitch "knock", glides between overlapping notes,
 * saturation, distortion and a low-pass filter.
 */
export class Bass808 {
  readonly output: Tone.Channel;
  private freq: Tone.Signal<'frequency'>;
  private body: Tone.Oscillator;
  private harm: Tone.Oscillator;
  private sawA: Tone.Oscillator;
  private sawB: Tone.Oscillator;
  private harmGain: Tone.Gain;
  private reeseGain: Tone.Gain;
  private amp: Tone.Gain;
  private sat: Tone.WaveShaper;
  private dist: Tone.Distortion;
  private filter: Tone.Filter;
  private sound: Sound808;
  private lastEnd = 0;
  private lastFreq = 55;

  constructor(sound: Sound808) {
    this.sound = sound;
    this.freq = new Tone.Signal({ value: 55, units: 'frequency' });
    this.body = new Tone.Oscillator({ type: 'sine', frequency: 0 });
    this.harm = new Tone.Oscillator({ type: 'triangle', frequency: 0 });
    this.sawA = new Tone.Oscillator({ type: 'sawtooth', frequency: 0, detune: -14 });
    this.sawB = new Tone.Oscillator({ type: 'sawtooth', frequency: 0, detune: 14 });
    [this.body, this.harm, this.sawA, this.sawB].forEach((o) => this.freq.connect(o.frequency));
    this.harmGain = new Tone.Gain(0);
    this.reeseGain = new Tone.Gain(0);
    this.amp = new Tone.Gain(0);
    this.sat = new Tone.WaveShaper(tanhCurve(0.2), 4096);
    this.dist = new Tone.Distortion({ distortion: 0, oversample: '2x' });
    this.filter = new Tone.Filter({ frequency: 1200, type: 'lowpass', rolloff: -24 });
    this.output = new Tone.Channel({ volume: sound.volume });
    this.body.connect(this.amp);
    this.harm.connect(this.harmGain);
    this.harmGain.connect(this.amp);
    this.sawA.connect(this.reeseGain);
    this.sawB.connect(this.reeseGain);
    this.reeseGain.connect(this.amp);
    this.amp.chain(this.sat, this.dist, this.filter, this.output);
    [this.body, this.harm, this.sawA, this.sawB].forEach((o) => o.start());
    this.setSound(sound);
  }

  setSound(s: Sound808) {
    this.sound = s;
    this.harmGain.gain.rampTo(s.sub * 0.45, 0.05);
    this.reeseGain.gain.rampTo(s.reese * 0.35, 0.05);
    this.sat.curve = tanhCurve(s.saturation);
    this.dist.distortion = s.distortion * 0.9;
    this.dist.wet.value = s.distortion > 0 ? 1 : 0;
    this.filter.frequency.rampTo(Math.max(80, s.tone), 0.05);
    this.output.volume.rampTo(s.volume, 0.05);
  }

  /**
   * Play one hit. If `slide` is set and the previous note is still held, the pitch
   * glides instead of retriggering. If `holdIntoNext`, the note is not released so
   * the next (sliding) note can take over.
   */
  play(time: number, midi: number, durSec: number, velocity: number, slide: boolean, holdIntoNext: boolean) {
    const s = this.sound;
    const cents = s.pitchVar > 0 ? (Math.random() * 2 - 1) * s.pitchVar * 18 : 0;
    const f = Tone.Frequency(midi, 'midi').toFrequency() * Math.pow(2, cents / 1200);
    const fp = this.freq;
    const g = this.amp.gain;
    const vel = Math.max(0.05, Math.min(1, velocity));
    const held = time < this.lastEnd + 0.005;
    fp.cancelScheduledValues(time);
    g.cancelScheduledValues(time);
    if (slide && held) {
      fp.setValueAtTime(this.lastFreq, time);
      fp.exponentialRampToValueAtTime(f, time + Math.max(0.01, s.glide));
      g.setTargetAtTime(Math.max(0.0001, s.sustain * vel), time, Math.max(0.01, s.decay / 4));
    } else {
      const knock = 1 + s.punch * 2.2;
      fp.setValueAtTime(f * knock, time);
      fp.exponentialRampToValueAtTime(f, time + 0.012 + s.punch * 0.05);
      g.setValueAtTime(g.getValueAtTime(time), time);
      g.linearRampToValueAtTime(0, time + 0.002);
      g.linearRampToValueAtTime(vel, time + 0.002 + Math.max(0.001, s.attack));
      g.setTargetAtTime(Math.max(0.0001, s.sustain * vel), time + 0.002 + s.attack, Math.max(0.01, s.decay / 4));
    }
    const end = time + durSec;
    if (!holdIntoNext) g.setTargetAtTime(0, end, Math.max(0.01, s.release / 4));
    this.lastEnd = holdIntoNext ? end + 0.05 : end;
    this.lastFreq = f;
  }

  /** Let go of a held note (live keyboard), with the sound's own release. */
  release(time: number) {
    const g = this.amp.gain;
    g.cancelScheduledValues(time);
    g.setValueAtTime(g.getValueAtTime(time), time);
    g.setTargetAtTime(0, time, Math.max(0.01, this.sound.release / 4));
    this.lastEnd = time;
  }

  stop() {
    const now = Tone.now();
    this.amp.gain.cancelScheduledValues(now);
    this.amp.gain.setTargetAtTime(0, now, 0.03);
    this.lastEnd = 0;
  }

  dispose() {
    [this.body, this.harm, this.sawA, this.sawB].forEach((o) => {
      o.stop();
      o.dispose();
    });
    [this.freq, this.harmGain, this.reeseGain, this.amp, this.sat, this.dist, this.filter, this.output].forEach((n) => n.dispose());
  }
}


/**
 * A synthesized drum kit (no samples): kick, snare, clap, hats, rim, perc, crash.
 * All nodes are made in the constructor, so the kit also works inside Tone.Offline.
 */
import * as Tone from 'tone';
import { DRUM_IDS, drumByPitch, type DrumId, type DrumKitId } from '../music/drums';

interface KitDef {
  kick: { freq: number; pitchDecay: number; octaves: number; decay: number; click: number; drive: number };
  snare: { tone: number; noiseDecay: number; bodyDecay: number; hp: number };
  clap: { bp: number; decay: number };
  hat: { hp: number; decay: number; open: number };
  perc: { freq: number; decay: number };
  rim: { freq: number };
  tone: number; // master low-pass (Hz)
}

const KITS: Record<DrumKitId, KitDef> = {
  trap: { kick: { freq: 48, pitchDecay: 0.035, octaves: 6, decay: 0.42, click: 0.5, drive: 0.25 }, snare: { tone: 200, noiseDecay: 0.17, bodyDecay: 0.09, hp: 1200 }, clap: { bp: 1300, decay: 0.2 }, hat: { hp: 8500, decay: 0.045, open: 0.32 }, perc: { freq: 140, decay: 0.28 }, rim: { freq: 1700 }, tone: 18000 },
  boombap: { kick: { freq: 52, pitchDecay: 0.05, octaves: 4.5, decay: 0.55, click: 0.35, drive: 0.4 }, snare: { tone: 175, noiseDecay: 0.24, bodyDecay: 0.14, hp: 700 }, clap: { bp: 1100, decay: 0.26 }, hat: { hp: 6200, decay: 0.07, open: 0.4 }, perc: { freq: 110, decay: 0.35 }, rim: { freq: 1400 }, tone: 9000 },
  drill: { kick: { freq: 50, pitchDecay: 0.025, octaves: 7, decay: 0.32, click: 0.6, drive: 0.2 }, snare: { tone: 230, noiseDecay: 0.12, bodyDecay: 0.06, hp: 1800 }, clap: { bp: 1600, decay: 0.16 }, hat: { hp: 9500, decay: 0.035, open: 0.26 }, perc: { freq: 180, decay: 0.2 }, rim: { freq: 2000 }, tone: 19000 },
  dark: { kick: { freq: 44, pitchDecay: 0.06, octaves: 5, decay: 0.7, click: 0.2, drive: 0.35 }, snare: { tone: 160, noiseDecay: 0.3, bodyDecay: 0.16, hp: 500 }, clap: { bp: 900, decay: 0.32 }, hat: { hp: 5200, decay: 0.08, open: 0.5 }, perc: { freq: 95, decay: 0.45 }, rim: { freq: 1100 }, tone: 5200 },
};

export class DrumKit {
  readonly output: Tone.Channel;
  private rows: Record<DrumId, Tone.Gain>;
  private lp: Tone.Filter;
  private drive: Tone.Distortion;
  private kick: Tone.MembraneSynth;
  private kickClick: Tone.NoiseSynth;
  private snareNoise: Tone.NoiseSynth;
  private snareBody: Tone.MembraneSynth;
  private snareHp: Tone.Filter;
  private clap: Tone.NoiseSynth;
  private clapBp: Tone.Filter;
  private hat: Tone.NoiseSynth;
  private ohat: Tone.NoiseSynth;
  private hatHp: Tone.Filter;
  private ohatHp: Tone.Filter;
  private rim: Tone.Synth;
  private perc: Tone.MembraneSynth;
  private crash: Tone.NoiseSynth;
  private kit: DrumKitId = 'trap';
  private last = new Map<object, number>();
  private nodes: Tone.ToneAudioNode[] = [];

  constructor(kit: DrumKitId = 'trap', volumeDb = 0) {
    const n = <T extends Tone.ToneAudioNode>(x: T) => {
      this.nodes.push(x);
      return x;
    };
    this.output = new Tone.Channel({ volume: volumeDb });
    this.lp = n(new Tone.Filter(18000, 'lowpass'));
    this.lp.connect(this.output);
    this.rows = Object.fromEntries(DRUM_IDS.map((id) => [id, n(new Tone.Gain(1)).connect(this.lp)])) as Record<DrumId, Tone.Gain>;

    this.drive = n(new Tone.Distortion(0.25));
    this.drive.wet.value = 0.5;
    this.drive.connect(this.rows.kick);
    this.kick = n(new Tone.MembraneSynth({ envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.05 } })).connect(this.drive);
    this.kickClick = n(new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.008, sustain: 0 } }));
    this.kickClick.chain(n(new Tone.Filter(3000, 'highpass')), this.rows.kick);

    this.snareHp = n(new Tone.Filter(1200, 'highpass'));
    this.snareHp.connect(this.rows.snare);
    this.snareNoise = n(new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.17, sustain: 0 } })).connect(this.snareHp);
    this.snareBody = n(new Tone.MembraneSynth({ pitchDecay: 0.02, octaves: 2, envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.02 } })).connect(this.rows.snare);

    this.clapBp = n(new Tone.Filter({ frequency: 1300, type: 'bandpass', Q: 1.2 }));
    this.clapBp.connect(this.rows.clap);
    this.clap = n(new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.001, decay: 0.2, sustain: 0 } })).connect(this.clapBp);

    this.hatHp = n(new Tone.Filter(8500, 'highpass'));
    this.hatHp.connect(this.rows.hat);
    this.hat = n(new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.045, sustain: 0 } })).connect(this.hatHp);
    this.ohatHp = n(new Tone.Filter(8000, 'highpass'));
    this.ohatHp.connect(this.rows.openhat);
    this.ohat = n(new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.002, decay: 0.32, sustain: 0, release: 0.05 } })).connect(this.ohatHp);

    this.rim = n(new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.001, decay: 0.035, sustain: 0, release: 0.01 } })).connect(this.rows.rim);
    this.perc = n(new Tone.MembraneSynth({ pitchDecay: 0.04, octaves: 2.5, envelope: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.05 } })).connect(this.rows.perc);
    const crashHp = n(new Tone.Filter(5000, 'highpass'));
    crashHp.connect(this.rows.crash);
    this.crash = n(new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.002, decay: 1.6, sustain: 0, release: 0.3 } })).connect(crashHp);

    this.setKit(kit);
  }

  setKit(kit: DrumKitId) {
    this.kit = kit;
    const k = KITS[kit] ?? KITS.trap;
    this.kick.set({ pitchDecay: k.kick.pitchDecay, octaves: k.kick.octaves, envelope: { decay: k.kick.decay } });
    this.drive.distortion = k.kick.drive;
    this.snareNoise.set({ envelope: { decay: k.snare.noiseDecay } });
    this.snareBody.set({ envelope: { decay: k.snare.bodyDecay } });
    this.snareHp.frequency.value = k.snare.hp;
    this.clapBp.frequency.value = k.clap.bp;
    this.clap.set({ envelope: { decay: k.clap.decay } });
    this.hatHp.frequency.value = k.hat.hp;
    this.ohatHp.frequency.value = k.hat.hp * 0.9;
    this.hat.set({ envelope: { decay: k.hat.decay } });
    this.ohat.set({ envelope: { decay: k.hat.open } });
    this.perc.set({ envelope: { decay: k.perc.decay } });
    this.lp.frequency.value = k.tone;
  }

  /** Row volumes in dB (from the mixer strip on the Drum Machine page). */
  setRowDb(db: Partial<Record<DrumId, number>>) {
    for (const id of DRUM_IDS) this.rows[id].gain.value = Tone.dbToGain(db[id] ?? 0);
  }

  /** Mono synths need strictly increasing start times. */
  private t(synth: object, time: number) {
    const prev = this.last.get(synth) ?? -1;
    const t = Math.max(time, prev + 0.002);
    this.last.set(synth, t);
    return t;
  }

  hit(id: DrumId, time: number, velocity = 0.8) {
    const k = KITS[this.kit] ?? KITS.trap;
    const v = Math.max(0.05, Math.min(1, velocity));
    switch (id) {
      case 'kick':
        this.kick.triggerAttackRelease(k.kick.freq, 0.3, this.t(this.kick, time), v);
        this.kickClick.triggerAttackRelease(0.01, this.t(this.kickClick, time), v * k.kick.click);
        break;
      case 'snare':
        this.snareNoise.triggerAttackRelease(0.1, this.t(this.snareNoise, time), v);
        this.snareBody.triggerAttackRelease(k.snare.tone, 0.08, this.t(this.snareBody, time), v * 0.8);
        break;
      case 'clap': {
        // A clap is a few hands a few milliseconds apart, then the room.
        const t0 = this.t(this.clap, time);
        [0, 0.011, 0.022].forEach((d, i) => this.clap.triggerAttackRelease(i < 2 ? 0.005 : 0.05, this.t(this.clap, t0 + d), v * (i < 2 ? 0.8 : 1)));
        break;
      }
      case 'hat': {
        const t0 = this.t(this.hat, time);
        this.ohat.triggerRelease(t0); // closed hat chokes the open hat
        this.hat.triggerAttackRelease(0.02, t0, v * 0.7);
        break;
      }
      case 'openhat':
        this.ohat.triggerAttackRelease(0.2, this.t(this.ohat, time), v * 0.6);
        break;
      case 'rim':
        this.rim.triggerAttackRelease(k.rim.freq, 0.02, this.t(this.rim, time), v * 0.5);
        break;
      case 'perc':
        this.perc.triggerAttackRelease(k.perc.freq, 0.2, this.t(this.perc, time), v);
        break;
      case 'crash':
        this.crash.triggerAttackRelease(1, this.t(this.crash, time), v * 0.45);
        break;
    }
  }

  /** Play from a MIDI-style note (GM drum pitch). */
  play(time: number, pitch: number, velocity: number) {
    const d = drumByPitch(pitch);
    if (d) this.hit(d.id, time, velocity);
  }

  dispose() {
    this.nodes.forEach((x) => x.dispose());
    this.output.dispose();
  }
}

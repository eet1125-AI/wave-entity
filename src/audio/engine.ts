import * as Tone from 'tone';
import type { Note } from '../music/types';
import { type PlayableInstrument, type VoiceId, getCustomPatch, getVoice } from './voices';
import { Bass808, type Sound808 } from './bass808';
import { DrumKit } from './drums';
import type { DrumId, DrumKitId } from '../music/drums';

export interface PlaybackTrack {
  id: string;
  notes: Note[];
  voice: VoiceId;
  volumeDb: number;
  muted: boolean;
  /** Loop length of this part; shorter parts repeat inside the longest one. */
  lengthBeats?: number;
  /** If set, the track plays on the 808 engine instead of a synth voice. */
  sound808?: Sound808;
  /** If set, the track plays on the drum kit (notes use GM drum pitches). */
  drums?: { kit: DrumKitId; rowDb: Partial<Record<DrumId, number>> };
}

interface LiveVoice {
  voice: VoiceId;
  synth: PlayableInstrument;
  chain: Tone.ToneAudioNode[];
  channel: Tone.Channel;
  reverbSend: Tone.Gain;
  delaySend: Tone.Gain;
  /** For Sound Lab sounds: rebuild when the saved patch changes. */
  patchStamp: string;
}

function patchStamp(id: VoiceId): string {
  return id.startsWith('custom:') ? JSON.stringify(getCustomPatch(id.slice(7)) ?? null) : '';
}

type Listener = () => void;

/** Play a note; the sampled piano is skipped silently until its samples have loaded. */
function trigger(inst: PlayableInstrument, freq: number, dur: Tone.Unit.Time, time: number, vel: number) {
  if (inst instanceof Tone.Sampler && !inst.loaded) return;
  try {
    inst.triggerAttackRelease(freq, dur, time, vel);
  } catch (err) {
    console.warn('note skipped', err);
  }
}

/**
 * The shared audio engine. Every tool plays through this one transport, so
 * tempo, metronome, loop length and master volume are global.
 */
class AudioEngine {
  private initialised = false;
  private master!: Tone.Volume;
  private limiter!: Tone.Limiter;
  private reverb!: Tone.Reverb;
  private delay!: Tone.FeedbackDelay;
  private meter!: Tone.Meter;
  private click!: Tone.MembraneSynth;
  private clickId: number | null = null;
  private voices = new Map<string, LiveVoice>();
  private basses = new Map<string, Bass808>();
  private kits = new Map<string, DrumKit>();

  private getKit(id: string, kit: DrumKitId): DrumKit {
    let k = this.kits.get(id);
    if (!k) {
      k = new DrumKit(kit);
      k.output.connect(this.master);
      this.kits.set(id, k);
    } else k.setKit(kit);
    return k;
  }

  /** Play one drum at an exact audio time (note repeat). */
  drumAt(kit: DrumKitId, id: DrumId, velocity: number, time: number, rowDb: Partial<Record<DrumId, number>> = {}) {
    const k = this.getKit('drum-preview', kit);
    k.setRowDb(rowDb);
    k.hit(id, time, velocity);
  }

  /** Play one drum now (pads, row names). */
  async previewDrum(kit: DrumKitId, id: DrumId, velocity = 0.9, rowDb: Partial<Record<DrumId, number>> = {}) {
    await this.start();
    const k = this.getKit('drum-preview', kit);
    k.setRowDb(rowDb);
    k.hit(id, Tone.now() + 0.005, velocity);
  }
  private parts: Tone.Part[] = [];
  private listeners = new Set<Listener>();
  private metronomeOn = false;
  private loopBeats = 16;
  private masterDb = -6;
  private bpm = 140;
  private ts: [number, number] = [4, 4];
  playing = false;

  private init() {
    if (this.initialised) return;
    this.initialised = true;
    this.master = new Tone.Volume(this.masterDb);
    this.limiter = new Tone.Limiter(-1);
    this.meter = new Tone.Meter({ smoothing: 0.85, normalRange: false });
    this.master.chain(this.limiter, Tone.getDestination());
    this.limiter.connect(this.meter);
    this.reverb = new Tone.Reverb({ decay: 3.2, preDelay: 0.02, wet: 1 });
    this.delay = new Tone.FeedbackDelay({ delayTime: '8n.', feedback: 0.32, wet: 1 });
    const delayFilter = new Tone.Filter(2500, 'lowpass');
    this.reverb.connect(this.master);
    this.delay.chain(delayFilter, this.master);
    this.click = new Tone.MembraneSynth({
      pitchDecay: 0.008,
      octaves: 2,
      envelope: { attack: 0.001, decay: 0.08, sustain: 0, release: 0.02 },
    }).connect(this.master);
    this.click.volume.value = -10;
    const t = Tone.getTransport();
    t.bpm.value = this.bpm;
    t.timeSignature = this.ts[0] * (4 / this.ts[1]);
  }

  /** Browsers only allow audio after a user gesture; call this from click handlers. */
  async start() {
    this.init();
    if (Tone.getContext().state !== 'running') await Tone.start();
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  setBpm(bpm: number) {
    this.bpm = bpm;
    if (this.initialised) Tone.getTransport().bpm.rampTo(bpm, 0.05);
  }

  setMasterVolume(db: number) {
    this.masterDb = db;
    if (this.initialised) this.master.volume.rampTo(db <= -60 ? -Infinity : db, 0.05);
  }

  setTimeSignature(ts: [number, number]) {
    this.ts = ts;
    if (this.initialised) Tone.getTransport().timeSignature = ts[0] * (4 / ts[1]);
    this.rescheduleClick();
  }

  setMetronome(on: boolean) {
    this.metronomeOn = on;
    this.rescheduleClick();
  }

  private rescheduleClick() {
    if (!this.initialised) return;
    const t = Tone.getTransport();
    if (this.clickId !== null) {
      t.clear(this.clickId);
      this.clickId = null;
    }
    if (!this.metronomeOn) return;
    const ticksPerClick = Math.round(t.PPQ * (4 / this.ts[1]));
    const ticksPerBar = ticksPerClick * this.ts[0];
    this.clickId = t.scheduleRepeat(
      (time) => {
        const ticks = t.getTicksAtTime(time);
        const downbeat = Math.round(ticks) % ticksPerBar < ticksPerClick / 2;
        this.click.triggerAttackRelease(downbeat ? 'C6' : 'G5', 0.03, time, downbeat ? 1 : 0.6);
      },
      `${ticksPerClick}i`,
      0,
    );
  }

  private getLiveVoice(trackId: string, voiceId: VoiceId): LiveVoice {
    const existing = this.voices.get(trackId);
    if (existing && existing.voice === voiceId && existing.patchStamp === patchStamp(voiceId)) return existing;
    if (existing) this.disposeVoice(trackId);
    const def = getVoice(voiceId);
    const { synth, chain } = def.build();
    if (synth instanceof Tone.PolySynth) synth.maxPolyphony = 24;
    const channel = new Tone.Channel({ volume: def.volume });
    synth.chain(...chain, channel);
    channel.connect(this.master);
    const reverbSend = new Tone.Gain(Tone.dbToGain(def.reverbSend));
    const delaySend = new Tone.Gain(Tone.dbToGain(def.delaySend));
    channel.connect(reverbSend);
    channel.connect(delaySend);
    reverbSend.connect(this.reverb);
    delaySend.connect(this.delay);
    const live: LiveVoice = { voice: voiceId, synth, chain, channel, reverbSend, delaySend, patchStamp: patchStamp(voiceId) };
    this.voices.set(trackId, live);
    return live;
  }

  private disposeVoice(trackId: string) {
    const v = this.voices.get(trackId);
    if (!v) return;
    v.synth.releaseAll();
    v.synth.dispose();
    v.chain.forEach((n) => n.dispose());
    v.channel.dispose();
    v.reverbSend.dispose();
    v.delaySend.dispose();
    this.voices.delete(trackId);
  }

  private getBass(trackId: string, sound: Sound808): Bass808 {
    let b = this.basses.get(trackId);
    if (!b) {
      b = new Bass808(sound);
      b.output.connect(this.master);
      this.basses.set(trackId, b);
    } else b.setSound(sound);
    return b;
  }

  /** Update 808 sound settings live without rebuilding the pattern. */
  update808Sound(trackId: string, sound: Sound808) {
    this.basses.get(trackId)?.setSound(sound);
  }

  /** Replace what the transport plays. Safe to call while playing (live edits). */
  setTracks(tracks: PlaybackTrack[], loopBeats?: number) {
    this.init();
    const t = Tone.getTransport();
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    const active = tracks.filter((tr) => tr.notes.length);
    const longest = Math.max(1, ...active.map((tr) => tr.lengthBeats ?? loopBeats ?? 16));
    this.loopBeats = Math.max(1, loopBeats ?? longest);
    t.loop = true;
    t.loopStart = 0;
    t.loopEnd = `${Math.round(this.loopBeats * t.PPQ)}i`;
    for (const track of tracks) {
      const len = Math.min(track.lengthBeats ?? this.loopBeats, this.loopBeats);
      const notes = [...track.notes].filter((n) => n.start < len).sort((a, b) => a.start - b.start);
      let part: Tone.Part<{ time: string; note: Note; hold: boolean }>;
      const events = notes.map((n, i) => {
        const next = notes[i + 1];
        const hold = !!next?.slide && n.start + n.duration >= next.start - 1e-3;
        return { time: `${Math.round(n.start * t.PPQ)}i`, note: n, hold };
      });
      if (track.drums) {
        const kit = this.getKit(track.id, track.drums.kit);
        kit.setRowDb(track.drums.rowDb);
        kit.output.volume.rampTo(track.volumeDb, 0.05);
        if (track.muted) continue;
        part = new Tone.Part((time, ev) => kit.play(time, ev.note.pitch, ev.note.velocity), events);
      } else if (track.sound808) {
        const bass = this.getBass(track.id, track.sound808);
        // Note: Tone's .mute is undone by any later volume ramp, so muted tracks are
        // silenced by not scheduling their notes at all (and cutting held notes).
        bass.output.volume.rampTo(track.sound808.volume + track.volumeDb, 0.05);
        if (track.muted) {
          bass.stop();
          continue;
        }
        part = new Tone.Part((time, ev) => {
          const durTicks = Math.max(1, Math.round(ev.note.duration * t.PPQ));
          const durSec = Tone.Time(`${durTicks}i`).toSeconds();
          bass.play(time, ev.note.pitch, durSec, ev.note.velocity, !!ev.note.slide, ev.hold);
        }, events);
      } else {
        const live = this.getLiveVoice(track.id, track.voice);
        live.channel.volume.rampTo(getVoice(track.voice).volume + track.volumeDb, 0.05);
        if (track.muted) {
          live.synth.releaseAll();
          continue;
        }
        part = new Tone.Part((time, ev) => {
          const freq = Tone.Frequency(ev.note.pitch, 'midi').toFrequency();
          const durTicks = Math.max(1, Math.round(ev.note.duration * t.PPQ));
          trigger(live.synth, freq, `${durTicks}i`, time, ev.note.velocity);
        }, events);
      }
      if (len < this.loopBeats - 1e-6) {
        part.loop = true;
        part.loopEnd = `${Math.round(len * t.PPQ)}i`;
      }
      part.start(0);
      this.parts.push(part);
    }
  }

  async play() {
    await this.start();
    const t = Tone.getTransport();
    if (t.state !== 'started') t.start('+0.05');
    this.playing = true;
    this.emit();
  }

  stop() {
    if (!this.initialised) return;
    const t = Tone.getTransport();
    t.stop();
    t.position = 0;
    this.voices.forEach((v) => v.synth.releaseAll());
    this.basses.forEach((b) => b.stop());
    this.playing = false;
    this.emit();
  }

  /** Current playhead position in beats (wraps with the loop). */
  positionBeats(): number {
    if (!this.initialised) return 0;
    const t = Tone.getTransport();
    return t.ticks / t.PPQ;
  }

  getLoopBeats() {
    return this.loopBeats;
  }

  /** Output level in dB, for the transport meter. */
  level(): number {
    if (!this.initialised) return -Infinity;
    const v = this.meter.getValue();
    return typeof v === 'number' ? v : Math.max(...v);
  }

  /** Connect an outside instrument (e.g. the Sound Lab synth) to the master bus. */
  attach(node: { connect: (dest: Tone.InputNode) => unknown }) {
    this.init();
    node.connect(this.master);
  }

  async preview808(trackId: string, sound: Sound808, pitch: number, durationSec = 0.6) {
    await this.start();
    const b = this.getBass(trackId, sound);
    b.play(Tone.now() + 0.01, pitch, durationSec, 0.9, false, false);
  }

  async previewNote(trackId: string, voice: VoiceId, pitch: number, durationSec = 0.35, velocity = 0.85) {
    await this.start();
    const live = this.getLiveVoice(trackId, voice);
    trigger(live.synth, Tone.Frequency(pitch, 'midi').toFrequency(), durationSec, Tone.now() + 0.01, velocity);
  }
}

export const engine = new AudioEngine();

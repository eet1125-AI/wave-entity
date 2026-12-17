import * as Tone from 'tone';
import type { Note } from '../music/types';
import type { PlaybackTrack } from './engine';
import { getVoice } from './voices';
import { Bass808 } from './bass808';
import { DrumKit } from './drums';
import { PatchSynth, type SynthPatch } from './patch';
import { type BitDepth, encodeWav, normalize, trimTail } from './wav';

export interface RenderOptions {
  bpm: number;
  sampleRate: number;
  /** How many times to play the loop. */
  repeats: number;
  /** Seconds of tail after the last loop (reverb/release). 0 = cut exactly at the loop end (for seamless loops). */
  tail: number;
  normalize: boolean;
  /** Cut trailing silence. Off for stems so every file has the same length. */
  trim?: boolean;
}

/**
 * Render tracks offline (faster than real time) with the same instruments as live
 * playback, and return stereo channel data.
 */
export async function renderTracks(tracks: PlaybackTrack[], loopBeats: number, opts: RenderOptions): Promise<Float32Array[]> {
  const secPerBeat = 60 / opts.bpm;
  const loopSec = loopBeats * secPerBeat;
  const duration = loopSec * opts.repeats + opts.tail;
  const buffer = await Tone.Offline(
    async ({ transport }) => {
      transport.bpm.value = opts.bpm;
      const master = new Tone.Volume(0);
      const limiter = new Tone.Limiter(-1);
      master.chain(limiter, Tone.getDestination());
      const reverb = new Tone.Reverb({ decay: 3.2, preDelay: 0.02, wet: 1 });
      const delay = new Tone.FeedbackDelay({ delayTime: (60 / opts.bpm) * 0.75, feedback: 0.32, wet: 1 });
      const delayFilter = new Tone.Filter(2500, 'lowpass');
      reverb.connect(master);
      delay.chain(delayFilter, master);
      const waits: Promise<unknown>[] = [reverb.ready];

      for (const track of tracks) {
        if (track.muted || !track.notes.length) continue;
        const len = Math.min(track.lengthBeats ?? loopBeats, loopBeats);
        const notes = [...track.notes].filter((n) => n.start < len).sort((a, b) => a.start - b.start);
        const events: { time: number; note: Note; hold: boolean }[] = [];
        // Unroll the part's own loop inside the render length.
        for (let rep = 0; rep * len < loopBeats * opts.repeats - 1e-6; rep++) {
          notes.forEach((n, i) => {
            const next = notes[i + 1];
            const hold = !!next?.slide && n.start + n.duration >= next.start - 1e-3;
            const startBeat = n.start + rep * len;
            if (startBeat < loopBeats * opts.repeats - 1e-6) events.push({ time: startBeat * secPerBeat, note: n, hold });
          });
        }
        if (track.drums) {
          const kit = new DrumKit(track.drums.kit, track.volumeDb);
          kit.setRowDb(track.drums.rowDb);
          kit.output.connect(master);
          new Tone.Part((time, ev) => kit.play(time, ev.note.pitch, ev.note.velocity), events).start(0);
          continue;
        }
        if (track.sound808) {
          const bass = new Bass808({ ...track.sound808, volume: track.sound808.volume + track.volumeDb });
          bass.output.connect(master);
          new Tone.Part((time, ev) => bass.play(time, ev.note.pitch, ev.note.duration * secPerBeat, ev.note.velocity, !!ev.note.slide, ev.hold), events).start(0);
          continue;
        }
        const def = getVoice(track.voice);
        const { synth, chain } = def.build();
        if (synth instanceof Tone.PolySynth) synth.maxPolyphony = 64;
        const channel = new Tone.Channel({ volume: def.volume + track.volumeDb });
        synth.chain(...chain, channel);
        channel.connect(master);
        const rs = new Tone.Gain(Tone.dbToGain(def.reverbSend));
        const ds = new Tone.Gain(Tone.dbToGain(def.delaySend));
        channel.connect(rs);
        channel.connect(ds);
        rs.connect(reverb);
        ds.connect(delay);
        if (synth instanceof PatchSynth) waits.push(synth.ready);
        // Sampled instruments: wait for their files so the render never comes out silent.
        if (synth instanceof Tone.Sampler) waits.push(Tone.loaded());
        new Tone.Part((time, ev) => {
          const freq = Tone.Frequency(ev.note.pitch, 'midi').toFrequency();
          synth.triggerAttackRelease(freq, ev.note.duration * secPerBeat, time, ev.note.velocity);
        }, events).start(0);
      }
      await Promise.all(waits);
      transport.start(0);
    },
    duration,
    2,
    opts.sampleRate,
  );
  let channels: Float32Array[] = [0, 1].map((c) => new Float32Array(buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1))));
  if (opts.tail > 0 && opts.trim !== false) channels = trimTail(channels, 0.0003, Math.round(loopSec * opts.repeats * opts.sampleRate));
  if (opts.normalize) normalize(channels, -0.3, true);
  return channels;
}

/** Render one Sound Lab patch playing a note or chord. */
export async function renderPatch(patch: SynthPatch, pitches: number[], holdSec: number, sampleRate: number): Promise<Float32Array[]> {
  const tail = Math.min(10, patch.amp.release * 1.5 + (patch.fx.reverb > 0 ? patch.fx.reverbSize : 0) + (patch.fx.delay > 0 ? 1.5 : 0) + 0.2);
  const buffer = await Tone.Offline(
    async () => {
      const synth = new PatchSynth(patch);
      synth.connect(Tone.getDestination());
      await synth.ready;
      pitches.forEach((p) => synth.triggerAttackRelease(Tone.Frequency(p, 'midi').toFrequency(), holdSec, 0.01, 0.9));
    },
    holdSec + tail,
    2,
    sampleRate,
  );
  let channels: Float32Array[] = [0, 1].map((c) => new Float32Array(buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1))));
  channels = trimTail(channels, 0.0002, Math.round(holdSec * sampleRate));
  normalize(channels, -0.5, true);
  return channels;
}

export function wavBytes(channels: Float32Array[], sampleRate: number, bitDepth: BitDepth) {
  return encodeWav(channels, sampleRate, bitDepth);
}

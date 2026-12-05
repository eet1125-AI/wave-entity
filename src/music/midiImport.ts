import { Midi } from '@tonejs/midi';
import type { Note } from './types';
import { uid } from './types';

export interface ImportedTrack {
  name: string;
  notes: Note[];
  lengthBeats: number;
  channel: number;
}

export interface ImportedMidi {
  bpm: number | null;
  tracks: ImportedTrack[];
}

/** Parse a .mid file into tracks of notes in beats (drum channel tracks are skipped). */
export function parseMidiFile(bytes: ArrayBuffer, beatsPerBar = 4): ImportedMidi {
  const midi = new Midi(bytes);
  const ppq = midi.header.ppq || 480;
  const tracks: ImportedTrack[] = midi.tracks
    .filter((t) => t.notes.length && t.channel !== 9)
    .map((t, i) => {
      const notes: Note[] = t.notes.map((n) => ({
        id: uid(),
        pitch: n.midi,
        start: n.ticks / ppq,
        duration: Math.max(1 / 32, n.durationTicks / ppq),
        velocity: Math.max(0.05, Math.min(1, n.velocity)),
      }));
      const end = Math.max(...notes.map((n) => n.start + n.duration));
      const lengthBeats = Math.max(beatsPerBar, Math.ceil(end / beatsPerBar - 1e-6) * beatsPerBar);
      return { name: t.name || t.instrument.name || `Track ${i + 1}`, notes, lengthBeats, channel: t.channel };
    });
  return { bpm: midi.header.tempos[0]?.bpm ?? null, tracks };
}

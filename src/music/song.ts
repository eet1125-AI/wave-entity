import type { Note } from './types';
import { uid } from './types';

export type SongPartKey = 'melody' | 'counter' | 'answer' | 'chords' | 'bass' | 'b808';
export const SONG_PARTS: { key: SongPartKey; label: string }[] = [
  { key: 'melody', label: 'Melody' },
  { key: 'counter', label: 'Counter' },
  { key: 'answer', label: 'Answer' },
  { key: 'chords', label: 'Chords' },
  { key: 'bass', label: 'Bass' },
  { key: 'b808', label: '808' },
];

export interface SongSection {
  id: string;
  name: string;
  /** How many times the loop plays in this section. */
  repeats: number;
  parts: Record<SongPartKey, boolean>;
}

const sec = (name: string, repeats: number, on: SongPartKey[]): SongSection => ({
  id: uid('sec'),
  name,
  repeats,
  parts: Object.fromEntries(SONG_PARTS.map((p) => [p.key, on.includes(p.key)])) as Record<SongPartKey, boolean>,
});

export function defaultSong(): SongSection[] {
  return [
    sec('Intro', 1, ['melody', 'chords']),
    sec('Hook', 2, ['melody', 'counter', 'chords', 'bass', 'b808']),
    sec('Verse', 2, ['chords', 'b808', 'answer']),
    sec('Hook', 2, ['melody', 'counter', 'chords', 'bass', 'b808']),
    sec('Outro', 1, ['melody', 'chords']),
  ];
}

export const newSection = (name = 'Section'): SongSection => sec(name, 1, SONG_PARTS.map((p) => p.key));

/** Lay one looping part out across the song: tiled at its own length, only in sections where it is on. */
export function tilePart(notes: Note[], partLen: number, sections: SongSection[], key: SongPartKey, loopBeats: number): Note[] {
  const out: Note[] = [];
  let t = 0;
  const len = Math.max(0.25, partLen);
  for (const s of sections) {
    const secLen = loopBeats * Math.max(1, s.repeats);
    if (s.parts[key] && notes.length) {
      for (let off = 0; off < secLen - 1e-6; off += len) {
        for (const n of notes) {
          if (n.start >= len - 1e-6 || off + n.start >= secLen - 1e-6) continue;
          out.push({ ...n, id: uid(), start: t + off + n.start, duration: Math.min(n.duration, secLen - off - n.start) });
        }
      }
    }
    t += secLen;
  }
  return out;
}

export const songLength = (sections: SongSection[], loopBeats: number) => sections.reduce((a, s) => a + loopBeats * Math.max(1, s.repeats), 0);

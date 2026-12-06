import type { AppState } from './store';
import type { PlaybackTrack } from '../audio/engine';
import { chordsToNotes, progressionLength } from '../music/chords';
import { songLength, tilePart, type SongPartKey } from '../music/song';
import { DRUM_IDS, patternToNotes } from '../music/drums';

/** The drum grid as a playable track (row mute/solo applied). */
export function drumTrack(s: AppState): PlaybackTrack {
  const d = s.drums;
  const rows = DRUM_IDS.filter((id) => !d.rowMute[id] && (d.rowSolo.length === 0 || d.rowSolo.includes(id)));
  return {
    id: 'drums',
    notes: patternToNotes(d.pattern, d.swing, rows),
    voice: 'grandPiano',
    volumeDb: d.volumeDb,
    muted: !s.mix.drums,
    lengthBeats: (d.pattern.bars * d.pattern.stepsPerBar) / 4,
    drums: { kit: d.kit, rowDb: d.rowDb },
  };
}

export interface SessionPart {
  key: 'melody' | 'counter' | 'answer' | 'chords' | 'bass' | 'b808' | 'drums' | 'mutation';
  label: string;
  track: PlaybackTrack;
}

/** Every part of the session as playable tracks, with mix/mute flags applied. */
export function sessionParts(s: AppState): SessionPart[] {
  const { layers, lengthBeats } = s.roulette;
  const chordLen = progressionLength(s.chords.progression) || 16;
  const parts: SessionPart[] = [
    { key: 'melody', label: 'Melody', track: { id: 'roulette-main', notes: layers.main.notes, voice: layers.main.voice, volumeDb: layers.main.volumeDb, muted: layers.main.muted || !s.mix.melody, lengthBeats } },
    { key: 'counter', label: 'Counter', track: { id: 'roulette-counter', notes: layers.counter.notes, voice: layers.counter.voice, volumeDb: layers.counter.volumeDb, muted: layers.counter.muted || !s.mix.melody, lengthBeats } },
    { key: 'answer', label: 'Answer', track: { id: 'roulette-variation', notes: layers.variation.notes, voice: layers.variation.voice, volumeDb: layers.variation.volumeDb, muted: layers.variation.muted || !s.mix.melody, lengthBeats } },
    { key: 'chords', label: 'Chords', track: { id: 'chords', notes: chordsToNotes(s.chords.progression, s.chords.rhythm), voice: s.chords.voice, volumeDb: s.chords.volumeDb, muted: !s.mix.chords, lengthBeats: chordLen } },
    { key: 'bass', label: 'Bass', track: { id: 'bass', notes: s.chords.bass, voice: s.chords.bassVoice, volumeDb: s.chords.bassVolumeDb, muted: !s.mix.bass, lengthBeats: chordLen } },
    { key: 'drums', label: 'Drums', track: drumTrack(s) },
    { key: 'b808', label: '808', track: { id: '808', notes: s.lab808.notes, voice: 'subBass', volumeDb: 0, muted: !s.mix.b808, lengthBeats: s.lab808.lengthBeats, sound808: s.lab808.sound } },
  ];
  // Solo: when anything is soloed, everything else is silent. Soloing Melody keeps its layers.
  if (s.solo.length) {
    const solo = s.solo as string[];
    parts.forEach((p) => {
      const ok = solo.includes(p.key) || ((p.key === 'counter' || p.key === 'answer') && solo.includes('melody'));
      if (!ok) p.track.muted = true;
    });
  }
  if (s.songMode) return songParts(parts, s);
  if (s.mutation.listen !== 'off') {
    if (!s.mutation.withSession) parts.forEach((p) => (p.track.muted = true));
    const a = s.mutation.listen === 'A';
    parts.push({
      key: 'mutation',
      label: a ? 'Mutation A' : 'Mutation B',
      track: { id: 'mutation', notes: a ? s.mutation.original : s.mutation.mutated, voice: s.mutation.voice, volumeDb: 0, muted: false, lengthBeats: a ? s.mutation.originalLength : s.mutation.mutatedLength },
    });
  }
  return parts;
}

/** Loop length: the longest part that is playing. */
export function sessionLoopBeats(parts: SessionPart[], fallback: number): number {
  const lens = parts.filter((p) => p.track.notes.length && !p.track.muted).map((p) => p.track.lengthBeats ?? 16);
  return lens.length ? Math.max(...lens) : fallback;
}

/** The loop unit for the song: the longest part that has notes (muted or not). */
export function songLoopBeats(parts: SessionPart[], fallback: number): number {
  const lens = parts.filter((p) => p.track.notes.length).map((p) => p.track.lengthBeats ?? 16);
  return lens.length ? Math.max(...lens) : fallback;
}

/** Lay every part out across the song arrangement. */
function songParts(parts: SessionPart[], s: AppState): SessionPart[] {
  const loop = songLoopBeats(parts, s.roulette.lengthBeats);
  const total = songLength(s.song, loop);
  return parts
    .filter((p) => p.key !== 'mutation')
    .map((p) => ({
      ...p,
      track: { ...p.track, notes: tilePart(p.track.notes, p.track.lengthBeats ?? loop, s.song, p.key as SongPartKey, loop), lengthBeats: total },
    }));
}

import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import {
  BASS_STYLES,
  CHORD_MOODS,
  type Chord,
  DEFAULT_CHORD_PARAMS,
  GENRES,
  chordName,
  chordPitches,
  chordSlots,
  generateBassline,
  generateProgression,
  progressionLength,
  romanNumeral,
} from '../music/chords';
import { DEFAULT_MELODY_PARAMS, generateMelody } from '../music/melodyGenerator';
import { DEFAULT_808_PARAMS, generate808, vary808 } from '../music/pattern808';
import { STYLES_808 } from '../audio/bass808';
import { SCALES } from '../music/theory';
import { buildMidi, PPQ, SLIDE_OVERLAP_TICKS } from '../export/midi';

const chord = (degree: number, ext: Chord['ext'] = 'triad', scale = 'minor', keyRoot = 9, inversion = 0): Chord => ({
  id: 'x', degree, harmonyScaleId: scale, keyRoot, ext, inversion, voicing: 'close', duration: 4, borrowed: scale !== 'minor',
});

describe('chord naming', () => {
  it('names diatonic chords in A minor', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => chordName(chord(d)))).toEqual(['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => chordName(chord(d, '7')))).toEqual(['Am7', 'Bm7b5', 'Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7']);
    expect(chordName(chord(0, '9'))).toBe('Am9');
    expect(chordName(chord(5, 'add9'))).toBe('Fadd9');
    expect(chordName(chord(0, 'sus2'))).toBe('Asus2');
  });
  it('names borrowed chords and numerals', () => {
    const V = chord(4, 'triad', 'harmonicMinor');
    expect(chordName(V)).toBe('E');
    expect(chordName(chord(4, '7', 'harmonicMinor'))).toBe('E7');
    const bII = chord(1, 'triad', 'phrygian');
    expect(chordName(bII)).toBe('Bb');
    expect(romanNumeral(bII, 'minor')).toBe('bII');
    expect(romanNumeral(chord(0), 'minor')).toBe('i');
    expect(romanNumeral(V, 'minor')).toBe('V');
  });
  it('shows inversions as slash chords and voices them in range', () => {
    expect(chordName(chord(0, 'triad', 'minor', 9, 1))).toBe('Am/C');
    const p = chordPitches(chord(0, '9'));
    expect(Math.min(...p)).toBeGreaterThanOrEqual(28);
    expect(Math.max(...p)).toBeLessThanOrEqual(96);
  });
});

describe('progressions', () => {
  it('generates for every mood, genre and scale', () => {
    for (const mood of CHORD_MOODS) for (const genre of GENRES) for (const scale of SCALES) {
      const { chords } = generateProgression({ ...DEFAULT_CHORD_PARAMS, mood, genre, scaleId: scale.id, count: 5, seed: 3 });
      expect(chords.length).toBeGreaterThanOrEqual(5);
      for (const c of chords) {
        expect(chordName(c)).toMatch(/^[A-G]/);
        expect(chordPitches(c).length).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it('bass lines stay inside the progression', () => {
    const { chords } = generateProgression({ ...DEFAULT_CHORD_PARAMS, seed: 1 });
    const len = progressionLength(chords);
    for (const st of BASS_STYLES) {
      const b = generateBassline(chords, st.value, 2);
      expect(b.length).toBeGreaterThan(0);
      for (const n of b) {
        expect(n.start + n.duration).toBeLessThanOrEqual(len + 1e-6);
        expect(n.pitch).toBeGreaterThanOrEqual(34);
        expect(n.pitch).toBeLessThanOrEqual(60);
      }
    }
  });
  it('melodies over chords mostly hit chord tones on chord changes', () => {
    const { chords } = generateProgression({ ...DEFAULT_CHORD_PARAMS, seed: 11 });
    const slots = chordSlots(chords);
    const g = generateMelody({ ...DEFAULT_MELODY_PARAMS, bars: 4, chords: slots, seed: 4 });
    for (const sl of slots) {
      const atStart = g.notes.filter((n) => Math.abs(n.start - sl.start) < 1e-6);
      for (const n of atStart) expect(sl.pcs).toContain(n.pitch % 12);
    }
  });
});

describe('808', () => {
  it('generates monophonic patterns in every style', () => {
    for (const st of STYLES_808) for (const bars of [1, 2, 4, 8]) {
      const g = generate808({ ...DEFAULT_808_PARAMS, style: st.id, bars, seed: bars });
      expect(g.lengthBeats).toBe(bars * 4);
      expect(g.notes.length).toBeGreaterThan(0);
      const sorted = [...g.notes].sort((a, b) => a.start - b.start);
      sorted.forEach((n, i) => {
        expect(n.start + n.duration).toBeLessThanOrEqual(g.lengthBeats + 1e-6);
        const next = sorted[i + 1];
        if (next) expect(n.start + n.duration).toBeLessThanOrEqual(next.start + 1e-6);
        if (n.slide) expect(i).toBeGreaterThan(0);
      });
      expect(vary808(g.notes, DEFAULT_808_PARAMS, g.lengthBeats, 0.5, 1).length).toBeGreaterThan(0);
    }
  });
  it('follows chord roots on chord changes', () => {
    const { chords } = generateProgression({ ...DEFAULT_CHORD_PARAMS, seed: 5 });
    const slots = chordSlots(chords);
    const g = generate808({ ...DEFAULT_808_PARAMS, bars: 4, chords: slots, seed: 2 });
    for (const sl of slots) {
      const hit = g.notes.find((n) => Math.abs(n.start - sl.start) < 1e-6);
      if (hit) expect(hit.pitch % 12).toBe(sl.rootPc);
    }
  });
  it('writes slides as overlapping notes in MIDI', () => {
    const notes = [
      { id: 'a', pitch: 33, start: 0, duration: 1, velocity: 0.9 },
      { id: 'b', pitch: 45, start: 1, duration: 1, velocity: 0.9, slide: true },
    ];
    const m = new Midi(buildMidi([{ name: '808', notes, legatoSlides: true }], { bpm: 140, timeSignature: [4, 4] }));
    const t = m.tracks.find((x) => x.notes.length)!;
    expect(t.notes[0].durationTicks).toBe(PPQ + SLIDE_OVERLAP_TICKS);
    expect(t.notes[1].ticks).toBe(PPQ);
  });
});

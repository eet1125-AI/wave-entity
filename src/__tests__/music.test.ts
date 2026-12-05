import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import {
  DEFAULT_MELODY_PARAMS,
  generateComplementaryVariation,
  generateCounterMelody,
  generateMelody,
  surpriseParams,
} from '../music/melodyGenerator';
import { MOODS, SCALES, inScale } from '../music/theory';
import { quantize, transpose } from '../music/edit';
import { buildMidi, PPQ } from '../export/midi';

describe('melody generator', () => {
  it('is reproducible from a seed', () => {
    const a = generateMelody({ ...DEFAULT_MELODY_PARAMS, seed: 42 });
    const b = generateMelody({ ...DEFAULT_MELODY_PARAMS, seed: 42 });
    expect(a.notes.map((n) => [n.pitch, n.start, n.duration])).toEqual(b.notes.map((n) => [n.pitch, n.start, n.duration]));
  });

  it('stays inside the clip, range and (mostly) the scale for every mood and scale', () => {
    for (const mood of MOODS) {
      for (const scale of SCALES) {
        for (const bars of [1, 4, 16]) {
          const p = { ...DEFAULT_MELODY_PARAMS, mood, scaleId: scale.id, bars, seed: bars * 7 + 3 };
          const g = generateMelody(p);
          expect(g.notes.length).toBeGreaterThan(0);
          expect(g.lengthBeats).toBe(bars * 4);
          let outOfKey = 0;
          for (const n of g.notes) {
            expect(n.start).toBeGreaterThanOrEqual(0);
            expect(n.start + n.duration).toBeLessThanOrEqual(g.lengthBeats + 1e-6);
            expect(n.duration).toBeGreaterThan(0);
            expect(n.velocity).toBeGreaterThan(0);
            expect(n.velocity).toBeLessThanOrEqual(1);
            expect(n.pitch).toBeGreaterThanOrEqual(0);
            expect(n.pitch).toBeLessThanOrEqual(127);
            if (!inScale(n.pitch, p.root, p.scaleId)) outOfKey++;
          }
          // Only deliberate chromatic passing tones may leave the scale.
          expect(outOfKey / g.notes.length).toBeLessThan(0.25);
        }
      }
    }
  });

  it('builds counter-melodies and answers inside the clip', () => {
    const p = { ...DEFAULT_MELODY_PARAMS, seed: 9 };
    const g = generateMelody(p);
    const c = generateCounterMelody(g.notes, p, g.lengthBeats, 1);
    const v = generateComplementaryVariation(g.notes, p, g.lengthBeats, 1);
    expect(c.length).toBeGreaterThan(0);
    expect(v.length).toBeGreaterThan(0);
    for (const n of [...c, ...v]) expect(n.start + n.duration).toBeLessThanOrEqual(g.lengthBeats + 1e-6);
  });

  it('surprise params always generate', () => {
    for (let i = 0; i < 50; i++) {
      const p = surpriseParams(DEFAULT_MELODY_PARAMS);
      expect(generateMelody(p).notes.length).toBeGreaterThan(0);
    }
  });
});

describe('editing', () => {
  it('quantizes and transposes', () => {
    const notes = [{ id: 'a', pitch: 60, start: 0.27, duration: 0.2, velocity: 0.8 }];
    expect(quantize(notes, 0.25)[0].start).toBeCloseTo(0.25);
    expect(transpose(notes, 12)[0].pitch).toBe(72);
  });
});

describe('MIDI export', () => {
  it('writes a valid Standard MIDI File that round-trips exactly', () => {
    const p = { ...DEFAULT_MELODY_PARAMS, seed: 5, swing: 0.5 };
    const g = generateMelody(p);
    const counter = generateCounterMelody(g.notes, p, g.lengthBeats, 2);
    const bytes = buildMidi(
      [
        { name: 'Melody', notes: g.notes, program: 14 },
        { name: 'Counter', notes: counter, program: 0 },
      ],
      { bpm: 143, timeSignature: [4, 4], root: 9, scaleId: 'minor' },
    );
    // Raw header: "MThd", length 6, format 1, 3 tracks (tempo/meta track + 2), 480 PPQ.
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('MThd');
    expect(dv.getUint32(4)).toBe(6);
    expect(dv.getUint16(8)).toBe(1);
    expect(dv.getUint16(10)).toBe(3);
    expect(dv.getUint16(12)).toBe(PPQ);

    const parsed = new Midi(bytes);
    expect(Math.round(parsed.header.tempos[0].bpm)).toBe(143);
    expect(parsed.header.timeSignatures[0].timeSignature).toEqual([4, 4]);
    const tracks = parsed.tracks.filter((t) => t.notes.length);
    expect(tracks.map((t) => t.name)).toEqual(['Melody', 'Counter']);
    const out = tracks[0].notes;
    expect(out.length).toBe(g.notes.length);
    const sorted = [...g.notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    const outSorted = [...out].sort((a, b) => a.ticks - b.ticks || a.midi - b.midi);
    sorted.forEach((n, i) => {
      expect(outSorted[i].midi).toBe(n.pitch);
      expect(outSorted[i].ticks).toBe(Math.round(n.start * PPQ));
      expect(outSorted[i].durationTicks).toBe(Math.round(n.duration * PPQ));
      expect(Math.abs(outSorted[i].velocity - n.velocity)).toBeLessThan(1 / 100);
    });
  });

  it('writes A minor as 0 sharps / minor in the key signature meta event', () => {
    const bytes = buildMidi([{ name: 'x', notes: [] }], { bpm: 120, timeSignature: [4, 4], root: 9, scaleId: 'minor' });
    // Find FF 59 02 sf mi
    let found = false;
    for (let i = 0; i < bytes.length - 4; i++) {
      if (bytes[i] === 0xff && bytes[i + 1] === 0x59 && bytes[i + 2] === 0x02) {
        expect(bytes[i + 3]).toBe(0);
        expect(bytes[i + 4]).toBe(1);
        found = true;
      }
    }
    expect(found).toBe(true);
  });
});

describe('key signature bytes', () => {
  const sfFor = (root: number, scaleId: string) => {
    const b = buildMidi([{ name: 'x', notes: [] }], { bpm: 120, timeSignature: [4, 4], root, scaleId });
    for (let i = 0; i < b.length - 4; i++) if (b[i] === 0xff && b[i + 1] === 0x59 && b[i + 2] === 0x02) return [(b[i + 3] << 24) >> 24, b[i + 4]];
    return null;
  };
  it('encodes common keys correctly', () => {
    expect(sfFor(4, 'minor')).toEqual([1, 1]); // E minor: 1 sharp
    expect(sfFor(2, 'minor')).toEqual([-1, 1]); // D minor: 1 flat
    expect(sfFor(5, 'minor')).toEqual([-4, 1]); // F minor: 4 flats
    expect(sfFor(7, 'major')).toEqual([1, 0]); // G major
  });
});

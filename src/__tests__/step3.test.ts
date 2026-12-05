import { describe, expect, it } from 'vitest';
import { encodeWav, normalize, trimTail } from '../audio/wav';
import { MUTATIONS, mutate } from '../music/mutate';
import { parseMidiFile } from '../music/midiImport';
import { buildMidi } from '../export/midi';
import { DEFAULT_MELODY_PARAMS, generateMelody } from '../music/melodyGenerator';
import { inScale } from '../music/theory';
import { FACTORY_PATCHES, PATCH_CATEGORIES, randomPatch } from '../audio/patch';

describe('WAV encoding', () => {
  const ch = [new Float32Array([0, 0.5, -0.5, 1, -1]), new Float32Array([0.25, -0.25, 0, 0.1, -0.1])];
  for (const bits of [16, 24, 32] as const) {
    it(`writes a valid ${bits}-bit header and data`, () => {
      const b = encodeWav(ch, 48000, bits);
      const dv = new DataView(b.buffer);
      const str = (o: number) => String.fromCharCode(...b.slice(o, o + 4));
      expect(str(0)).toBe('RIFF');
      expect(str(8)).toBe('WAVE');
      expect(str(12)).toBe('fmt ');
      expect(dv.getUint16(20, true)).toBe(bits === 32 ? 3 : 1);
      expect(dv.getUint16(22, true)).toBe(2);
      expect(dv.getUint32(24, true)).toBe(48000);
      expect(dv.getUint16(34, true)).toBe(bits);
      expect(str(36)).toBe('data');
      expect(dv.getUint32(40, true)).toBe(5 * 2 * (bits / 8));
      expect(b.length).toBe(44 + 5 * 2 * (bits / 8));
      expect(dv.getUint32(4, true)).toBe(b.length - 8);
      if (bits === 16) {
        expect(dv.getInt16(44 + 4 * 3, true)).toBe(32767); // frame 3 L = 1.0
        expect(dv.getInt16(44 + 4 * 4, true)).toBe(-32768);
      }
      if (bits === 32) expect(dv.getFloat32(44 + 8 * 1, true)).toBeCloseTo(0.5);
    });
  }
  it('normalizes and trims', () => {
    const c = [new Float32Array([0, 2, -1, 0, 0, 0])];
    normalize(c, 0);
    expect(Math.max(...c[0])).toBeCloseTo(1);
    expect(trimTail(c, 0.001)[0].length).toBe(3);
  });
});

describe('mutations', () => {
  const g = generateMelody({ ...DEFAULT_MELODY_PARAMS, seed: 21 });
  const ctx = { root: 9, scaleId: 'minor', lengthBeats: g.lengthBeats, intensity: 0.7, seed: 5 };
  it('never modifies the original and stays inside the clip', () => {
    const snapshot = JSON.stringify(g.notes);
    for (const mdef of MUTATIONS) {
      for (const intensity of [0, 0.5, 1]) {
        const r = mutate(g.notes, mdef.id, { ...ctx, intensity });
        expect(r.notes.length, mdef.id).toBeGreaterThan(0);
        for (const n of r.notes) {
          expect(n.start).toBeGreaterThanOrEqual(0);
          expect(n.start + n.duration).toBeLessThanOrEqual(r.lengthBeats + 1e-6);
          expect(n.pitch).toBeGreaterThanOrEqual(0);
          expect(n.pitch).toBeLessThanOrEqual(127);
        }
      }
    }
    expect(JSON.stringify(g.notes)).toBe(snapshot);
  });
  it('reverse keeps the rhythm and reverses pitches', () => {
    const r = mutate(g.notes, 'reverse', { ...ctx, intensity: 0.5 });
    expect(r.notes.map((n) => n.start)).toEqual(g.notes.map((n) => n.start));
    expect(r.notes.map((n) => n.pitch)).toEqual(g.notes.map((n) => n.pitch).reverse());
  });
  it('invert stays in key, duplicate doubles length, simplify removes notes', () => {
    const inv = mutate(g.notes, 'invert', { ...ctx, intensity: 1 });
    expect(inv.notes.every((n) => inScale(n.pitch, 9, 'minor'))).toBe(true);
    expect(mutate(g.notes, 'duplicate', ctx).lengthBeats).toBe(g.lengthBeats * 2);
    expect(mutate(g.notes, 'simplify', { ...ctx, intensity: 1 }).notes.length).toBeLessThan(g.notes.length);
    const oct = mutate(g.notes, 'octaveUp', { ...ctx, intensity: 1 });
    expect(oct.notes.map((n) => n.pitch)).toEqual(g.notes.map((n) => n.pitch + 12));
  });
});

describe('MIDI import', () => {
  it('reads back what we export', () => {
    const g = generateMelody({ ...DEFAULT_MELODY_PARAMS, seed: 8 });
    const bytes = buildMidi([{ name: 'Lead', notes: g.notes }], { bpm: 150, timeSignature: [4, 4] });
    const parsed = parseMidiFile(bytes.slice().buffer);
    expect(Math.round(parsed.bpm!)).toBe(150);
    expect(parsed.tracks.length).toBe(1);
    expect(parsed.tracks[0].name).toBe('Lead');
    expect(parsed.tracks[0].notes.length).toBe(g.notes.length);
    expect(parsed.tracks[0].lengthBeats).toBe(16);
    const a = [...g.notes].sort((x, y) => x.start - y.start || x.pitch - y.pitch);
    const b = [...parsed.tracks[0].notes].sort((x, y) => x.start - y.start || x.pitch - y.pitch);
    a.forEach((n, i) => {
      expect(b[i].pitch).toBe(n.pitch);
      expect(b[i].start).toBeCloseTo(n.start, 2);
    });
  });
});

describe('patches', () => {
  it('has factory presets in every category and the randomiser stays in range', () => {
    for (const c of PATCH_CATEGORIES) {
      expect(FACTORY_PATCHES.some((p) => p.category === c), c).toBe(true);
      for (let i = 0; i < 20; i++) {
        const p = randomPatch(c, i / 20, i + 1);
        expect(p.category).toBe(c);
        expect(p.filter.cutoff).toBeGreaterThan(20);
        expect(p.osc1.unison).toBeGreaterThanOrEqual(1);
        expect(p.osc1.unison).toBeLessThanOrEqual(7);
        expect(p.amp.attack).toBeGreaterThan(0);
      }
    }
  });
});

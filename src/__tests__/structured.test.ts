import { describe, expect, it } from 'vitest';
import { DEFAULT_MELODY_PARAMS, generateMelody } from '../music/melodyGenerator';
import { RHYTHM_GENRES, PHRASE_SHAPES } from '../music/structured';

const base = { ...DEFAULT_MELODY_PARAMS, humanize: 0, swing: 0, chaos: 0, mode: 'structured' as const };
const pc = (x: number) => ((x % 12) + 12) % 12;
const rhythmOfBar = (notes: { start: number }[], bar: number) => notes.filter((n) => Math.floor(n.start / 4 + 1e-9) === bar).map((n) => +(n.start - bar * 4).toFixed(3));

describe('structured melodies', () => {
  it('is reproducible from its seed (including chaos bars)', () => {
    const a = generateMelody({ ...base, chaos: 0.6, seed: 42 });
    const b = generateMelody({ ...base, chaos: 0.6, seed: a.seed });
    expect(b.notes.map((n) => [n.pitch, n.start])).toEqual(a.notes.map((n) => [n.pitch, n.start]));
  });

  for (const g of RHYTHM_GENRES) for (const sh of PHRASE_SHAPES) {
    it(`${g.value} / ${sh.value}: resolves to the root and stays in the pool`, () => {
      for (let seed = 1; seed <= 15; seed++) {
        const m = generateMelody({ ...base, rhythmGenre: g.value, phraseShape: sh.value, seed });
        expect(m.notes.length).toBeGreaterThan(3);
        expect(pc(m.notes[m.notes.length - 1].pitch)).toBe(base.root);
        // A minor pentatonic pool over the default key triad: everything in A minor pent.
        for (const n of m.notes) expect([0, 3, 5, 7, 10]).toContain(pc(n.pitch - base.root));
        expect(Math.max(...m.notes.map((n) => n.start + n.duration))).toBeLessThanOrEqual(16 + 1e-6);
      }
    });
  }

  it('A-A-A-B repeats the bar-1 rhythm in bars 2 and 3', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const m = generateMelody({ ...base, phraseShape: 'AAAB', seed });
      expect(rhythmOfBar(m.notes, 1)).toEqual(rhythmOfBar(m.notes, 0));
      expect(rhythmOfBar(m.notes, 2)).toEqual(rhythmOfBar(m.notes, 0));
    }
  });

  it('mostly moves by step', () => {
    let steps = 0, total = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const n = generateMelody({ ...base, notePool: 'key', seed }).notes;
      for (let i = 1; i < n.length; i++) { total++; if (Math.abs(n[i].pitch - n[i - 1].pitch) <= 3) steps++; }
    }
    expect(steps / total).toBeGreaterThan(0.65);
  });

  it('puts chord tones on strong beats when following chords', () => {
    // Am | F | C | G, one bar each
    const chords = [
      { start: 0, end: 4, pcs: [9, 0, 4] },
      { start: 4, end: 8, pcs: [5, 9, 0] },
      { start: 8, end: 12, pcs: [0, 4, 7] },
      { start: 12, end: 16, pcs: [7, 11, 2] },
    ];
    let hit = 0, total = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = generateMelody({ ...base, notePool: 'key', chords, seed });
      for (const n of m.notes) {
        if (Math.abs(n.start % 2) > 1e-6) continue;
        total++;
        const c = chords.find((c) => n.start >= c.start && n.start < c.end)!;
        if (c.pcs.includes(pc(n.pitch))) hit++;
      }
    }
    expect(hit / total).toBeGreaterThan(0.9);
  });

});

import { DRUM_PRESETS, generateBeat, patternToNotes, presetPattern, resizePattern } from '../music/drums';
describe('drums', () => {
  it('presets turn into GM drum notes inside the loop', () => {
    for (const p of DRUM_PRESETS) {
      const pat = presetPattern(p.id, 2);
      const notes = patternToNotes(pat, p.swing);
      expect(notes.length).toBeGreaterThan(8);
      for (const n of notes) {
        expect([36, 37, 38, 39, 42, 45, 46, 49]).toContain(n.pitch);
        expect(n.start).toBeGreaterThanOrEqual(0);
        expect(n.start).toBeLessThan(8);
      }
    }
  });
  it('a triplet roll gives three hits in one 16th', () => {
    const pat = presetPattern('trap', 1);
    pat.vel.crash = pat.vel.crash.map(() => 0);
    pat.vel.crash[0] = 1;
    pat.roll.crash[0] = 3;
    const crashes = patternToNotes(pat).filter((n) => n.pitch === 49);
    expect(crashes.map((n) => +n.start.toFixed(3))).toEqual([0, 0.083, 0.167]);
  });
  it('generate keeps the downbeat kick and resize repeats bars', () => {
    for (let seed = 1; seed < 20; seed++) expect(generateBeat('trap', 2, 0.7, seed).pattern.vel.kick[0]).toBeGreaterThan(0);
    const one = presetPattern('boombap', 1);
    const four = resizePattern(one, 4);
    expect(four.vel.kick.length).toBe(64);
    expect(four.vel.snare.slice(48)).toEqual(one.vel.snare);
  });
});

import { rollShape } from '../music/drums';
describe('roll fades', () => {
  it('fade in rises, fade out falls, and the notes follow', () => {
    const up = rollShape(4, 1);
    const down = rollShape(4, -1);
    expect(up[3]).toBeGreaterThan(up[0]);
    expect(down[3]).toBeLessThan(down[0]);
    const pat = presetPattern('trap', 1);
    pat.vel.rim = pat.vel.rim.map(() => 0);
    pat.vel.rim[2] = 1;
    pat.roll.rim[2] = 6;
    pat.ramp = { ...(pat.ramp ?? {}), rim: pat.vel.rim.map((_, i) => (i === 2 ? 1 : 0)) } as never;
    const rims = patternToNotes(pat).filter((n) => n.pitch === 37);
    expect(rims.length).toBe(6);
    expect(rims[5].velocity).toBeGreaterThan(rims[0].velocity);
  });
});

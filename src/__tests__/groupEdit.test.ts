import { describe, expect, it } from 'vitest';
import { duplicateNotes, moveNotes, notesInBox } from '../music/noteGroup';
import { deleteHits, duplicateHits, hitsInBox, moveHits } from '../music/drumGroup';
import { emptyPattern } from '../music/drums';
import { enforceMono } from '../music/pattern808';
import { firstBeat } from '../music/midiIn';
import type { Note } from '../music/types';

const note = (id: string, pitch: number, start: number, duration = 0.5): Note => ({ id, pitch, start, duration, velocity: 0.8 });
const B = { lengthBeats: 8, grid: 0.25 };

describe('moving several notes', () => {
  const notes = [note('a', 60, 1), note('b', 64, 2), note('c', 67, 3)];
  const ids = new Set(['a', 'b']);

  it('moves the chosen notes together and leaves the rest', () => {
    const out = moveNotes(notes, ids, 0.5, 2, B);
    expect(out.map((n) => [n.start, n.pitch])).toEqual([[1.5, 62], [2.5, 66], [3, 67]]);
  });

  it('keeps the shape of the group at the edges', () => {
    const left = moveNotes(notes, ids, -5, 0, B);
    expect(left.slice(0, 2).map((n) => n.start)).toEqual([0, 1]);
    const right = moveNotes(notes, ids, 50, 0, B);
    expect(right.slice(0, 2).map((n) => n.start)).toEqual([6.75, 7.75]);
    const up = moveNotes(notes, ids, 0, 50, { ...B, highPitch: 70 });
    expect(up.slice(0, 2).map((n) => n.pitch)).toEqual([66, 70]);
  });

  it('box-selects the notes it touches, whichever way it is drawn', () => {
    expect(notesInBox(notes, { beat: 2.2, pitch: 65 }, { beat: 0, pitch: 60 })).toEqual(['a', 'b']);
  });

  it('duplicates a phrase to the same spot in the next bar', () => {
    const copies = duplicateNotes(notes, new Set(['a', 'b', 'c']), 4, B);
    expect(copies.map((n) => n.start)).toEqual([5, 6, 7]);
    expect(copies.every((n) => !['a', 'b', 'c'].includes(n.id))).toBe(true);
  });

  it('duplicates one note right after itself, and nothing when the loop is full', () => {
    expect(duplicateNotes(notes, new Set(['a']), 4, B)[0].start).toBe(1.5);
    expect(duplicateNotes([note('z', 60, 0, 8)], new Set(['z']), 4, B)).toEqual([]);
  });

  it('lets a moved 808 note replace the one already on that step', () => {
    const out = enforceMono([note('stay', 40, 1), { ...note('moved', 45, 1) }], 8);
    expect(out.map((n) => n.id)).toEqual(['moved']);
  });
});

describe('moving several drum hits', () => {
  const p = emptyPattern(2, 16);
  p.vel.kick[0] = 0.9;
  p.vel.snare[4] = 0.7;
  p.roll.snare[4] = 3;
  p.vel.hat[2] = 0.5;
  const cells = hitsInBox(p, { id: 'kick', step: 0 }, { id: 'snare', step: 6 });

  it('finds the hits in a box', () => {
    expect(cells).toEqual([{ id: 'kick', step: 0 }, { id: 'snare', step: 4 }]);
  });

  it('moves hits with their rolls and loudness, and does not touch the original', () => {
    const { pattern } = moveHits(p, cells, 2, 0);
    expect([pattern.vel.kick[0], pattern.vel.kick[2]]).toEqual([0, 0.9]);
    expect([pattern.vel.snare[4], pattern.roll.snare[4], pattern.vel.snare[6], pattern.roll.snare[6]]).toEqual([0, 1, 0.7, 3]);
    expect(pattern.vel.hat[2]).toBe(0.5);
    expect(p.vel.kick[0]).toBe(0.9);
  });

  it('stops at the edges as a group', () => {
    const r = moveHits(p, cells, 100, -3);
    expect(r.cells).toEqual([{ id: 'kick', step: 27 }, { id: 'snare', step: 31 }]);
    expect(moveHits(p, cells, -4, 0).pattern).toBe(p);
  });

  it('duplicates to the next beat or bar, and deletes', () => {
    expect(duplicateHits(p, cells).cells.map((c) => c.step)).toEqual([8, 12]);
    expect(duplicateHits(p, [{ id: 'kick', step: 31 }]).cells).toEqual([]);
    const gone = deleteHits(p, cells);
    expect([gone.vel.kick[0], gone.vel.snare[4], gone.roll.snare[4], gone.vel.hat[2]]).toEqual([0, 0, 1, 0.5]);
  });
});

describe('count-in', () => {
  it('puts a slightly early first note on beat 1 and ignores notes played along with the count', () => {
    expect(firstBeat(-0.1)).toBe(0);
    expect(firstBeat(-1)).toBeNull();
    expect(firstBeat(-Infinity)).toBeNull();
    expect(firstBeat(0.3)).toBe(0.3);
  });
});

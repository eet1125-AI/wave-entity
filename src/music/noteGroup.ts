/** Editing several notes at once: move, duplicate and box-select. Pure, no audio, no screen code. */
import type { Note } from './types';
import { uid } from './types';
import { clamp } from './theory';

export interface GroupBounds {
  lengthBeats: number;
  /** Smallest step, in beats. */
  grid: number;
  lowPitch?: number;
  highPitch?: number;
}

/** Limit a shift so every value stays inside [min, max] (a value already outside only blocks going further out). */
export function clampShift(shift: number, values: number[], min: number, max: number): number {
  if (!values.length) return 0;
  return clamp(shift, Math.min(0, min - Math.min(...values)), Math.max(0, max - Math.max(...values)));
}

/** Move the chosen notes together. The group stops at the edges as a whole, so it keeps its shape. */
export function moveNotes(notes: Note[], ids: Set<string>, dBeat: number, dPitch: number, b: GroupBounds): Note[] {
  const group = notes.filter((n) => ids.has(n.id));
  const db = clampShift(dBeat, group.map((n) => n.start), 0, b.lengthBeats - b.grid);
  const dp = clampShift(dPitch, group.map((n) => n.pitch), b.lowPitch ?? 0, b.highPitch ?? 127);
  if (!db && !dp) return notes;
  return notes.map((n) => (ids.has(n.id) ? { ...n, start: n.start + db, pitch: n.pitch + dp } : n));
}

/**
 * How far to the right a copy should land. Long phrases go to the same spot in the next bar,
 * shorter ones to the next beat, and tiny ones right after themselves. `room` is how far the
 * first note can move before it leaves the loop. Returns 0 when nothing fits.
 */
export function duplicateShift(span: number, room: number, grid: number, beatsPerBar: number): number {
  const up = (unit: number) => Math.ceil(span / unit - 1e-6) * unit;
  const nice = span > beatsPerBar / 2 ? up(beatsPerBar) : span > 1 ? up(1) : up(grid);
  return [nice, up(grid)].find((s) => s > 0 && s < room - 1e-6) ?? 0;
}

/** Copy the chosen notes further along the loop. Returns the copies (empty when there's no room). */
export function duplicateNotes(notes: Note[], ids: Set<string>, beatsPerBar: number, b: GroupBounds): Note[] {
  const group = notes.filter((n) => ids.has(n.id));
  if (!group.length) return [];
  const first = Math.min(...group.map((n) => n.start));
  const span = Math.max(...group.map((n) => n.start + n.duration)) - first;
  const shift = duplicateShift(span, b.lengthBeats - first, b.grid, beatsPerBar);
  if (!shift) return [];
  return group.map((n) => ({ ...n, id: uid(), start: n.start + shift })).filter((n) => n.start < b.lengthBeats - 1e-6);
}

/** Notes touching a box drawn from one corner to the other (beats across, pitch up; `pitch` is a whole row). */
export function notesInBox(notes: Note[], a: { beat: number; pitch: number }, b: { beat: number; pitch: number }): string[] {
  const [b0, b1] = [Math.min(a.beat, b.beat), Math.max(a.beat, b.beat)];
  const [p0, p1] = [Math.min(a.pitch, b.pitch), Math.max(a.pitch, b.pitch)];
  return notes.filter((n) => n.start <= b1 && n.start + n.duration >= b0 && n.pitch >= p0 && n.pitch <= p1).map((n) => n.id);
}

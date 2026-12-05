import type { Note } from './types';
import { clamp, snapToScale, scaleStep } from './theory';

export function quantize(notes: Note[], grid: number, strength = 1, quantizeLength = true): Note[] {
  return notes.map((n) => {
    const target = Math.round(n.start / grid) * grid;
    const start = n.start + (target - n.start) * strength;
    let duration = n.duration;
    if (quantizeLength) duration = Math.max(grid, Math.round(n.duration / grid) * grid);
    return { ...n, start: Math.max(0, start), duration };
  });
}

export function transpose(notes: Note[], semitones: number): Note[] {
  return notes.map((n) => ({ ...n, pitch: clamp(n.pitch + semitones, 0, 127) }));
}

/** Transpose by scale steps so the result stays in key. */
export function transposeInKey(notes: Note[], steps: number, root: number, scaleId: string): Note[] {
  return notes.map((n) => ({ ...n, pitch: clamp(scaleStep(n.pitch, steps, root, scaleId), 0, 127) }));
}

export function fitToScale(notes: Note[], root: number, scaleId: string): Note[] {
  return notes.map((n) => ({ ...n, pitch: snapToScale(n.pitch, root, scaleId) }));
}

/** Move a melody written in one key into another, keeping its shape. */
export function changeKey(notes: Note[], fromRoot: number, toRoot: number): Note[] {
  let d = toRoot - fromRoot;
  if (d > 6) d -= 12;
  if (d < -6) d += 12;
  return transpose(notes, d);
}

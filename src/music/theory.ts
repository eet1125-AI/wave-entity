// Music theory primitives shared by every SYNTHMIND tool.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export type KeyRoot = number; // 0 = C ... 11 = B

export interface ScaleDef {
  id: string;
  name: string;
  intervals: number[];
  /** True if the scale has a minor third over the root. */
  minor: boolean;
}

export const SCALES: ScaleDef[] = [
  { id: 'minor', name: 'Natural Minor', intervals: [0, 2, 3, 5, 7, 8, 10], minor: true },
  { id: 'major', name: 'Major', intervals: [0, 2, 4, 5, 7, 9, 11], minor: false },
  { id: 'harmonicMinor', name: 'Harmonic Minor', intervals: [0, 2, 3, 5, 7, 8, 11], minor: true },
  { id: 'melodicMinor', name: 'Melodic Minor', intervals: [0, 2, 3, 5, 7, 9, 11], minor: true },
  { id: 'minorPent', name: 'Minor Pentatonic', intervals: [0, 3, 5, 7, 10], minor: true },
  { id: 'majorPent', name: 'Major Pentatonic', intervals: [0, 2, 4, 7, 9], minor: false },
  { id: 'blues', name: 'Blues', intervals: [0, 3, 5, 6, 7, 10], minor: true },
  { id: 'phrygian', name: 'Phrygian', intervals: [0, 1, 3, 5, 7, 8, 10], minor: true },
  { id: 'dorian', name: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10], minor: true },
  { id: 'lydian', name: 'Lydian', intervals: [0, 2, 4, 6, 7, 9, 11], minor: false },
  { id: 'mixolydian', name: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10], minor: false },
  { id: 'locrian', name: 'Locrian', intervals: [0, 1, 3, 5, 6, 8, 10], minor: true },
  { id: 'phrygianDominant', name: 'Phrygian Dominant', intervals: [0, 1, 4, 5, 7, 8, 10], minor: false },
  { id: 'hungarianMinor', name: 'Hungarian Minor', intervals: [0, 2, 3, 6, 7, 8, 11], minor: true },
  { id: 'doubleHarmonic', name: 'Double Harmonic', intervals: [0, 1, 4, 5, 7, 8, 11], minor: false },
  { id: 'diminished', name: 'Diminished (H-W)', intervals: [0, 1, 3, 4, 6, 7, 9, 10], minor: true },
  { id: 'wholeTone', name: 'Whole Tone', intervals: [0, 2, 4, 6, 8, 10], minor: false },
];

export function getScale(id: string): ScaleDef {
  return SCALES.find((s) => s.id === id) ?? SCALES[0];
}

export function noteName(midi: number, withOctave = true): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  return withOctave ? `${name}${Math.floor(midi / 12) - 1}` : name;
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
}

export function keyLabel(root: KeyRoot, scaleId: string): string {
  const s = getScale(scaleId);
  return `${NOTE_NAMES[root]} ${s.name}`;
}

/** All MIDI pitches of the scale between lo and hi (inclusive). */
export function scalePitches(root: KeyRoot, scaleId: string, lo: number, hi: number): number[] {
  const { intervals } = getScale(scaleId);
  const out: number[] = [];
  for (let p = lo; p <= hi; p++) {
    const pc = (((p - root) % 12) + 12) % 12;
    if (intervals.includes(pc)) out.push(p);
  }
  return out;
}

export function inScale(pitch: number, root: KeyRoot, scaleId: string): boolean {
  const pc = (((pitch - root) % 12) + 12) % 12;
  return getScale(scaleId).intervals.includes(pc);
}

/** Snap a pitch to the nearest scale tone (ties go down, which suits darker material). */
export function snapToScale(pitch: number, root: KeyRoot, scaleId: string): number {
  if (inScale(pitch, root, scaleId)) return pitch;
  for (let d = 1; d < 12; d++) {
    if (inScale(pitch - d, root, scaleId)) return pitch - d;
    if (inScale(pitch + d, root, scaleId)) return pitch + d;
  }
  return pitch;
}

/** Move a pitch by n scale steps (diatonic transposition). */
export function scaleStep(pitch: number, steps: number, root: KeyRoot, scaleId: string): number {
  const all = scalePitches(root, scaleId, 0, 127);
  const snapped = snapToScale(pitch, root, scaleId);
  let idx = all.indexOf(snapped);
  if (idx < 0) idx = 0;
  const next = Math.max(0, Math.min(all.length - 1, idx + steps));
  return all[next];
}

/** Pitch-class index of a pitch within the scale (0-based degree), or -1. */
export function scaleDegree(pitch: number, root: KeyRoot, scaleId: string): number {
  const pc = (((pitch - root) % 12) + 12) % 12;
  return getScale(scaleId).intervals.indexOf(pc);
}

export const MOODS = ['dark', 'aggressive', 'emotional', 'mysterious', 'uplifting', 'eerie', 'futuristic'] as const;
export type Mood = (typeof MOODS)[number];

export const TIME_SIGNATURES: [number, number][] = [
  [4, 4],
  [3, 4],
  [6, 8],
  [5, 4],
  [7, 8],
];

/** Quarter-note beats per bar for a time signature. */
export function beatsPerBar(ts: [number, number]): number {
  return ts[0] * (4 / ts[1]);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

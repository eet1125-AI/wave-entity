import { Rng } from '../lib/random';
import type { Note } from './types';
import { uid } from './types';
import { scalePitches, scaleDegree, getScale } from './theory';
import type { Style808Id } from '../audio/bass808';

export interface Pattern808Params {
  root: number;
  scaleId: string;
  bars: number; // 1..8
  beatsPerBar: number;
  density: number; // 0..1
  slides: number; // 0..1 chance of glides
  variation: number; // 0..1 rests / rhythm changes from bar to bar
  octave: number; // 1 = C1 range (deep), 2 = C2 range
  style: Style808Id;
  seed?: number;
  /** Follow chord roots (from the Chord Explorer) instead of only the key root. */
  chords?: { start: number; end: number; rootPc: number }[];
}

export const DEFAULT_808_PARAMS: Pattern808Params = {
  root: 9,
  scaleId: 'minor',
  bars: 2,
  beatsPerBar: 4,
  density: 0.5,
  slides: 0.4,
  variation: 0.35,
  octave: 1,
  style: 'distorted',
};

const STEP = 0.25;

// Classic trap/drill 808 placements within one bar of 16ths, roughly sparse → busy.
const CELLS: number[][] = [
  [0, 10],
  [0, 7, 10],
  [0, 3, 10],
  [0, 6, 10, 12],
  [0, 3, 6, 10],
  [0, 7, 10, 14],
  [0, 3, 8, 11, 14],
  [0, 3, 6, 8, 11, 14],
  [0, 2, 6, 7, 10, 13, 14],
  [0, 3, 4, 7, 10, 11, 14, 15],
];

export function generate808(p: Pattern808Params): { notes: Note[]; seed: number; lengthBeats: number } {
  const rng = new Rng(p.seed);
  const stepsPerBar = Math.round(p.beatsPerBar * 4);
  const totalSteps = stepsPerBar * p.bars;
  const lo = 12 * (p.octave + 1); // octave 1 → MIDI 24 (C1)
  const pool = scalePitches(p.root, p.scaleId, lo - 2, lo + 26);
  const rootAt = (beat: number) => {
    const pc = p.chords?.find((c) => beat >= c.start - 1e-6 && beat < c.end - 1e-6)?.rootPc ?? p.root;
    let r = lo + ((pc - lo) % 12 + 12) % 12;
    if (r > lo + 9) r -= 12; // keep the root low
    return r;
  };
  const scaleLen = getScale(p.scaleId).intervals.length;

  // Pick a cell by density, scaled to the bar length (e.g. 3/4 bars).
  const idx = Math.min(CELLS.length - 1, Math.max(0, Math.round(p.density * (CELLS.length - 1) + rng.range(-1.2, 1.2))));
  const cell = CELLS[idx].map((s) => Math.round((s / 16) * stepsPerBar)).filter((s, i, a) => s < stepsPerBar && a.indexOf(s) === i);

  const onsets: number[] = [];
  for (let b = 0; b < p.bars; b++) {
    let bar = [...cell];
    const isLastBar = b === p.bars - 1 && p.bars > 1;
    if (b > 0 && rng.chance(p.variation)) {
      // Drop one off-beat hit, add another for movement.
      if (bar.length > 2 && rng.chance(0.6)) bar.splice(1 + rng.int(0, bar.length - 2), 1);
      if (rng.chance(0.7)) bar.push(rng.pick([5, 7, 9, 11, 13, 15].map((s) => Math.round((s / 16) * stepsPerBar))));
    }
    if (isLastBar && rng.chance(0.4 + p.variation * 0.4)) {
      // Turnaround roll at the end of the loop.
      bar.push(stepsPerBar - 2, stepsPerBar - 1);
    }
    bar = [...new Set(bar)].filter((s) => s >= 0 && s < stepsPerBar).sort((a, c) => a - c);
    if (!bar.includes(0) && !rng.chance(p.variation * 0.3)) bar.unshift(0);
    for (const s of bar) onsets.push(b * stepsPerBar + s);
  }

  const lengthFactor: Record<Style808Id, number> = { deep: 0.95, distorted: 0.85, sliding: 1, punchy: 0.35, dark: 0.85, reese: 1, sub: 1 };
  const slideBias = p.style === 'sliding' ? 0.3 : p.style === 'punchy' ? -0.25 : 0;

  const notes: Note[] = [];
  let prevPitch = -1;
  onsets.forEach((step, i) => {
    const beat = step * STEP;
    const root = rootAt(beat);
    const nextStep = i + 1 < onsets.length ? onsets[i + 1] : totalSteps;
    const gap = nextStep - step;
    // Pitch choice: mostly root, sometimes octave, fifth or a dark colour tone.
    const r = rng.next();
    let pitch = root;
    if (i > 0) {
      if (r < 0.18 + p.slides * 0.15) pitch = root + 12;
      else if (r < 0.33) pitch = nearestDegree(pool, root, p, 4, scaleLen) ?? root + 7;
      else if (r < 0.43) pitch = nearestDegree(pool, root, p, rng.pick([2, 5, 6]), scaleLen) ?? root;
      else if (r < 0.48) pitch = root - 2 >= lo - 2 ? nearestDegree(pool, root - 2, p, 6, scaleLen) ?? root : root;
    }
    const firstOfChord = p.chords?.some((c) => Math.abs(c.start - beat) < 1e-6);
    if (firstOfChord || step % stepsPerBar === 0) pitch = root;
    let len = Math.max(1, Math.round(gap * lengthFactor[p.style]));
    if (p.style === 'punchy') len = Math.min(len, rng.pick([1, 2, 2, 3]));
    const slide = i > 0 && pitch !== prevPitch && rng.chance(Math.max(0, Math.min(0.95, p.slides + slideBias)));
    if (slide && notes.length) {
      // A slide needs the previous note held until this one starts.
      const prev = notes[notes.length - 1];
      prev.duration = Math.max(prev.duration, beat - prev.start);
    }
    const accent = step % 4 === 0 ? 1 : 0.85;
    notes.push({ id: uid(), pitch, start: beat, duration: len * STEP, velocity: Math.min(1, (0.82 + rng.range(-0.06, 0.06)) * accent + 0.1), slide });
    prevPitch = pitch;
  });
  return { notes, seed: rng.seed, lengthBeats: totalSteps * STEP };
}

function nearestDegree(pool: number[], near: number, p: Pattern808Params, degree: number, scaleLen: number): number | null {
  if (degree >= scaleLen) return null;
  const c = pool.filter((x) => scaleDegree(x, p.root, p.scaleId) === degree);
  if (!c.length) return null;
  return c.reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a));
}

/** Variation of an existing pattern: keep the groove, shuffle a few hits, pitches and slides. */
export function vary808(notes: Note[], p: Pattern808Params, lengthBeats: number, amount = 0.4, seed?: number): Note[] {
  const rng = new Rng(seed);
  const pool = scalePitches(p.root, p.scaleId, 12 * (p.octave + 1) - 2, 12 * (p.octave + 1) + 26);
  let out: Note[] = notes
    .filter((n, i) => i === 0 || n.start % 1 === 0 || !rng.chance(amount * 0.3))
    .map((n) => {
      let pitch = n.pitch;
      if (n.start % 4 !== 0 && rng.chance(amount * 0.4)) {
        const near = pool.filter((x) => Math.abs(x - n.pitch) <= 12 && x !== n.pitch);
        if (near.length) pitch = rng.pick(near);
        if (rng.chance(0.3)) pitch = n.pitch + (n.pitch + 12 <= pool[pool.length - 1] ? 12 : -12);
      }
      const slide = rng.chance(amount * 0.3) ? !n.slide : n.slide;
      return { ...n, id: uid(), pitch, slide: slide && n.start > 0 };
    });
  // Add a couple of new off-beat hits.
  const adds = rng.int(0, Math.round(amount * 3));
  for (let i = 0; i < adds; i++) {
    const step = rng.pick([3, 7, 11, 13, 15]) + 16 * rng.int(0, Math.max(0, Math.floor(lengthBeats / 4) - 1));
    const start = step * STEP;
    if (start < lengthBeats && !out.some((n) => Math.abs(n.start - start) < 1e-6)) {
      out.push({ id: uid(), pitch: out[0]?.pitch ?? pool[0], start, duration: STEP * 2, velocity: 0.8 });
    }
  }
  out = enforceMono(out, lengthBeats);
  return out;
}

/** 808s are monophonic: one note per step, notes trimmed so they never overlap (except slides). */
export function enforceMono(notes: Note[], lengthBeats: number): Note[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const dedup: Note[] = [];
  for (const n of sorted) {
    if (dedup.length && Math.abs(dedup[dedup.length - 1].start - n.start) < 1e-6) dedup[dedup.length - 1] = n;
    else dedup.push({ ...n });
  }
  for (let i = 0; i < dedup.length; i++) {
    const next = dedup[i + 1];
    const maxEnd = next ? next.start : lengthBeats;
    if (dedup[i].start + dedup[i].duration > maxEnd) dedup[i].duration = Math.max(STEP / 2, maxEnd - dedup[i].start);
  }
  return dedup;
}

/**
 * Structured melody mode: the way producers actually write loops.
 *
 *  1. A one-bar motif (rhythm from a genre template + mostly stepwise pitches).
 *  2. Repetition with variation in a phrase shape (A-A-A-B, call & response, A-A-B-A).
 *  3. Strong beats land on chord tones (from the Chord Explorer when there is a
 *     progression, otherwise the key's root/3rd/5th), and the phrase resolves home.
 *  4. Chaos blends bars from the free "random" generator back in.
 */
import { Rng } from '../lib/random';
import type { Note } from './types';
import { uid } from './types';
import { clamp, getScale, scalePitches } from './theory';
import type { MelodyParams } from './melodyGenerator';

export type RhythmGenre = 'trap' | 'drill' | 'cinematic' | 'rnb' | 'boombap';
export type PhraseShape = 'AAAB' | 'ABAB' | 'AABA';
export type NotePool = 'key' | 'minorPent' | 'harmonicMinor' | 'phrygian' | 'majorPent';

export const RHYTHM_GENRES: { value: RhythmGenre; label: string }[] = [
  { value: 'trap', label: 'Trap' },
  { value: 'drill', label: 'Drill' },
  { value: 'cinematic', label: 'Dark / Cinematic' },
  { value: 'rnb', label: 'Melodic / R&B' },
  { value: 'boombap', label: 'Boom bap' },
];

export const PHRASE_SHAPES: { value: PhraseShape; label: string; hint: string }[] = [
  { value: 'AAAB', label: 'A-A-A-B', hint: 'Hook repeats three times, then a turnaround' },
  { value: 'ABAB', label: 'Call & response', hint: 'A question bar, then an answer bar' },
  { value: 'AABA', label: 'A-A-B-A', hint: 'Hook, hook, contrast, hook' },
];

export const NOTE_POOLS: { value: NotePool; label: string }[] = [
  { value: 'key', label: 'Whole scale (key)' },
  { value: 'minorPent', label: 'Minor pentatonic' },
  { value: 'harmonicMinor', label: 'Harmonic minor' },
  { value: 'phrygian', label: 'Phrygian' },
  { value: 'majorPent', label: 'Major pentatonic' },
];

const T = 1 / 3; // triplet 8th

/**
 * The notes a structured melody may use. A pool narrows the key (so the melody
 * stays in key): minor pentatonic in a major key becomes major pentatonic, and
 * only harmonic minor in a minor key adds its own colour note (the raised 7th).
 */
export function notePoolPitches(root: number, keyScaleId: string, pool: NotePool, lo: number, hi: number): number[] {
  const key = getScale(keyScaleId);
  if (pool === 'key') return scalePitches(root, keyScaleId, lo, hi);
  let id: string = pool;
  if (!key.minor && pool === 'minorPent') id = 'majorPent';
  if (key.minor && pool === 'majorPent') id = 'minorPent';
  const wanted = getScale(id).intervals;
  const keep = id === 'harmonicMinor' && key.minor ? wanted : wanted.filter((i) => key.intervals.includes(i));
  if (keep.length < 4) return scalePitches(root, keyScaleId, lo, hi);
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (keep.includes((((m - root) % 12) + 12) % 12)) out.push(m);
  return out;
}

/**
 * One-bar rhythm cells in beats: [start, length]. Ordered roughly sparse -> busy.
 * Written for 4/4; other meters truncate or repeat them.
 */
export const RHYTHM_TEMPLATES: Record<RhythmGenre, [number, number][][]> = {
  trap: [
    [[0, 1.5], [1.5, 1], [2.5, 1.5]],
    [[0, 0.75], [0.75, 0.75], [1.5, 1], [3, 1]], // 3-3-2 dotted feel
    [[0, 1], [1.5, 0.5], [2, 1], [3, 0.5], [3.5, 0.5]],
    [[0, 0.5], [0.5, 0.5], [1, 1], [2.5, 0.5], [3, 1]],
    [[0, 0.75], [0.75, 0.75], [1.5, 0.5], [2, 0.75], [2.75, 0.75], [3.5, 0.5]],
    [[0, 1], [1, T], [1 + T, T], [1 + 2 * T, T], [2, 1.5], [3.5, 0.5]], // triplet roll
  ],
  drill: [
    [[0, 0.75], [0.75, 0.75], [1.5, 2.5]],
    [[0, 2 * T], [2 * T, 2 * T], [4 * T, 2 * T], [2, 2]], // quarter-note triplets
    [[0, 0.5], [0.75, 0.75], [1.5, 0.5], [2.25, 0.75], [3, 1]],
    [[0.5, 0.5], [1, 0.75], [1.75, 0.75], [2.5, 0.5], [3, 1]],
    [[0, T], [T, T], [2 * T, T], [1, 0.75], [1.75, 0.75], [2.5, 0.5], [3, 0.5], [3.5, 0.5]],
  ],
  cinematic: [
    [[0, 3], [3, 1]],
    [[0, 1.5], [1.5, 1.5], [3, 1]], // dotted quarters
    [[0, 1], [1, 0.5], [1.5, 2.5]],
    [[0, 2 * T], [2 * T, 2 * T], [4 * T, 2 * T], [2, 2]],
    [[0, 1.5], [1.5, 0.5], [2, 1], [3, 0.5], [3.5, 0.5]],
  ],
  rnb: [
    [[0, 1.5], [1.5, 2.5]],
    [[0, 0.5], [0.5, 1], [1.5, 0.5], [2, 2]],
    [[0, 0.5], [0.5, 1], [1.5, 0.5], [2, 0.75], [2.75, 1.25]],
    [[0.5, 0.5], [1, 0.5], [1.5, 1], [2.5, 0.5], [3, 0.5], [3.5, 0.5]],
  ],
  boombap: [
    [[0, 1], [1, 1], [2, 2]],
    [[0, 0.5], [0.5, 1], [2, 0.5], [2.5, 1.5]],
    [[0, 0.75], [0.75, 0.25], [1, 1], [2, 0.75], [2.75, 0.25], [3, 1]],
    [[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1]],
  ],
};

export interface StructuredOptions {
  rhythmGenre: RhythmGenre;
  phraseShape: PhraseShape;
  notePool: NotePool;
  chaos: number; // 0..1
}

export const DEFAULT_STRUCTURED: StructuredOptions = { rhythmGenre: 'trap', phraseShape: 'AAAB', notePool: 'minorPent', chaos: 0.15 };

interface Ev {
  start: number;
  len: number;
  pitch: number;
  vel: number;
}

type Slot = { start: number; end: number; pcs: number[] };

function fitCell(cell: [number, number][], bpb: number): [number, number][] {
  const out: [number, number][] = [];
  for (let off = 0; off < bpb; off += 4)
    for (const [s, l] of cell) if (off + s < bpb - 1e-6) out.push([off + s, Math.min(l, bpb - off - s)]);
  return out.length ? out : [[0, bpb]];
}

/** Pick a rhythm cell; density chooses how busy, complexity allows the syncopated/triplet ones. */
function pickCell(rng: Rng, genre: RhythmGenre, density: number, complexity: number, bpb: number, avoid?: [number, number][]) {
  const cells = RHYTHM_TEMPLATES[genre];
  const target = clamp(density * 0.75 + complexity * 0.35, 0, 1) * (cells.length - 1);
  const weights = cells.map((c, i) => (c === avoid ? 0.05 : 1 / (1 + Math.abs(i - target) * 1.6)));
  return fitCell(rng.weighted(cells, weights), bpb);
}

function chordAt(chords: Slot[] | undefined, beat: number): Slot | undefined {
  if (!chords?.length) return undefined;
  const total = chords[chords.length - 1].end;
  const b = ((beat % total) + total) % total;
  return chords.find((c) => b >= c.start - 1e-6 && b < c.end - 1e-6);
}

export function generateStructured(p: MelodyParams, o: StructuredOptions, randomBars?: (bar: number) => Ev[]): { notes: Note[]; seed: number; lengthBeats: number } {
  const rng = new Rng(p.seed);
  const bpb = p.beatsPerBar;
  const bars = Math.max(1, p.bars);
  const lo = (p.octaveLow + 1) * 12;
  const hi = Math.max(lo + 12, (Math.max(p.octaveHigh, p.octaveLow) + 1) * 12 + 11);
  const pool = notePoolPitches(p.root, p.scaleId, o.notePool, lo, hi);
  const iv = getScale(p.scaleId).intervals;
  const keyTriad = [0, 2, 4].map((d) => (p.root + iv[Math.min(d, iv.length - 1)]) % 12);
  const pc = (x: number) => ((x % 12) + 12) % 12;
  const idx = (pitch: number) => pool.reduce((bi, x, i) => (Math.abs(x - pitch) < Math.abs(pool[bi] - pitch) ? i : bi), 0);
  const chordTones = (beat: number) => chordAt(p.chords, beat)?.pcs ?? keyTriad;
  const nearestTone = (pitch: number, pcs: number[], range = 7) => {
    const pl = pool.filter((x) => pcs.includes(pc(x)) && Math.abs(x - pitch) <= range);
    if (pl.length) return pl.reduce((a, b) => (Math.abs(b - pitch) < Math.abs(a - pitch) ? b : a));
    // The note pool may miss a chord tone (e.g. pentatonic over a bVI chord): use it chromatically.
    for (let d = 0; d <= 6; d++) {
      if (pcs.includes(pc(pitch + d))) return pitch + d;
      if (pcs.includes(pc(pitch - d))) return pitch - d;
    }
    return pitch;
  };
  const isStrong = (beatInBar: number) => Math.abs(beatInBar - Math.round(beatInBar)) < 1e-6 && Math.round(beatInBar) % 2 === 0;
  const homes = pool.filter((x) => pc(x) === p.root);
  const mid = (lo + hi) / 2 - 2;
  const home = homes.length ? homes.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a)) : pool[Math.floor(pool.length / 2)];

  /** Pitches for one bar of rhythm: stepwise motion with chord tones on strong beats. */
  const melodise = (cell: [number, number][], barStart: number, startPitch: number, direction: number, end?: 'home' | 'open'): Ev[] => {
    let i = idx(startPitch);
    let dir = direction;
    const out: Ev[] = [];
    cell.forEach(([s, l], k) => {
      const beat = barStart + s;
      let pitch: number;
      if (k === 0) pitch = nearestTone(pool[i], chordTones(beat), 4);
      else {
        // Mostly steps; an occasional leap of a 3rd/4th is followed by a step back (gap fill).
        const lastLeap = out.length >= 2 && Math.abs(idx(out[out.length - 1].pitch) - idx(out[out.length - 2].pitch)) >= 2;
        let step = rng.weighted([0, 1, 2, 3], [0.6, 4, 1.4 * (1 - o.chaos * 0.3), 0.5 + o.chaos]);
        if (lastLeap) {
          dir = -dir;
          step = 1;
        } else if (rng.chance(0.18)) dir = -dir;
        i = clamp(i + dir * step, 0, pool.length - 1);
        if (i === 0 || i === pool.length - 1) dir = -dir;
        pitch = pool[i];
        if (isStrong(s) || l >= 1.5) pitch = nearestTone(pitch, chordTones(beat), 3);
      }
      if (k === cell.length - 1 && end) {
        const target = end === 'home' ? [p.root] : chordTones(beat).filter((x) => x !== p.root);
        pitch = nearestTone(pitch, target.length ? target : chordTones(beat), 7);
      }
      i = idx(pitch);
      const accent = Math.abs(s - Math.round(s)) < 1e-6 ? (Math.round(s) % 2 === 0 ? 1 : 0.85) : 0.7;
      out.push({ start: beat, len: l, pitch, vel: clamp(0.62 + accent * 0.3, 0.2, 1) });
    });
    return out;
  };

  /** Repeat a motif in another bar: same rhythm and contour, strong notes re-fit to that bar's chord. */
  const repeatMotif = (motif: Ev[], fromBar: number, toBar: number, amount: number, end?: 'home' | 'open'): Ev[] => {
    const shift = (toBar - fromBar) * bpb;
    const out = motif.map((n) => {
      const beat = n.start + shift;
      let pitch = n.pitch;
      const tones = chordTones(beat);
      const strong = isStrong(n.start - fromBar * bpb) || n.len >= 1.5;
      if (strong && !tones.includes(pc(pitch))) pitch = nearestTone(pitch, tones, 3);
      else if (!strong && rng.chance(amount)) pitch = pool[clamp(idx(pitch) + rng.pick([-1, 1]), 0, pool.length - 1)];
      return { ...n, start: beat, pitch };
    });
    // Vary the tail: the last note or two move, which is how a repeated hook stays interesting.
    if (out.length > 2 && rng.chance(0.35 + amount)) {
      const last = out[out.length - 1];
      last.pitch = pool[clamp(idx(last.pitch) + rng.pick([-2, -1, 1, 2]), 0, pool.length - 1)];
    }
    if (end && out.length) {
      const last = out[out.length - 1];
      const target = end === 'home' ? [p.root] : chordTones(last.start).filter((x) => x !== p.root);
      last.pitch = nearestTone(last.pitch, target.length ? target : chordTones(last.start), 7);
    }
    return out;
  };

  // Phrase plan for 4 bars, repeated for 8/16 (the last group resolves home).
  const shapeOf = (shape: PhraseShape, n: number): ('A' | 'B')[] => {
    if (n === 1) return ['A'];
    if (n === 2) return ['A', 'B'];
    if (n === 3) return shape === 'AABA' ? ['A', 'B', 'A'] : ['A', 'A', 'B'];
    return shape.split('') as ('A' | 'B')[];
  };
  const groupBars = Math.min(4, bars);
  const plan = shapeOf(o.phraseShape, groupBars);
  const variation = 0.1 + p.randomness * 0.35 + o.chaos * 0.4;

  const motifCell = pickCell(rng, o.rhythmGenre, p.density, p.complexity, bpb);
  const startPitch = nearestTone(home + rng.pick([0, 0, 2, 3, 4, 7]), chordTones(0), 5);
  const firstDir = rng.chance(0.55) ? 1 : -1;
  const motifA = melodise(motifCell, 0, startPitch, firstDir, o.phraseShape === 'ABAB' ? 'open' : undefined);
  let motifB: Ev[] | null = null;
  const events: Ev[] = [];

  for (let b = 0; b < bars; b++) {
    const g = b % groupBars;
    const lastOfGroup = g === groupBars - 1;
    const lastOverall = b === bars - 1;
    const end: 'home' | 'open' | undefined = lastOverall ? 'home' : lastOfGroup ? 'open' : o.phraseShape === 'ABAB' && plan[g] === 'A' ? 'open' : undefined;
    let barEvents: Ev[];
    if (plan[g] === 'A') {
      barEvents = b === 0 ? motifA.map((n) => ({ ...n })) : repeatMotif(motifA, 0, b, variation * (g === 0 ? 0.5 : 1), end);
      if (b === 0 && bars === 1) barEvents = repeatMotif(motifA, 0, 0, 0, 'home');
    } else {
      if (!motifB) {
        // The B bar contrasts: a new rhythm, starting a step away and heading the other way.
        const cellB = o.phraseShape === 'ABAB' ? motifCell.map(([s, l]) => [s, l] as [number, number]) : pickCell(rng, o.rhythmGenre, p.density, p.complexity, bpb, motifCell);
        const startB = pool[clamp(idx(motifA[motifA.length - 1].pitch) + rng.pick([-2, -1, 1, 2]), 0, pool.length - 1)];
        motifB = melodise(cellB, b * bpb, startB, -firstDir, end ?? 'home');
        barEvents = motifB;
        motifB = motifB.map((n) => ({ ...n, start: n.start - b * bpb }));
      } else barEvents = repeatMotif(motifB, 0, b, variation, end ?? 'home');
    }
    // Chaos: swap whole bars for free-generated ones.
    if (randomBars && b > 0 && !lastOverall && rng.chance(o.chaos * 0.7)) barEvents = randomBars(b);
    events.push(...barEvents);
  }

  const notes: Note[] = events
    .filter((e) => e.start < bars * bpb - 1e-6)
    .map((e) => ({ id: uid(), pitch: clamp(e.pitch, 0, 127), start: e.start, duration: Math.max(0.1, Math.min(e.len, bars * bpb - e.start) * 0.94), velocity: e.vel }));
  return { notes, seed: rng.seed, lengthBeats: bars * bpb };
}

/** Humanize: small timing and velocity drift, keeping downbeats tight. */
export function humanize(notes: Note[], amount: number, seed?: number): Note[] {
  if (amount <= 0) return notes;
  const rng = new Rng(seed);
  return notes.map((n) => {
    const onBeat = Math.abs(n.start - Math.round(n.start)) < 1e-6;
    const dt = onBeat ? rng.range(-0.004, 0.012) * amount : rng.range(-0.025, 0.03) * amount;
    return {
      ...n,
      start: Math.max(0, n.start + dt),
      velocity: clamp(n.velocity + rng.range(-0.14, 0.1) * amount, 0.15, 1),
    };
  });
}


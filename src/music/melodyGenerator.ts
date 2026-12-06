import { Rng } from '../lib/random';
import type { Note } from './types';
import { uid } from './types';
import { DEFAULT_STRUCTURED, type NotePool, type PhraseShape, type RhythmGenre, generateStructured, humanize } from './structured';
import {
  type KeyRoot,
  type Mood,
  MOODS,
  SCALES,
  clamp,
  getScale,
  scaleDegree,
  scalePitches,
  scaleStep,
  snapToScale,
} from './theory';

export type NoteLength = 'short' | 'medium' | 'long' | 'mixed';

export interface MelodyParams {
  root: KeyRoot;
  scaleId: string;
  bars: number;
  beatsPerBar: number;
  density: number; // 0..1
  noteLength: NoteLength;
  octaveLow: number; // e.g. 4 => C4
  octaveHigh: number; // inclusive top octave
  complexity: number; // rhythmic complexity 0..1
  swing: number; // 0..1
  randomness: number; // 0..1 how far phrases stray from the motif
  mood: Mood;
  seed?: number;
  /** Optional chord timeline: strong-beat notes land on chord tones. */
  chords?: { start: number; end: number; pcs: number[] }[];
  /** 'structured' = motif + phrase shapes + chord tones; 'random' = the free generator. */
  mode?: 'structured' | 'random';
  rhythmGenre?: RhythmGenre;
  phraseShape?: PhraseShape;
  notePool?: NotePool;
  /** Structured mode only: 0 = tight and repetitive, 1 = close to random mode. */
  chaos?: number;
  /** Timing and velocity drift, 0..1. */
  humanize?: number;
}

export const DEFAULT_MELODY_PARAMS: MelodyParams = {
  root: 9, // A
  scaleId: 'minor',
  bars: 4,
  beatsPerBar: 4,
  density: 0.5,
  noteLength: 'mixed',
  octaveLow: 4,
  octaveHigh: 5,
  complexity: 0.45,
  swing: 0,
  randomness: 0.35,
  mood: 'dark',
  mode: 'structured',
  rhythmGenre: DEFAULT_STRUCTURED.rhythmGenre,
  phraseShape: DEFAULT_STRUCTURED.phraseShape,
  notePool: DEFAULT_STRUCTURED.notePool,
  chaos: DEFAULT_STRUCTURED.chaos,
  humanize: 0.25,
};

interface MoodProfile {
  /** Relative weight for each interval (in scale steps) when moving between notes, index = |steps| */
  stepWeights: number[];
  /** Preferred scale degrees (0-based) with extra weight on strong beats. */
  anchorDegrees: number[];
  /** Probability of repeating the previous pitch. */
  repeat: number;
  /** Probability of jumping an octave (or tritone for eerie). */
  bigLeap: number;
  /** Register bias: -1 low .. +1 high. */
  register: number;
  /** Base velocity 0..1 */
  velocity: number;
  /** Multiplier on note length (legato). */
  legato: number;
  /** Extra weight given to off-beat 16ths. */
  syncopation: number;
  /** Chance a phrase climbs (positive) or falls (negative) overall. */
  contour: number;
  /** Chance to add a chromatic passing/neighbour tone. */
  chromatic: number;
}

const PROFILES: Record<Mood, MoodProfile> = {
  dark: { stepWeights: [0.5, 3, 2, 1, 0.6, 0.3, 0.1, 0.4], anchorDegrees: [0, 2, 5], repeat: 0.2, bigLeap: 0.05, register: -0.6, velocity: 0.75, legato: 1.1, syncopation: 0.3, contour: -0.3, chromatic: 0.04 },
  aggressive: { stepWeights: [2, 2.5, 1.5, 1, 0.8, 0.4, 0.2, 0.8], anchorDegrees: [0, 4, 1], repeat: 0.4, bigLeap: 0.12, register: -0.2, velocity: 0.95, legato: 0.55, syncopation: 0.7, contour: 0, chromatic: 0.06 },
  emotional: { stepWeights: [0.3, 3.5, 2, 1.2, 0.6, 0.6, 0.2, 0.3], anchorDegrees: [0, 2, 4, 6], repeat: 0.1, bigLeap: 0.04, register: 0.2, velocity: 0.7, legato: 1.3, syncopation: 0.25, contour: 0.2, chromatic: 0.02 },
  mysterious: { stepWeights: [0.4, 2.5, 2, 1.2, 0.8, 0.6, 0.3, 0.3], anchorDegrees: [0, 1, 4, 5], repeat: 0.15, bigLeap: 0.06, register: 0, velocity: 0.62, legato: 1.2, syncopation: 0.45, contour: 0, chromatic: 0.08 },
  uplifting: { stepWeights: [0.4, 3, 2.5, 1.5, 0.8, 0.5, 0.2, 0.4], anchorDegrees: [0, 2, 4], repeat: 0.15, bigLeap: 0.08, register: 0.5, velocity: 0.8, legato: 1, syncopation: 0.35, contour: 0.5, chromatic: 0.01 },
  eerie: { stepWeights: [0.6, 2, 1, 0.8, 1.2, 0.8, 0.6, 0.4], anchorDegrees: [0, 1, 5], repeat: 0.2, bigLeap: 0.1, register: 0.3, velocity: 0.55, legato: 1.4, syncopation: 0.2, contour: -0.1, chromatic: 0.15 },
  futuristic: { stepWeights: [0.5, 1.5, 2, 2, 1.5, 1, 0.6, 1.2], anchorDegrees: [0, 4, 6], repeat: 0.2, bigLeap: 0.25, register: 0.3, velocity: 0.82, legato: 0.75, syncopation: 0.6, contour: 0.1, chromatic: 0.05 },
};

const STEPS_PER_BEAT = 4; // 16th-note grid
const STEP = 1 / STEPS_PER_BEAT;

/** Metric strength of a 16th-step within a bar (1 = downbeat). */
function metricWeight(step: number): number {
  if (step % 16 === 0) return 1;
  if (step % 8 === 0) return 0.8;
  if (step % 4 === 0) return 0.6;
  if (step % 2 === 0) return 0.35;
  return 0.15;
}

/** Generate a rhythm (list of onset steps + lengths in steps) for one bar. */
function makeBarRhythm(rng: Rng, p: MelodyParams, prof: MoodProfile): { step: number; len: number }[] {
  const stepsInBar = Math.round(p.beatsPerBar * STEPS_PER_BEAT);
  const onsets: number[] = [];
  const density = clamp(p.density, 0.05, 1);
  for (let s = 0; s < stepsInBar; s++) {
    const w = metricWeight(s);
    const offbeat = s % 2 === 1;
    // Complexity shifts weight from strong beats to syncopated positions.
    const syncBoost = offbeat ? p.complexity * (0.6 + prof.syncopation) : 0;
    const eighthSync = s % 4 === 2 ? p.complexity * 0.4 : 0;
    const strong = w * (1.2 - p.complexity * 0.6);
    let prob = (strong + syncBoost + eighthSync) * density * 0.9;
    if (!offbeat && p.complexity < 0.25) prob *= s % 2 === 0 ? 1.1 : 0.3;
    if (offbeat && p.complexity < 0.2) prob *= 0.15;
    if (rng.chance(clamp(prob, 0, 0.95))) onsets.push(s);
  }
  if (onsets.length === 0) onsets.push(0);
  const out: { step: number; len: number }[] = [];
  for (let i = 0; i < onsets.length; i++) {
    const gap = (i + 1 < onsets.length ? onsets[i + 1] : stepsInBar) - onsets[i];
    let len: number;
    switch (p.noteLength) {
      case 'short':
        len = Math.min(gap, rng.pick([1, 1, 2]));
        break;
      case 'medium':
        len = Math.min(gap, rng.pick([2, 2, 3, 4]));
        break;
      case 'long':
        len = gap;
        break;
      default:
        len = rng.chance(0.5) ? gap : Math.min(gap, rng.pick([1, 2, 2, 3, 4]));
    }
    len = Math.max(1, Math.round(len * prof.legato));
    len = Math.min(len, gap + (p.noteLength === 'long' ? 0 : 0));
    out.push({ step: onsets[i], len: Math.max(1, Math.min(len, gap)) });
  }
  return out;
}

function pitchRange(p: MelodyParams, prof: MoodProfile): [number, number] {
  let lo = (p.octaveLow + 1) * 12;
  let hi = (Math.max(p.octaveHigh, p.octaveLow) + 1) * 12 + 11;
  // Nudge the register by mood without leaving the requested range.
  const span = hi - lo;
  if (span > 14) {
    const cut = Math.round(span * 0.15 * Math.abs(prof.register));
    if (prof.register < 0) hi -= cut;
    else lo += cut;
  }
  lo = clamp(lo, 0, 120);
  hi = clamp(hi, lo + 7, 127);
  return [lo, hi];
}

/** Choose the next pitch given the previous one. */
function nextPitch(
  rng: Rng,
  prev: number,
  p: MelodyParams,
  prof: MoodProfile,
  pool: number[],
  strongBeat: boolean,
  direction: number,
): number {
  if (rng.chance(prof.repeat)) return prev;
  if (rng.chance(prof.bigLeap)) {
    const leap = p.mood === 'eerie' ? 6 : 12;
    const cand = prev + (rng.chance(0.5 + direction * 0.3) ? leap : -leap);
    const snapped = snapToScale(cand, p.root, p.scaleId);
    if (snapped >= pool[0] && snapped <= pool[pool.length - 1]) return snapped;
  }
  const steps = prof.stepWeights.map((_, i) => i);
  let dist = rng.weighted(steps, prof.stepWeights);
  if (dist === 0) dist = 1;
  const up = rng.chance(clamp(0.5 + direction * 0.25, 0.1, 0.9));
  let cand = scaleStep(prev, up ? dist : -dist, p.root, p.scaleId);
  // Bounce off the range edges.
  if (cand > pool[pool.length - 1]) cand = scaleStep(prev, -dist, p.root, p.scaleId);
  if (cand < pool[0]) cand = scaleStep(prev, dist, p.root, p.scaleId);
  cand = clamp(cand, pool[0], pool[pool.length - 1]);
  // On strong beats, gently pull toward the mood's anchor degrees.
  if (strongBeat && rng.chance(0.55)) {
    const scaleLen = getScale(p.scaleId).intervals.length;
    const anchors = prof.anchorDegrees.filter((d) => d < scaleLen);
    const near = pool
      .filter((x) => Math.abs(x - cand) <= 4 && anchors.includes(scaleDegree(x, p.root, p.scaleId)))
      .sort((a, b) => Math.abs(a - cand) - Math.abs(b - cand));
    if (near.length) cand = near[0];
  }
  return cand;
}

/** Build a phrase of `bars` bars starting at a given pitch. */
function makePhrase(
  rng: Rng,
  p: MelodyParams,
  prof: MoodProfile,
  pool: number[],
  bars: number,
  startPitch: number,
): { step: number; len: number; pitch: number; vel: number }[] {
  const stepsInBar = Math.round(p.beatsPerBar * STEPS_PER_BEAT);
  const out: { step: number; len: number; pitch: number; vel: number }[] = [];
  let prev = startPitch;
  const direction = clamp(prof.contour + rng.range(-0.5, 0.5), -1, 1);
  for (let b = 0; b < bars; b++) {
    const rhythm = makeBarRhythm(rng, p, prof);
    rhythm.forEach((r, i) => {
      const strong = r.step % 4 === 0;
      // First note of the phrase sits on the start pitch.
      const pitch = b === 0 && i === 0 ? prev : nextPitch(rng, prev, p, prof, pool, strong, direction * (b < bars / 2 ? 1 : -0.5));
      const accent = metricWeight(r.step);
      const vel = clamp(prof.velocity * (0.78 + accent * 0.22) + rng.range(-0.06, 0.06), 0.2, 1);
      out.push({ step: b * stepsInBar + r.step, len: r.len, pitch, vel });
      prev = pitch;
    });
  }
  return out;
}

/** Vary a phrase: keep the rhythm skeleton, nudge some pitches, drop/add a few notes. */
function varyPhrase(
  rng: Rng,
  src: { step: number; len: number; pitch: number; vel: number }[],
  p: MelodyParams,
  pool: number[],
  amount: number,
) {
  const out = src
    .filter(() => !rng.chance(amount * 0.2))
    .map((n) => {
      let pitch = n.pitch;
      if (rng.chance(amount * 0.6)) {
        pitch = scaleStep(pitch, rng.pick([-2, -1, 1, 2]), p.root, p.scaleId);
        pitch = clamp(pitch, pool[0], pool[pool.length - 1]);
      }
      return { ...n, pitch };
    });
  return out.length ? out : src.slice();
}

function applySwing(start: number, swing: number): number {
  if (swing <= 0) return start;
  // Delay off-beat 16ths by up to a third of a 16th.
  const step = Math.round(start / STEP);
  if (Math.abs(start - step * STEP) > 1e-6) return start;
  return step % 2 === 1 ? start + STEP * 0.33 * swing : start;
}

/** Make the final note land on a stable degree (root or fifth) so loops resolve. */
function resolveEnding(notes: { step: number; len: number; pitch: number; vel: number }[], p: MelodyParams, pool: number[]) {
  if (!notes.length) return;
  const last = notes[notes.length - 1];
  const scaleLen = getScale(p.scaleId).intervals.length;
  const targets = [0, scaleLen >= 5 ? 4 : 2];
  const near = pool
    .filter((x) => targets.includes(scaleDegree(x, p.root, p.scaleId)))
    .sort((a, b) => Math.abs(a - last.pitch) - Math.abs(b - last.pitch));
  if (near.length) last.pitch = near[0];
}

/** Pull notes onto chord tones: always on beat 1 of a chord, usually on other beats. */
function fitToChords(
  rng: Rng,
  notes: { step: number; len: number; pitch: number; vel: number }[],
  chords: { start: number; end: number; pcs: number[] }[],
  pool: number[],
) {
  const total = chords[chords.length - 1].end;
  for (const n of notes) {
    const beat = (n.step * STEP) % total;
    const slot = chords.find((c) => beat >= c.start - 1e-6 && beat < c.end - 1e-6);
    if (!slot) continue;
    const pc = ((n.pitch % 12) + 12) % 12;
    if (slot.pcs.includes(pc)) continue;
    const chordStart = Math.abs(beat - slot.start) < 1e-6;
    const strong = n.step % 4 === 0 || n.len >= 4;
    const p = chordStart ? 1 : strong ? 0.85 : n.step % 2 === 0 ? 0.35 : 0.15;
    if (!rng.chance(p)) continue;
    const cands = pool.filter((x) => slot.pcs.includes(((x % 12) + 12) % 12));
    if (!cands.length) {
      // Pool has no chord tone (exotic scale): use the chromatic chord tone nearest the note.
      let best = n.pitch;
      for (let d = 1; d <= 6; d++) {
        if (slot.pcs.includes((pc + d) % 12)) { best = n.pitch + d; break; }
        if (slot.pcs.includes((pc - d + 12) % 12)) { best = n.pitch - d; break; }
      }
      n.pitch = best;
      continue;
    }
    n.pitch = cands.reduce((a, b) => (Math.abs(b - n.pitch) < Math.abs(a - n.pitch) ? b : a));
  }
}

export interface GeneratedMelody {
  notes: Note[];
  seed: number;
  lengthBeats: number;
}

export function generateMelody(params: MelodyParams): GeneratedMelody {
  let g: GeneratedMelody;
  if ((params.mode ?? 'structured') === 'structured') {
    // Fix the seed up front so a history replay reproduces the chaos bars too.
    const seed = params.seed ?? new Rng().seed;
    params = { ...params, seed };
    const free = params.chaos ? generateRandom({ ...params, seed: seed + 7 }) : null;
    const bpb = params.beatsPerBar;
    const randomBars = free
      ? (bar: number) =>
          free.notes
            .filter((n) => n.start >= bar * bpb - 1e-6 && n.start < (bar + 1) * bpb - 1e-6)
            .map((n) => ({ start: n.start, len: n.duration / 0.95, pitch: n.pitch, vel: n.velocity }))
      : undefined;
    g = generateStructured(params, {
      rhythmGenre: params.rhythmGenre ?? DEFAULT_STRUCTURED.rhythmGenre,
      phraseShape: params.phraseShape ?? DEFAULT_STRUCTURED.phraseShape,
      notePool: params.notePool ?? DEFAULT_STRUCTURED.notePool,
      chaos: clamp(params.chaos ?? 0, 0, 1),
    }, randomBars);
    if (params.swing > 0) g.notes = g.notes.map((n) => ({ ...n, start: applySwing(n.start, params.swing) }));
  } else g = generateRandom(params);
  return { ...g, notes: sortNotes(humanize(g.notes, params.humanize ?? 0, g.seed + 1)) };
}

function generateRandom(params: MelodyParams): GeneratedMelody {
  const rng = new Rng(params.seed);
  const prof = PROFILES[params.mood];
  const [lo, hi] = pitchRange(params, prof);
  const pool = scalePitches(params.root, params.scaleId, lo, hi);
  const stepsInBar = Math.round(params.beatsPerBar * STEPS_PER_BEAT);

  // Start on the root (or third/fifth) near the middle of the register.
  const mid = (lo + hi) / 2 + prof.register * 3;
  const startCandidates = pool.filter((x) => [0, 0, 2, 4].includes(scaleDegree(x, params.root, params.scaleId)));
  const start = (startCandidates.length ? startCandidates : pool).reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));

  // Motif length: 1 bar for short clips, 2 bars for longer ones.
  const motifBars = params.bars >= 4 ? 2 : 1;
  const motif = makePhrase(rng, params, prof, pool, motifBars, start);
  const raw: { step: number; len: number; pitch: number; vel: number }[] = [];
  const sections = Math.max(1, Math.ceil(params.bars / motifBars));
  for (let s = 0; s < sections; s++) {
    let phrase;
    const isLast = s === sections - 1;
    if (s === 0) phrase = motif;
    else if (rng.chance(params.randomness * 0.7) || (isLast && sections > 2 && rng.chance(0.5))) {
      // A fresh answer phrase that starts near where the motif started.
      phrase = makePhrase(rng, params, prof, pool, motifBars, scaleStep(start, rng.pick([-2, 0, 2]), params.root, params.scaleId));
    } else {
      phrase = varyPhrase(rng, motif, params, pool, params.randomness);
    }
    for (const n of phrase) {
      const step = n.step + s * motifBars * stepsInBar;
      if (step < params.bars * stepsInBar) raw.push({ ...n, step });
    }
  }
  resolveEnding(raw, params, pool);
  if (params.chords?.length) fitToChords(rng, raw, params.chords, pool);

  // Optional chromatic colour: approach a note from a semitone below.
  const notes: Note[] = [];
  for (const n of raw) {
    const startBeat = applySwing(n.step * STEP, params.swing);
    notes.push({ id: uid(), pitch: n.pitch, start: startBeat, duration: Math.max(STEP * 0.5, n.len * STEP * 0.95), velocity: n.vel });
  }
  if (prof.chromatic > 0) {
    for (let i = 1; i < notes.length; i++) {
      const prev = notes[i - 1];
      if (prev.duration >= STEP * 2 && rng.chance(prof.chromatic)) {
        prev.duration -= STEP;
        notes.splice(i, 0, {
          id: uid(),
          pitch: notes[i].pitch - 1,
          start: prev.start + prev.duration,
          duration: STEP * 0.9,
          velocity: prev.velocity * 0.85,
        });
        i++;
      }
    }
  }
  return { notes: sortNotes(notes), seed: rng.seed, lengthBeats: params.bars * params.beatsPerBar };
}

export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/**
 * Counter-melody: fills the rhythmic gaps of the source and moves mostly in
 * contrary motion a third/sixth below, so the two lines interlock.
 */
export function generateCounterMelody(source: Note[], params: MelodyParams, lengthBeats: number, seed?: number): Note[] {
  const rng = new Rng(seed);
  const prof = PROFILES[params.mood];
  const busy = new Set<number>();
  for (const n of source) {
    const s0 = Math.floor(n.start / STEP);
    const s1 = Math.ceil((n.start + n.duration) / STEP);
    for (let s = s0; s < s1; s++) busy.add(s);
  }
  const totalSteps = Math.round(lengthBeats / STEP);
  const [lo] = pitchRange(params, prof);
  const cLo = Math.max(24, lo - 12);
  const cHi = cLo + 19;
  const pool = scalePitches(params.root, params.scaleId, cLo, cHi);
  const out: Note[] = [];
  let prev = pool[Math.floor(pool.length / 2)];
  const srcAt = (beat: number) => {
    let best: Note | undefined;
    for (const n of source) if (n.start <= beat + 1e-6) best = n;
    return best;
  };
  let s = 0;
  while (s < totalSteps) {
    const strong = s % 4 === 0;
    const free = !busy.has(s);
    const wantNote = free ? rng.chance(0.35 + params.density * 0.4 + (strong ? 0.2 : 0)) : strong && rng.chance(0.18);
    if (!wantNote) {
      s += 1;
      continue;
    }
    // Length: run until the source plays again (or up to 2 beats).
    let len = 1;
    while (len < 8 && s + len < totalSteps && !busy.has(s + len)) len++;
    if (!free) len = Math.min(len, 2);
    const ref = srcAt(s * STEP);
    let pitch: number;
    if (ref && rng.chance(0.6)) {
      // Harmonise a third or sixth below the current source note.
      const below = scaleStep(ref.pitch, rng.pick([-2, -2, -5]), params.root, params.scaleId);
      pitch = below;
      while (pitch > cHi) pitch -= 12;
      while (pitch < cLo) pitch += 12;
      pitch = snapToScale(pitch, params.root, params.scaleId);
    } else {
      // Contrary motion against the source direction.
      const dir = ref && prev ? Math.sign(prev - ref.pitch) || 1 : 1;
      pitch = scaleStep(prev, dir * rng.pick([1, 1, 2]), params.root, params.scaleId);
      pitch = clamp(pitch, pool[0], pool[pool.length - 1]);
    }
    out.push({ id: uid(), pitch, start: s * STEP, duration: len * STEP * 0.95, velocity: clamp(prof.velocity * 0.8 + rng.range(-0.05, 0.05), 0.2, 1) });
    prev = pitch;
    s += len;
  }
  return sortNotes(out);
}

/**
 * Complementary variation: an "answer" to the source. It keeps the overall
 * rhythmic feel, re-voices pitches and resolves to a different degree.
 */
export function generateComplementaryVariation(source: Note[], params: MelodyParams, lengthBeats: number, seed?: number): Note[] {
  const rng = new Rng(seed);
  const prof = PROFILES[params.mood];
  const [lo, hi] = pitchRange(params, prof);
  const pool = scalePitches(params.root, params.scaleId, lo, hi);
  const half = lengthBeats / 2;
  const out: Note[] = [];
  for (const n of source) {
    const inSecondHalf = n.start >= half;
    // First half echoes the source closely, second half answers it.
    const amount = inSecondHalf ? 0.75 : 0.3;
    if (rng.chance(amount * 0.15)) continue;
    let pitch = n.pitch;
    if (rng.chance(amount)) {
      const shift = inSecondHalf ? rng.pick([-3, -2, 2, 3]) : rng.pick([-1, 1]);
      pitch = clamp(scaleStep(pitch, shift, params.root, params.scaleId), pool[0], pool[pool.length - 1]);
    }
    let start = n.start;
    let duration = n.duration;
    if (inSecondHalf && rng.chance(prof.syncopation * 0.3) && duration >= STEP * 2) {
      // Anticipate the beat by a 16th for push.
      start = Math.max(0, start - STEP);
      duration += STEP;
    }
    out.push({ ...n, id: uid(), pitch, start, duration });
  }
  // Answer ends on the third (or fifth), not the root, so it calls back to the original.
  if (out.length) {
    const last = out[out.length - 1];
    const deg = rng.pick([2, 4]);
    const cands = pool.filter((x) => scaleDegree(x, params.root, params.scaleId) === deg);
    if (cands.length) last.pitch = cands.reduce((a, b) => (Math.abs(b - last.pitch) < Math.abs(a - last.pitch) ? b : a));
  }
  return sortNotes(out);
}

/** Randomise every parameter, including exotic scales, for the "Surprise Me" button. */
export function surpriseParams(base: MelodyParams): MelodyParams {
  const rng = new Rng();
  const exotic = ['phrygianDominant', 'hungarianMinor', 'doubleHarmonic', 'diminished', 'wholeTone', 'locrian', 'phrygian', 'blues', 'lydian'];
  const scaleId = rng.chance(0.55) ? rng.pick(exotic) : rng.pick(SCALES).id;
  const low = rng.int(3, 5);
  return {
    ...base,
    root: rng.int(0, 11),
    scaleId,
    bars: rng.pick([2, 4, 4, 8]),
    density: rng.range(0.2, 0.95),
    noteLength: rng.pick(['short', 'medium', 'long', 'mixed'] as const),
    octaveLow: low,
    octaveHigh: low + rng.int(0, 2),
    complexity: rng.range(0.1, 1),
    swing: rng.chance(0.4) ? rng.range(0.2, 0.8) : 0,
    randomness: rng.range(0.3, 1),
    mood: rng.pick(MOODS),
    seed: undefined,
  };
}

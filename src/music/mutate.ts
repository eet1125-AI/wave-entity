import { Rng } from '../lib/random';
import type { Note } from './types';
import { uid } from './types';
import { clamp, inScale, scaleStep, snapToScale } from './theory';
import { sortNotes } from './melodyGenerator';

export type MutationId =
  | 'reverse'
  | 'invert'
  | 'rhythm'
  | 'octaveUp'
  | 'octaveDown'
  | 'longer'
  | 'shorter'
  | 'rhythmicVariation'
  | 'darker'
  | 'aggressive'
  | 'melodic'
  | 'simplify'
  | 'complex'
  | 'random'
  | 'duplicate';

export interface MutationDef {
  id: MutationId;
  label: string;
  hint: string;
  group: 'Transform' | 'Rhythm' | 'Character';
}

export const MUTATIONS: MutationDef[] = [
  { id: 'reverse', label: 'Reverse', hint: 'Play the notes backwards (rhythm stays in place)', group: 'Transform' },
  { id: 'invert', label: 'Invert', hint: 'Flip the melody upside down around its first note, staying in key', group: 'Transform' },
  { id: 'octaveUp', label: 'Octave up', hint: 'Shift notes up an octave (intensity = how many)', group: 'Transform' },
  { id: 'octaveDown', label: 'Octave down', hint: 'Shift notes down an octave (intensity = how many)', group: 'Transform' },
  { id: 'duplicate', label: 'Duplicate', hint: 'Double the length: original, then a varied copy', group: 'Transform' },
  { id: 'rhythm', label: 'New rhythm', hint: 'Keep the pitches, give them a new rhythm', group: 'Rhythm' },
  { id: 'rhythmicVariation', label: 'Rhythmic variation', hint: 'Split, merge and push notes off the beat', group: 'Rhythm' },
  { id: 'longer', label: 'Longer notes', hint: 'Stretch notes toward legato', group: 'Rhythm' },
  { id: 'shorter', label: 'Shorter notes', hint: 'Cut notes toward staccato', group: 'Rhythm' },
  { id: 'darker', label: 'Darker', hint: 'Flatten 3rds/6ths/7ths, add b2 colour, lower register', group: 'Character' },
  { id: 'aggressive', label: 'More aggressive', hint: 'Staccato, accents, repeated 16ths, octave jumps', group: 'Character' },
  { id: 'melodic', label: 'More melodic', hint: 'Fill leaps with passing notes, smoother and more legato', group: 'Character' },
  { id: 'simplify', label: 'Simplify', hint: 'Keep the strong notes, drop the busy ones', group: 'Character' },
  { id: 'complex', label: 'More complex', hint: 'Add passing notes, grace notes and 16th movement', group: 'Character' },
  { id: 'random', label: 'Random variation', hint: 'A mix of small random changes', group: 'Character' },
];

export interface MutationContext {
  root: number;
  scaleId: string;
  lengthBeats: number;
  intensity: number; // 0..1
  seed?: number;
}

const STEP = 0.25;

function fit(notes: Note[], len: number): Note[] {
  return sortNotes(
    notes
      .filter((n) => n.start < len - 1e-6)
      .map((n) => ({ ...n, start: Math.max(0, n.start), duration: Math.max(STEP / 2, Math.min(n.duration, len - Math.max(0, n.start))), pitch: clamp(Math.round(n.pitch), 0, 127) })),
  );
}

/** Apply one mutation. Always returns new notes; the input is never modified. */
export function mutate(notes: Note[], id: MutationId, ctx: MutationContext): { notes: Note[]; lengthBeats: number } {
  const rng = new Rng(ctx.seed);
  const k = clamp(ctx.intensity, 0, 1);
  const len = ctx.lengthBeats;
  const src = sortNotes(notes.map((n) => ({ ...n })));
  const touch = () => rng.chance(Math.max(0.05, k));
  const { root, scaleId } = ctx;

  switch (id) {
    case 'reverse': {
      // Pitches in reverse order on the same rhythm; at 100% the rhythm is mirrored too.
      const pitches = src.map((n) => n.pitch).reverse();
      let out = src.map((n, i) => ({ ...n, id: uid(), pitch: pitches[i] }));
      if (k > 0.75) out = out.map((n) => ({ ...n, start: Math.max(0, len - n.start - n.duration) }));
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'invert': {
      if (!src.length) return { notes: [], lengthBeats: len };
      const axis = src[0].pitch;
      const out = src.map((n) => {
        if (!touch() && k < 1) return { ...n, id: uid() };
        return { ...n, id: uid(), pitch: snapToScale(axis - (n.pitch - axis), root, scaleId) };
      });
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'octaveUp':
    case 'octaveDown': {
      const d = id === 'octaveUp' ? 12 : -12;
      const out = src.map((n) => ({ ...n, id: uid(), pitch: k >= 0.95 || touch() ? n.pitch + d : n.pitch }));
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'longer': {
      const out = src.map((n, i) => {
        const next = src[i + 1];
        const room = (next ? next.start : len) - n.start;
        return { ...n, id: uid(), duration: n.duration + (room - n.duration) * (0.3 + k * 0.7) };
      });
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'shorter': {
      const out = src.map((n) => ({ ...n, id: uid(), duration: Math.max(STEP * 0.5, n.duration * (1 - k * 0.75)) }));
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'rhythm': {
      // New onsets on a 16th grid, weighted to strong beats, same pitch sequence (cycled).
      if (!src.length) return { notes: [], lengthBeats: len };
      const steps = Math.round(len / STEP);
      const want = Math.max(2, Math.round(src.length * (0.75 + rng.range(-0.25, 0.4) * k)));
      const weights = Array.from({ length: steps }, (_, s) => (s % 4 === 0 ? 1 : s % 2 === 0 ? 0.6 : 0.25 + k * 0.4));
      const chosen = new Set<number>([0]);
      let guard = 0;
      while (chosen.size < Math.min(want, steps) && guard++ < 2000) {
        const s = rng.weighted(weights.map((_, i) => i), weights);
        chosen.add(s);
      }
      const onsets = [...chosen].sort((a, b) => a - b);
      const out = onsets.map((s, i) => {
        const next = onsets[i + 1] ?? steps;
        const n = src[i % src.length];
        return { ...n, id: uid(), start: s * STEP, duration: Math.max(1, Math.round((next - s) * rng.range(0.5, 1))) * STEP };
      });
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'rhythmicVariation': {
      const out: Note[] = [];
      for (const n of src) {
        if (n.duration >= STEP * 2 && touch() && rng.chance(0.5)) {
          // Split into two repeated hits.
          const half = Math.round(n.duration / 2 / STEP) * STEP || STEP;
          out.push({ ...n, id: uid(), duration: half * 0.9 });
          out.push({ ...n, id: uid(), start: n.start + half, duration: (n.duration - half) * 0.9, velocity: n.velocity * 0.85 });
        } else if (touch() && rng.chance(0.35) && n.start > 0) {
          // Push early by a 16th (anticipation).
          out.push({ ...n, id: uid(), start: n.start - STEP, duration: n.duration + STEP });
        } else out.push({ ...n, id: uid() });
      }
      // Merge some neighbours with the same pitch.
      const merged: Note[] = [];
      for (const n of sortNotes(out)) {
        const prev = merged[merged.length - 1];
        if (prev && prev.pitch === n.pitch && Math.abs(prev.start + prev.duration - n.start) < STEP && rng.chance(k * 0.3)) {
          prev.duration = n.start + n.duration - prev.start;
        } else merged.push(n);
      }
      return { notes: fit(merged, len), lengthBeats: len };
    }
    case 'darker': {
      // Lower the 3rd, 6th and 7th relative to the root (minor/phrygian flavour) and pull the register down.
      const out = src.map((n) => {
        let p = n.pitch;
        const rel = (((p - root) % 12) + 12) % 12;
        if (touch()) {
          if (rel === 4 || rel === 9 || rel === 11) p -= 1; // major 3rd/6th/7th → minor
          else if (rel === 2 && rng.chance(0.5)) p -= 1; // 2nd → b2 (phrygian)
        }
        if (rng.chance(k * 0.4)) p -= 12;
        return { ...n, id: uid(), pitch: p, duration: n.duration * (1 + k * 0.3), velocity: n.velocity * (1 - k * 0.15) };
      });
      // Keep it audible: if everything fell too low, bring it back up an octave.
      const avg = out.reduce((a, n) => a + n.pitch, 0) / Math.max(1, out.length);
      if (avg < 40) out.forEach((n) => (n.pitch += 12));
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'aggressive': {
      const out: Note[] = [];
      for (const n of src) {
        const vel = clamp(n.velocity * (1 + k * 0.3) + (n.start % 1 === 0 ? 0.1 : 0), 0.3, 1);
        const dur = Math.max(STEP * 0.5, Math.min(n.duration, STEP * (2 - k)));
        if (n.duration >= STEP * 2 && touch() && rng.chance(0.6)) {
          // Repeated 16th stabs.
          for (let t = 0; t < n.duration - 1e-6; t += STEP) {
            out.push({ ...n, id: uid(), start: n.start + t, duration: STEP * 0.6, velocity: t === 0 ? vel : vel * 0.8, pitch: rng.chance(k * 0.25) ? n.pitch + 12 : n.pitch });
          }
        } else out.push({ ...n, id: uid(), duration: dur, velocity: vel, pitch: rng.chance(k * 0.2) ? n.pitch + (rng.chance(0.5) ? 12 : -12) : n.pitch });
      }
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'melodic': {
      const out: Note[] = [];
      src.forEach((n, i) => {
        const next = src[i + 1];
        const gap = next ? next.start - n.start : len - n.start;
        const leap = next ? next.pitch - n.pitch : 0;
        // Pull big leaps closer.
        let pitch = n.pitch;
        if (i > 0 && Math.abs(n.pitch - src[i - 1].pitch) > 7 && touch()) pitch = n.pitch - Math.sign(n.pitch - src[i - 1].pitch) * 12;
        if (next && Math.abs(leap) >= 3 && gap >= STEP * 2 && touch()) {
          // Add a passing note before the next one.
          const passStart = next.start - Math.max(STEP, Math.round((gap / 2) / STEP) * STEP);
          out.push({ ...n, id: uid(), pitch, duration: passStart - n.start });
          out.push({ ...n, id: uid(), pitch: scaleStep(next.pitch, leap > 0 ? -1 : 1, root, scaleId), start: passStart, duration: next.start - passStart, velocity: n.velocity * 0.85 });
        } else {
          out.push({ ...n, id: uid(), pitch, duration: n.duration + (gap - n.duration) * k * 0.8 });
        }
      });
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'simplify': {
      // Score each note: on the beat, long, loud. Drop the weakest share.
      const scored = src.map((n) => ({ n, s: (n.start % 1 === 0 ? 2 : n.start % 0.5 === 0 ? 1 : 0) + n.duration * 1.5 + n.velocity }));
      const keep = Math.max(1, Math.round(src.length * (1 - k * 0.6)));
      const kept = new Set(scored.sort((a, b) => b.s - a.s).slice(0, keep).map((x) => x.n));
      const ordered = src.filter((n) => kept.has(n));
      const out = ordered.map((n, i) => {
        const start = Math.round(n.start / 0.5) * 0.5 * k + n.start * (1 - k);
        const next = ordered[i + 1];
        const end = next ? Math.round(next.start / 0.5) * 0.5 * k + next.start * (1 - k) : len;
        return { ...n, id: uid(), start, duration: Math.max(STEP, (end - start) * 0.95) };
      });
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'complex': {
      const out: Note[] = [];
      src.forEach((n) => {
        if (n.duration >= STEP * 2 && touch()) {
          const mode = rng.pick(['grace', 'turn', 'run'] as const);
          if (mode === 'grace' && n.start >= STEP / 2) {
            out.push({ ...n, id: uid(), start: n.start - STEP / 2, duration: STEP / 2, pitch: scaleStep(n.pitch, 1, root, scaleId), velocity: n.velocity * 0.7 });
            out.push({ ...n, id: uid() });
          } else if (mode === 'turn' && n.duration >= STEP * 3) {
            const seq = [0, 1, 0, -1];
            seq.forEach((d, j) => out.push({ ...n, id: uid(), start: n.start + j * STEP, duration: j === 3 ? n.duration - 3 * STEP : STEP * 0.9, pitch: scaleStep(n.pitch, d, root, scaleId) }));
          } else {
            const count = Math.min(4, Math.round(n.duration / STEP));
            const dir = rng.chance(0.5) ? 1 : -1;
            for (let j = 0; j < count; j++) out.push({ ...n, id: uid(), start: n.start + j * STEP, duration: j === count - 1 ? n.duration - j * STEP : STEP * 0.9, pitch: scaleStep(n.pitch, j * dir, root, scaleId), velocity: n.velocity * (j ? 0.85 : 1) });
          }
        } else out.push({ ...n, id: uid() });
      });
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'random': {
      const out = src
        .filter(() => !rng.chance(k * 0.12))
        .map((n) => {
          let pitch = n.pitch;
          if (touch() && rng.chance(0.6)) pitch = scaleStep(pitch, rng.pick([-2, -1, 1, 2]), root, scaleId);
          if (rng.chance(k * 0.08)) pitch += rng.pick([12, -12]);
          const start = rng.chance(k * 0.2) ? Math.max(0, n.start + rng.pick([-STEP, STEP])) : n.start;
          return { ...n, id: uid(), pitch: inScale(pitch, root, scaleId) ? pitch : snapToScale(pitch, root, scaleId), start, velocity: clamp(n.velocity + rng.range(-0.1, 0.1) * k, 0.2, 1) };
        });
      return { notes: fit(out, len), lengthBeats: len };
    }
    case 'duplicate': {
      const copy = mutate(src, 'random', { ...ctx, intensity: Math.max(0.15, k * 0.6), seed: rng.seed + 1 }).notes;
      const out = [...src.map((n) => ({ ...n, id: uid() })), ...copy.map((n) => ({ ...n, id: uid(), start: n.start + len }))];
      return { notes: fit(out, len * 2), lengthBeats: len * 2 };
    }
  }
}

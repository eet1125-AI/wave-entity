/** Editing several drum hits at once in the step grid. Pure, no audio, no screen code. */
import { DRUM_IDS, type DrumId, type DrumPattern } from './drums';
import { clampShift, duplicateShift } from './noteGroup';

/** One box in the grid: which drum and which step. */
export interface DrumCell {
  id: DrumId;
  step: number;
}
export const cellKey = (c: DrumCell) => `${c.id}:${c.step}`;
const row = (c: DrumCell) => DRUM_IDS.indexOf(c.id);
const totalSteps = (p: DrumPattern) => p.bars * p.stepsPerBar;

/** Every hit inside a box drawn from one cell to another. */
export function hitsInBox(p: DrumPattern, a: DrumCell, b: DrumCell): DrumCell[] {
  const [r0, r1] = [Math.min(row(a), row(b)), Math.max(row(a), row(b))];
  const [s0, s1] = [Math.min(a.step, b.step), Math.max(a.step, b.step)];
  const out: DrumCell[] = [];
  for (const id of DRUM_IDS.slice(r0, r1 + 1)) for (let step = s0; step <= s1; step++) if (p.vel[id][step] > 0) out.push({ id, step });
  return out;
}

export const allHits = (p: DrumPattern) => hitsInBox(p, { id: DRUM_IDS[0], step: 0 }, { id: DRUM_IDS[DRUM_IDS.length - 1], step: totalSteps(p) - 1 });

/** Write `from` cells of `src` into a copy of `p`, shifted; with `clear` the old spots are emptied first. */
function place(p: DrumPattern, cells: DrumCell[], dStep: number, dRow: number, clear: boolean): { pattern: DrumPattern; cells: DrumCell[] } {
  const copy = (rows: DrumPattern['vel']) => Object.fromEntries(DRUM_IDS.map((id) => [id, [...rows[id]]])) as DrumPattern['vel'];
  const next: DrumPattern = { ...p, vel: copy(p.vel), roll: copy(p.roll), ramp: p.ramp && copy(p.ramp) };
  const set = (c: DrumCell, vel: number, roll: number, ramp: number) => {
    next.vel[c.id][c.step] = vel;
    next.roll[c.id][c.step] = roll;
    if (next.ramp) next.ramp[c.id][c.step] = ramp;
  };
  if (clear) cells.forEach((c) => set(c, 0, 1, 0));
  const placed: DrumCell[] = [];
  for (const c of cells) {
    const to = { id: DRUM_IDS[row(c) + dRow], step: c.step + dStep };
    if (!to.id || to.step < 0 || to.step >= totalSteps(p)) continue;
    set(to, p.vel[c.id][c.step], p.roll[c.id][c.step], p.ramp?.[c.id]?.[c.step] ?? 0);
    placed.push(to);
  }
  return { pattern: next, cells: placed };
}

/** Move hits together, keeping rolls, fades and loudness. The group stops at the edges as a whole. */
export function moveHits(p: DrumPattern, cells: DrumCell[], dStep: number, dRow: number) {
  const ds = clampShift(dStep, cells.map((c) => c.step), 0, totalSteps(p) - 1);
  const dr = clampShift(dRow, cells.map(row), 0, DRUM_IDS.length - 1);
  return ds || dr ? place(p, cells, ds, dr, true) : { pattern: p, cells };
}

/** Copy hits further along the beat. `cells` is empty when there's no room. */
export function duplicateHits(p: DrumPattern, cells: DrumCell[]) {
  if (!cells.length) return { pattern: p, cells: [] };
  const first = Math.min(...cells.map((c) => c.step));
  const span = Math.max(...cells.map((c) => c.step)) + 1 - first;
  const shift = duplicateShift(span / 4, (totalSteps(p) - first) / 4, 0.25, p.stepsPerBar / 4) * 4;
  return shift ? place(p, cells, Math.round(shift), 0, false) : { pattern: p, cells: [] };
}

export const deleteHits = (p: DrumPattern, cells: DrumCell[]) => place(p, cells, totalSteps(p), 0, true).pattern;
